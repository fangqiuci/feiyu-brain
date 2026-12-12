// 情绪表达层（《情绪插件市场扫描》里的第 ③ 层）
//
// 它只回答一个问题：**已经定下来的情绪，脸和声音怎么摆。**
//
// 边界（不许越）：
//   · 只读 PAD / mood / vocab，不写脑、不产生情绪、不覆盖 OCC 评价。
//   · 不联网、不依赖外部 SDK、不知道 ElevenLabs/Live2D 的账号。
//   · 模型参数名各家不统一 → 先出"语义层"（face/nuance/gesture），再出各家映射。
//     前端/语音自己挑一个用；没有对应资源就退回语义层，不会崩。
//
// 为什么不直接输出 [happy] 这种标签：
//   标签是某家 TTS 的方言，换一家就废；PAD 是鱼脑自己的坐标，换谁都能重算。

import { PROTOTYPES, distance, RADIUS } from './emotion.js';

export const EXPRESSION_VERSION = 1;

/** 原点附近这么多以内，算"没情绪"，不硬安一个词 */
export const NEUTRAL_DEADZONE = 0.12;

/** 六张脸：VRM/Live2D/SillyTavern 都能落到这六个上 */
export const FACES = ['neutral', 'happy', 'angry', 'sad', 'surprised', 'relaxed'];

/** 情绪词 → 怎么演。nuance 是给有定制立绘的人用的，没有就忽略。 */
const SEMANTIC = {
  委屈: { face: 'sad', nuance: 'wronged', voice: 'sad', gesture: 'shrink', energy: 0.25, pace: 0.86, pitch: -0.12 },
  生气: { face: 'angry', nuance: 'provoked', voice: 'angry', gesture: 'leanIn', energy: 0.85, pace: 1.12, pitch: 0.08 },
  高兴: { face: 'happy', nuance: 'pleased', voice: 'happy', gesture: 'bounce', energy: 0.8, pace: 1.05, pitch: 0.1 },
  失落: { face: 'sad', nuance: 'letdown', voice: 'sad', gesture: 'slump', energy: 0.15, pace: 0.8, pitch: -0.15 },
  烦: { face: 'angry', nuance: 'annoyed', voice: 'annoyed', gesture: 'turnAway', energy: 0.5, pace: 1.02, pitch: 0.02 },
  慌: { face: 'surprised', nuance: 'anxious', voice: 'anxious', gesture: 'fidget', energy: 0.7, pace: 1.18, pitch: 0.06 },
  得意: { face: 'happy', nuance: 'smug', voice: 'cheerful', gesture: 'puffUp', energy: 0.75, pace: 1.0, pitch: 0.06 },
  无聊: { face: 'neutral', nuance: 'bored', voice: 'neutral', gesture: 'idle', energy: 0.2, pace: 0.92, pitch: -0.04 },
  累: { face: 'relaxed', nuance: 'tired', voice: 'soft', gesture: 'slump', energy: 0.15, pace: 0.82, pitch: -0.1 },
  暖: { face: 'relaxed', nuance: 'warm', voice: 'gentle', gesture: 'still', energy: 0.45, pace: 0.95, pitch: -0.02 },
};

const NEUTRAL = { face: 'neutral', nuance: 'neutral', voice: 'neutral', gesture: 'idle', energy: 0.5, pace: 1, pitch: 0 };

/** 各家的默认映射。名字对不上就退回 neutral，不猜。 */
const TABLES = {
  live2d: { happy: 'happy', angry: 'angry', sad: 'sad', surprised: 'surprised', relaxed: 'neutral', neutral: 'neutral' },
  vrm: { happy: 'happy', angry: 'angry', sad: 'sad', surprised: 'surprised', relaxed: 'relaxed', neutral: 'neutral' },
  emotivoice: { happy: 'happy', angry: 'angry', sad: 'sad', anxious: 'fearful', annoyed: 'angry', soft: 'sad', gentle: 'happy', cheerful: 'happy', neutral: 'neutral', provoked: 'angry' },
  elevenlabs: { happy: '[happy]', angry: '[angry]', sad: '[sad]', anxious: '[nervous]', soft: '[whispers]', gentle: '[softly]', cheerful: '[excited]', neutral: '' },
};

export const PROVIDERS = ['generic', 'live2d', 'vrm', 'emotivoice', 'elevenlabs', 'gpt-sovits', 'sillytavern'];

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 0));
}

function num(n, d = 0) {
  return Number.isFinite(Number(n)) ? Number(n) : d;
}

/** "委屈（变体）" → { word:'委屈', variant:true } */
function parseMood(mood) {
  const s = String(mood ?? '').trim();
  if (!s) return { word: '', variant: false };
  const m = s.match(/^(.+?)（变体）$/);
  return m ? { word: m[1], variant: true } : { word: s, variant: false };
}

/** 名字不认识时，按 PAD 找最近的原型——只用来决定"演什么"，不改她的情绪。 */
function nearestWord(pad) {
  let best = '';
  let bestD = Infinity;
  for (const word of Object.keys(PROTOTYPES)) {
    const d = distance(pad, PROTOTYPES[word].pad);
    if (d < bestD) { bestD = d; best = word; }
  }
  if (!best || bestD > RADIUS * 2) return { word: '', d: bestD };
  return { word: best, d: bestD };
}

/**
 * 当前情绪 → 演出参数。
 *
 * @param {object} o
 * @param {object} o.affect   brain.affect（只读）
 * @param {object} [o.vocab]  brain.vocab（有 definition 的词更可信）
 * @param {string} [o.provider] 见 PROVIDERS，默认 generic
 * @param {object} [o.map]   自定义映射：{ semantic:{词:{...}}, live2d:{...}, vrm:{...}, ... }
 * @param {number} [o.now]
 */
export function expressionOf({ affect = {}, vocab = {}, provider = 'generic', map = null, now = Date.now() } = {}) {
  const pad = [num(affect.p), num(affect.a), num(affect.d)];
  const { word: named, variant } = parseMood(affect.mood);
  // 强度：坐标离中性越远越强；唤醒度再抬一点——同样难过，"闹得慌"比"没劲"更外显
  const magnitude = Math.sqrt((pad[0] ** 2 + pad[1] ** 2 * 0.8 + pad[2] ** 2 * 1.2) / 3);

  // 名字优先；名字是"说不上来"就按坐标找最近的原型
  // 但坐标贴在原点附近时不算任何情绪——没感觉就是没感觉，别硬安一个"无聊"
  let word = named && SEMANTIC[named] ? named : '';
  let source = word ? 'name' : '';
  let dist = 0;
  if (!word && magnitude >= NEUTRAL_DEADZONE) {
    const near = nearestWord(pad);
    if (near.word) { word = near.word; source = variant ? 'variant' : 'nearest'; dist = near.d; }
  }
  const semantic = { ...NEUTRAL, ...(SEMANTIC[word] ?? {}), ...(map?.semantic?.[word] ?? {}) };
  if (!word) source = 'neutral';

  const known = Boolean(vocab?.[word]?.pad);
  const intensity = clamp(0.6 * magnitude + 0.4 * Math.abs(pad[1]), 0, 1);

  const energy = clamp(semantic.energy * (0.6 + 0.4 * intensity), 0, 1);
  const rate = clamp(semantic.pace + pad[1] * 0.12, 0.7, 1.3);
  const pitch = clamp(semantic.pitch + pad[0] * 0.08 + pad[2] * 0.04, -0.35, 0.35);

  const hint = {
    face: semantic.face,
    nuance: semantic.nuance,
    gesture: semantic.gesture,
    intensity: Number(intensity.toFixed(3)),
  };

  const voice = {
    style: semantic.voice,
    rate: Number(rate.toFixed(3)),
    pitch: Number(pitch.toFixed(3)),
    energy: Number(energy.toFixed(3)),
  };

  return {
    ok: true,
    version: EXPRESSION_VERSION,
    provider,
    at: now,
    pad: pad.map((n) => Number(n.toFixed(4))),
    mood: word || '说不上来',
    moodKnown: known,
    source,
    distance: Number(dist.toFixed(3)),
    variant,
    intensity: hint.intensity,
    hint,
    voice,
    output: providerOutput(provider, semantic, voice, hint, map),
  };
}

function providerOutput(provider, semantic, voice, hint, map = null) {
  const table = (name) => ({ ...(TABLES[name] ?? {}), ...(map?.[name] ?? {}) });
  switch (provider) {
    case 'live2d': {
      const t = table('live2d');
      return { expression: t[semantic.face] ?? 'neutral', weight: hint.intensity };
    }
    case 'vrm': {
      const t = table('vrm');
      return { expression: t[semantic.face] ?? 'neutral', weight: hint.intensity };
    }
    case 'emotivoice': {
      const t = table('emotivoice');
      return { style: t[semantic.voice] ?? 'neutral', speed: voice.rate };
    }
    case 'elevenlabs': {
      const t = table('elevenlabs');
      return { tag: t[semantic.voice] ?? '', stability: Number((0.75 - hint.intensity * 0.25).toFixed(2)), style: Number((hint.intensity).toFixed(2)) };
    }
    case 'gpt-sovits':
      // 它吃的是参考音频，不吃结构化标签：只给"挑哪段参考"的提示，不假装能控制
      return { refEmotion: semantic.voice, note: 'GPT-SoVITS 用参考音频，不吃标签；按 refEmotion 选参考片段' };
    case 'sillytavern':
      return { expression: semantic.face, sprite: `${semantic.face}_${semantic.nuance}` };
    default:
      return { face: semantic.face, nuance: semantic.nuance };
  }
}

/** 给前端/调试用：这版支持哪些 provider、每个 provider 默认认哪些表情 */
export function providerTable() {
  return {
    version: EXPRESSION_VERSION,
    faces: [...FACES],
    providers: PROVIDERS.map((p) => ({ provider: p, table: TABLES[p] ? { ...TABLES[p] } : null })),
    words: Object.keys(SEMANTIC),
  };
}

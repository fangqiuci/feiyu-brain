// 自我想象：没事的时候自己编一点东西，走神、虚构、胡思乱想。
//
// 和 fantasy（推演别人会怎么回）不同：
//   fantasy  是"这手会不会有效"，要挂起、要对账
//   自我想象 是自己的白日梦/走神，不预测别人，不承担真假
//
// 三条规矩：
//   ① 只进 memory.imagination（isReal:false），永不混进真实经历
//   ② 有冷却（2 小时），不刷屏；临时结果 6 小时后从唤醒里淡出
//   ③ 文本只用于"她在胡思乱想"，不做事实陈述（"如果/要是/我胡思乱想"）

import { addImagination } from './memory.js';

export const SELF_IMAGINE_VERSION = 1;
export const SELF_IMAGINE_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const SELF_IMAGINE_TTL_MS = 6 * 60 * 60 * 1000;
export const SELF_IMAGINE_MAX_POOL = 80;

const clampIndex = (n, len) => (len > 0 ? Math.max(0, Math.min(len - 1, Math.floor(Number(n) || 0))) : 0);

function pick(list, random) {
  const a = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!a.length) return '';
  return a[clampIndex(random(), a.length)];
}

export function ensureSelfImagine(brain) {
  if (!brain || typeof brain !== 'object') return null;
  if (!brain.selfImagine || typeof brain.selfImagine !== 'object') brain.selfImagine = {};
  const s = brain.selfImagine;
  s.v = SELF_IMAGINE_VERSION;
  s.count = Number(s.count ?? 0);
  s.lastAt = Number(s.lastAt ?? 0);
  s.last = s.last && typeof s.last === 'object' ? s.last : null;
  return s;
}

function seedsOf(brain) {
  const eps = (brain.memory?.episodes ?? [])
    .filter((e) => e?.what)
    .slice(-20)
    .map((e) => String(e.what).replace(/\s+/g, ' ').slice(0, 24))
    .filter(Boolean);
  const people = Object.keys(brain.memory?.impressions ?? {}).filter(Boolean);
  const traits = Object.keys(brain.persona?.traits ?? {}).map(String).filter(Boolean);
  const moods = [brain.affect?.mood, ...(brain.affect?.tags ?? [])].filter(Boolean).map(String);
  return { eps, people, traits, moods };
}

/**
 * 在自己脑子里编一段。force=true 时无视冷却（测试/宿主手动触发）。
 * 产物只进 memory.imagination，带 isReal:false / source:'self-imagination'。
 */
export function imagineSelf(brain, { now = Date.now(), force = false, random = Math.random } = {}) {
  const s = ensureSelfImagine(brain);
  if (!s) return null;
  if (!force && s.lastAt && now - Number(s.lastAt) < SELF_IMAGINE_COOLDOWN_MS) return null;

  const seeds = seedsOf(brain);
  // 不用人设原文当题目：整段卡文塞进模板会像“填表”，不是她自己在走神。
  const topic = pick(seeds.eps, random) || '今天的风';
  const who = pick(seeds.people, random) || '某个人';
  const trait = pick(seeds.traits, random) || '嘴硬';
  const mood = pick(seeds.moods, random) || '发呆';
  const weird = ['变成一只猫', '飘到天花板上', '倒着走', '开口说话', '长出一双翅膀', '自己把自己叠起来', '在下雨的时候发光', '偷偷跑到冰箱后面'];
  const places = ['海底', '屋顶', '旧车站', '冰箱后面', '梦里的便利店', '很远的岛上', '窗帘背后'];
  const reactions = ['先嘴硬一句', '装作没看见', '忍不住笑', '找地方躲起来', '凑近看看'];
  const templates = [
    () => `如果「${topic}」突然${pick(weird, random)}，我大概会${pick(reactions, random)}。`,
    () => `我把「${topic}」想成一个${pick(places, random)}，那里的人说话都${pick(weird, random)}。`,
    () => `要是${who}问起「${topic}」，我可能会说“${pick(reactions, random)}”，其实我只是在${pick(places, random)}走神。`,
    () => `我脑子里的${trait}今天${pick(weird, random)}了，所以我先${pick(reactions, random)}，再想${topic}。`,
    () => `我刚刚把${mood}想成一种${pick(weird, random)}的东西，它待在${pick(places, random)}，不吵也不走。`,
  ];
  const text = `我胡思乱想：${pick(templates, random)()}`;
  const rec = {
    id: `si_${now}_${Math.floor(Number(random()) * 1e6).toString(36)}`,
    kind: 'imagination',
    at: now,
    lastRecall: now,
    consecutiveDays: 1,
    longTerm: false,
    isReal: false,
    imaginary: true,
    source: 'self-imagination',
    text,
    what: text,
    seed: { topic, who, trait, mood },
  };
  addImagination(brain.memory, rec, now);
  if ((brain.memory.imagination ?? []).length > SELF_IMAGINE_MAX_POOL) {
    brain.memory.imagination = brain.memory.imagination.slice(-SELF_IMAGINE_MAX_POOL);
  }
  s.lastAt = now;
  s.last = rec;
  s.count = Number(s.count ?? 0) + 1;
  return rec;
}

/** 唤醒里那一行：只在最近 6 小时想过时出现；不冒充真实经历。 */
export function selfImagineLine(brain, now = Date.now()) {
  const s = ensureSelfImagine(brain);
  if (!s?.last?.text || !s.lastAt) return '';
  if (now - Number(s.lastAt) > SELF_IMAGINE_TTL_MS) return '';
  const raw = String(s.last.text ?? '').replace(/^我胡思乱想[:：]\s*/, '');
  return `【胡思乱想】${raw.slice(0, 80)}`;
}

export function selfImagineState(brain) {
  const s = ensureSelfImagine(brain);
  return {
    count: Number(s?.count ?? 0),
    lastAt: Number(s?.lastAt ?? 0),
    last: s?.last ?? null,
    nextAt: Number(s?.lastAt ?? 0) + SELF_IMAGINE_COOLDOWN_MS,
  };
}

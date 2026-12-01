// 体液层：PAD 底下的那五条。
//
// 借了"群友 Bot"的思路（5 条激素 + OCC 评价），但**没借它的定时器**——
// 我们全部解析式：什么时候问，就按真实经过的时间算，不需要每分钟 tick。
//
// 层次：
//   事件 → OCC 四维评价（这一下有多重）→ 改激素 → 派生 PAD → 命名
//
// 为什么这样搭：
//   PAD 三个数是"她在什么状态"，激素是"为什么是这个状态"。
//   前者可测、可回放；后者能解释"同一句话，状态好和状态坏为什么不一样"。

import { decayFactor } from './clock.js';

/** 五条激素，各自半衰期不同——这是"体液"和"情绪"的区别所在 */
export const HORMONES = {
  DA: { name: '多巴胺', halfLifeHours: 0.5, base: 45 },   // 奖励与冲动，来得快去得也快
  SER: { name: '血清素', halfLifeHours: 36, base: 55 },   // 稳定与满足，半天才回落
  OXY: { name: '催产素', halfLifeHours: 8, base: 40 },    // 亲密与信任
  CORT: { name: '皮质醇', halfLifeHours: 4, base: 30 },   // 压力，几小时才退
  MEL: { name: '褪黑素', halfLifeHours: 10, base: 25 },   // 困倦
};

export const HORMONE_KEYS = Object.keys(HORMONES);

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/**
 * 激素 → PAD 的映射。
 *
 * **这是配置，不是公式。** 想让她"更容易烦"或者"更好哄"，
 * 改这张表就行，不用动代码。
 *
 * 每项系数含义：这条激素偏离基准 50 点时，对这根轴贡献多少。
 */
export const DEFAULT_PAD_MAP = Object.freeze({
  p: { SER: 0.50, DA: 0.35, OXY: 0.35, CORT: -0.40, MEL: -0.10 },
  a: { DA: 0.30, CORT: 0.35, MEL: -0.30, SER: -0.10, OXY: 0.00 },
  d: { SER: 0.50, CORT: -0.45, DA: 0.15, OXY: 0.10, MEL: -0.05 },
});
// 每一项也冻住：默认值就是默认值，谁都不许原地改
for (const axis of Object.keys(DEFAULT_PAD_MAP)) Object.freeze(DEFAULT_PAD_MAP[axis]);

/** 合并：默认 ← 覆盖 */
export function mergePadMap(override = null) {
  if (!override || typeof override !== 'object') return PAD_MAP;
  const out = {};
  for (const axis of ['p', 'a', 'd']) {
    out[axis] = { ...DEFAULT_PAD_MAP[axis], ...(override[axis] ?? {}) };
  }
  return out;
}

let PAD_MAP = JSON.parse(JSON.stringify(DEFAULT_PAD_MAP));
let HALF_LIFE_OVERRIDE = null;

/** 换一套映射（宿主可以用 configure 传进来） */
export function configureHormones({ padMap = null, halfLifeHours = null } = {}) {
  if (padMap && typeof padMap === 'object') {
    PAD_MAP = {
      p: { ...DEFAULT_PAD_MAP.p, ...(padMap.p ?? {}) },
      a: { ...DEFAULT_PAD_MAP.a, ...(padMap.a ?? {}) },
      d: { ...DEFAULT_PAD_MAP.d, ...(padMap.d ?? {}) },
    };
  }
  if (halfLifeHours && typeof halfLifeHours === 'object') HALF_LIFE_OVERRIDE = { ...halfLifeHours };
  return { padMap: PAD_MAP, halfLifeHours: HALF_LIFE_OVERRIDE };
}

export function padMap() { return PAD_MAP; }

/** 每条激素当前用的半衰期（可以是覆盖过的） */
export function halfLifeHoursOf(key) {
  return Number(HALF_LIFE_OVERRIDE?.[key] ?? HORMONES[key]?.halfLifeHours ?? 4);
}

/** 初始浓度 */
export function emptyHormones() {
  const h = {};
  for (const [k, def] of Object.entries(HORMONES)) h[k] = def.base;
  return h;
}

/**
 * 按经过时间衰减到基准。
 * 不是"每分钟减一点"，是**问的时候才算**。
 */
export function decayHormones(hormones, elapsedMs, { halfLife = null } = {}) {
  const raw = hormones?.h ?? hormones;
  const h = { ...emptyHormones(), ...(raw ?? {}) };
  if (!(elapsedMs > 0)) return h;
  for (const [k, def] of Object.entries(HORMONES)) {
    const halfDays = (Number(halfLife?.[k]) || halfLifeHoursOf(k)) / 24;
    const f = decayFactor(elapsedMs, halfDays);
    // 往基准线回落，不是往 0
    h[k] = clamp(def.base + (h[k] - def.base) * f);
  }
  return h;
}

/**
 * OCC 四维评价：事件不直接改激素，先问四个问题。
 *
 * 这四个问题是"同一句话，为什么有时扎心有时不扎"的全部原因。
 */
export function occAppraise({ event = {}, traits = {}, state = {}, hormones = null } = {}) {
  const valence = Number(event.valence ?? 0);
  const intensity = Math.max(0, Math.min(1, Number(event.intensity ?? 0.5)));
  const h = hormones ?? emptyHormones();

  // ① 相关性：跟我有关吗？（有 who / 提到我 → 高）
  const relevance = event.who || event.isAtMe ? 0.85 : 0.5;

  // ② 利害：好还是坏（-1 ~ 1）
  const stake = valence;

  // ③ 应对：我扛得住吗？
  //    血清素高 = 稳；皮质醇高 = 已经在压力里，扛不住
  const coping = Math.max(0.05, Math.min(1,
    0.35
    + 0.004 * (h.SER - HORMONES.SER.base)
    - 0.006 * (h.CORT - HORMONES.CORT.base)
    + 0.15 * Number(traits.自信 ?? 0.5),
  ));

  // ④ 归因：怪自己还是怪外面（有 who → 多半怪外面）
  const attribution = event.who ? 'external' : 'internal';

  // 合成"这一下有多重"：扛得住就打折，扛不住就加剧
  const weight = intensity * relevance * (stake >= 0 ? 1 : (1.6 - 0.8 * coping));

  return { relevance, stake, coping, attribution, weight };
}

/**
 * 一次事件推动激素。
 *
 * 人设在这里起作用：敏感的人皮质醇涨得凶，心软的人催产素涨得快。
 */
export function pushHormones(hormones, occ, { traits = {}, event = {} } = {}) {
  const h = { ...emptyHormones(), ...(hormones ?? {}) };
  const w = Number(occ?.weight ?? 0);
  const stake = Number(occ?.stake ?? 0);

  const sens = Number(traits.敏感 ?? 0.5);
  const soft = Number(traits.心软 ?? 0.5);
  const live = Number(traits.活泼 ?? 0.5);
  const hard = Number(traits.嘴硬 ?? 0.5);

  const delta = { DA: 0, SER: 0, OXY: 0, CORT: 0, MEL: 0 };

  if (stake >= 0) {
    // 好事：多巴胺 + 血清素；被在乎的人夸会额外催产素
    delta.DA += 28 * w * (0.6 + 0.8 * live);
    delta.SER += 12 * w;
    delta.CORT -= 10 * w;
    if (event.who) delta.OXY += 18 * w * (0.5 + soft);
  } else {
    // 坏事：皮质醇涨，血清素掉；嘴硬的人表面上不掉，实际更久
    delta.CORT += 30 * w * (0.5 + sens) * (1 - 0.25 * hard);
    delta.SER -= 14 * w;
    delta.DA -= 10 * w;
  }

  // 深夜：褪黑素自然高一点（这个不看事件）
  const hour = new Date(Number(event.at ?? Date.now())).getHours();
  if (hour >= 23 || hour < 6) delta.MEL += 8;

  for (const k of HORMONE_KEYS) h[k] = clamp(h[k] + delta[k]);
  return { hormones: h, delta };
}

/**
 * 激素 → PAD。这是我们的三根轴，激素只是它的底。
 *
 *   p（愉悦）= 血清素 + 多巴胺 + 催产素 - 皮质醇
 *   a（唤醒）= 多巴胺 + 皮质醇 - 褪黑素
 *   d（掌控）= 血清素 + 自信 - 皮质醇
 */
export function hormonesToPad(hormones, { traits = {}, map = null } = {}) {
  const h = { ...emptyHormones(), ...(hormones ?? {}) };
  const useMap = map ? mergePadMap(map) : PAD_MAP;
  const norm = (k) => (h[k] - HORMONES[k].base) / 50; // -1 ~ 1
  const dot = (axis) => Object.entries(useMap[axis] ?? {})
    .reduce((sum, [k, w]) => sum + (Number(w) || 0) * (k in HORMONES ? norm(k) : 0), 0);

  // 基础偏移 + 映射贡献；自信只影响掌控感
  const p = Math.max(-1, Math.min(1, dot('p')));
  const a = Math.max(0, Math.min(1, 0.45 + dot('a')));
  const d = Math.max(0, Math.min(1, 0.5 + dot('d') + 0.25 * Number(traits.自信 ?? 0.5)));

  return [Number(p.toFixed(3)), Number(a.toFixed(3)), Number(d.toFixed(3))];
}

/** 多标签：一次可以既是"累"又是"烦" */
export function tagsFrom(hormones) {
  const h = { ...emptyHormones(), ...(hormones ?? {}) };
  const tags = [];
  const hi = (k) => h[k] > HORMONES[k].base + 15;
  const lo = (k) => h[k] < HORMONES[k].base - 15;

  if (hi('DA') && hi('SER')) tags.push('开心');
  if (hi('OXY')) tags.push('暖');
  if (hi('CORT')) tags.push('烦');
  if (hi('CORT') && lo('SER')) tags.push('丧');
  if (hi('MEL')) tags.push('累');
  if (lo('SER') && lo('DA')) tags.push('没劲');
  return tags.slice(0, 3);
}

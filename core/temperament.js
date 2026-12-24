// 情绪脾气（temperament）：在情绪模板外面的一层慢参数。
//
// 不改 OCC / 五激素 / PAD / 情绪词 / 唤醒模板。
// 只做两件事：
//   ① 把进入 feel() 的事件强度乘一个小倍数（reactivity）
//   ② 把激素回落的半衰期乘一个小倍数（recovery）
//
// 参数长期存在（brain.temperament），只在 settle 时慢慢漂。
// 单次 feel 只积累证据，不改参数；漂移有上下限，也会向 0 回拉。
// 这不是“第二个性格”：不碰 persona.traits / bornTraits / 德行。

import { HORMONES, halfLifeHoursOf } from './hormone.js';

export const TEMPERAMENT_VERSION = 1;
export const TEMPERAMENT_INTERVAL = 7 * 86400000; // 7 天最多结算一次
export const TEMPERAMENT_BOUND = 0.2;             // 每个参数离中性最多 ±0.2
export const TEMPERAMENT_STEP = 0.005;            // 每次每个参数最多移动这么多
export const TEMPERAMENT_MIN_SAMPLES = 8;         // 至少 8 次 feel 才够漂一次
const EVIDENCE_MAX_AGE = 30 * 86400000;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
const dev = (v) => clamp(v, -TEMPERAMENT_BOUND, TEMPERAMENT_BOUND);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function defaultEvidence() {
  return { n: 0, neg: 0, pos: 0, lastAt: 0 };
}

/** 老鱼没有这个字段时补默认值；默认参数为 0，行为完全不变。 */
export function ensureTemperament(brain) {
  if (!brain || typeof brain !== 'object') return null;
  if (!brain.temperament || typeof brain.temperament !== 'object') {
    brain.temperament = {
      v: TEMPERAMENT_VERSION,
      reactivity: 0,
      recovery: 0,
      evidence: defaultEvidence(),
      samples: 0,
      lastDriftAt: 0,
      updatedAt: 0,
      lastWhy: [],
    };
    return brain.temperament;
  }
  const t = brain.temperament;
  t.v = TEMPERAMENT_VERSION;
  t.reactivity = dev(t.reactivity);
  t.recovery = dev(t.recovery);
  if (!t.evidence || typeof t.evidence !== 'object') t.evidence = defaultEvidence();
  const e = t.evidence;
  e.n = Math.max(0, Math.floor(num(e.n)));
  e.neg = Math.max(0, num(e.neg));
  e.pos = Math.max(0, num(e.pos));
  e.lastAt = Math.max(0, num(e.lastAt));
  t.samples = Math.max(0, Math.floor(num(t.samples)));
  t.lastDriftAt = Math.max(0, num(t.lastDriftAt));
  t.updatedAt = Math.max(0, num(t.updatedAt));
  if (!Array.isArray(t.lastWhy)) t.lastWhy = [];
  return t;
}

/** 给 feelInner 用的只读快照。 */
export function temperamentParams(brain) {
  const t = ensureTemperament(brain);
  return { reactivity: t?.reactivity ?? 0, recovery: t?.recovery ?? 0 };
}

/** 改进入 OCC 的强度，不碰 valence / 词表 / 模板。 */
export function temperIntensity(brain, intensity) {
  const { reactivity } = temperamentParams(brain);
  const base = num(intensity);
  return clamp(base * (1 + reactivity), 0, 1);
}

/**
 * 先把半衰期乘上 recovery，再把结果交给现有 decayHormones。
 * 保留每鱼配置（configured）和全局 hormone 覆盖（halfLifeHoursOf）的优先级。
 */
export function temperamentHalfLife(brain, configured = null) {
  const { recovery } = temperamentParams(brain);
  const out = {};
  for (const k of Object.keys(HORMONES)) {
    const perFish = Number(configured?.[k]);
    const base = Number.isFinite(perFish) && perFish > 0 ? perFish : halfLifeHoursOf(k);
    out[k] = base * (1 + recovery);
  }
  return out;
}

/** 一次 feel 只记原始事件证据；不改参数。 */
export function recordTemperament(brain, event = {}) {
  const t = ensureTemperament(brain);
  if (!t) return;
  const e = t.evidence;
  const val = clamp(num(event?.valence), -1, 1);
  const intensity = clamp(Number.isFinite(Number(event?.intensity)) ? Number(event.intensity) : 0.5, 0, 1);
  e.n += 1;
  e.neg += Math.max(0, -val) * intensity;
  e.pos += Math.max(0, val) * intensity;
  e.lastAt = Date.now();
  t.samples += 1;
  t.updatedAt = Date.now();
}

function moveToward(cur, target, step = TEMPERAMENT_STEP) {
  const d = clamp(target - cur, -step, step);
  return Number((cur + d).toFixed(4));
}

function resetEvidence(t) {
  t.evidence = defaultEvidence();
}

/**
 * 慢漂移。只在 settleBrain 里调用；同一时刻不会因 feel 而改参数。
 *
 * 证据偏向负 -> reactivity ↑（更容易被点着）、recovery ↓（回温慢）
 * 证据偏向正 -> reactivity ↓（更稳）、recovery ↑（回温快）
 * 没有证据时向 0 轻拉，最多 ±0.2；不会改 traits /德行。
 */
export function driftTemperament(brain, now = Date.now()) {
  const t = ensureTemperament(brain);
  if (!t) return { applied: {}, why: [] };
  if (!t.lastDriftAt) {
    t.lastDriftAt = now;
    return { applied: {}, why: [], reason: '首次结算：开始计时' };
  }
  const elapsed = now - t.lastDriftAt;
  if (elapsed < TEMPERAMENT_INTERVAL) {
    return { applied: {}, why: [], reason: '还没到 7 天' };
  }

  const e = t.evidence;
  if (e.n > 0 && e.lastAt && now - e.lastAt > EVIDENCE_MAX_AGE) {
    resetEvidence(t);
  }
  const n = e.n;
  const applied = {};
  const why = [];

  if (n >= TEMPERAMENT_MIN_SAMPLES) {
    const avgNeg = e.neg / n;
    const avgPos = e.pos / n;
    const bias = clamp(avgNeg - avgPos, -1, 1);
    const targetReactivity = dev(bias * 0.5);
    const targetRecovery = dev(-bias * 0.5);
    const nextReactivity = moveToward(t.reactivity, targetReactivity);
    const nextRecovery = moveToward(t.recovery, targetRecovery);
    if (nextReactivity !== t.reactivity) applied.reactivity = Number((nextReactivity - t.reactivity).toFixed(4));
    if (nextRecovery !== t.recovery) applied.recovery = Number((nextRecovery - t.recovery).toFixed(4));
    t.reactivity = nextReactivity;
    t.recovery = nextRecovery;
    why.push(`最近 ${n} 次 feel：负向均量 ${avgNeg.toFixed(3)} / 正向均量 ${avgPos.toFixed(3)}`);
    if (bias > 0.02) why.push('偏向负向 → 更容易点着、回温慢一点');
    else if (bias < -0.02) why.push('偏向正向 → 更稳、回温快一点');
    else why.push('正负抵消，脾气不变');
    resetEvidence(t);
  } else if (n > 0) {
    // 证据不够：保留继续累计，不漂移、也不重置计时。
    t.lastWhy = [`证据还不够（${n}/${TEMPERAMENT_MIN_SAMPLES}），暂不漂移`];
    return { applied: {}, why: t.lastWhy, reason: '证据不够' };
  } else {
    // 没有任何情绪证据：向中性轻轻回拉，避免一段时间后永远卡在高位。
    const nextReactivity = moveToward(t.reactivity, 0, 0.002);
    const nextRecovery = moveToward(t.recovery, 0, 0.002);
    if (nextReactivity !== t.reactivity) applied.reactivity = Number((nextReactivity - t.reactivity).toFixed(4));
    if (nextRecovery !== t.recovery) applied.recovery = Number((nextRecovery - t.recovery).toFixed(4));
    t.reactivity = nextReactivity;
    t.recovery = nextRecovery;
    why.push('这一周期没有新的情绪证据 → 向中性回拉一点');
  }

  t.lastDriftAt = now;
  t.updatedAt = now;
  t.lastWhy = why;
  return { applied, why, reactivity: t.reactivity, recovery: t.recovery };
}

/** 只读诊断：给 feiyu_emotion action=temperament 用。 */
export function temperamentState(brain, { now = Date.now() } = {}) {
  const t = ensureTemperament(brain);
  const pct = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;
  const e = t.evidence;
  const neutral = Math.abs(t.reactivity) < 0.005 && Math.abs(t.recovery) < 0.005;
  const parts = [];
  if (t.reactivity > 0.005) parts.push(`更容易被点着（${pct(t.reactivity)}）`);
  else if (t.reactivity < -0.005) parts.push(`更稳（${pct(t.reactivity)}）`);
  if (t.recovery > 0.005) parts.push(`回温更快（${pct(t.recovery)}）`);
  else if (t.recovery < -0.005) parts.push(`回温更慢（${pct(t.recovery)}）`);
  const text = neutral
    ? '情绪脾气：中性（还没被长期经历推动）'
    : `情绪脾气：${parts.join('，')}`;
  return {
    ok: true,
    text,
    reactivity: t.reactivity,
    recovery: t.recovery,
    samples: t.samples,
    pendingSamples: e.n,
    nextDriftAt: t.lastDriftAt ? t.lastDriftAt + TEMPERAMENT_INTERVAL : now + TEMPERAMENT_INTERVAL,
    lastDriftAt: t.lastDriftAt,
    lastWhy: t.lastWhy,
  };
}

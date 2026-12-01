// 时钟：不靠 tick 的衰减。
//
// 之前是「每次 settle 到点了就乘 0.9975 的 n 次方」——本质还是计时器，
// 而且取决于"结算得勤不勤"：一天结一次和三天结一次，结果会不一样。
//
// 改成解析式：**什么时候问，就用真实经过的时间算出来**。
//   factor = e^(-Δt/τ)
// 不需要定时任务，也不需要"上次结算到几点"。

const DAY_MS = 86400000;

/**
 * 日衰减率 → 半衰期（天）。
 * 0.9975/天 ≈ 277 天半衰期。
 */
export function dailyRateToHalfLife(rate) {
  const r = Number(rate);
  if (!(r > 0 && r < 1)) return Infinity;
  return Math.log(2) / -Math.log(r);
}

/**
 * 经过 dtMs 之后还剩多少。
 *
 * @param {number} dtMs        经过了多久（毫秒）
 * @param {number} halfLifeDays 半衰期（天）
 */
export function decayFactor(dtMs, halfLifeDays) {
  const dt = Number(dtMs);
  const half = Number(halfLifeDays);
  if (!(dt > 0)) return 1;
  if (!(half > 0) || !Number.isFinite(half)) return 1;
  return Math.exp((-dt / DAY_MS) * (Math.LN2 / half));
}

/**
 * 多久之后会掉到 floor（用于"这条还能躺多久"）。
 */
export function timeToFloor(from, floor, halfLifeDays) {
  const f = Number(from);
  const t = Number(floor);
  if (!(f > 0) || !(t > 0) || t >= f) return 0;
  return (-Math.log(t / f) / Math.LN2) * halfLifeDays * DAY_MS;
}

/** 情绪余温：按真实经过时间回落，不再用固定 0.35 */
export const MOOD_HALF_LIFE_HOURS = 3;

export function moodResidue(elapsedMs, { floor = 0.05 } = {}) {
  const halfDays = MOOD_HALF_LIFE_HOURS / 24;
  return Math.max(floor, decayFactor(elapsedMs, halfDays));
}

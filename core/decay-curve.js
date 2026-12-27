/**
 * 遗忘曲线（借自洄游 3.2.0 的「记忆核 2.0」，纯数学、零副作用）
 *
 * 为什么要有它：我们现在的老化是「21 天一到整条压扁」，是悬崖；
 * 曲线是平滑衰减，同一件事不会某天突然全忘，还能给每条记忆一个 0~1 的强度。
 *
 * 公式：
 *   R(t) = 1 − 0.4016·arctan(t/11.6928) − 0.10195·arctan(t/2951.27)
 *   t = 分钟；R(0)=1；t→∞ 趋近 0.209（低于 0.22，所以最终必然掉进墓地）
 *
 * 状态：{ r, anchor } —— r 是上次强化后的记忆率，anchor 是那次强化的时间。
 * 当前记忆率 = r − (1 − 曲线(经过分钟))，下限 0。
 *
 * 这个文件只算，不读不写；接进 settle 之前先跑测试。
 */

export const CURVE = { a1: 0.4016, k1: 11.6928, a2: 0.10195, k2: 2951.27 };

const clamp01 = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
};

/** 基底记忆率。t 单位分钟，从入库/上次强化算起。 */
export function baseRetention(minutes) {
  const t = Math.max(0, Number(minutes) || 0);
  return 1 - CURVE.a1 * Math.atan(t / CURVE.k1) - CURVE.a2 * Math.atan(t / CURVE.k2);
}

/** 曲线的极限（≈0.2090） */
export const BASE_LIMIT = baseRetention(1e12);

/** 反解：从 1 掉到 target 需要多少分钟（曲线单调，二分）。 */
export function minutesForRetention(target) {
  const want = Math.max(BASE_LIMIT + 1e-9, Math.min(1, Number(target) || 0));
  if (want >= 1) return 0;
  let lo = 0;
  let hi = 1e7;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    if (baseRetention(mid) > want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 四档：0 本体 / 1 概要 / 2 关键词 / 3 墓地 */
export const TIER = { BODY: 0, SUMMARY: 1, KEYWORDS: 2, FORGOTTEN: 3 };
export const TIER_NAMES = ['本体', '概要', '关键词', '已遗忘'];
export const TIER_EDGES = { bodyToSummary: 0.5, summaryToKeywords: 0.3, keywordsToForgotten: 0.22 };

export function tierOf(r) {
  const v = clamp01(r);
  if (v < TIER_EDGES.keywordsToForgotten) return TIER.FORGOTTEN;
  if (v < TIER_EDGES.summaryToKeywords) return TIER.KEYWORDS;
  if (v < TIER_EDGES.bodyToSummary) return TIER.SUMMARY;
  return TIER.BODY;
}

/** 精力：x = 距开机分钟数；峰在 3.8h / 10.2h，0 点与 14 小时归零。 */
export function energy(minutesSinceBoot) {
  const x = Math.max(0, Number(minutesSinceBoot) || 0);
  const y = 1.3013 * (
    Math.exp(-((x - 230) ** 2) / 39200) +
    Math.exp(-((x - 610) ** 2) / 39200)
  ) - 0.3377;
  return clamp01(y);
}

/** 情绪系数 Q = b/5.7 + 1（1.0000 ~ 1.1754） */
export const qOf = (b) => clamp01(b) / 5.7 + 1;

/** 精力系数 K = 0.0005 + 0.0003b² + 0.03(1−d)(c−0.01)² */
export function kOf(b, c, d) {
  const bb = clamp01(b);
  const cc = Math.max(0, Number(c) || 0);
  const dd = clamp01(d);
  return 0.0005 + 0.0003 * bb * bb + 0.03 * (1 - dd) * (cc - 0.01) ** 2;
}

/**
 * 单次强化：叠在上一次强化后的 R 上。
 * a = 事件向量夹角余弦（这次和这条像不像）
 * b = 情绪向量夹角余弦
 * c = 情绪向量模长
 * d = 精力
 * dt = 距上次强化的分钟数
 */
export function reinforce(r, a, b, c, d, dt = 0) {
  const prev = clamp01(r);
  const aa = clamp01(a);
  const term = 0.8 * qOf(b) * (1 - prev) * aa * Math.exp(-kOf(b, c, d) * Math.max(0, Number(dt) || 0));
  return clamp01(prev + term);
}

/** 当前记忆率：r0 减去"从 anchor 到现在曲线掉了多少"。 */
export function retentionAt(state, now = Date.now()) {
  const st = state || {};
  const anchor = Number(st.anchor ?? st.at ?? now) || now;
  const r0 = clamp01(st.r ?? 1);
  const minutes = Math.max(0, (now - anchor) / 60000);
  const drop = 1 - baseRetention(minutes);
  return clamp01(r0 - drop);
}

/** 一次强化后的新状态（anchor 挪到现在）。 */
export function boostState(state, { a = 1, b = 0, c = 0, d = 0, now = Date.now() } = {}) {
  const r = retentionAt(state, now);
  const next = reinforce(r, a, b, c, d, 0);
  return { r: next, anchor: now };
}

/**
 * 给一条经历算现在该在哪一档、该怎么处理。
 * @param {{r?:number, anchor?:number, at?:number, lastRecall?:number}} state
 * @returns {{r:number, tier:number, tierName:string, action:'keep'|'summarize'|'keywords'|'forget'}}
 */
export function decayPlan(state, now = Date.now()) {
  const r = retentionAt(state, now);
  const tier = tierOf(r);
  const action = tier === TIER.BODY ? 'keep'
    : tier === TIER.SUMMARY ? 'summarize'
      : tier === TIER.KEYWORDS ? 'keywords' : 'forget';
  return { r, tier, tierName: TIER_NAMES[tier], action };
}

/**
 * 按"寿命锚点"拟合一条曲线：给定半衰期和"掉到墓地"的时间，反解 A/k。
 *
 * 单 arctan：R(t) = 1 − A·atan(t/k)，t 用分钟。
 * 约束：
 *   R(halfLife) = 0.5
 *   R(grave)    = 0.218（略低于 0.22 墓地线，带 14 天保鲜也能在 10 年落墓）
 * 解出 k（二分比值）和 A；极限 1 − A·π/2 会自然低于 0.22。
 *
 * 10 年档的默认锚点：halfLife = 730 天（2 年）、grave = 3650 天（10 年）。
 * 这样 0–2 年是本体、约 5.4 年降到关键词、10 年进墓地——不是 90 天一刀切。
 */
export function fitCurve({ halfLifeDays = 730, graveDays = 3650 } = {}) {
  const half = Math.max(1, Number(halfLifeDays) || 730) * 1440;
  const grave = Math.max(half + 1, (Number(graveDays) || 3650) * 1440);
  // 故意比 0.22 低 0.002：带 curveGraceDays 时 age-14 天，目标刚好等于 0.22 会卡在
  // “关键词”边界（3650 天仍不遗忘）。留一点余量，10 年到点真的进墓地。
  const graveTarget = TIER_EDGES.keywordsToForgotten - 0.002;
  const ratio = (1 - graveTarget) / (1 - TIER_EDGES.bodyToSummary);
  // atan(grave/k) / atan(half/k) = ratio；比值随 k 增大而增大，二分
  let lo = 1, hi = grave * 100;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    if (Math.atan(grave / mid) / Math.atan(half / mid) > ratio) hi = mid;
    else lo = mid;
  }
  const k = (lo + hi) / 2;
  const a = (1 - TIER_EDGES.bodyToSummary) / Math.atan(half / k);
  return { halfLifeDays: half / 1440, graveDays: grave / 1440, a, k, limit: 1 - a * Math.PI / 2 };
}

/** 拟合曲线在 ageMinutes 处的记忆率。 */
export function curveRetention(ageMinutes, curve) {
  const t = Math.max(0, Number(ageMinutes) || 0);
  const c = curve || fitCurve();
  return clamp01(1 - c.a * Math.atan(t / c.k));
}

/** 按年龄直接给档位。 */
export function tierAtAge(ageMinutes, curve) {
  return tierOf(curveRetention(ageMinutes, curve));
}

/**
 * 带"保鲜期"的记忆率：前 graceDays 天 R 恒为 1，之后才开始按曲线下降。
 * 默认 14 天——刚发生的事不会第二天就开始变模糊。
 */
export function retentionWithGrace(ageMinutes, curve, graceDays = 14) {
  const grace = Math.max(0, Number(graceDays) || 0) * 1440;
  const age = Math.max(0, Number(ageMinutes) || 0);
  if (age <= grace) return 1;
  return curveRetention(age - grace, curve);
}
export function selfTest() {
  const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;
  const rows = [];
  rows.push(['R(0)=1', near(baseRetention(0), 1)]);
  rows.push(['R(34.3)≈0.5', near(baseRetention(34.3), 0.5, 0.005)]);
  rows.push(['R(∞)≈0.209', near(BASE_LIMIT, 0.209, 0.001)]);
  rows.push(['反解 0.5 ≈ 34.3 分钟', near(minutesForRetention(0.5), 34.3, 0.5)]);
  rows.push(['精力 Y(0)≈0', near(energy(0), 0, 0.01)]);
  rows.push(['精力 Y(610)≈1', near(energy(610), 1, 0.02)]);
  rows.push(['tier 0.6 = 本体', tierOf(0.6) === TIER.BODY]);
  rows.push(['tier 0.4 = 概要', tierOf(0.4) === TIER.SUMMARY]);
  rows.push(['tier 0.25 = 关键词', tierOf(0.25) === TIER.KEYWORDS]);
  rows.push(['tier 0.2 = 遗忘', tierOf(0.2) === TIER.FORGOTTEN]);
  rows.push(['强化不超过 1', reinforce(0.99, 1, 1, 1.5, 0, 0) <= 1 + 1e-9]);
  const fresh = { r: 1, anchor: Date.now() };
  rows.push(['刚入库 retention=1', near(retentionAt(fresh, Date.now()), 1, 1e-6)]);
  const old = { r: 1, anchor: Date.now() - 34.3 * 60000 };
  rows.push(['34 分钟后掉到 ~0.5', near(retentionAt(old, Date.now()), 0.5, 0.02)]);
  const boosted = boostState(old, { a: 1, b: 0.5, c: 0.8, d: 0.66, now: Date.now() });
  rows.push(['强化后变高', boosted.r > retentionAt(old, Date.now())]);
  // 10 年档拟合：2 年半衰、10 年墓地、90 天还年轻
  const c = fitCurve({ halfLifeDays: 730, graveDays: 3650 });
  rows.push(['拟合：2 年 R≈0.5', near(curveRetention(730 * 1440, c), 0.5, 0.002)]);
  rows.push(['拟合：10 年 R≈0.22', near(curveRetention(3650 * 1440, c), 0.22, 0.003)]);
  rows.push(['拟合：90 天还年轻（>0.85）', curveRetention(90 * 1440, c) > 0.85]);
  rows.push(['拟合：极限低于墓地', c.limit < 0.22]);
  rows.push(['拟合：2 年仍是本体', tierAtAge(730 * 1440, c) === TIER.BODY]);
  rows.push(['拟合：约 7 年降到关键词', tierAtAge(2555 * 1440, c) === TIER.KEYWORDS]);
  rows.push(['拟合：10 年（带 14 天保鲜）进墓地', tierOf(retentionWithGrace(3650 * 1440, c, 14)) === TIER.FORGOTTEN]);
  rows.push(['前 14 天 R=1（保鲜期）', retentionWithGrace(13.9 * 1440, c, 14) === 1]);
  rows.push(['第 15 天开始衰减', retentionWithGrace(15 * 1440, c, 14) < 1]);
  rows.push(['第 15 天几乎没掉（>0.999）', retentionWithGrace(15 * 1440, c, 14) > 0.999]);
  // 6 个月档：14 天保鲜 + 166 天半衰 = 第 180 天 R=0.5
  const c6 = fitCurve({ halfLifeDays: 166, graveDays: 3650 });
  rows.push(['半年档：180 天 R≈0.5', near(retentionWithGrace(180 * 1440, c6, 14), 0.5, 0.002)]);
  rows.push(['半年档：90 天还清楚（>0.65）', retentionWithGrace(90 * 1440, c6, 14) > 0.65]);
  rows.push(['半年档：约 10 年进墓地', tierOf(retentionWithGrace(3650 * 1440, c6, 14)) === TIER.FORGOTTEN]);
  return rows;
}

const isMain = typeof process !== 'undefined' && process.argv && /decay-curve\.js$/.test(process.argv[1] || '');
if (isMain && process.argv.includes('--test')) {
  const rows = selfTest();
  let fail = 0;
  for (const [name, ok] of rows) {
    if (!ok) fail += 1;
    console.log((ok ? '  ✓ ' : '  ✗ ') + name);
  }
  console.log(fail === 0 ? `\n全部通过（${rows.length} 项）` : `\n失败 ${fail} 项`);
  process.exit(fail === 0 ? 0 : 1);
}

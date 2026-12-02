// 人格漂移（五源）：长期情绪 / 重复经历 / 重要记忆 / 长期状态 / 好感恶感
//
// 节奏：每 3 天结算一次，一次总和 ≤0.01，离出生值 ≤±0.30
//
// 三条原则：
//   ① 单次不改人格 —— 被骂一次就变敏感，那不是性格，是没脾气
//   ② 只认"长期"：情绪看 30 天均值，经历看重复次数，记忆看重要度，状态看长期均值
//   ③ 全部走橡皮筋：往 bornTraits 拉、离出厂值不超过 ±0.30
//
// 内容偏好（爱刷什么）不在这里 —— 那是 taste / affinity 的事。

/** 每 3 天最多结算一次漂移（每次更少，慢慢来） */
export const DRIFT_INTERVAL = 3 * 86400000;
/** 一次结算最多动多少（总和） */
export const DRIFT_MAX_PER_RUN = 0.01;
/** 离出厂值最多多远 */
export const DRIFT_BAND = 0.3;

const NEG = /(骂|烦|滚|讨厌|傻|蠢|闭嘴|没用|不行|滚开|凶|吵)/;
const CARE = /(吃饭|回家|抱|想你|谢谢|辛苦|注意|别累|照顾好|担心|等你)/;
const LEARN = /(为什么|怎么|学|教|原理|区别|意思|怎么办)/;

const countBy = (episodes, re) => {
  let n = 0;
  for (const e of episodes) {
    const t = String(e?.what ?? e?.text ?? '');
    if (re.test(t)) n += Math.max(1, Number(e?.repeat ?? 1));
  }
  return n;
};

/**
 * 算这一次该往哪边漂（不落盘，纯计算，方便测）。
 *
 * @returns {{ delta: object, why: string[] }}
 */
export function computeDrift(brain) {
  const delta = {};
  const why = [];
  const add = (k, v, reason) => {
    if (!Number.isFinite(v) || !v) return;
    delta[k] = (delta[k] ?? 0) + v;
    if (reason) why.push(`${k}${v > 0 ? '+' : ''}${v.toFixed(4)}（${reason}）`);
  };

  const traits = brain?.persona?.traits ?? {};
  const born = brain?.persona?.bornTraits ?? (brain.persona.bornTraits = {});
  // 锚点必须是"漂之前的值"：先把所有现有维度补进 born，再算 delta
  for (const k of Object.keys(traits)) {
    if (born[k] === undefined) born[k] = Number(traits[k]);
  }
  const base = (k) => Number(born[k] ?? traits[k] ?? 0.5);

  /* ── ① 长期情绪：30 天均值 ── */
  const avg = brain?.affect?.avg;
  const samples = Number(avg?.samples ?? 0);
  if (samples >= 12) {
    const p = Number(avg.p ?? 0);
    const a = Number(avg.a ?? 0);
    if (p < -0.15) {
      add('敏感', 0.002 * Math.min(3, Math.abs(p) * 3), `长期情绪偏负 P=${p.toFixed(2)}`);
      add('活泼', -0.0015 * Math.min(3, Math.abs(p) * 3), '长期情绪偏负');
      add('嘴硬', 0.001 * Math.min(3, Math.abs(p) * 3), '长期偏负 → 防御变强');
    } else if (p > 0.15) {
      add('心软', 0.0015 * Math.min(3, p * 3), `长期情绪偏正 P=${p.toFixed(2)}`);
      add('社交', 0.0012 * Math.min(3, p * 3), '长期偏正 → 更愿意靠近人');
    }
    if (a > 0.35) add('好动', 0.0012 * Math.min(3, a * 2), '长期高唤醒');
    else if (a < -0.15) add('懒', 0.0012 * Math.min(3, Math.abs(a) * 2), '长期低唤醒');
  }

  /* ── ② 重复经历：同类事件反复发生 ── */
  const eps = Array.isArray(brain?.memory?.episodes) ? brain.memory.episodes : [];
  const cards = Array.isArray(brain?.memory?.cards) ? brain.memory.cards : [];
  const all = [...eps, ...cards];
  const neg = countBy(all, NEG);
  const care = countBy(all, CARE);
  const learn = countBy(all, LEARN);

  if (neg >= 3) {
    add('敏感', Math.min(0.006, 0.0012 * Math.min(5, neg / 3)), `被凶过 ${neg} 次`);
    add('嘴硬', Math.min(0.004, 0.001 * Math.min(4, neg / 3)), '被凶多了 → 更硬');
  }
  if (care >= 3) {
    add('心软', Math.min(0.006, 0.0012 * Math.min(5, care / 3)), `被照顾过 ${care} 次`);
    add('社交', Math.min(0.003, 0.0008 * Math.min(4, care / 3)), '被人惦记过');
  }
  // 出去玩的经历：让人更好动；长期宅着：更安静
  const out = countBy(all, /(出去玩|出去|聚会|逛街|旅游|见面|爬山|跑步|打球|露营)/);
  const stay = countBy(all, /(宅|不出门|在家躺着|刷了一天|没出门)/);
  if (out >= 3) add('好动', Math.min(0.004, 0.001 * Math.min(4, out / 3)), `出去玩过 ${out} 次`);
  if (stay >= 3) add('安静', Math.min(0.004, 0.001 * Math.min(4, stay / 3)), `宅了 ${stay} 次`);

  if (learn >= 3) {
    add('理性', Math.min(0.005, 0.001 * Math.min(5, learn / 3)), `问过 ${learn} 次为什么`);
    add('好奇', Math.min(0.005, 0.001 * Math.min(5, learn / 3)), '一直在问为什么');
  }

  /* ── ③ 重要记忆：反复提到、被标重要的东西 ── */
  // 只算「好的」重要记忆：被凶的事也重要，但不该让她更心软
  const important = all.filter((e) => (e?.important || e?.meaningful)
    && !NEG.test(String(e?.what ?? e?.text ?? ''))).length;
  if (important >= 2) {
    add('心软', Math.min(0.004, 0.0008 * Math.min(5, important / 2)), `重要记忆 ${important} 条`);
    add('社交', Math.min(0.003, 0.0006 * Math.min(5, important / 2)), '记忆里人多');
  }

  /* ── ③b 记着的账（好感/恶感）── */
  const grudges = Object.values(brain?.meta?.grudges ?? {});
  const heavy = grudges.filter((g) => Number(g.level ?? 0) >= 0.4 && !g.forgiven).length;
  const light = grudges.filter((g) => Number(g.level ?? 0) > 0 && Number(g.level ?? 0) < 0.25).length;
  const friends = Object.values(brain?.meta?.targets ?? {}).filter((t) => Number(t?.p ?? 0.5) > 0.62).length;
  if (heavy >= 1) {
    add('敏感', Math.min(0.003, 0.0012 * heavy), `记着 ${heavy} 个人的账`);
    add('嘴硬', Math.min(0.002, 0.0008 * heavy), '账没消，人会更硬');
  }
  if (friends >= 2 && light === 0) {
    add('心软', Math.min(0.003, 0.0008 * friends), `有 ${friends} 个处得来的人`);
    add('社交', Math.min(0.002, 0.0006 * friends), '关系都在好的那边');
  }

  /* ── ④ 长期状态：长期闲 / 长期忙 ── */
  const boredom = Number(brain?.drive?.boredom ?? 0);
  const quietDays = Number(brain?.drive?.idleDays ?? 0);
  if (boredom > 0.6) {
    add('好动', Math.min(0.005, 0.001 * boredom * 4), `长期闲得发慌 boredom=${boredom.toFixed(2)}`);
    add('安静', -0.002, '闲久了坐不住');
  }
  if (quietDays >= 30) {
    add('活泼', -0.002, `已经 ${quietDays} 天没人说话`);
    add('社交', -0.0015, '长期没人来往');
  }

  /* ── 夹到上下限：一次总和 ≤0.01，且离出厂值 ≤0.30 ── */
  const keys = Object.keys(delta);
  let total = keys.reduce((s, k) => s + Math.abs(delta[k]), 0);
  if (total > DRIFT_MAX_PER_RUN) {
    const scale = DRIFT_MAX_PER_RUN / total;
    for (const k of keys) delta[k] *= scale;
    total = DRIFT_MAX_PER_RUN;
  }
  for (const k of keys) {
    const cur = Number(traits[k] ?? base(k));
    const b = base(k);
    const next = Math.max(b - DRIFT_BAND, Math.min(b + DRIFT_BAND, cur + delta[k]));
    delta[k] = Number((next - cur).toFixed(4));
    if (!delta[k]) delete delta[k];
  }

  return { delta, why };
}

/** 把漂移落到 traits 上（不破 0~1，且不越 born±band） */
export function applyDrift(brain, drift = {}) {
  const traits = brain?.persona?.traits;
  if (!traits) return {};
  const born = brain?.persona?.bornTraits ?? {};
  // 漂移里长出来的维度（好动/懒/理性/好奇/安静）出厂值里本来没有：
  // 第一次漂到它时，把"现在"记成出厂值 —— 否则橡皮筋把它钉死在现在，只会单向漂
  brain.persona.bornTraits = born;
  for (const k of Object.keys(drift)) {
    if (born[k] === undefined && traits[k] !== undefined) born[k] = Number(traits[k]);
  }
  const applied = {};
  for (const [k, d] of Object.entries(drift)) {
    const cur = Number(traits[k] ?? 0.5);
    const b = Number(born[k] ?? cur);
    let v = cur + Number(d || 0);
    v = Math.max(b - DRIFT_BAND, Math.min(b + DRIFT_BAND, v));
    v = Math.max(0, Math.min(1, v));
    if (Math.abs(v - cur) < 1e-6) continue;
    traits[k] = Number(v.toFixed(4));
    applied[k] = Number((v - cur).toFixed(4));
  }
  return applied;
}


/**
 * 长期情绪 → 状态偏置。
 *
 * 情绪先影响"此刻"，久了会变成"整个人的底色"：
 * 长期偏负的人，PAD 起点就低一点；长期偏正的人，起点就高一点。
 *
 * 这不是人格（人格是 traits），是状态的基线。
 */
export function biasOf(brain) {
  const avg = brain?.affect?.avg;
  const n = Number(avg?.samples ?? 0);
  if (n < 12) return { p: 0, a: 0 };
  // 最多偏 ±0.15：底色不该盖过当下
  const clamp = (x) => Math.max(-0.15, Math.min(0.15, Number(x) || 0));
  return { p: clamp(Number(avg.p ?? 0) * 0.5), a: clamp(Number(avg.a ?? 0) * 0.5) };
}

// 德行：她是"什么人"，不只是"怎么反应"
//
// 人格（persona.traits）管 脾气：敏不敏感、嘴不嘴硬。
// 德行（virtue）管 **底线**：答应的事还不还、自己人被说了怎么办、
// 下不来台时低头还是硬扛、受了恩记不记。
//
// 三条原则跟 drift 一致：
//   ① 单次不改德 —— 一次失约不会变成滑头，只进账本
//   ② 只认长期：7 天一次，一次总位移 ≤0.02，出生值 ±0.25 封顶
//   ③ 德行有"缺陷"才像人：不要求六项都高，低的那些会作为性格缺口说出来
//
// 德行不是摆设：biasOf 给宿主/工具提供诚实偏置；3.4.1 起接入 desire/expression；
// guiltOf 已接进 feel（失信/越界后 PAD 偏负）。

export const VIRTUE_VERSION = 1;
export const VIRTUE_INTERVAL = 7 * 86400000;   // 7 天最多结算一次
export const VIRTUE_MAX_PER_RUN = 0.02;        // 一次总位移
export const VIRTUE_BAND = 0.25;               // 离出生值最远
export const LEDGER_MAX = 80;

/** 六轴。born 是"出厂"，之后只在这附近 ±0.25 内漂。 */
export const AXES = {
  诚信: { born: 0.60, high: '一诺千金', mid: '守信', low: '滑头' },
  护短: { born: 0.62, high: '护短', mid: '向里', low: '讲理' },
  体面: { born: 0.58, high: '要面子', mid: '有分寸', low: '随和' },
  记恩: { born: 0.55, high: '记恩', mid: '有来有往', low: '觉得应该' },
  克制: { born: 0.50, high: '沉得住气', mid: '稳', low: '直来直去' },
  底线: { born: 0.68, high: '有底线', mid: '有准绳', low: '灵活' },
};

/**
 * 行为账本：一件事对她"是什么人"的影响。
 * 权重都很小 —— 一两次看不出来，十来次才会在轴上动。
 */
export const DEEDS = {
  守信: { 诚信: +0.004, 体面: +0.001, 记恩: +0.001 },
  失信: { 诚信: -0.006, 体面: -0.002, 记恩: -0.001 },
  护短: { 护短: +0.004, 体面: +0.001 },
  记恩: { 记恩: +0.005 },
  认错: { 诚信: +0.004, 克制: +0.003, 体面: -0.002 },
  越界: { 底线: -0.004, 克制: -0.002 },
  冷落: { 记恩: -0.002, 护短: -0.001 },
};

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** 建/补状态。老 brain 没有 de 字段也能直接跑。 */
export function ensureVirtue(brain, now = Date.now()) {
  if (!brain || typeof brain !== 'object') return null;
  if (!brain.de || typeof brain.de !== 'object') brain.de = {};
  const de = brain.de;
  de.v = VIRTUE_VERSION;
  de.axes = de.axes && typeof de.axes === 'object' ? de.axes : {};
  de.born = de.born && typeof de.born === 'object' ? de.born : {};
  for (const [k, cfg] of Object.entries(AXES)) {
    if (typeof de.axes[k] !== 'number') de.axes[k] = cfg.born;
    if (typeof de.born[k] !== 'number') de.born[k] = cfg.born;
    de.axes[k] = clamp01(de.axes[k]);
  }
  de.ledger = Array.isArray(de.ledger) ? de.ledger : [];
  de.stats = de.stats && typeof de.stats === 'object' ? de.stats : { deeds: 0 };
  if (typeof de.stats.deeds !== 'number') de.stats.deeds = de.ledger.length;
  if (typeof de.lastDriftAt !== 'number') de.lastDriftAt = Number(brain.born) || now;
  return de;
}

export function virtueOf(brain) {
  return ensureVirtue(brain);
}

/**
 * 记一笔德行账。
 * @param {{kind:string, who?:string, what?:string, weight?:number, at?:number, source?:string}} deed
 * weight 0.2~2：工具显式记的重一些，自动识别的轻一些。
 */
export function recordDeed(brain, deed = {}, now = Date.now()) {
  const de = ensureVirtue(brain, now);
  if (!de) return null;
  const kind = String(deed.kind ?? '');
  if (!DEEDS[kind]) return null;
  const weight = Math.max(0.2, Math.min(2, Number(deed.weight ?? 1)));
  const rec = {
    at: Number(deed.at) || now,
    kind,
    who: String(deed.who ?? '').slice(0, 24),
    what: String(deed.what ?? '').slice(0, 60),
    weight,
    source: String(deed.source ?? 'manual').slice(0, 12),
    delta: Object.fromEntries(Object.entries(DEEDS[kind]).map(([k, v]) => [k, Number((v * weight).toFixed(5))])),
  };
  de.ledger.push(rec);
  if (de.ledger.length > LEDGER_MAX) de.ledger = de.ledger.slice(-LEDGER_MAX);
  de.stats.deeds = Number(de.stats.deeds ?? 0) + 1;
  de.stats.lastDeedAt = rec.at;
  return rec;
}

/** 7 天内某一类账记了几笔（按 weight 累加） */
function sumDeeds(de, kind, since) {
  let s = 0;
  for (const d of de.ledger) {
    if (d.kind === kind && Number(d.at) >= since) s += Number(d.weight ?? 1);
  }
  return s;
}

/**
 * 算这次该往哪边漂（不落盘，纯计算）。
 * 依据：账本（最近 7 天）+ 长期状态（记着的账、长期情绪）。
 * @returns {{delta:Object, why:string[]}}
 */
export function computeVirtueDrift(brain, now = Date.now()) {
  const de = ensureVirtue(brain, now);
  if (!de) return { delta: {}, why: [] };
  // 用上次结算时间兜底：宿主晚一天结算时，那一周的账不能被 now-7d 的滑窗直接丢掉。
  const lastDrift = Number(de.lastDriftAt ?? (now - VIRTUE_INTERVAL));
  const since = Math.min(Number.isFinite(lastDrift) ? lastDrift : now - VIRTUE_INTERVAL, now - VIRTUE_INTERVAL);
  const delta = {};
  const why = [];
  const add = (k, v, reason) => {
    if (!Number.isFinite(v) || !v) return;
    delta[k] = (delta[k] ?? 0) + v;
    if (reason) why.push(`${k}${v > 0 ? '+' : ''}${Number(v.toFixed(4))}（${reason}）`);
  };

  /* ① 账本：这 7 天做过什么 */
  const kept = sumDeeds(de, '守信', since);
  const broken = sumDeeds(de, '失信', since);
  const defended = sumDeeds(de, '护短', since);
  const repaid = sumDeeds(de, '记恩', since);
  const admitted = sumDeeds(de, '认错', since);
  const overstep = sumDeeds(de, '越界', since);
  const cold = sumDeeds(de, '冷落', since);

  if (kept >= 1) add('诚信', Math.min(0.006, 0.002 * kept), `这周做到 ${kept.toFixed(1)} 次承诺`);
  if (broken >= 1) add('诚信', -Math.min(0.010, 0.004 * broken), `这周失约 ${broken.toFixed(1)} 次`);
  if (defended >= 1) add('护短', Math.min(0.006, 0.0025 * defended), `护着自己人 ${defended.toFixed(1)} 次`);
  if (repaid >= 1) add('记恩', Math.min(0.007, 0.003 * repaid), `还了 ${repaid.toFixed(1)} 次人情`);
  if (admitted >= 1) add('诚信', Math.min(0.004, 0.0015 * admitted), `认错 ${admitted.toFixed(1)} 次`);
  if (overstep >= 1) add('底线', -Math.min(0.006, 0.0025 * overstep), `越界 ${overstep.toFixed(1)} 次`);
  if (cold >= 1) add('记恩', -Math.min(0.004, 0.0015 * cold), `冷落过别人 ${cold.toFixed(1)} 次`);

  /* ② 长期：记着的账、长期情绪 —— 被亏欠久的人会更硬，被善待久的人更软 */
  try {
    const grudges = Object.values(brain?.meta?.grudges ?? {});
    const heavy = grudges.filter((g) => Number(g.level ?? 0) >= 0.4 && !g.forgiven).length;
    if (heavy >= 1) {
      add('体面', Math.min(0.002, 0.0008 * heavy), `记着 ${heavy} 个人的账`);
      add('克制', -Math.min(0.0015, 0.0006 * heavy), '账没消，容易上头');
    }
  } catch { /* 忽略 */ }
  try {
    const avg = brain?.affect?.avg;
    if (Number(avg?.samples ?? 0) >= 12 && Number(avg.p ?? 0) > 0.15) {
      add('记恩', Math.min(0.002, 0.0008 * Number(avg.p) * 3), '长期情绪偏正，记别人的好');
    }
  } catch { /* 忽略 */ }

  /* ③ 橡皮筋 + 单次上限 */
  const keys = Object.keys(delta);
  let total = keys.reduce((s, k) => s + Math.abs(delta[k]), 0);
  if (total > VIRTUE_MAX_PER_RUN) {
    const scale = VIRTUE_MAX_PER_RUN / total;
    for (const k of keys) delta[k] *= scale;
  }
  for (const k of keys) {
    const born = Number(de.born[k] ?? AXES[k]?.born ?? 0.5);
    const cur = Number(de.axes[k] ?? born);
    const next = Math.max(born - VIRTUE_BAND, Math.min(born + VIRTUE_BAND, cur + delta[k]));
    delta[k] = Number((next - cur).toFixed(4));
    if (!delta[k]) delete delta[k];
  }
  return { delta, why };
}

/** 落盘。返回实际动了多少。 */
export function applyVirtueDrift(brain, delta = {}, now = Date.now()) {
  const de = ensureVirtue(brain, now);
  if (!de) return {};
  const applied = {};
  for (const [k, d] of Object.entries(delta)) {
    if (!AXES[k]) continue;
    const born = Number(de.born[k] ?? AXES[k].born);
    const cur = Number(de.axes[k] ?? born);
    let v = cur + Number(d || 0);
    v = Math.max(born - VIRTUE_BAND, Math.min(born + VIRTUE_BAND, v));
    v = clamp01(v);
    if (Math.abs(v - cur) < 1e-6) continue;
    de.axes[k] = Number(v.toFixed(4));
    applied[k] = Number((v - cur).toFixed(4));
  }
  de.lastDriftAt = now;
  de.driftCount = Number(de.driftCount ?? 0) + 1;
  return applied;
}

/** 该不该结算 */
export function needVirtueDrift(brain, now = Date.now()) {
  const de = ensureVirtue(brain, now);
  if (!de) return false;
  return now - Number(de.lastDriftAt ?? 0) >= VIRTUE_INTERVAL;
}

/** 一句话概括她的德性：三个长处 + 一个缺口。够短，才塞得进唤醒。 */
export function virtueLine(brain) {
  const de = ensureVirtue(brain);
  if (!de) return '';
  const rows = Object.entries(AXES).map(([k, cfg]) => {
    const v = Number(de.axes[k] ?? cfg.born);
    const word = v >= 0.70 ? cfg.high : v >= 0.55 ? cfg.mid : cfg.low;
    return { k, v, word };
  });
  const good = rows.filter((r) => r.v >= 0.55).sort((a, b) => b.v - a.v).slice(0, 3);
  const flaw = rows.filter((r) => r.v < 0.55).sort((a, b) => a.v - b.v)[0];
  if (!good.length && !flaw) return '';
  const head = good.map((r) => r.word).join('、') || '还没长出德性';
  const tail = flaw ? `；缺口是${flaw.word}` : '';
  return head + tail;
}

/**
 * 德性对"此刻"的影响：给 desire/expression 用的偏置，不是硬规则。
 * 返回 -1~1 的四个倾向，外加一句说得出口的理由。
 */
export function biasOf(brain) {
  const de = ensureVirtue(brain);
  if (!de) return { honesty: 0, loyalty: 0, pride: 0, restraint: 0, note: '' };
  const a = de.axes;
  const b = (name) => (Number(a[name] ?? 0.5) - 0.5) * 2;   // -1~1
  const honesty = b('诚信');
  const loyalty = b('护短');
  const pride = b('体面');
  const restraint = b('克制');
  let note = '';
  if (pride > 0.35) note = '下不来台的时候，宁可不说话';
  else if (restraint < -0.3) note = '话比脑子快，先呛出去再说';
  else if (loyalty > 0.4) note = '自己人被说，会先顶回去';
  // 出厂值也要有可读的德行理由：之前只有极端阈值，默认人设 note 恒空，
  // decide() 的 reasons 里德行那一条永远被 Boolean 过滤掉，等于没接。
  else if (honesty > 0.15) note = '说过的事，会尽量做到';
  else if (honesty < -0.15) note = '答应过的事，可能会含糊过去';
  else if (loyalty > 0.15) note = '自己人被说，会先顶回去';
  else if (restraint > 0.2) note = '话到嘴边，会先停一下';
  else note = '心里有准绳，先看该不该';
  return { honesty, loyalty, pride, restraint, note };
}

/**
 * 做了亏心事的内疚：给 feel 用的 PAD 偏置。
 * 只在她自己失约/越界时触发，被骂不会内疚（那是委屈）。
 */
export function guiltOf(brain, { kind = '', who = '' } = {}, now = Date.now()) {
  const de = ensureVirtue(brain, now);
  if (!de) return 0;
  const recent = de.ledger.filter((d) => d.kind === kind && now - Number(d.at) < 3600000).length;
  if (!recent) return 0;
  const w = kind === '失信' ? 1 : kind === '越界' ? 0.7 : 0.4;
  return Number((w * Math.min(1, recent / 2) * (0.4 + 0.6 * Number(de.axes.诚信 ?? 0.6))).toFixed(2));
}

/** 从一句话/一个事件里认出一笔德行账。宁可少认，不要乱记。 */
export function detectDeed(text = '', { who = '', self = false } = {}) {
  const t = String(text ?? '');
  if (!t) return null;
  if (/(你答应过|说话不算数|你不是说好|又放我鸽子|你根本没做到|你是不是根本没做到|你是不是.*(没做到|失约|放鸽子))/.test(t)) {
    // 她自己说“你答应过”是在指责对方，不是她失约；不能把用户的账记到她头上。
    if (self) return null;
    return { kind: '失信', who, what: t.slice(0, 40), weight: 0.8, source: 'auto' };
  }
  if (self && /(对不起|我错了|是我不好|我食言了)/.test(t)) {
    return { kind: '认错', who, what: t.slice(0, 40), weight: 0.8, source: 'auto' };
  }
  return null;
}

/** 最近的德行账（给工具和面板看） */
export function recentDeeds(brain, limit = 10) {
  const de = ensureVirtue(brain);
  return (de?.ledger ?? []).slice(-limit).reverse();
}

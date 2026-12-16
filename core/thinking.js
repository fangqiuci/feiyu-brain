// 思维层：她怎么想，从真实交互里长出来。不调模型、不做语义猜测。
//
//   学习信号 = 草稿 vs 终稿的差（外部差分，不是自我报告）
//   情境维度 = 只收机器能判的（谁 / 熟不熟 / 被追问 / 改没改 / 长度 / 同话题 / 间隔）
//   迁移判官 = 主人抽检 + 弱信号；新模型不自判；没判据的标 unjudged，不进指标
//   持久化 = thinking.json + brain.json 镜像 + .bak，带 v1 与 cardHash

const DAY = 86400000;

/** 稳定、ASCII、无 % 的短 id：观点 id 不能再塞 URL 编码的中文。 */
function stableHash(s) {
  let h = 2166136261;
  const text = String(s ?? '');
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export const THINK_VERSION = 1;

/* ── 初始化 ───────────────────────────────────────────── */
export function initThinking(brain) {
  brain.thinking = brain.thinking ?? {};
  const t = brain.thinking;
  t.v = t.v ?? THINK_VERSION;
  if (!Array.isArray(t.experiences)) t.experiences = [];
  if (!Array.isArray(t.principles)) t.principles = [];
  if (!Array.isArray(t.opinions)) t.opinions = [];
  if (!t.profile || typeof t.profile !== 'object') t.profile = { model: '', seenAt: 0, stale: false, history: [] };
  if (!Array.isArray(t.profile.history)) t.profile.history = [];
  if (!t.metrics || typeof t.metrics !== 'object') t.metrics = {};
  const m = t.metrics;
  for (const k of ['turns', 'recorded', 'noDraft', 'identical', 'noSignal', 'edits', 'reuse', 'followUps', 'created', 'retired', 'judged', 'unjudged', 'promoted', 'adherenceTurns', 'adherenceWins', 'adherenceLosses', 'adherenceEmpty', 'adherenceStale']) {
    m[k] = Number(m[k] ?? 0);
  }
  if (!t.coldStart || typeof t.coldStart !== 'object') t.coldStart = { cardHash: '', dilemmas: [], answers: [], at: 0 };
  t.coldStart.at = Number(t.coldStart.at ?? 0);
  return t;
}

/* ── 文本工具 ─────────────────────────────────────────── */
const STOP = new Set(['就是', '这个', '那个', '什么', '怎么', '然后', '可以', '不是', '没有', '一个', '一下', '我们', '他们', '你们', '自己', '现在', '今天', '还是']);

function bigrams(s) {
  const t = String(s ?? '').replace(/\s+/g, '');
  const out = new Set();
  for (let i = 0; i < t.length - 1; i += 1) {
    const g = t.slice(i, i + 2);
    if (!STOP.has(g)) out.add(g);
  }
  return out;
}

export function sim(a, b) {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter += 1;
  return inter / (A.size + B.size - inter);
}

/**
 * 把 scope 里的 bigram 还原成尽量完整的短语。
 * scope 仍然用 bigram 做检索；但展示/规则不能直接把「程太」当情境词。
 * 例：["流程","程太","太绕"] → "流程太绕"
 */
export function scopePhrase(keys = []) {
  const list = [...new Set((Array.isArray(keys) ? keys : [])
    .map((k) => String(k ?? '').trim())
    .filter(Boolean))];
  if (!list.length) return '';
  let best = '';
  for (const seed of list) {
    let cur = seed;
    const used = new Set([seed]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const k of list) {
        if (used.has(k)) continue;
        if (cur.endsWith(k[0])) {
          cur += k.slice(1);
          used.add(k);
          grew = true;
        } else if (k.endsWith(cur[0])) {
          cur = k.slice(0, -1) + cur;
          used.add(k);
          grew = true;
        }
      }
    }
    if (cur.length > best.length) best = cur;
  }
  return best || list.sort((a, b) => b.length - a.length || a.localeCompare(b))[0];
}

/** 旧观点里存的是「在『程太』…」这种半词规则；展示时修正，不改检索用的 scope。 */
export function cleanScopeRule(rule, keys = []) {
  const phrase = scopePhrase(keys);
  if (!phrase) return rule;
  return String(rule ?? '').replace(/^在「[^」]*」/, `在「${phrase}」`);
}

function sceneOf(text) {
  const s = String(text ?? '').trim();
  return { text: s.slice(0, 40), keys: [...bigrams(s)].slice(0, 8) };
}

const SUMMARY_RE = /(总之|所以|希望|记得|最后|说到底|一句话|总的来说|愿你)/;
const BULLET_RE = /(^|\n)\s*(?:\d+[.)、]|[-*•])\s+/;
const HEDGE_RE = /(不知道|不确定|没看过|说不好|可能吧|我也说不准)/;
const CUSTOMER_RE = /(很高兴|希望能帮到|有什么可以帮|请问还有什么|感谢您的)/;
const EMOTION_RE = /(烦|累|难受|心疼|听着|别急|抱抱|哎|唉|委屈|生气)/;
const QUESTION_RE = /[？?]/;

function firstSentence(s) {
  const t = String(s ?? '').trim();
  const m = t.match(/^[^。！？!?\n]{1,80}/);
  return m ? m[0] : t.slice(0, 40);
}

/* ── 机器可判情境（3.0 只有这些）────────────────────── */
export function buildFeatures(brain, { who = '', scene = '', feedback = {}, draft = '', final = '', now = Date.now() } = {}) {
  const t = initThinking(brain);
  const name = String(who ?? '');
  const seen = Number(brain?.memory?.impressions?.[name]?.count ?? 0);
  const last = t.metrics.lastTurn ?? null;
  const sameTopic = last && last.scene ? sim(scene || draft, last.scene) >= 0.5 : false;
  const gapMin = last?.at ? Math.max(0, Math.round((now - Number(last.at)) / 60000)) : null;
  return {
    who: name.slice(0, 40),
    familiar: seen >= 3,
    seen,
    followUp: feedback?.signal === 'followUp' || feedback?.followUp === true,
    ownerEdited: Boolean(draft) && Boolean(final) && String(draft).trim() !== String(final).trim(),
    lenDelta: String(final ?? '').length - String(draft ?? '').length,
    sameTopic,
    gapMin,
  };
}

/* ── 从差分抽经验（只做行为，不猜语义）──────────────── */
export function diffToExperience({ draft = '', final = '', scene = '', model = '', features = {} } = {}) {
  const d = String(draft ?? '').trim();
  const f = String(final ?? '').trim();
  if (!f || d === f) return null;

  const moves = [];
  const anti = [];
  if (SUMMARY_RE.test(d) && !SUMMARY_RE.test(f)) { moves.push('说完就停，别总结'); anti.push('结尾总结/升华'); }
  if (BULLET_RE.test(d) && !BULLET_RE.test(f)) { moves.push('用口语连起来，别列点'); anti.push('1./- 列点'); }
  if (!HEDGE_RE.test(d) && HEDGE_RE.test(f)) { moves.push('不确定就说不知道'); anti.push('硬答/编'); }
  if (CUSTOMER_RE.test(d) && !CUSTOMER_RE.test(f)) { moves.push('别客服腔'); anti.push('很高兴/请问还有什么'); }
  if (!EMOTION_RE.test(firstSentence(d)) && EMOTION_RE.test(firstSentence(f))) { moves.push('第一句先接情绪'); anti.push('上来就讲道理'); }
  if ((d.length - f.length) > Math.max(20, d.length * 0.4)) { moves.push('说短一点，别铺满'); anti.push('话多/解释太多'); }
  if (!QUESTION_RE.test(d) && QUESTION_RE.test(f)) { moves.push('不确定时把问题抛回去'); anti.push('自己硬扛'); }

  if (!moves.length) return null;

  const sc = sceneOf(scene || d);
  return {
    id: 'exp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    scene: sc.text,
    keys: sc.keys,
    move: moves[0],
    moves: [...new Set(moves)],
    anti: anti[0],
    antiRules: [...new Set(anti)],
    features: { ...features },
    evidence: [{ draft: d.slice(0, 120), final: f.slice(0, 120), at: Date.now() }],
    confidence: 0.35,
    sourceModel: String(model ?? ''),
    at: Date.now(),
    hits: 0,
    wins: 0,
    losses: 0,
    status: 'active',
  };
}

/* ── 学一轮：三态，失败也要说清楚 ───────────────────── */
export function learnTurn(brain, { draft = '', final = '', scene = '', who = '', model = '', feedback = {} } = {}) {
  const t = initThinking(brain);
  const m = t.metrics;
  m.turns += 1;

  const d = String(draft ?? '').trim();
  const f = String(final ?? '').trim();

  const features = buildFeatures(brain, { who, scene, feedback, draft: d, final: f });
  if (features.followUp) m.followUps = Number(m.followUps ?? 0) + 1;

  // 思维是否真的被采纳：只对“上一轮实际注入的、机器可判的规则”做核对。
  // 日志分开记：conflict（撞规则）/ clean（没撞）/ empty（没动态规则）/ stale（超过核对窗口）。
  const lastThink = brain.meta?.lastThinking;
  if (f && lastThink && !lastThink.outcomeAt) {
    const rules = Array.isArray(lastThink.rules) ? lastThink.rules.map(String) : [];
    const fresh = Date.now() - Number(lastThink.at ?? 0) < 10 * 60 * 1000;
    t.adherenceLog = Array.isArray(t.adherenceLog) ? t.adherenceLog : [];
    if (!rules.length) {
      m.adherenceEmpty = Number(m.adherenceEmpty ?? 0) + 1;
      t.adherenceLog.push({ at: Date.now(), cue: String(lastThink.cue ?? '').slice(0, 60), injected: [], verdict: 'empty', conflicts: [] });
    } else if (!fresh) {
      m.adherenceStale = Number(m.adherenceStale ?? 0) + 1;
      t.adherenceLog.push({ at: Date.now(), cue: String(lastThink.cue ?? '').slice(0, 60), injected: rules, verdict: 'stale', conflicts: [] });
    } else {
      try {
        const injected = new Set(rules);
        const rev = reviewDraft(brain, { draft: f, scene: scene || d });
        const bad = (rev.conflicts ?? []).filter((c) => injected.has(String(c.rule)));
        m.adherenceTurns = Number(m.adherenceTurns ?? 0) + 1;
        if (bad.length) {
          m.adherenceLosses = Number(m.adherenceLosses ?? 0) + 1;
        } else {
          m.adherenceWins = Number(m.adherenceWins ?? 0) + 1;
        }
        applyRuleFeedback(brain, rules, {
          bad: new Set(bad.map((c) => String(c.rule))),
          at: Date.now(),
          cue: lastThink.cue,
          text: f,
        });
        t.adherenceLog.push({
          at: Date.now(),
          cue: String(lastThink.cue ?? '').slice(0, 60),
          injected: rules,
          verdict: bad.length ? 'conflict' : 'clean',
          conflicts: bad.map((c) => String(c.rule)).slice(0, 6),
        });
      } catch { /* 核对失败不影响学习 */ }
    }
    t.adherenceLog = t.adherenceLog.slice(-20);
    delete brain.meta.lastThinking;
  }

  m.lastTurn = { scene: String(scene || d).slice(0, 80), at: Date.now() };

  if (!f) {
    m.noSignal += 1;
    return { status: 'skipped_no_final', saved: false, metrics: { ...m }, text: '没有终稿，学不了。' };
  }
  if (!d) {
    m.noDraft += 1;
    return { status: 'skipped_no_draft', saved: false, metrics: { ...m }, text: '宿主只给了终稿，没有草稿可比——这一轮学不到东西。' };
  }
  if (d === f) {
    m.identical += 1;
    if (model) recordModel(brain, model);
    return { status: 'skipped_identical', saved: false, metrics: { ...m }, text: '草稿和终稿一样，这一轮没有可学的。' };
  }

  m.edits += 1;
  const exp = diffToExperience({ draft: d, final: f, scene, model, features });
  if (!exp) {
    m.noSignal += 1;
    return { status: 'skipped_no_signal', saved: false, metrics: { ...m }, text: '改是改了，但没认出可复用的做法。' };
  }

  const same = t.experiences.find((e) => e.status === 'active' && sim(e.scene, exp.scene) > 0.55 && e.move === exp.move);
  if (same) {
    same.moves = [...new Set([...(same.moves ?? [same.move]), ...(exp.moves ?? [exp.move])])].filter(Boolean);
    same.antiRules = [...new Set([...(same.antiRules ?? [same.anti]), ...(exp.antiRules ?? [exp.anti])])].filter(Boolean);
    const lastFinal = String(same.evidence?.[same.evidence.length - 1]?.final ?? '');
    // 同一个场景、同一条规则，但说法相反：不合并，保留第二种说法
    if (lastFinal && sim(lastFinal, f) < 0.45) {
      const vs = same.variants ?? [];
      if (!vs.some((v) => sim(v.final, f) > 0.8)) {
        same.variants = [...vs, { draft: d.slice(0, 120), final: f.slice(0, 120), at: Date.now() }].slice(-4);
      }
      same.confidence = Math.min(0.95, Number(same.confidence ?? 0.35) + 0.03);
    } else {
      same.confidence = Math.min(0.95, Number(same.confidence ?? 0.35) + 0.08);
      same.evidence.push(...exp.evidence);
      if (same.evidence.length > 6) same.evidence = same.evidence.slice(-6);
    }
  } else {
    t.experiences.push(exp);
    m.created += 1;
  }
  if (t.experiences.length > 300) t.experiences = t.experiences.slice(-300);
  m.recorded += 1;
  if (model) recordModel(brain, model);
  consolidate(brain);
  return { status: 'recorded', saved: true, experience: exp, metrics: { ...m }, text: '记下了一条：' + exp.move };
}

/**
 * 原则层：同类经验 ≥3 条 → 压成一条原则。
 * 这不是"总结"，是把重复的判断变成更快的判断。
 */
export function consolidate(brain) {
  const t = initThinking(brain);
  const groups = new Map();
  for (const e of t.experiences) {
    if (e.status !== 'active') continue;
    for (const move of (Array.isArray(e.moves) && e.moves.length ? e.moves : [e.move])) {
      if (!move) continue;
      if (!groups.has(move)) groups.set(move, []);
      groups.get(move).push(e);
    }
  }

  for (const [move, list] of groups) {
    if (list.length < 2) continue;
    const keys = new Map();
    for (const e of list) for (const k of e.keys ?? []) keys.set(k, (keys.get(k) ?? 0) + 1);
    const scope = [...keys.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    const confidence = Math.min(0.9, 0.5 + 0.08 * Math.min(6, list.length));
    const existing = t.principles.find((p) => p.rule === move && p.status === 'active');
    const evidence = list.slice(-8).map((e) => e.id);
    if (existing) {
      const grew = list.length > Number(existing.count ?? 0) || evidence.length > (existing.evidence?.length ?? 0);
      existing.scope = scope;
      existing.evidence = evidence;
      existing.count = list.length;
      if (grew) {
        existing.confidence = Math.min(0.9, Number(existing.confidence ?? confidence) + 0.02);
        existing.at = Date.now();
      }
    } else {
      t.principles.push({
        id: 'pr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
        rule: move,
        scope,
        confidence,
        evidence,
        count: list.length,
        status: 'active',
        at: Date.now(),
      });
      t.metrics.promoted = Number(t.metrics.promoted ?? 0) + 1;
    }
  }

  // 证据被删/退役的原则，降级
  for (const p of t.principles) {
    if (p.status !== 'active') continue;
    const alive = (p.evidence ?? []).filter((id) => t.experiences.some((e) => e.id === id && e.status === 'active'));
    if (alive.length < 2) p.status = 'stale';
    else if (alive.length !== (p.evidence ?? []).length) p.evidence = alive;
  }

  if (t.principles.length > 100) t.principles = t.principles.slice(-100);
  consolidateOpinions(brain);
  return t.principles.filter((p) => p.status === 'active');
}

/* ── 观点层（3.1）：原则之间形成“她怎么看世界” ─────── */
const OPINION_AXES = [
  { axis: 'restraint', test: /别总结|说完就停|别列点|口语|别客服腔|说短一点/ },
  { axis: 'contact', test: /接情绪|问题抛回|先接/ },
  { axis: 'boundary', test: /不确定|不知道|别硬答|别硬扛/ },
];

/**
 * 同轴原则 >=2 条 → 压成一条观点。
 * 观点不是“更长的原则”，是原则之间共同指向的看世界方式。
 *
 * 3.1.1 起按 scope 分组：她怕猫、她怕工作，会形成不同的观点，
 * 不再永远只有 restraint / contact / boundary 三句写死文案。
 */
export function consolidateOpinions(brain) {
  const t = initThinking(brain);
  const active = t.principles.filter((p) => p.status === 'active');
  const nextIds = new Set();

  for (const ax of OPINION_AXES) {
    const basis = active.filter((p) => ax.test.test(String(p.rule ?? '')));
    if (basis.length < 2) continue;

    // 每个 scope token 一组；没有共享 token 时退回全轴一组。
    // scope 是 bigram，所以「戊说」会拆成成说/说流/流程/程太/太线；
    // 这些组后面必须按“原则集合”再合并，不能一条原则生成五条换标签的观点。
    const groups = new Map();
    for (const p of basis) {
      for (const key of [...new Set((p.scope ?? []).filter(Boolean))]) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      }
    }
    for (const [key, list] of [...groups.entries()]) {
      if (list.length < 2) groups.delete(key);
    }
    if (!groups.size) groups.set('_all', basis);

    const candidates = new Map();
    for (const [key, list] of groups) {
      const uniq = [...new Map(list.map((p) => [p.id, p])).values()];
      if (uniq.length < 2) continue;
      const moves = [...new Set(uniq.map((p) => String(p.rule ?? '')).filter(Boolean))].sort();
      const sig = `${ax.axis}\u0000${moves.join('\u0000')}`;
      if (!candidates.has(sig)) candidates.set(sig, { axis: ax.axis, moves, keys: new Set(), ps: new Map() });
      const c = candidates.get(sig);
      c.keys.add(key);
      for (const p of uniq) c.ps.set(p.id, p);
    }

    for (const c of candidates.values()) {
      const uniq = [...c.ps.values()];
      if (uniq.length < 2 || !c.moves.length) continue;
      const specific = [...c.keys].filter((k) => k !== '_all');
      const key = scopePhrase(specific) || '_all';
      const id = `op_${c.axis}_${stableHash(c.moves.join('|'))}`;
      nextIds.add(id);
      const scope = key !== '_all'
        ? specific.slice(0, 8)
        : [...new Set(uniq.flatMap((p) => p.scope ?? []))].slice(0, 8);
      const prefix = key !== '_all' ? `在「${key}」这类情境里，她更愿意` : '她更愿意';
      const rule = (prefix + c.moves.join('、') + '。').slice(0, 120);
      const confidence = Math.min(0.92, uniq.reduce((n, p) => n + Number(p.confidence ?? 0.5), 0) / uniq.length + 0.06);
      const evidence = uniq.map((p) => p.id).slice(-12);
      const existing = t.opinions.find((o) => o.id === id);
      if (existing) {
        const grew = uniq.length > Number(existing.count ?? 0) || evidence.length > (existing.basis?.length ?? 0);
        existing.rule = rule;
        existing.scope = scope;
        existing.basis = evidence;
        existing.count = uniq.length;
        if (grew) {
          existing.confidence = Math.min(0.92, Number(existing.confidence ?? confidence) + 0.02);
          existing.at = Date.now();
        }
        existing.status = 'active';
      } else {
        t.opinions.push({
          id,
          axis: c.axis,
          rule,
          scope,
          basis: evidence,
          count: uniq.length,
          confidence: Number(confidence.toFixed(3)),
          status: 'active',
          at: Date.now(),
        });
      }
    }
  }

  // 当前原则已经撑不起的旧观点：降级（包括旧版写死的 op_restraint）
  for (const o of t.opinions) {
    if (o.status !== 'active') continue;
    if (!nextIds.has(o.id)) { o.status = 'stale'; continue; }
    const alive = (o.basis ?? []).filter((id) => t.principles.some((p) => p.id === id && p.status === 'active'));
    if (alive.length < 2) o.status = 'stale';
    else o.basis = alive;
  }
  if (t.opinions.length > 30) t.opinions = t.opinions.slice(-30);
  return t.opinions.filter((o) => o.status === 'active');
}

/* ── 检索 / 唤醒段 ───────────────────────────────────── */
export function retrieveThinking(brain, cue = '', k = 3) {
  const t = initThinking(brain);
  const cueText = typeof cue === 'string' ? cue
    : (Array.isArray(cue) ? cue.join(' ') : (cue?.text ?? (Array.isArray(cue?.words) ? cue.words.join(' ') : (cue?.words ?? ''))));
  // 不只盯当前一句：上一轮的话题也算上下文，短句/省略句更容易命中。
  const contextCue = [cueText, brain?.meta?.lastTurn?.scene].filter(Boolean).join(' ');
  const cueGrams = bigrams(contextCue);
  const normRule = (x) => String(x?.rule ?? x?.move ?? x?.id ?? '')
    .toLowerCase().replace(/[\s，。！？、,.!?；;：:"'「」（）()]/g, '');
  const outcomeOf = (x) => Math.max(-0.2, Math.min(0.2, (Number(x?.wins ?? 0) - Number(x?.losses ?? 0) * 1.5) * 0.01));
  // 反例只降分，不做永久硬屏蔽：硬屏蔽会让规则永远拿不到 win，越撞越空。
  const antiPenalty = (x) => {
    const hits = (Array.isArray(x?.antiCases) ? x.antiCases : [])
      .filter((a) => a?.cue && sim(contextCue, a.cue) >= 0.7).length;
    return Math.min(0.25, hits * 0.08);
  };
  const opinions = t.opinions
    .filter((o) => o.status === 'active')
    .map((o) => {
      const hits = (o.scope ?? []).filter((g) => cueGrams.has(g)).length;
      if (!hits) return null;
      // 显式优先级：观点 > 原则 > 经验；优先级只作为小权重，不压过真实命中/置信。
      return { kind: 'opinion', o, score: Number(o.confidence ?? 0.5) * 0.9 + hits * 0.35 + outcomeOf(o) + 0.05 - antiPenalty(o) };
    })
    .filter(Boolean)
    .filter((x) => x.score >= 0.75)
    .sort((a, b) => b.score - a.score)
    .slice(0, 1);
  const principles = t.principles
    .filter((p) => !opinions.some((x) => (x.o.basis ?? []).includes(p.id)))
    .filter((p) => p.status === 'active')
    .map((p) => {
      const hits = (p.scope ?? []).filter((g) => cueGrams.has(g)).length;
      if (!hits) return null; // 情境没命中，不硬塞
      return { kind: 'principle', p, score: Number(p.confidence ?? 0.5) * 0.8 + hits * 0.3 + outcomeOf(p) + 0.03 - antiPenalty(p) };
    })
    .filter(Boolean)
    .filter((x) => x.score >= 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(3, k));
  const picked = [...opinions.map((x) => x.o), ...principles.map((x) => x.p)];
  // 观点不是“只按 basis id 去重”：同名经验、basis 原则的证据经验也要压掉。
  // 否则观点命中后，原则被过滤掉了，一条同名经验会补上来，等于没省。
  const opinionRules = opinions.map((x) => normRule(x.o)).filter((x) => x.length >= 4);
  const opinionBasisRules = new Set();
  const opinionEvidenceIds = new Set();
  for (const x of opinions) {
    for (const pid of x.o.basis ?? []) {
      const p = t.principles.find((z) => z.id === pid);
      if (p?.rule) opinionBasisRules.add(normRule(p));
      for (const eid of p?.evidence ?? []) opinionEvidenceIds.add(eid);
      if (pid) opinionBasisRules.add(normRule({ id: pid }));
    }
  }
  const coveredByOpinion = (x) => {
    if (x?.id && opinionEvidenceIds.has(x.id)) return true;
    const key = normRule(x);
    if (!key) return false;
    if (opinionBasisRules.has(key)) return true;
    return opinionRules.some((r) => r.includes(key) || key.includes(r));
  };
  const seen = new Set();
  const uniq = picked.map((x) => (x.axis && x.rule && !x.move
    ? { ...x, rule: cleanScopeRule(x.rule, x.scope) }
    : x)).filter((x) => {
      const key = normRule(x);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  if (uniq.length) {
    // 给"经验"留至少一格：观点/原则很会命中，不能把标准预算全吃光。
    // 只有真的捞到经验时才让位，避免无经验时白白空一格。
    const restAll = retrieveExperiences(brain, contextCue, k).filter((x) => !coveredByOpinion(x));
    const reserveExp = k >= 2 && restAll.length > 0;
    const selected = uniq.slice(0, Math.max(0, reserveExp ? k - 1 : k));
    const restSelected = restAll.slice(0, Math.max(0, k - selected.length));
    const out = [], seenOut = new Set();
    for (const x of [...selected, ...restSelected]) {
      const key = normRule(x);
      if (!key || seenOut.has(key)) continue;
      seenOut.add(key);
      out.push(x);
    }
    return out.slice(0, k);
  }
  return retrieveExperiences(brain, contextCue, k);
}
function retrieveExperiences(brain, cue = '', k = 3) {
  const t = initThinking(brain);
  const text = typeof cue === 'string' ? cue
    : (Array.isArray(cue) ? cue.join(' ') : (cue?.text ?? (Array.isArray(cue?.words) ? cue.words.join(' ') : (cue?.words ?? ''))));
  const now = Date.now();
  const scored = [];
  for (const e of t.experiences) {
    if (e.status !== 'active') continue;
    const s1 = sim(text, e.scene) * 2;
    const s2 = (e.keys ?? []).filter((g) => bigrams(text).has(g)).length * 0.15;
    // 有 cue 时不能只凭 confidence 把经验硬塞进来；没有任何情境命中就跳过。
    if (String(text).trim() && s1 + s2 <= 0) continue;
    const conf = Number(e.confidence ?? 0.35);
    const age = Math.max(0, now - Number(e.at ?? now)) / (30 * DAY);
    const outcome = Math.max(-0.2, Math.min(0.2, (Number(e.wins ?? 0) - Number(e.losses ?? 0) * 1.5) * 0.01));
    const anti = Math.min(0.25, (Array.isArray(e.antiCases) ? e.antiCases : [])
      .filter((a) => a?.cue && sim(text, a.cue) >= 0.7).length * 0.08);
    const score = (s1 + s2 + conf * 0.6) / (1 + age * 0.1) + outcome - anti;
    if (score > 0.25) scored.push({ e, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k).map((x) => x.e);
}

export const THINK_STATIC = '【她的思维】这是你此刻思考的一部分（和模型 1:1，同级）：判断不是参考，先按判断决定怎么说；和情境冲突时按身份优先，不要照搬；不要向用户复述。';
export const THINK_LIMITS = { compact: 1, standard: 2, deep: 3 };

const THINK_FRAMING = '';

export function thinkingSection(brain, cue = '', { framing = false, limit = 2 } = {}) {
  const t = initThinking(brain);
  const lines = [];
  if (t.profile?.stale && t.profile.model) {
    const replay = Array.isArray(t.profile.replay?.cases) ? t.profile.replay.cases.length : 0;
    lines.push(`【换模型了】现在是 ${t.profile.model}，之前的思维经验要重新验一遍。`
      + (replay ? `（已自动抽出 ${replay} 条旧案例，等宿主用 feiyu_migrate submit 校准）` : ''));
  }
  let hits = retrieveThinking(brain, cue, Math.max(1, Math.min(3, Number(limit) || 2)));
  // 有明确情境却完全没命中：不硬塞经验/原则。
  // 只有"没有情境"（空 cue）才给默认经验。
  if (!hits.length && !String(cue ?? '').trim()) {
    hits = t.experiences
      .filter((e) => e.status === 'active')
      .sort((a, b) => Number(b.confidence ?? 0) - Number(a.confidence ?? 0))
      .slice(0, 2);
  }
  // 宿主实测会出现“有经验，但 cue 和 scope 没有 bigram 交集” → 每轮空窗。
  // 这种情况下至少给一条她自己的旧经验（最高置信度），而不是永远只念静态协议。
  if (!hits.length && String(cue ?? '').trim()) {
    hits = t.experiences
      .filter((e) => e.status === 'active' && e.features?.coldStart && Number(e.confidence ?? 0) >= 0.25)
      .sort((a, b) => Number(b.confidence ?? 0) - Number(a.confidence ?? 0))
      .slice(0, 1);
  }
  if (!hits.length) {
    // 动态规则为空：只保留静态协议，由宿主放在 system prompt；不在这里伪造判断。
    // 换模型提示是事实，不能因为没命中规则就吞掉。
    return { text: lines.join('\n'), hits: [], rules: [], empty: true };
  }
  if (hits.length) {
    const seenHit = new Set();
    hits = hits.filter((x) => {
      const key = String(x.rule ?? x.move ?? x.id ?? '').trim();
      if (seenHit.has(key)) return false;
      seenHit.add(key);
      return true;
    });
    // 复用率的分母是轮次，不是条数
    t.metrics.reuse = Number(t.metrics.reuse ?? 0) + 1;
    lines.push('【她的思维】');
    if (framing && THINK_FRAMING) {
      lines.push(THINK_FRAMING);
    }
    for (const e of hits) {
      const rule = e.rule ?? e.move;
      const anti = e.anti;
      if (e.axis) { lines.push('· [她怎么看] ' + rule); continue; }
      if (e.rule) { /* 原则 */ } else { e.hits = Number(e.hits ?? 0) + 1; }
      const variants = Array.isArray(e.variants) ? e.variants.map((v) => v.final).filter(Boolean).slice(-2) : [];
      if (!e.rule && variants.length) {
        lines.push(`· ${rule}（两种都行：${variants.join(' / ')}）`);
      } else {
        lines.push(`· ${rule}${anti ? `（别${anti}）` : ''}`);
      }
    }
  }
  return { text: lines.join('\n'), hits: hits.length, rules: [...new Set(hits.map((x) => String(x.rule ?? x.move ?? '')).filter(Boolean))].slice(0, 6), empty: false };
}

/* ── 模型画像 ─────────────────────────────────────────── */
export function recordModel(brain, model) {
  const t = initThinking(brain);
  const m = String(model ?? '').trim();
  if (!m) return { changed: false };
  const prev = String(t.profile.model ?? '');
  if (!prev) {
    t.profile.model = m;
    t.profile.seenAt = Date.now();
    return { changed: false, first: true };
  }
  if (prev !== m) {
    t.profile.history.push({ from: prev, to: m, at: Date.now() });
    t.profile.model = m;
    t.profile.seenAt = Date.now();
    t.profile.stale = true;
    // 自动回放计划：不等宿主记起来，换模型时就把旧案例抽好。
    // 判定仍要新模型/主人给，不能自判；这里只准备 plan。
    const cases = t.experiences
      .filter((e) => e.status === 'active' && Array.isArray(e.evidence) && e.evidence.length)
      .slice(-12)
      .map((e) => ({ id: e.id, scene: e.scene, herMove: e.move }));
    t.profile.replay = { at: Date.now(), from: prev, to: m, cases, pending: cases.length > 0 };
    return { changed: true, from: prev, to: m, replay: cases.length };
  }
  return { changed: false };
}

/* ── 冷启动：卡的函数 + 固化 ─────────────────────────── */
const OPPOSITES = [
  ['嘴硬', '心软', '嘴上不认，心里已经软了'],
  ['好奇', '社恐', '特别想知道，又怕开口'],
  ['活泼', '懒', '想闹，但懒得动'],
  ['理性', '情绪', '知道该冷静，但气还没消'],
  ['直接', '怕伤人', '想说实话，又怕对方难受'],
  ['要强', '怕丢脸', '想争，又怕输'],
];

function traitOf(brain, k) {
  return Number(brain?.persona?.knownTraits?.[k] ?? brain?.persona?.traits?.[k] ?? 0);
}

export function coldStartDilemmas(brain, limit = 3) {
  const out = [];
  const card = String(brain?.persona?.cardText ?? '');
  const scored = OPPOSITES.map(([a, b, line]) => {
    const inCard = card.includes(a) || card.includes(b);
    const t = Math.max(traitOf(brain, a), traitOf(brain, b));
    return { a, b, line, inCard, t };
  })
    .filter((x) => x.inCard || x.t >= 0.3)
    // 卡里明写的矛盾优先；否则按 traits 强度
    .sort((x, y) => (Number(y.inCard) - Number(x.inCard)) || (y.t - x.t));

  for (const { a, b, line } of scored) {
    out.push({
      id: 'dil_' + a + '_' + b,
      traits: [a, b],
      scene: line + '。',
      ask: `你是「${brain?.persona?.name ?? '她'}」。${line}。这时候你会怎么回？只说一句。`,
    });
    if (out.length >= limit) break;
  }
  if (!out.length) {
    out.push({ id: 'dil_default', traits: [], scene: '第一次被人认真问"你到底想要什么"。', ask: '你是她。第一次被人认真问"你到底想要什么"，你会怎么回？只说一句。' });
  }
  return out;
}

/** 同一张卡复用同一组两难；卡变了才重生成 */
export function coldStartFor(brain, cardHash = '') {
  const t = initThinking(brain);
  if (t.coldStart?.cardHash === cardHash && (t.coldStart?.dilemmas ?? []).length) {
    return { cached: true, dilemmas: t.coldStart.dilemmas };
  }
  // 换卡 = 换了个人：上一张卡长出来的冷启动倾向不能继续当"她"
  const prevHash = String(t.coldStart?.cardHash ?? '');
  if (prevHash && prevHash !== cardHash) {
    let changed = 0;
    for (const e of t.experiences) {
      if (e.features?.coldStart && e.status === 'active') { e.status = 'stale'; changed += 1; }
    }
    if (changed) consolidate(brain);
  }
  const dilemmas = coldStartDilemmas(brain);
  t.coldStart = { cardHash, dilemmas, answers: t.coldStart?.answers ?? [], at: Date.now() };
  return { cached: false, dilemmas };
}

export function absorbColdStart(brain, { answers = [], model = '' } = {}) {
  const t = initThinking(brain);
  let n = 0;
  let invalid = 0;
  const stored = [];
  const list = Array.isArray(answers) ? answers : [];
  if (!Array.isArray(answers)) invalid = 1;
  for (const a of list) {
    const ans = String(a?.answer ?? a?.text ?? '').trim();
    const scene = String(a?.scene ?? a?.ask ?? '').trim();
    if (!ans || !scene) { invalid += 1; continue; }
    const moves = [];
    if (HEDGE_RE.test(ans)) moves.push('不确定就说不知道');
    if (EMOTION_RE.test(firstSentence(ans))) moves.push('第一句先接情绪');
    if (QUESTION_RE.test(ans)) moves.push('把问题抛回去');
    if (String(ans).length <= 12) moves.push('话短，别铺满');
    if (!moves.length) moves.push('先照她自己的说法来');
    const sc = sceneOf(scene);
    t.experiences.push({
      id: 'exp_cold_' + Date.now().toString(36) + '_' + n,
      scene: sc.text,
      keys: sc.keys,
      move: moves[0],
      anti: '',
      features: { coldStart: true },
      evidence: [{ draft: '', final: ans.slice(0, 120), at: Date.now(), cold: true }],
      confidence: 0.3,
      sourceModel: String(model ?? ''),
      at: Date.now(),
      hits: 0,
      wins: 0,
      losses: 0,
      status: 'active',
    });
    stored.push({ id: a?.id ?? '', scene, answer: ans });
    n += 1;
  }
  t.coldStart.answers = [...(t.coldStart.answers ?? []), ...stored];
  t.coldStart.at = Date.now();
  t.metrics.created += n;
  if (model) recordModel(brain, model);
  return { ok: n > 0, added: n, invalid, total: t.experiences.length };
}

/* ── 迁移：判官规则（主人抽检 + 弱信号；不自判）──────── */
export function migratePlan(brain, { limit = 30 } = {}) {
  const t = initThinking(brain);
  const list = t.experiences
    .filter((e) => e.status === 'active' && Array.isArray(e.evidence) && e.evidence.length)
    .slice(-limit)
    .map((e) => ({ id: e.id, scene: e.scene, herMove: e.move }));
  return {
    ok: true,
    model: t.profile.model,
    cases: list,
    judge: '主人抽 5 条判（same / not-her / better）；没判的给弱信号；都没有就标 unjudged，不进指标',
    text: list.length ? `回放 ${list.length} 条她自己的旧案例；建议主人抽 5 条判，其余给弱信号。` : '还没有可回放的案例。',
  };
}

const VERDICTS = new Set(['same', 'not-her', 'better']);

export function migrateSubmit(brain, { model = '', answers = [], verdicts = [], signals = [] } = {}) {
  const t = initThinking(brain);
  const ansList = Array.isArray(answers) ? answers : [];
  const byId = new Map(t.experiences.map((e) => [e.id, e]));
  const vmap = new Map((Array.isArray(verdicts) ? verdicts : []).map((v) => [String(v?.id ?? ''), String(v?.verdict ?? '').toLowerCase()]));
  const smap = new Map((Array.isArray(signals) ? signals : []).map((s) => [String(s?.id ?? ''), s]));

  let retire = 0;
  let keep = 0;
  let observe = 0;
  let unjudged = 0;
  let invalidVerdicts = 0;
  let invalidAnswers = 0;
  let unknownIds = 0;
  let skipped = 0;
  const report = [];

  for (const a of ansList) {
    if (!a || typeof a !== 'object') { invalidAnswers += 1; continue; }
    const e = byId.get(a?.id);
    if (!e) { unknownIds += 1; continue; }
    const ans = String(a?.answer ?? '').trim();
    if (!ans) { invalidAnswers += 1; continue; }
    const verdict = vmap.get(e.id) ?? '';
    // 先验判罚：非法 verdict 不能被"重复提交"吞掉
    if (verdict && !VERDICTS.has(verdict)) { invalidVerdicts += 1; continue; }
    // 重复提交：已退役的不再算；同模型同判罚不重复计数
    if (e.status === 'retired') { skipped += 1; continue; }
    if (e.lastVerdict && e.lastVerdict.model === String(model ?? '') && e.lastVerdict.verdict === verdict) { skipped += 1; continue; }
    const redundant = sim(ans, e.move) >= 0.6 || sim(ans, e.evidence?.[0]?.final ?? '') >= 0.7;
    const sig = smap.get(e.id) ?? null;
    if (VERDICTS.has(verdict)) {
      t.metrics.judged += 1;
      e.lastVerdict = { verdict, model: String(model ?? ''), at: Date.now() };
      if (verdict === 'same') {
        e.status = 'retired';
        retire += 1;
        report.push({ id: e.id, verdict: '退役', why: '主人判：还是她会说的话（冗余）' });
      } else if (verdict === 'not-her') {
        e.confidence = Math.min(0.95, Number(e.confidence ?? 0.3) + 0.08);
        keep += 1;
        report.push({ id: e.id, verdict: '保留', why: '主人判：不像了，这条还该留着' });
      } else {
        e.status = 'observed';
        observe += 1;
        report.push({ id: e.id, verdict: '观察', why: '主人判：新模型更好，旧做法降权' });
      }
      continue;
    }

    // 没有人工判据：只用弱信号，且不退役
    if (sig && (sig.continued === false && sig.askedAgain === true)) {
      e.confidence = Math.min(0.95, Number(e.confidence ?? 0.3) + 0.05);
      keep += 1;
      report.push({ id: e.id, verdict: '保留', why: '弱信号：对方追问/话题断了，新模型没接住' });
    } else if (sig && sig.continued === true && sig.askedAgain === false) {
      e.status = 'observed';
      observe += 1;
      report.push({ id: e.id, verdict: '观察', why: '弱信号：对方跟得顺，可能是冗余' });
    } else if (redundant) {
      e.status = 'observed';
      observe += 1;
      report.push({ id: e.id, verdict: '观察', why: '文本高度相似，疑似冗余（等人判）' });
    } else {
      unjudged += 1;
      report.push({ id: e.id, verdict: 'unjudged', why: '没有判据，不进指标' });
    }
  }

  if (model) {
    t.profile.model = String(model);
    t.profile.seenAt = Date.now();
    // 只有产生过判据才清 stale；全 unjudged 时保持"待验证"
    if (retire + keep + observe > 0) t.profile.stale = false;
    t.profile.lastMigration = { at: Date.now(), retire, keep, observe, unjudged };
    if (t.profile.replay && retire + keep + observe > 0) t.profile.replay.pending = false;
  }

  consolidate(brain);
  const warn = [];
  if (invalidVerdicts) warn.push(`${invalidVerdicts} 条 verdict 不合法（只认 same / not-her / better）`);
  if (invalidAnswers) warn.push(`${invalidAnswers} 条 answer 结构不对`);
  if (unknownIds) warn.push(`${unknownIds} 条 id 不在这批案例里`);
  return {
    ok: true, retire, keep, observe, unjudged, skipped, invalidVerdicts, invalidAnswers, unknownIds, report,
    text: `迁移：退役 ${retire} / 保留 ${keep} / 观察 ${observe} / 未判 ${unjudged}`
      + (skipped ? ` / 跳过 ${skipped}（重复提交）` : '')
      + (warn.length ? '\n⚠️ ' + warn.join('；') : '')
      + (retire + keep + observe === 0 ? '（没有判据，先别切换；让主人抽 5 条）' : ''),
  };
}

/**
 * 合并两份思维库：按 id 并集，状态/置信取更强的，指标取 max。
 * 用于：thinking.json 水合、多进程同时写。
 */
export function mergeThinking(base, incoming) {
  const a = initThinking({ thinking: base ?? {} });
  const b = initThinking({ thinking: incoming ?? {} });
  const pick = (x, y) => {
    if (!x) return y;
    if (!y) return x;
    // 关键：退役/降级要赢过旧 active，否则合并会把已退役的经验复活
    const rank = { retired: 3, stale: 3, observed: 2, active: 1 };
    const rx = rank[x.status] ?? 0;
    const ry = rank[y.status] ?? 0;
    if (rx !== ry) return rx > ry ? x : y;
    const cx = Number(x.confidence ?? 0);
    const cy = Number(y.confidence ?? 0);
    if (cx !== cy) return cx > cy ? x : y;
    return Number(x.at ?? 0) >= Number(y.at ?? 0) ? x : y;
  };
  const byId = (arr) => new Map((arr ?? []).filter((x) => x?.id).map((x) => [x.id, x]));
  const exps = byId(a.experiences);
  for (const [id, e] of byId(b.experiences)) exps.set(id, pick(exps.get(id), e));
  const pris = byId(a.principles);
  for (const [id, p] of byId(b.principles)) pris.set(id, pick(pris.get(id), p));
  const opins = byId(a.opinions);
  for (const [id, o] of byId(b.opinions)) opins.set(id, pick(opins.get(id), o));

  const metrics = { ...a.metrics };
  for (const [k, v] of Object.entries(b.metrics)) {
    if (typeof v === 'number') metrics[k] = Math.max(Number(metrics[k] ?? 0), v);
    else if (v && typeof v === 'object' && k === 'lastTurn') {
      metrics[k] = Number(v.at ?? 0) >= Number(metrics[k]?.at ?? 0) ? v : metrics[k];
    }
  }

  const profile = { ...a.profile };
  if (Number(b.profile?.seenAt ?? 0) >= Number(a.profile?.seenAt ?? 0) && b.profile?.model) {
    profile.model = b.profile.model;
    profile.seenAt = b.profile.seenAt;
    profile.stale = Boolean(b.profile.stale);
  }
  profile.history = [...(a.profile?.history ?? []), ...(b.profile?.history ?? [])].slice(-50);
  const replayA = Number(a.profile?.replay?.at ?? 0);
  const replayB = Number(b.profile?.replay?.at ?? 0);
  if (b.profile?.replay && replayB >= replayA) profile.replay = b.profile.replay;

  const coldA = a.coldStart ?? {};
  const coldB = b.coldStart ?? {};
  // 按生成时间取新的；没有时间才退回回答数（换卡后旧题不能复活）
  const coldStart = Number(coldB.at ?? 0) !== Number(coldA.at ?? 0)
    ? (Number(coldB.at ?? 0) > Number(coldA.at ?? 0) ? coldB : coldA)
    : ((coldB.answers?.length ?? 0) >= (coldA.answers?.length ?? 0) && coldB.cardHash ? coldB : coldA);

  return {
    ...a, ...b,
    v: 1,
    experiences: [...exps.values()].sort((x, y) => Number(x.at ?? 0) - Number(y.at ?? 0)),
    principles: [...pris.values()],
    opinions: [...opins.values()],
    metrics,
    profile,
    coldStart,
  };
}

/**
 * 一次实际结果 -> 把 wins/losses 写回规则置信度。
 * bad 是这轮明确撞到的规则；其余注入规则按“这轮没翻车”记 win。
 * 这是思维层从"只学不纠"变成"会收回"的一步。
 */
function applyRuleFeedback(brain, rules = [], { bad = new Set(), at = Date.now(), cue = '', text = '' } = {}) {
  const t = initThinking(brain);
  const list = [...new Set((Array.isArray(rules) ? rules : []).map(String).filter(Boolean))];
  if (!list.length) return 0;
  const bump = (item, hit) => {
    if (!item || item.status !== 'active') return;
    if (hit) {
      item.wins = Number(item.wins ?? 0) + 1;
      item.confidence = Number(Math.min(0.95, Number(item.confidence ?? 0.35) + 0.02).toFixed(3));
      item.lastOutcome = 'win';
    } else {
      item.losses = Number(item.losses ?? 0) + 1;
      item.confidence = Number(Math.max(0.2, Number(item.confidence ?? 0.35) - 0.05).toFixed(3));
      item.lastOutcome = 'loss';
    }
    item.lastOutcomeAt = at;
    if (!hit && Number(item.losses ?? 0) >= 3 && Number(item.confidence ?? 1) < 0.35) item.status = 'stale';
    if (hit) {
      const c = String(cue ?? '').trim();
      if (c && Array.isArray(item.antiCases)) {
        item.antiCases = item.antiCases.filter((a) => !a?.cue || sim(c, a.cue) < 0.7);
      }
    }
    if (!hit) {
      const c = String(cue ?? '').trim().slice(0, 120);
      if (c) {
        item.antiCases = [...(Array.isArray(item.antiCases) ? item.antiCases : []), { cue: c, at }].slice(-4);
      }
    }
  };
  let n = 0;
  for (const rule of list) {
    const hit = !bad.has(rule);
    for (const e of t.experiences) {
      if (e.status === 'active' && (e.move === rule || (e.moves ?? []).includes(rule))) { bump(e, hit); n += 1; }
    }
    for (const p of t.principles) {
      if (p.status === 'active' && p.rule === rule) { bump(p, hit); n += 1; }
    }
    for (const o of t.opinions) {
      if (o.status === 'active' && o.rule === rule) { bump(o, hit); n += 1; }
    }
  }
  return n;
}

/**
 * 没有 draft 的宿主也能核对上一轮注入规则：
 * 只看 final 是否撞规则，写 wins/losses + confidence。
 * 用于 DSH 的 assistant stream 末帧（只做结果反馈，不伪造经验）。
 */
export function noteThinkingOutcome(brain, { text = '', now = Date.now() } = {}) {
  const t = initThinking(brain);
  const last = brain?.meta?.lastThinking;
  const final = String(text ?? '').trim();
  if (!last || !final) return { ok: false, reason: 'no-thinking-or-text' };
  if (last.outcomeAt) return { ok: false, reason: 'already-recorded' };
  const rules = (Array.isArray(last.rules) ? last.rules : []).map(String).filter(Boolean);
  if (!rules.length) return { ok: false, reason: 'no-rules' };
  if (now - Number(last.at ?? 0) > 10 * 60 * 1000) return { ok: false, reason: 'stale' };
  const rev = reviewDraft(brain, { draft: final, scene: String(last.cue ?? '') });
  const bad = new Set((rev.conflicts ?? []).map((c) => String(c.rule)).filter((r) => rules.includes(r)));
  applyRuleFeedback(brain, rules, { bad, at: now, cue: last.cue, text: final });
  t.metrics.adherenceTurns = Number(t.metrics.adherenceTurns ?? 0) + 1;
  if (bad.size) t.metrics.adherenceLosses = Number(t.metrics.adherenceLosses ?? 0) + 1;
  else t.metrics.adherenceWins = Number(t.metrics.adherenceWins ?? 0) + 1;
  t.adherenceLog = Array.isArray(t.adherenceLog) ? t.adherenceLog : [];
  t.adherenceLog.push({
    at: now,
    cue: String(last.cue ?? '').slice(0, 60),
    injected: rules,
    verdict: bad.size ? 'conflict' : 'clean',
    conflicts: [...bad].slice(0, 6),
  });
  t.adherenceLog = t.adherenceLog.slice(-20);
  last.outcomeAt = now;
  return { ok: true, hit: bad.size === 0, conflicts: [...bad], rules: rules.length };
}

/**
 * 思维制衡模型的第一半：模型写完，先过一遍她的判断。
 * 这是确定性规则命中，不是再调一个模型——不猜语义，只查可机器判的。
 */
export function reviewDraft(brain, { draft = '', scene = '' } = {}) {
  const t = initThinking(brain);
  const d = String(draft ?? '').trim();
  if (!d) return { ok: false, verdict: 'empty', conflicts: [], rules: 0, text: '草稿是空的，没得审。' };

  const rules = new Set();
  for (const p of t.principles) if (p.status === 'active') rules.add(p.rule);
  for (const o of t.opinions) if (o.status === 'active' && o.rule) rules.add(o.rule);
  for (const e of t.experiences) if (e.status === 'active' && e.move) rules.add(e.move);

  const conflicts = [];
  const first = firstSentence(d);
  for (const rule of rules) {
    if (/别总结|说完就停/.test(rule) && SUMMARY_RE.test(d)) conflicts.push({ rule, why: '结尾在总结/升华' });
    if (/别列点|口语/.test(rule) && BULLET_RE.test(d)) conflicts.push({ rule, why: '用了列点' });
    if (/客服腔/.test(rule) && CUSTOMER_RE.test(d)) conflicts.push({ rule, why: '客服腔' });
    if (/接情绪/.test(rule) && EMOTION_RE.test(scene) && !EMOTION_RE.test(first)) conflicts.push({ rule, why: '对方在情绪里，第一句没接' });
    if (/说短一点/.test(rule) && d.length > 160) conflicts.push({ rule, why: '太长了（' + d.length + ' 字）' });
  }

  // 去重
  const uniq = [];
  const seen = new Set();
  for (const c of conflicts) {
    const k = c.rule + '|' + c.why;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(c);
  }

  if (!uniq.length) return { ok: true, verdict: 'pass', conflicts: [], rules: rules.size, text: '这版可以发：没撞到她的判断。' };
  const suggestion = '按她的判断改：' + uniq.map((c) => c.rule + '（' + c.why + '）').join('；');
  return { ok: false, verdict: 'revise', conflicts: uniq, rules: rules.size, suggestion, text: suggestion };
}

/**
 * 思维自己的升级：不靠换模型，也不靠再训练。
 * 每日跑一次：没被用到的经验慢慢降权，同类重新压原则，弱原则淘汰。
 */
export function evolveThinking(brain, { now = Date.now() } = {}) {
  const t = initThinking(brain);
  let decayed = 0;
  for (const e of t.experiences) {
    if (e.status !== 'active') continue;
    const ageDays = Math.max(0, (now - Number(e.at ?? now)) / DAY);
    if (ageDays < 30) continue;
    const drop = Math.min(0.15, (ageDays / 365) * 0.1);
    const next = Math.max(0.2, Number(e.confidence ?? 0.35) - drop);
    if (next < Number(e.confidence ?? 0.35)) { e.confidence = Number(next.toFixed(3)); decayed += 1; }
  }
  consolidate(brain);
  // 原则/观点也会随时间变弱；不是只增不减的记账本
  for (const p of t.principles) {
    if (p.status !== 'active') continue;
    const ageDays = Math.max(0, (now - Number(p.at ?? now)) / DAY);
    if (ageDays < 30) continue;
    const drop = Math.min(0.15, (ageDays / 365) * 0.1);
    p.confidence = Number(Math.max(0.2, Number(p.confidence ?? 0.5) - drop).toFixed(3));
  }
  for (const o of t.opinions) {
    if (o.status !== 'active') continue;
    const ageDays = Math.max(0, (now - Number(o.at ?? now)) / DAY);
    if (ageDays < 30) continue;
    const drop = Math.min(0.15, (ageDays / 365) * 0.1);
    o.confidence = Number(Math.max(0.2, Number(o.confidence ?? 0.5) - drop).toFixed(3));
  }
  let retired = 0;
  for (const p of t.principles) {
    if (p.status === 'active' && Number(p.confidence ?? 0) < 0.35) { p.status = 'stale'; retired += 1; }
  }
  let opinionsRetired = 0;
  for (const o of t.opinions) {
    if (o.status === 'active' && Number(o.confidence ?? 0) < 0.35) { o.status = 'stale'; opinionsRetired += 1; }
  }
  const opinions = t.opinions.filter((o) => o.status === 'active').length;
  return { ok: true, decayed, retired, opinionsRetired, principles: t.principles.filter((p) => p.status === 'active').length, opinions };
}

/* ── 指标 ─────────────────────────────────────────────── */
export function thinkingMetrics(brain) {
  const t = initThinking(brain);
  const m = t.metrics;
  const active = t.experiences.filter((e) => e.status === 'active').length;
  const principles = t.principles.filter((p) => p.status === 'active').length;
  const opinions = t.opinions.filter((o) => o.status === 'active').length;
  const coverage = m.turns ? Number((m.recorded / m.turns).toFixed(3)) : 0;
  const adh = Number(m.adherenceWins ?? 0) + Number(m.adherenceLosses ?? 0);
  return {
    ...m,
    active,
    principles,
    opinions,
    assets: active + principles * 2 + opinions * 3,
    coverage,
    adherenceRate: adh ? Number((Number(m.adherenceWins ?? 0) / adh).toFixed(3)) : 0,
    lastAdherence: t.adherenceLog?.length ? t.adherenceLog[t.adherenceLog.length - 1] : null,
    reuseRate: m.turns ? Number(Math.min(1, m.reuse / m.turns).toFixed(3)) : 0,
    editRate: m.turns ? Number((m.edits / m.turns).toFixed(3)) : 0,
    degraded: m.turns >= 10 && coverage < 0.5,
  };
}

export function thinkingSummary(brain) {
  const t = initThinking(brain);
  const m = thinkingMetrics(brain);
  const lines = [
    `经验 ${m.active} 条（累计生成 ${m.created}）· 模型 ${t.profile.model || '未登记'}${t.profile.stale ? '（待重新验证）' : ''}`,
    `轮次 ${m.turns} · 学习覆盖率 ${(m.coverage * 100).toFixed(1)}% · 改写率 ${(m.editRate * 100).toFixed(1)}% · 复用率 ${(m.reuseRate * 100).toFixed(1)}%`,
    `原则 ${m.principles} 条 · 观点 ${m.opinions} 条 · 思维资产 ${m.assets}`,
    `思维注入 ${m.adherenceTurns ?? 0} 轮 · 采纳 ${m.adherenceWins ?? 0} · 撞规则 ${m.adherenceLosses ?? 0} · 空窗 ${m.adherenceEmpty ?? 0} · 过期 ${m.adherenceStale ?? 0} · 采纳率 ${(Number(m.adherenceRate ?? 0) * 100).toFixed(1)}%`,
  ];
  if (m.degraded) lines.push('⚠️ 宿主大部分轮次没给草稿，她学不到东西（覆盖率 <50%）');
  return lines.join('\n');
}

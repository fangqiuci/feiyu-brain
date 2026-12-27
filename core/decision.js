// 判断动作（3.6.1，L3-②）
//
// 把意愿、德行、情绪、推演收拢成一个可说出口的选择：
//   reply / maybe / hold
// 并留下决策日志：她当时为什么这么定。
// 不是“替模型写台词”，是让判断有对象、有理由、可复盘。

import { desireToReply } from './desire.js';
import { biasOf } from './virtue.js';
import { imagine as fantasyImagine } from './fantasy.js';
import { bondOf } from './bond.js';

const ACTION = { yes: 'reply', maybe: 'maybe', no: 'hold' };
const LOG_MAX = 20;

function clip(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

export function ensureDecision(brain) {
  if (!brain) return null;
  if (!brain.decision || typeof brain.decision !== 'object') brain.decision = {};
  const d = brain.decision;
  d.log = Array.isArray(d.log) ? d.log.slice(-LOG_MAX) : [];
  d.last = d.last && typeof d.last === 'object' ? d.last : null;
  return d;
}

/**
 * 形成一次判断。
 * @param {object} brain
 * @param {{who?:string,text?:string,audience?:string,isAtMe?:boolean,sender?:string}} cue
 */
export function decide(brain, cue = {}, now = Date.now()) {
  // 入参守卫：模块对象/冻结对象/只读代理会在这里得到明确错误，而不是在 ensureVirtue 里炸栈。
  try {
    if (!brain || typeof brain !== 'object' || Array.isArray(brain) || !Object.isExtensible(brain)) {
      return { ok: false, code: 'E_ARGS', error: 'decide 需要一颗可写的 brain 对象（ensureBrain/createBrain 返回的），不能传模块/null/冻结对象。', text: 'decide 需要一颗可写的 brain 对象。' };
    }
  } catch (e) {
    return { ok: false, code: 'E_ARGS', error: 'decide 的 brain 参数不可用：' + (e?.message ?? e), text: 'decide 需要一颗可写的 brain 对象。' };
  }
  try {
    return decideCore(brain, cue, now);
  } catch (e) {
    return { ok: false, code: 'E_ARGS', error: 'decide 需要一颗可写的 brain 对象：' + (e?.message ?? e), text: 'decide 需要一颗可写的 brain 对象。' };
  }
}

function decideCore(brain, cue = {}, now = Date.now()) {
  const who = String(cue?.who ?? cue?.sender ?? '');
  const text = String(cue?.text ?? '');
  const abnormal = text.length > 1000 || /(.)\1{30,}/.test(text);
  const sender = who || '';
  const relay = bondOf(brain.memory, sender);
  const desire = desireToReply({
    traits: brain.persona?.traits ?? {},
    affect: brain.affect ?? null,
    memory: brain.memory ?? null,
    text,
    sender,
    audience: cue?.audience ?? 'group',
    isAtMe: Boolean(cue?.isAtMe),
    relation: brain.relation ?? null,
    bond: relay,
    virtue: biasOf(brain),
  });
  const f = fantasyImagine(brain, {
    who,
    text,
    target: {
      p: Number(relay?.score ?? 0.5),
      grudge: Number(brain.meta?.grudges?.[who]?.level ?? 0),
      mood: 0,
      bond: Math.min(1, Number(relay?.score ?? 0.4)),
    },
  });
  const action = ACTION[desire.reply] ?? 'maybe';
  const move = f?.pick?.move ?? (f?.unsure ? '还没想好' : '沉默');
  const confidence = abnormal ? 0.25 : Number((desire.score * 0.55 + Number(f?.confidence ?? 0.5) * 0.45).toFixed(2));
  const reasons = [desire.reason, f?.pick ? `推演想${f.pick.move}` : '', biasOf(brain).note].filter(Boolean);
  const record = {
    at: now,
    who: clip(who, 24),
    text: clip(text, 100),
    action,
    move,
    confidence,
    reasons,
    factors: {
      desire: Number(desire.score ?? 0),
      virtue: Number(desire.factors?.virtue ?? 0),
      fantasy: Number(f?.confidence ?? 0),
      tone: Number(desire.factors?.tone ?? 0),
    },
    abnormal,
    unsure: Boolean(f?.unsure || abnormal),
  };
  const store = ensureDecision(brain);
  store.last = record;
  // 同一句话反复 wake 不该把 20 条日志刷成同一行；只有判断真的变了才追加。
  const prev = store.log[store.log.length - 1];
  const same = prev && prev.who === record.who && prev.text === record.text
    && prev.action === record.action && prev.move === record.move
    && prev.confidence === record.confidence && JSON.stringify(prev.reasons) === JSON.stringify(record.reasons);
  if (!same) store.log = [...store.log, record].slice(-LOG_MAX);
  return record;
}

export function decisionLine(brain) {
  const d = brain?.decision?.last;
  if (!d) return '';
  if (d.abnormal) return '【判断】输入太长/太重复，我先不装懂（没想好）';
  const why = Array.isArray(d.reasons) && d.reasons.length ? `，因为${d.reasons.slice(0, 2).join('；')}` : '';
  return `【判断】这句我想${d.action === 'reply' ? '回' : d.action === 'maybe' ? '再看看' : '先不回'}；${d.move}，把握 ${Math.round(Number(d.confidence ?? 0) * 100)}%${why}`;
}

export function decisionOf(brain) {
  const d = ensureDecision(brain);
  return d ? JSON.parse(JSON.stringify({ last: d.last, log: d.log })) : { last: null, log: [] };
}

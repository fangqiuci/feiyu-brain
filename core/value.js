// 好坏判断 + 拿不准的"待定"
//
// 她只有经历，没有阅历。
// 所以判断分三种依据，置信度天差地别：
//
//   经历过（高）  —— 类似的事我遇过，我记得结果
//   对人（中）    —— 这个人我认识，账上记着
//   猜的（低）    —— 只有词表：骂=坏、谢=好
//
// 置信度低的时候，正确的做法不是猜，是**挂起**：
// 记一条待定，问她该问的人，或者等下次相似经历再说。

const GOOD_WORDS = /(谢谢|辛苦|抱抱|想你|请你吃|关心|担心|照顾|帮忙|厉害|真好|喜欢)/;
const BAD_WORDS = /(废物|垃圾|滚|傻|蠢|恶心|闭嘴|没用|去死|讨厌)/;

/**
 * @returns {{ good:number, confidence:number, basis:string, pending:boolean }}
 *   good: -1（很坏）~ +1（很好）
 */
export function judgeValue(brain, { who = '', text = '', valence = 0 } = {}) {
  const t = String(text ?? '');
  // 骂人的"道歉"（对不起你算什么东西）：直接判恶意，不要再挂起问主人
  const SEVERE = /(废物|垃圾|去死|滚蛋|恶心|贱|傻逼|白痴|威胁|弄死|滚出去|不配|算什么东西|算老几|什么玩意)/;
  if (SEVERE.test(t) && /(对不起|抱歉)/.test(t)) {
    return { good: -0.8, confidence: 0.8, basis: '嘴上道歉，话里带刺', pending: false };
  }
  const v = Number(valence) || 0;
  const clues = [];

  /* ⓪ 主人教过吗：同一句/相似句 → 直接沿用他的判断 */
  try {
    const lessons = brain?.meta?.valueLessons ?? [];
    for (const L of lessons) {
      const t0 = String(L?.text ?? '');
      if (!t0) continue;
      const same = t0 === t || (t0.length >= 6 && t.length >= 6 && bigramSim(t0, t) >= 0.6);
      if (same) return { good: Number(L.good) || 0, confidence: 0.9, basis: '主人教过', pending: false };
    }
  } catch { /* 忽略 */ }

  /* ① 经历过吗：检索相似记忆 */
  let exp = 0;
  let expCount = 0;
  try {
    const eps = brain?.memory?.episodes ?? [];
    for (const e of eps.slice(-60)) {
      const w = String(e?.what ?? e?.text ?? '');
      if (!w || w.length < 2) continue;
      const shared = [...new Set(w)].filter((ch) => t.includes(ch)).length;
      if (shared >= Math.min(3, Math.ceil(t.length / 3))) {
        expCount += 1;
        exp += Number(e?.outcome === 'bad' ? -1 : e?.emotionalWeight ? Math.sign(-(e.emotionalWeight) * -1) : 0);
      }
    }
  } catch { /* 检索失败就当没经历 */ }

  /* ② 这个人：账 + 印象 */
  let person = 0;
  try {
    const g = Number(brain?.meta?.grudges?.[who]?.level ?? 0);
    const p = Number(brain?.meta?.targets?.[who]?.p ?? 0.5);
    person = (p - 0.5) * 2 - g * 1.2;
  } catch { /* 忽略 */ }

  /* ③ 词表 */
  let lex = 0;
  if (GOOD_WORDS.test(t)) lex += 0.5;
  if (BAD_WORDS.test(t)) lex -= 0.7;

  const base = v * 0.7 + lex * 0.6 + person * 0.4;
  const good = Math.max(-1, Math.min(1, base));

  // 置信度：有相似经历 > 认识这个人 > 只靠词表
  let confidence = 0.35;
  if (lex) { clues.push('词表'); confidence += Math.min(0.2, Math.abs(lex)); }
  if (expCount >= 1) { confidence += 0.25 + Math.min(0.2, expCount * 0.05); clues.push(`遇过 ${expCount} 次类似的事`); }
  if (Math.abs(person) > 0.15) { confidence += 0.2; clues.push('这个人我有数'); }
  if (Math.abs(v) > 0.5) { confidence += 0.15; clues.push('当下感受很明确'); }
  confidence = Math.min(1, Number(confidence.toFixed(2)));

  const basis = clues.join('、') || '没什么依据';
  return { good: Number(good.toFixed(3)), confidence, basis, pending: confidence < 0.4 };
}

const STORE_MAX = 20;

/** 挂起：记一条"我看到一件事，但拿不准好坏" */
export function pendJudgment(brain, { who = '', text = '', good = 0, now = Date.now() } = {}) {
  brain.meta = brain.meta ?? {};
  brain.meta.pending = Array.isArray(brain.meta.pending) ? brain.meta.pending : [];
  if (brain.meta.pending.some((p) => p.who === who && p.text === text)) return null;
  const rec = {
    id: 'pj_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 5),
    who, text: String(text).slice(0, 60), guess: good, at: now,
  };
  brain.meta.pending.push(rec);
  if (brain.meta.pending.length > STORE_MAX) brain.meta.pending = brain.meta.pending.slice(-STORE_MAX);
  return rec;
}

/** 主人表态后，把它变成经验（教训） */
export function settleJudgment(brain, id, { good = 0 } = {}, now = Date.now()) {
  brain.meta = brain.meta ?? {};
  const list = brain.meta.pending ?? [];
  const p = list.find((x) => x.id === id);
  if (!p) return { ok: false, reason: '没有这条待定' };
  brain.meta.valueLessons = Array.isArray(brain.meta.valueLessons) ? brain.meta.valueLessons : [];
  brain.meta.valueLessons.push({ who: p.who, text: p.text, good: Number(good), at: now, from: '主人' });
  if (brain.meta.valueLessons.length > 50) brain.meta.valueLessons = brain.meta.valueLessons.slice(-50);
  brain.meta.pending = list.filter((x) => x.id !== id);
  return { ok: true, who: p.who, good: Number(good) };
}

export function pendingJudgments(brain) {
  return brain?.meta?.pending ?? [];
}

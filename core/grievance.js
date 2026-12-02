// 记仇 / 道歉 / 消退
//
// 人不是"被骂完就忘"，也不是"记一辈子"。
//
// 规则：
//   ① 先判断严重程度 —— 玩笑和羞辱不是一回事
//   ② 严重的，记很久（记忆更牢、见到这个人情绪就偏）
//   ③ 轻的，几天自己就淡了，但"看他不爽"会留着
//   ④ 只有两条路能让它真的消退：对方道歉（她认），或者她自己愿意放下
//
// 这不是"情绪"，是"对某个人的账"。

import { judgeApology, apologyEffect, learnApologyLesson } from './apology.js';
import { settleJudgment } from './value.js';

const DAY = 86400000;

/** 侮辱/威胁类：把严重度往上抬 */
const SEVERE_RE = /(废物|垃圾|去死|滚蛋|恶心|贱|傻逼|白痴|威胁|弄死|滚出去|不配|算什么东西|算老几|什么玩意)/;
/** 玩笑/调侃类：往下压 */
const JOKE_RE = /(开玩笑|逗你|哈哈|随便说说|别当真|玩笑)/;
/** 道歉类 */
const APOLOGY_RE = /(对不起|抱歉|我错了|别生气|原谅我|是我不好|不该那样|我道歉)/;

/** 亲密度越高，同一句话伤得越深 */
function closenessFactor(brain, who = '') {
  try {
    const addr = brain?.relation?.address;
    if (addr && who === addr) return 1.35;
    const bond = brain?.memory?.impressions?.[who];
    const count = Number(bond?.count ?? 0);
    if (count >= 20) return 1.2;
    if (count >= 5) return 1.1;
    return 1;
  } catch { return 1; }
}

/**
 * 判断这件事有多严重（0~1）。
 *
 * @param {object} o { who, text, valence, intensity, expectation }
 */
export function assessSeverity(brain, { who = '', text = '', valence = 0, intensity = 0.5 } = {}) {
  const t = String(text ?? '');
  // 带脏字的"道歉"不算道歉：对不起 + 你算什么东西 是骂人
  if (judgeApology(t).isApology && !SEVERE_RE.test(t)) return { severity: 0, apology: true };

  const v = Number(valence) || 0;
  let s = Math.abs(v) * 0.6 + Math.min(1, Number(intensity) || 0.5) * 0.4;
  const severe = SEVERE_RE.test(t);
  const isJoke = JOKE_RE.test(t);
  const jokes = Number(brain?.meta?.jokeCounts?.[who] ?? 0);
  let jokePattern = false;

  // 真玩笑阶段（前两次）：就算带脏字，也当玩笑 —— 朋友之间嘴上不干净很常见
  if (isJoke && jokes < 3) {
    return { severity: Math.min(0.2, s), apology: false, jokePattern: false };
  }

  if (severe) s += 0.25;
  if (isJoke) {
    // 第 3 次起：以玩笑为名的贬低
    s = Math.max(s, severe ? 0.45 : 0.3);
    jokePattern = true;
  }
  // 只有"明确是好事"才打折；valence 没传（0）不等于好事
  if (v > 0.1) s *= 0.3;
  // 骂人本身就是负向：非玩笑场合，光凭字面也得算一笔账
  if (severe && v <= 0 && !isJoke) s = Math.max(s, 0.45);
  s *= closenessFactor(brain, who);
  s = Math.max(0, Math.min(1, s));
  return { severity: Number(s.toFixed(3)), apology: false, jokePattern };
}

/** 半衰期：越严重，退得越慢 */
export function grudgeHalfLifeDays(level) {
  const l = Number(level) || 0;
  if (l >= 0.7) return 90;   // 羞辱级：三个月
  if (l >= 0.45) return 30;  // 很过分：一个月
  if (l >= 0.25) return 10;  // 不爽：十天
  return 3;                   // 小事：三天
}

function decayedLevel(rec, now) {
  const level = Number(rec?.level ?? 0);
  const at = Number(rec?.at ?? now);
  const hl = grudgeHalfLifeDays(level);
  const days = Math.max(0, (now - at) / DAY);
  return Number((level * Math.pow(0.5, days / hl)).toFixed(4));
}

/** 记一笔账（同一人取最高，不叠加） */
export function fileGrievance(brain, who, severity, what = '', now = Date.now()) {
  const name = String(who ?? '').trim();
  const s = Number(severity) || 0;
  if (!name || s < 0.25) return null;
  brain.meta = brain.meta ?? {};
  brain.meta.grudges = brain.meta.grudges ?? {};
  const prev = brain.meta.grudges[name];
  const keep = Math.max(decayedLevel(prev, now), s);
  const rec = {
    level: Number(keep.toFixed(4)),
    peak: Math.max(Number(prev?.peak ?? 0), s),
    at: now,
    what: String(what ?? '').slice(0, 60),
    forgiven: prev?.forgiven === true && keep < s,
    apologies: Number(prev?.apologies ?? 0),
  };
  brain.meta.grudges[name] = rec;
  return rec;
}

/** 现在这个人还让她多难受（已按时间衰减） */
export function grudgeLevel(brain, who, now = Date.now()) {
  const rec = brain?.meta?.grudges?.[String(who ?? '')];
  if (!rec) return 0;
  if (rec.forgiven) {
    // 和解之后只剩"想起还有点堵"，衰减快十倍
    const l = Number(rec.level) || 0;
    const days = Math.max(0, (now - Number(rec.at ?? now)) / DAY);
    return Number((l * Math.pow(0.5, days / 1)).toFixed(4));
  }
  return decayedLevel(rec, now);
}

/** 看到这个人时，情绪起点偏多少 */
export function grudgeMoodOffset(brain, who, now = Date.now()) {
  const l = grudgeLevel(brain, who, now);
  if (l < 0.05) return { p: 0, a: 0 };
  return { p: Number((-l * 0.35).toFixed(3)), a: Number((l * 0.2).toFixed(3)) };
}

/** 道歉：记下来，但不立刻全消（人不会因为一句对不起就好了） */
export function noteApology(brain, who, text = '', now = Date.now()) {
  const name = String(who ?? '').trim();
  brain.meta = brain.meta ?? {};
  brain.meta.grudges = brain.meta.grudges ?? {};
  const rec = brain.meta.grudges[name];
  if (!rec) return { ok: false, reason: '本来也没记他的账' };

  const judge = judgeApology(text, { lessons: brain.meta?.apologyLessons ?? [], who: name });
  const level = decayedLevel(rec, now);
  const eff = apologyEffect(level, judge);
  rec.apologies = Number(rec.apologies ?? 0) + 1;
  rec.level = Number(eff.level.toFixed(4));
  rec.at = now;
  rec.forgiven = false;
  rec.lastApology = { text: String(text).slice(0, 40), sincerity: judge.sincerity, perceived: judge.perceived };

  // 拿不准：记一条"想问你"，等主人拍板
  let asked = false;
  if (judge.perceived === '说不准') {
    brain.meta.questions = Array.isArray(brain.meta.questions) ? brain.meta.questions : [];
    if (!brain.meta.questions.some((q) => q.who === name && !q.answered)) {
      brain.meta.questions.push({
        id: 'q_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
        kind: 'apology',
        who: name,
        text: String(text).slice(0, 60),
        sincerity: judge.sincerity,
        at: now,
        answered: false,
      });
      asked = true;
    }
  }

  return {
    ok: true,
    left: Number(rec.level.toFixed(3)),
    apologies: rec.apologies,
    perceived: judge.perceived,
    effect: eff.effect,
    asked,
  };
}

/** 她拿不准的事（道歉真假之类） */
export function questionsOf(brain) {
  return (brain?.meta?.questions ?? []).filter((q) => !q.answered);
}

/** 主人回答了：接受=当真，不接受=当敷衍 */
export function answerQuestion(brain, id, { accept = true } = {}, now = Date.now()) {
  brain.meta = brain.meta ?? {};
  const q = (brain.meta.questions ?? []).find((x) => x.id === id);
  if (!q) return { ok: false, reason: '没有这个问题' };
  q.answered = true;
  q.answer = accept ? 'accept' : 'reject';
  q.answeredAt = now;
  const rec = brain.meta.grudges?.[q.who];
  if (rec && q.kind === 'apology') {
    const level = decayedLevel(rec, now);
    // 主人说"不算真心" → 记成教训，下次同款她自己认得出来
    if (!accept) {
      const L = learnApologyLesson(brain, q.who, q.text, now);
      if (L) q.learned = L.kw;
    }
    rec.level = Number(((accept ? level * 0.45 : Math.min(1, level * 1.1))).toFixed(4));
    rec.at = now;
    rec.forgiven = false;
    rec.lastApology = { ...(rec.lastApology ?? {}), asked: true, accept };
  }
  return { ok: true, who: q.who, accept };
}

/** 真的放下（道歉过 + 又有了好的来往，或她自己想通） */
export function forgive(brain, who, { reason = '' } = {}, now = Date.now()) {
  const name = String(who ?? '').trim();
  const rec = brain?.meta?.grudges?.[name];
  if (!rec) return { ok: false, reason: '没有这笔账' };
  rec.forgiven = true;
  rec.at = now;
  rec.level = Number((decayedLevel(rec, now) * 0.3).toFixed(4));
  rec.forgiveReason = String(reason).slice(0, 40);
  return { ok: true, left: rec.level };
}

/** 全部账（按当前衰减后的值） */
export function grudgesOf(brain, now = Date.now()) {
  const out = [];
  for (const [who, rec] of Object.entries(brain?.meta?.grudges ?? {})) {
    const level = grudgeLevel(brain, who, now);
    if (level < 0.02) continue;
    out.push({
      who,
      level,
      forgiven: rec.forgiven === true,
      what: rec.what ?? '',
      days: Math.round((now - Number(rec.at ?? now)) / DAY),
    });
  }
  return out.sort((a, b) => b.level - a.level);
}

/**
 * 统一收件箱：所有"我拿不准、想问你"的事放一张表。
 *
 * 以前分两套（questions 道歉 / pending 好坏），宿主得记两个入口。
 * 现在只有一套，内部还是按 kind 走各自的处理逻辑。
 */
export function inboxOf(brain, now = Date.now()) {
  const out = [];
  for (const q of (brain?.meta?.questions ?? [])) {
    if (q.answered) continue;
    out.push({ id: q.id, kind: 'apology', who: q.who, text: q.text, at: q.at, sincerity: q.sincerity });
  }
  for (const p of (brain?.meta?.pending ?? [])) {
    out.push({ id: p.id, kind: 'value', who: p.who, text: p.text, at: p.at, guess: p.guess });
  }
  return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
}

/**
 * 回答收件箱里的一条。
 *
 * apology: accept（true 真心 / false 假）
 * value:   good（-1 恶意 / 0 中性 / 1 好意）
 */
export function answerInbox(brain, id = '', { accept = true, good = 0 } = {}, now = Date.now()) {
  const q = (brain?.meta?.questions ?? []).find((x) => x.id === id && !x.answered);
  if (q) {
    const r = answerQuestion(brain, id, { accept }, now);
    return { ...r, kind: 'apology', text: r.ok ? `记下了：${q.who} 的道歉${accept ? '算真心' : '不算真心'}。` : r.reason };
  }
  const p = (brain?.meta?.pending ?? []).find((x) => x.id === id);
  if (p) {
    const r = settleJudgment(brain, id, { good }, now);
    const n = Number(good);
    return { ...r, kind: 'value', text: `记下了：${p.who} 那件事算${n > 0 ? '好意' : n < 0 ? '恶意' : '中性'}。` };
  }
  return { ok: false, reason: '没有这条问题（可能已经答过）' };
}

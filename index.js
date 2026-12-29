import { execFileSync } from 'node:child_process';
// 对外只有几个方法：出生 / 取 brief / 唤醒 / 观察 / 结算 / 快照。
//
// 两种用法：
//   ① 对象式（推荐给新用户）：createBrain({...}).wake(event)
//   ② 函数式（兼容老桥接）：wakeLine(id, cue) / observe(id, ev)
//
// 大脑不发送任何东西——发送是"身体"的事。这里只产出文本和记录。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { birthFromCard, lintCard, TRAIT_LEXICON } from './core/extract.js';
import { brief, decay, evolve, shed, weightReport, shellSummary, recentShift, speechProfile, firstShedDayFor } from './core/persona.js';
import { styleVector, flowLevel, flowName, hashTraits, mulberry32 } from './core/derive.js';
import { createBody, chooseBody, bodyLine, canDo, hasCapability, CAPABILITY, BODY_KINDS, BODY_PROFILES, recordAction } from './core/body.js';
import { moodResidue } from './core/clock.js';
import { ensureTemperament, temperIntensity, temperamentHalfLife, recordTemperament, driftTemperament, temperamentState as temperamentStateOf } from './core/temperament.js';
import { DEFAULT_TZ, timeParts, todayInfo, festivalsFor, isTimeQuestion } from './core/calendar.js';
import { DEFAULT_ROLE_NAME, DEFAULT_ROLE_CARD } from './core/default-role.js';
import { expressiveness, expressLine, topicFit } from './core/audience.js';
import { desireToReply, desireLine } from './core/desire.js';
import { motivation, behaviorVector, DIMS } from './core/need.js';
import { initiative } from './core/initiative.js';
import { pulse as heartbeatPulse, markDone, dropThought, topThought, thoughtLine, boredomGrowth, ACTION_MIN_INTENSITY } from './core/heartbeat.js';
import { makePlan, stepPlan, finishPlan } from './lib/plan.mjs';
import { buildIntent } from './lib/intent.mjs';
import { recordAttempt, trialStats, rankInKind } from './core/trial.js';
import { listCapabilities, useBrain } from './lib/capabilities.mjs';
import { effectiveTaste as appEffectiveTaste } from './core/apps.js';
import { expectSomething, fulfillSomething, settleExpectations, pendingExpectations, unmetExpectations, expectationLine, expectationMood } from './core/expectation.js';
import { openThread, closeThread, decayThreads, topThreads, threadLine, pickReasonToSpeak } from './core/threads.js';
import { emptyHormones, decayHormones, occAppraise, pushHormones, hormonesToPad, tagsFrom, configureHormones, HORMONES } from './core/hormone.js';
import * as expression from './core/expression.js';
import { queryArchive } from './core/archive-index.js';
import { emptyMemory, addEpisode, addImagination, recall, settle, retrieve, touchByIds, distillGists, distillUmbrellas, nameFaded, detectRepeat, markImportant, markImportantByTopic, isRepeatNoise, textSimilarity, IMPORTANT_REPEAT, IMPORTANT_WINDOW_DAYS, setMemoryTiming, memoryTiming } from './core/memory.js';
import { addBond, bondDelta, bondOf, bondLine, decayBonds, bondSensitivity, markBondAbsent, clearBondAbsent, bondAbsentOf, ABSENT_MIN_TIER, BOND_TIERS, BOND_MAX } from './core/bond.js';
import { learnConcept, conceptOf, conceptAnswer, conceptsIn, makeQuestion } from './core/concept.js';
import { composeNarrative, narrativeChanged, NARRATIVE_MAX } from './core/self.js';
import { recordContinuity, continuityLine } from './core/self-continuity.js';
import { decide, decisionLine, decisionOf as decisionSnapshot } from './core/decision.js';
export { decide };
import { createContract, markAbsent as markAbsentContract, clearAbsent as clearAbsentRelation, relationLine, isAbsent } from './core/relation.js';
import { attribute, LABELS } from './core/attribution.js';
import { check } from './core/invariants.js';

/** 卡住了：记一条，别装作没事 */
function noteStuck(brain, { what = '', reason = '' } = {}, now = Date.now()) {
  try {
    brain.meta = brain.meta ?? {};
    brain.meta.stuck = {
      what: String(what || brain.meta.stuck?.what || '有件事').slice(0, 50),
      reason: String(reason || '').slice(0, 40),
      at: now,
    };
  } catch { /* 记不下不影响主流程 */ }
}

/** 事情办了：清掉"卡住" */
function clearStuck(brain) {
  try { if (brain.meta?.stuck) delete brain.meta.stuck; } catch { /* 忽略 */ }
}
import { judgeValue, pendJudgment, settleJudgment, pendingJudgments } from './core/value.js';
import {
  ensureVirtue, virtueLine, biasOf as virtueBias, recordDeed, detectDeed, recentDeeds, guiltOf,
  computeVirtueDrift, applyVirtueDrift, needVirtueDrift, VIRTUE_INTERVAL,
} from './core/virtue.js';
import {
  imagine as fantasyImagine, commitFantasy, settleFantasy, fantasyLine, fantasyStats, daydream as fantasyDaydream,
  MOVES as FANTASY_MOVES,
} from './core/fantasy.js';
import {
  imagineSelf as imagineSelfCore, selfImagineLine as selfImagineLineCore,
  selfImagineState as selfImagineStateCore,
} from './core/self-imagination.js';
import {
  initThinking, learnTurn as learnTurnRaw, retrieveThinking, thinkingSection,
  THINK_STATIC, THINK_LIMITS,
  coldStartDilemmas, coldStartFor as coldStartForRaw, absorbColdStart, migratePlan, migrateSubmit,
  thinkingMetrics, thinkingSummary, recordModel as recordModelRaw,
  mergeThinking, noteThinkingOutcome as noteThinkingOutcomeCore,
  consolidate,
  reviewDraft,
  evolveThinking,
  scopePhrase,
} from './core/thinking.js';
import { heardPhrase, buildNodes, renderHtml, isDestroyedGlobal, markDestroyedGlobal, takeUseToken, peekUseTokens } from './lib/starmap.mjs';
import { ingestObservation, writeClaim, setMemoryV2, disableMemoryV2, dropMemoryV2, memoryV2Status, assembleMemoryContext, memoryV2Enabled, memoryV2Mode } from './core/memory-v2.js';
import { searchMemoryV2 } from './core/memory-v2-index.js';
import { sidebarHtml } from './lib/panel.mjs';
import { chooseRetort, recordRetortOutcome } from './core/retort.js';
import { assessSeverity, fileGrievance, noteApology, forgive as forgivePerson, grudgeLevel, grudgeMoodOffset, grudgesOf, questionsOf, answerQuestion, inboxOf, answerInbox } from './core/grievance.js';
import { computeDrift, applyDrift, biasOf, DRIFT_INTERVAL } from './core/drift.js';
import { toCue, toObservation, shouldObserve, normalizeEvent, keywords } from './core/event.js';
import * as emotion from './core/emotion.js';
import { makeCard, addCard, shouldCompact } from './core/memory.js';
import { parseAny, dedupe, MIGRATE_FORMATS } from './core/migrate.js';
import { dayKey, dayDigest } from './core/diary.js';
import { driverFor } from './core/driver.js';
import {
  recordSeen, recallApp, appTaste, appSummary, similarSeen, emptyApps, recordInteraction, recentInteractions,
  priorTaste, effectiveTaste, nudgeTraits, chooseApp, chooseContent, AFFINITY, APP_AFFINITY,
} from './core/apps.js';
import {
  ROOT, loadBrain, saveBrain, scheduleSave, flushPending, appendAudit, readAudit, listBrains,
  setDataDir, setRoleDir, dataDir, roleDir, brainDir, dataDirSource, isDataDirInsidePackage, otherBrainRoots,
  setEpisodeWindow, episodeWindow, readYear, listYears, rotateArchive, withLock, assertSafeBrainId,
  cardHash, readThinkingFile, writeThinkingFile, thinkingFile,
  appendYearShard,
} from './store.js';

const DEFAULT_ID = 'default';
const cache = new Map();

/**
 * 这一份代码是什么版本 —— 内测要能报版本号，否则"我这边有问题"没法定位。
 * 读不到就当 'unknown'，绝不能因为 package.json 坏了让整个插件起不来。
 */
export const VERSION = (() => {
  try {
    const raw = fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8');
    return String(JSON.parse(raw).version ?? 'unknown');
  } catch { return 'unknown'; }
})();

/* 全局开关（configure 改） */
let shadowMode = false;        // 影子模式：算但不写人设，全记进 shadow.jsonl
let ttlPolicy = 'curve';       // hard | summarize | archive | curve | off（10 年档默认 curve）
let moodPolicy = 'brain';      // 情绪双源：brain（脑说了算）| host（宿主说了算）| blend（各一半）
let compressDays = 90;          // 完整期：90 天没人提 → 压成卡片（10 年档）
let forgetDays = 3650;          // 卡片期：10 年没人提 → 遗忘（10 年档）
let curveHalfLifeDays = 730;    // 曲线模式（10年档）：14 天保鲜 + 2 年半衰，2 年仍有原文
let curveGraveDays = 3650;      // 曲线模式：10 年进墓地（带 14 天保鲜也到点）
let curveGraceDays = 14;        // 曲线模式：前 14 天 R=1，第 15 天开始衰减
let briefChars = 300;
let briefRules = 0.25;   // 规章在 brief 里的配额；0 = 一条都不要          // 「此刻的她」多长；老鱼可以调大
let maxEpisodes = 5000;        // 脑里最多存多少条，超了最老的压卡片
let thinkingPolicy = 'standard'; // compact 1 / standard 2 / deep 3 条动态规则
const THINKING_MAX_CHARS = 180;  // 静态协议 + 动态规则硬上限，避免 thinking 和 persona 抢预算
const MEMORY_WAKE_MAX_CHARS = 220; // 「想到的」注入上限：保留高优先级记忆，避免挤满唤醒预算

function nowMs() {
  return Date.now();
}

/** observe 的事件时间：历史导入必须用当时的 at/time，而不是观察发生时的墙钟。 */
function eventTimeOf(event) {
  const n = Number(event?.at ?? event?.time);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : nowMs();
}

/** 同一条警告只打一次，别刷屏 */
const warnedOnce = new Set();
function logOnce(msg) {
  if (warnedOnce.has(msg)) return;
  warnedOnce.add(msg);
  try { console.warn(msg); } catch { /* 没有 console 也不影响 */ }
}

/**
 * 宿主初始化：指定数据目录和角色卡目录。
 *
 *   configure({ dataDir, roleDir })
 *   configure({ shadow: true })      影子模式：observe 只留审计，不动人设、不落盘
 *   configure({ ttlPolicy: 'off' })  hard(默认) | summarize(过期前压卡片) | off(永不遗忘)
 */
/**
 * 宿主初始化。
 *
 *   configure({ dataDir, roleDir })
 *   configure({ shadow: true })           影子模式：算但不写人设，全记进 shadow.jsonl
 *   configure({ ttlPolicy: 'off' })       hard(默认) | summarize | archive | off
 *   configure({ moodPolicy: 'host' })     brain | host | blend
 *
 * 注：老参数名 ttl / mood 仍然认（配置里两种写法都行）。
 *   configure({ compressDays: 30 })       多少天没人提就压扁
 *   configure({ forgetDays: 3650 })        多少天没人提就遗忘
 *   configure({ ttlPolicy: 'curve' })      按曲线平滑降级（10 年档默认）
 *   configure({ curveHalfLifeDays: 730 })  曲线半衰期（天）
 *   configure({ curveGraveDays: 3650 })    曲线进墓地（天）
 *   configure({ briefChars: 300 })        「此刻的她」多长（老鱼可以调到 600）
 *   configure({ maxEpisodes: 5000 })      脑里最多存多少条
 */
export function configure({ id: cfgId = DEFAULT_ID, hormoneMap: hm = null, hormoneHalfLife: hl = null,
  dataDir: d, roleDir: r, shadow, ttl, mood, ttlPolicy: ttlPolicyIn, moodPolicy: moodPolicyIn, briefRules: br,
  compressDays: cd, forgetDays: fd, windowDays: wd, curveHalfLifeDays: ch, curveGraveDays: cg, curveGraceDays: cgd, briefChars: bc, maxEpisodes: me,
  thinkingPolicy: tp,
} = {}) {
  // 配置里常写 ttlPolicy / moodPolicy，老代码写 ttl / mood —— 两个名字都认
  if (ttl === undefined && ttlPolicyIn !== undefined) ttl = ttlPolicyIn;
  if (mood === undefined && moodPolicyIn !== undefined) mood = moodPolicyIn;

  // 激素 → PAD 的映射、各条半衰期：**每条鱼自己的，落盘，留痕**
  if (hm || hl) {
    const b = ensureBrain(cfgId);
    b.persona = b.persona ?? {};
    if (hm) b.persona.hormoneMap = { ...(b.persona.hormoneMap ?? {}), ...hm };
    if (hl) b.persona.hormoneHalfLife = { ...(b.persona.hormoneHalfLife ?? {}), ...hl };
    saveBrain(b);
    appendAudit(b.id, { kind: 'tune', hormoneMap: hm ?? null, hormoneHalfLife: hl ?? null });
  }
  if (d) {
    const beforeDir = dataDir();
    setDataDir(d);
    // 换数据目录 = 换了一群鱼：旧缓存里的脑不属于新目录，必须清掉。
    // 否则同一进程切换 dataDir（测试、宿主多账号）会拿到上一条鱼。
    if (beforeDir !== dataDir()) cache.clear();
  }
  if (r) setRoleDir(r);
  if (typeof shadow === 'boolean') shadowMode = shadow;
  if (ttl && ['hard', 'summarize', 'archive', 'curve', 'off'].includes(ttl)) ttlPolicy = ttl;
  if (mood && ['brain', 'host', 'blend'].includes(mood)) moodPolicy = mood;
  if (Number.isFinite(cd) && cd > 0) compressDays = Math.floor(cd);
  if (Number.isFinite(ch) && ch > 0) curveHalfLifeDays = Math.floor(ch);
  if (Number.isFinite(cg) && cg > curveHalfLifeDays) curveGraveDays = Math.floor(cg);
  if (Number.isFinite(cgd) && cgd >= 0) curveGraceDays = Math.floor(cgd);
  if (Number.isFinite(fd) && fd > compressDays) forgetDays = Math.floor(fd);
  // 经历按年分片：打开时加载最近 windowDays（默认跟 forgetDays 一致）。
  // 10 年档 = 3650 天；想省内存可以把 window 调小，代价是老记忆默认想不起来。
  const win = Number.isFinite(wd) && wd > 0 ? Math.floor(wd) : forgetDays;
  setEpisodeWindow(win);
  // 时长常量跟着配置走（以前写死 21/730，想调只能改代码）
  setMemoryTiming({ fullDays: compressDays, cardDays: forgetDays, longDays: forgetDays });
  if (Number.isFinite(bc) && bc >= 100) briefChars = Math.floor(bc);
  if (br) briefRules = br === 'drop' ? 0 : 0.25;
  if (Number.isFinite(me) && me >= 100) maxEpisodes = Math.floor(me);
  if (tp && Object.prototype.hasOwnProperty.call(THINK_LIMITS, tp)) thinkingPolicy = tp;
}

export function runtimeOptions() {
  return {
    shadow: shadowMode,
    ttlPolicy,
    moodPolicy,
    compressDays,
    forgetDays,
    // 实际生效的时长（可能被 configure 覆盖）与加载窗口
    timing: memoryTiming(),
    curve: { halfLifeDays: curveHalfLifeDays, graveDays: curveGraveDays, graceDays: curveGraceDays },
    windowDays: episodeWindow(),
    briefChars,
    maxEpisodes,
    thinkingPolicy,
    dataDir: dataDir(),
    dataDirSource: dataDirSource(),
    dataDirInsidePackage: isDataDirInsidePackage(),
    roleDir: roleDir(),
  };
}

/**
 * 情绪双源仲裁。
 *
 * 宿主往往已经有自己的情绪系统（比如 state/emotion.json）。两边都能改情绪时必须定个优先级：
 *
 *   brain （默认）  宿主推过来的直接忽略，脑说了算
 *   host          情绪以宿主为准，`feel()` 只算不写
 *   blend         各占一半
 */
export function syncMood(id = DEFAULT_ID, pad = [], { policy } = {}) {
  const brain = ensureBrain(id);
  const p = ['brain', 'host', 'blend'].includes(policy) ? policy : moodPolicy;
  const host = [0, 1, 2].map((i) => {
    const v = Number(pad?.[i]);
    return Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  });

  if (p === 'brain') {
    return { ok: true, ignored: true, policy: p, affect: brain.affect };
  }

  const cur = [Number(brain.affect?.p) || 0, Number(brain.affect?.a) || 0, Number(brain.affect?.d) || 0];
  const next = p === 'host' ? host : cur.map((c, i) => Number(((c + host[i]) / 2).toFixed(4)));

  brain.affect = {
    ...brain.affect,
    p: next[0],
    a: next[1],
    d: next[2],
    moodSource: p,
  };
  saveBrain(brain);
  appendAudit(id, { kind: 'mood-sync', policy: p, pad: next });
  return { ok: true, ignored: false, policy: p, affect: brain.affect };
}

/**
 * 卡里写的偏好，抽成口味的**初值**（先验）。
 *
 * 以前 memory.taste 只由刷视频的 reaction 累加——
 * 新鱼头几十次念头跟她的卡毫无关系，用户第一眼就觉得"这不是我的鱼"。
 */
function seedTasteFromCard(cardText = '') {
  const out = {};
  const lines = String(cardText).split(/\r?\n/);
  let inPref = false;
  for (const line of lines) {
    if (/^#{1,6}\s*(偏好|喜好|喜欢|讨厌|口味)/.test(line)) { inPref = true; continue; }
    if (/^#{1,6}\s/.test(line)) { inPref = false; continue; }
    if (!inPref) continue;
    const t = line.replace(/^[-*+]\s*/, '').trim();
    if (!t) continue;
    const neg = /讨厌|不喜欢|反感|受不了/.test(t);
    // 去掉"喜欢/讨厌"这些词，剩下的短词当口味键
    const body = t.replace(/^(喜欢|爱看|爱|讨厌|不喜欢|反感|受不了)+/, '').trim();
    const words = body.split(/[，,、。；;\s]+/).filter((w) => w.length >= 1 && w.length <= 6);
    for (const w of words) {
      if (/^(视频|东西|的|了|类|那种|这种)$/.test(w)) continue;
      out[w] = neg ? -0.3 : 0.3;
    }
  }
  return out;
}

/** 读角色卡：优先显式名字，否则读 state/current-role.json。 */
export function resolveRoleCard(roleName) {
  let name = roleName;
  if (!name) {
    try {
      const stateFile = path.join(dataDir(), 'current-role.json');
      // 记事本会写 BOM，先剥掉再解析
      const raw = fs.readFileSync(stateFile, 'utf8').replace(/^\uFEFF/, '');
      name = JSON.parse(raw).role;
    } catch {
      name = null;
    }
  }
  // 没写 current-role.json 时别直接放弃：roles/ 里只有一张卡，那就是她。
  // README.md 不是卡，不能把它当成人设。
  if (!name) {
    try {
      const md = fs.readdirSync(roleDir()).filter((f) => f.toLowerCase().endsWith('.md') && !/^readme\.md$/i.test(f));
      if (md.length === 1) name = md[0].replace(/\.md$/i, '');
    } catch { /* 目录都没有 */ }
  }
  if (!name) return null;
  const file = path.join(roleDir(), `${name}.md`);
  if (!fs.existsSync(file)) return null;
  return { name, file, text: fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '') };
}

/**
 * 全新下载没有 roles/*.md 时，落一张默认卡再出生。
 * 只在“一张 .md 都没有”时动手，绝不覆盖用户已有的卡。
 */
export function ensureDefaultRoleCard() {
  const dir = roleDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    const md = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.md') && !/^readme\.md$/i.test(f));
    if (md.length) {
      // 有多张卡但没写 current-role.json：别覆盖用户卡，给这条新鱼一份内存默认卡。
      return resolveRoleCard() ?? { name: DEFAULT_ROLE_NAME, file: '', text: DEFAULT_ROLE_CARD, default: true, memoryOnly: true };
    }
    const file = path.join(dir, `${DEFAULT_ROLE_NAME}.md`);
    fs.writeFileSync(file, DEFAULT_ROLE_CARD, 'utf8');
    return { name: DEFAULT_ROLE_NAME, file, text: DEFAULT_ROLE_CARD, default: true };
  } catch {
    // 目录不可写时内存里也能出生，不把新用户挡在门外
    return { name: DEFAULT_ROLE_NAME, file: '', text: DEFAULT_ROLE_CARD, default: true, memoryOnly: true };
  }
}

function refreshBrief(brain) {
  // brief 多长，由人设算——话少的鱼，连介绍自己都懒得说全
  const prof = speechProfile(brain.persona.traits);
  brain.persona.brief = brief(brain.persona.units, {
    maxChars: Math.min(briefChars, prof.chars),
    ruleShare: briefRules,
  });
  return brain;
}

function roundTraits(traits) {
  const out = {};
  for (const [k, v] of Object.entries(traits)) out[k] = Number(v.toFixed(2));
  return out;
}

function dominantStyle(style) {
  return Object.entries(style).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'naive';
}

/** 从卡正文里猜一个名字，至少别让 wake 里出现 "default" */
export function guessCardName(text = '') {
  const s = String(text ?? '').replace(/\r/g, '');
  for (const line of s.split('\n')) {
    const t = line.replace(/^[#>*\-\s]+/, '').trim();
    if (!t) continue;
    const m = t.match(/(?:你是|我是|她叫|名字叫|叫)\s*([^\s，。！？、,.!?：:；;]{1,16})/);
    if (m) return m[1].replace(/[「」“”"'《》]/g, '').trim();
    const first = t.split(/[，。！？、,.!?：:；;]/)[0].replace(/[「」“”"'《》]/g, '').trim();
    if (first.length >= 2) return first.slice(0, 16);
  }
  return '';
}

/**
 * 出生：从一张角色卡长出来。
 * 同一张卡 → 同一条鱼（确定性）。
 *
 * body 指定她第一具身体（phone / tablet / desktop）；不指定就按人设算出来。
 */
export function birth({ id = DEFAULT_ID, relation = 'parent', address = '', cardText, cardName, body } = {}) {
  const inlineName = String(cardName ?? '').trim() || (cardText ? guessCardName(cardText) : '') || id;
  const card = cardText
    ? { name: inlineName, text: cardText }
    : (resolveRoleCard() ?? ensureDefaultRoleCard());
  if (!card?.text) {
    throw new Error(`找不到角色卡：请传 cardText，或把 ${roleDir()}/<角色>.md 放好`);
  }

  // 特质旁挂文件：roles/<名字>.traits.json，用来精确指定（比自动统计准）
  let traitsOverride = null;
  try {
    const sidecar = path.join(roleDir(), `${card.name}.traits.json`);
    if (fs.existsSync(sidecar)) traitsOverride = JSON.parse(fs.readFileSync(sidecar, 'utf8'));
  } catch { traitsOverride = null; }

  const { traits, units, knownTraits, openTraits, traitHints } = birthFromCard(card.text, { traitsOverride });
  const seededTaste = seedTasteFromCard(card.text);

  // 卡里写了「嘴硬=莫名其妙」这种——不能默默丢掉，得让人知道
  const badHints = (traitHints ?? []).filter((h) => h.value === null);
  // 命题的"最后一次被碰到"从出生算起——不然一条新鱼第一天就开始褪色
  const born = nowMs();
  for (const u of units) { u.lastTouched = born; u.born = born; }
  const brain = {
    id,
    schema: 'brain/2',
    born: nowMs(),
    roleCard: card.name,
    persona: {
      seed: cardText ? `card:${card.name}` : `${roleDir()}/${card.name}.md`,
      // 卡原文也存一份：用 cardText 出生的鱼没有卡文件，光存名字就永远 lint 不了
      cardText: card.text,
      traits,
      // 出厂值：20 年后往回拉的那条锚。没有它，所有的鱼最后长成同一个样子。
      bornTraits: { ...traits },
      // 已知 12 维（先验）与她自己长出来的维度分开存，方便看"哪些是她的原话"
      knownTraits: knownTraits ?? traits,
      openTraits: openTraits ?? {},
      units,
      brief: '',
      // 一年一度蜕壳：把这一年掉出去的人设打包成永久记忆卡片
      shellYear: new Date(born).getFullYear(),
      shellAt: born,
      // 最近几天的权重变动，用来生成「最近」那一段
      moves: [],
      // 人格主档只有一个：这里。外部卡只是"导入源"，导过就记下来。
      source: {
        kind: cardText ? 'inline' : 'file',
        name: card.name,
        source: 'birth',
        hash: crypto.createHash('sha1').update(String(card.text)).digest('hex').slice(0, 12),
        importedAt: nowMs(),
      },
    },
    relation: createContract(relation, address),
    self: { style: styleVector(traits), divergence: 0, narrative: '', styleName: null },
    state: { energy: 0.8, fatigue: 0.2, sleep: 'awake', flow: 1 },
    affect: { p: 0, a: 0, d: 0, mood: '平静' },
    drive: { curiosity: Math.min(1, 0.4 + (traits.好奇 ?? 0.3)), boredom: 0.5, social: 0.6 },
    memory: Object.assign(emptyMemory(), { taste: seededTaste }),
    // 情绪词表：出生时是空的。她没有"委屈"这个词，只有感受。
    vocab: {},
    // 身体：手机 / 平板 / 电脑。没指定就按人设算——好动的摸手机，爱折腾的开电脑。
    body: createBody({ kind: body ?? chooseBody(traits, {}, mulberry32(hashTraits(traits))) }),
    clock: {
      tz: DEFAULT_TZ,
      lastSeenAt: 0,
      lastDay: '',
      lastTimeLineAt: 0,
    },
    calendar: {
      meanings: {},
      asked: {},
      pending: null,
    },
    patience: 1,
    meta: {
      lastSettle: nowMs(),
      observations: 0,
      version: '1.5.0',
      shadow: shadowMode,
      contractWarnings: [],
    },
  };

  brain.self.styleName = dominantStyle(brain.self.style);
  brain.self.narrative = `我还是那个${traits.嘴硬 > 0.6 ? '嘴硬' : '爱较真'}的${card.name}`;
  refreshBrief(brain);

  brain.meta.traitHintsUnknown = badHints.map((h) => `${h.name}=${h.raw}`).slice(0, 20);
  if (badHints.length) {
    appendAudit(id, { kind: 'trait-hint-unknown', hints: badHints.map((h) => h.name + '=' + h.raw) });
    logOnce('[brain] 卡里这些手写特质认不出，已忽略：' + badHints.map((h) => h.name + '=' + h.raw).join('、') + '（写数字 0~1 或 高/中/低）');
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'birth', card: card.name, units: units.length, traits: roundTraits(traits) });
  cache.set(id, brain);
  return brain;
}

/**
 * 用年档重算"跟每个人聊过几次"。
 *
 * 为什么需要：印象表的 count 只会在 observe 时 +1；一旦它被旧进程的内存覆盖
 * （或者从别处只补了 who），计数就跟经历对不上——显示成"主人：还不熟（2 次）"，
 * 实际年档里有 144 条。这里在每次从磁盘加载时按经历重算，只增不减。
 * @returns {boolean} 是否有变化
 */
function reconcileImpressions(brain) {
  const eps = Array.isArray(brain.memory?.episodes) ? brain.memory.episodes : [];
  if (!eps.length) return false;
  const counts = new Map();
  for (const e of eps) {
    const who = String(e?.who ?? '').trim();
    if (!who) continue;
    const cur = counts.get(who) ?? { count: 0, lastAt: 0 };
    cur.count += 1;
    cur.lastAt = Math.max(cur.lastAt, Number(e?.at) || 0);
    counts.set(who, cur);
  }
  if (!counts.size) return false;
  brain.memory.impressions = brain.memory.impressions ?? {};
  let changed = false;
  for (const [who, info] of counts) {
    const old = brain.memory.impressions[who] ?? {};
    const count = Math.max(Number(old.count ?? 0), info.count);
    const lastAt = Math.max(Number(old.lastAt ?? 0), info.lastAt);
    if (count !== old.count || lastAt !== old.lastAt) {
      brain.memory.impressions[who] = { ...old, count, lastAt, traits: old.traits ?? [] };
      changed = true;
    }
  }
  return changed;
}

/** 取（或按需出生）。 */
export function ensureBrain(id = DEFAULT_ID) {
  // 空串 = 默认鱼（老存档里默认鱼的 id 是 ''），统一成 DEFAULT_ID 再找
  const key = String(id ?? '').trim() || DEFAULT_ID;

  try { assertSafeBrainId(key); } catch (e) { throw new Error('❌ ' + e.message); }

  // plan_ 开头的是计划 id，不是脑 id。绝不为它建鱼。
  if (key.startsWith('plan_')) {
    throw new Error('❌ 「' + key + '」是计划 id，不是脑 id。脑 id 用 id / brainId，计划 id 用 planId。');
  }

  try { useBrain(key); } catch { /* 切表失败不影响读脑 */ }
  if (cache.has(key)) return cache.get(key);
  let brain = loadBrain(key);
  if (!brain) brain = birth({ id: key });
  // 老存档里默认鱼的 id 可能是空串：补成 key，避免"同一个鱼两本账"
  if (String(brain.id ?? '') !== key) brain.id = key;
  // 老版本存档要补齐形状，否则升级当天她就没法说话
  brain = normalizeBrain(brain);
  // 从磁盘加载时对一次账：印象次数跟年档对不上就以年档为准（只增不减）。
  try { reconcileImpressions(brain); } catch { /* 对不上账不影响加载 */ }
  cache.set(key, brain);
  return brain;
}

export function getBrief(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  if (!brain.persona.brief) refreshBrief(brain);
  return brain.persona.brief;
}

/**
 * 唤醒：产出宿主拼进 prompt 的那一段（定长）。
 * 接受两种入参：
 *   - 通用事件 { sender, text, ... }
 *   - 线索 { who, words }
 *
 * 第三参数用来"点菜"——叠加到别人已有的系统里时，只取你要的那几段：
 *
 *   wakeLine(id, cue)                                  // 全给（默认）
 *   wakeLine(id, cue, { sections: ['mood'] })          // 只要心情，约 20 字
 *   wakeLine(id, cue, { sections: ['mood','memory'], budget: 300 })
 *
 * sections 可选：persona / flow / body / mood / memory / search
 * budget 是**总字数上限**，超了就从低优先级的段开始砍（persona 保底不砍）。
 */
function calendarState(brain) {
  brain.clock = brain.clock ?? {};
  if (!brain.clock.tz) brain.clock.tz = DEFAULT_TZ;
  brain.calendar = brain.calendar ?? {};
  if (!brain.calendar.meanings || typeof brain.calendar.meanings !== 'object') brain.calendar.meanings = {};
  if (!brain.calendar.asked || typeof brain.calendar.asked !== 'object') brain.calendar.asked = {};
  return brain.calendar;
}

/** 今天该出现的节日：内置名字 + 用户自己教过的日子。 */
function calendarFestivalsFor(brain, info) {
  const st = calendarState(brain);
  const out = [...(info.festivals ?? [])];
  for (const m of Object.values(st.meanings)) {
    if (!m?.name) continue;
    const date = String(m.date ?? '');
    const hit = m.recurrence === 'once' ? date === info.date : date.slice(5) === info.md;
    if (!hit) continue;
    out.push({ name: m.name, calendar: 'user', dateKey: date, meaning: m.meaning, learned: true });
  }
  const seen = new Set();
  return out.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
}

/** 今天的日期 / 时间 / 节日 + 她学过的意义。只读，不写盘。 */
export function calendarToday(id = DEFAULT_ID, { now = nowMs() } = {}) {
  const b = ensureBrain(id);
  const st = calendarState(b);
  const info = todayInfo({ now, tz: b.clock.tz });
  const festivals = calendarFestivalsFor(b, info).map((f) => ({
    ...f,
    meaning: String(st.meanings[f.name]?.meaning ?? ''),
    learned: Boolean(st.meanings[f.name]?.meaning),
  }));
  return {
    ok: true,
    date: info.date,
    timeText: info.timeText,
    weekday: info.weekday,
    tz: info.tz,
    lunar: info.lunar,
    festivals,
    meanings: Object.values(st.meanings),
    pending: st.pending ?? null,
  };
}

/** 用户教一个日子的意义。默认按名字记成每年重复。 */
export function teachCalendar(id = DEFAULT_ID, { date = '', name = '', meaning = '', recurrence = 'yearly', now = nowMs() } = {}) {
  const b = ensureBrain(id);
  const st = calendarState(b);
  const text = String(meaning ?? '').trim().slice(0, 240);
  if (!text) return { ok: false, error: '意义不能为空' };
  let day = String(date ?? '').trim();
  if (!day) day = todayInfo({ now, tz: b.clock.tz }).date;
  let nm = String(name ?? '').trim();
  if (!nm) {
    const f = todayInfo({ now, tz: b.clock.tz }).festivals[0];
    nm = f?.name ?? '';
  }
  if (!nm) return { ok: false, error: '今天没有可教的节日，请传 name' };
  const once = recurrence === 'once';
  st.meanings[nm] = {
    name: nm,
    meaning: text,
    date: day,
    recurrence: once ? 'once' : 'yearly',
    source: 'user',
    confidence: 1,
    learnedAt: now,
  };
  if (st.pending?.name === nm) st.pending = null;
  saveBrain(b);
  appendAudit(id, { kind: 'calendar-teach', name: nm, date: day, recurrence: once ? 'once' : 'yearly' });
  return { ok: true, name: nm, date: day, meaning: text, recurrence: once ? 'once' : 'yearly' };
}

export function forgetCalendar(id = DEFAULT_ID, { name = '' } = {}) {
  const b = ensureBrain(id);
  const st = calendarState(b);
  const nm = String(name ?? '').trim();
  if (!nm || !st.meanings[nm]) return { ok: false, error: '没有这条节日意义' };
  delete st.meanings[nm];
  saveBrain(b);
  appendAudit(id, { kind: 'calendar-forget', name: nm });
  return { ok: true, name: nm };
}

/** 她在问“今天是什么日子”，用户下一句回答时自动记成候选意义。
 *  只收像回答的短句，不把“今天好累”当节日意义。 */
function learnCalendarAnswer(brain, text, at = nowMs()) {
  const st = calendarState(brain);
  const p = st.pending;
  if (!p?.name || !p?.date) return null;
  if (Math.abs(at - Number(p.askedAt ?? 0)) > 2 * 86400000) return null;
  const t = String(text ?? '').trim();
  if (t.length < 2 || t.length > 120) return null;
  if (/[?？]$/.test(t)) return null;
  if (!/^(是|就是|意思是|因为|为了|纪念|我们|家里|那天|这个|它|吃|不|没有|并不)/.test(t)) return null;
  st.meanings[p.name] = {
    name: p.name,
    meaning: t,
    date: p.date,
    recurrence: 'yearly',
    source: 'user',
    confidence: 0.6,
    learnedAt: at,
    pendingConfirm: true,
  };
  st.pending = null;
  appendAudit(brain.id, { kind: 'calendar-learned', name: p.name, date: p.date, confidence: 0.6 });
  return { name: p.name, meaning: t };
}

/** 拼今天的时间/节日段。只在跨天、时间过期或用户问时间时出现。 */
function calendarWakeLines(brain, cue = '', now = nowMs()) {
  const st = calendarState(brain);
  const info = todayInfo({ now, tz: brain.clock.tz });
  const timeQ = isTimeQuestion(cue);
  const dayChanged = brain.clock.lastDay !== info.date;
  const stale = !Number(brain.clock.lastTimeLineAt) || now - Number(brain.clock.lastTimeLineAt) > 60 * 60 * 1000;
  const seg = {};
  let changed = false;

  if (dayChanged || timeQ || stale) {
    seg.time = `【时间】${info.timeText}`;
    brain.clock.lastTimeLineAt = now;
    changed = true;
  }

  if (dayChanged || timeQ) {
    brain.clock.lastDay = info.date;
    changed = true;
    const fests = calendarFestivalsFor(brain, info);
    if (fests.length) {
      const known = [];
      const unknown = [];
      for (const f of fests) {
        const m = st.meanings[f.name];
        if (m?.meaning) known.push(`${f.name}：${m.meaning}`);
        else unknown.push(f.name);
      }
      const bits = [];
      if (known.length) bits.push(known.join('；'));
      if (unknown.length) bits.push(`${unknown.join('、')}（只知道名字，不知道意义）`);
      seg.today = `【今天】${bits.join('；')}`;
      // 只问一次；下一轮不追问
      if (unknown.length && !st.asked[info.date]) {
        st.asked[info.date] = now;
        st.pending = { date: info.date, name: unknown[0], askedAt: now };
        seg.ask = `【想问】${unknown[0]}对你来说是什么日子？你告诉我，我就记住。`;
        changed = true;
      }
    }
  }

  brain.clock.lastSeenAt = now;
  if (changed) {
    try { saveBrain(brain); } catch { /* 时间没存上不影响说话 */ }
  }
  return seg;
}

  export const WAKE_SECTIONS = ['persona', 'install', 'self', 'continuity', 'decision', 'virtue', 'coldStart', 'elsewhere', 'desire', 'fantasy', 'imagine', 'thought', 'hunger', 'voice', 'thinking', 'time', 'today', 'ask', 'emotionAsk', 'wants', 'expect', 'threads', 'relation', 'bond', 'concept', 'flow', 'body', 'mood', 'recent', 'memory', 'exchange', 'search', 'stuck'];

/**
 * 唤醒拆两层：**稳定前缀**（人设 + 思维协议，跨轮不变，可缓存）和**易变尾部**
 * （心情/念头/记忆/时间，每轮都可能变）。
 *
 * 为什么拆：宿主如果把整段唤醒塞进 system 开头，每轮一变，前缀缓存全断；
 * 拆开后宿主可以把 stable 放 system、volatile 放历史尾部（或 user 消息），
 * 前缀只在换卡/学了新经验时才变。
 *
 * @returns {{stable:string, volatile:string}}
 */
export const WAKE_STABLE_SECTIONS = ['persona', 'virtue', 'thinking'];
export function wakeLayers(id = DEFAULT_ID, cue = null, opts = {}) {
  const budget = Number.isFinite(opts?.budget) ? Number(opts.budget) : 700;
  const textOf = (v) => (typeof v === 'string' ? v : String(v?.text ?? ''));
  const stable = textOf(wakeLine(id, cue, { ...opts, budget, sections: WAKE_STABLE_SECTIONS }));
  const volatile = textOf(wakeLine(id, cue, {
    ...opts,
    budget,
    sections: WAKE_SECTIONS.filter((s) => !WAKE_STABLE_SECTIONS.includes(s)),
  }));
  return { stable, volatile };
}

/**
 * 滞回窗口：消息没超过 max 轮就完全不动；超过了才一次裁到 keep 轮。
 * 每轮都滑动窗口会让历史前缀每轮都变，缓存永远命中不了。
 */
export function hysteresisWindow(messages, { keep = 8, max = 16 } = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const users = list.reduce((n, m) => n + (m && m.role === 'user' ? 1 : 0), 0);
  if (users <= Math.max(1, max)) return list;
  let count = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i] && list[i].role === 'user') count += 1;
    if (count > Math.max(0, keep)) return list.slice(i + 1);
  }
  return list;
}
/** 预算不够时的砍法：越靠后越先砍。thinking 紧跟身份，且不参与预算裁剪。 */
  const WAKE_PRIORITY = ['persona', 'self', 'continuity', 'decision', 'virtue', 'elsewhere', 'thinking', 'install', 'coldStart', 'time', 'today', 'ask', 'emotionAsk', 'desire', 'fantasy', 'imagine', 'thought', 'hunger', 'voice', 'wants', 'expect', 'threads', 'relation', 'concept', 'bond', 'memory', 'recent', 'mood', 'flow', 'exchange', 'body', 'search', 'stuck'];

/**
 * 把唤醒拆成两块：身份（人设卡+此刻）和判断（思维层）。
 * 判断**不是**人设卡的一部分——它和模型同级，单独交给宿主并排拼。
 */
export function wakeParts(id = DEFAULT_ID, eventOrCue = null, opts = {}) {
  const b = ensureBrain(id);
  const all = Array.isArray(opts?.sections) && opts.sections.length
    ? opts.sections.filter((x) => WAKE_SECTIONS.includes(x) && x !== 'thinking')
    : WAKE_SECTIONS.filter((x) => x !== 'thinking');
  const identity = wakeLine(id, eventOrCue, { ...opts, sections: all.length ? all : ['persona'] });
  const cueBase = eventOrCue?.who !== undefined ? eventOrCue : toCue(eventOrCue);
  // 宿主常直接传 { who, text }（没有 words）；不能因此跳过关键词检索。
  const cue = cueBase && typeof cueBase === 'object'
    ? { ...cueBase, words: (Array.isArray(cueBase.words) && cueBase.words.length) ? cueBase.words : keywords(cueBase.text ?? '') }
    : cueBase;
  const text = typeof cue === 'string' ? cue
    : Array.isArray(cue?.words) ? (cue?.text || cue.words.join(' ')) : (cue?.text ?? cue?.words ?? '');
  const th = thinkingSection(b, text, { limit: THINK_LIMITS[thinkingPolicy] ?? 2 });
  const dynamic = th.text.replace(/^【她的思维】\s*\n?/, '').trim();
  const thinking = clipThinking(THINK_STATIC + (dynamic ? '\n' + dynamic : ''));
  noteThinkingInjection(b, text, th);
  return {
    identity,
    thinking,
    static: THINK_STATIC,
    dynamic,
    hits: th.hits,
  };
}

/**
 * 思维主档被外部改坏/删掉时，wake 这种最常用入口也要自愈。
 * 只在文件 mtime/size 变化时读一次，避免每次唤醒都解析大文件。
 */
function ensureThinkingFile(brain) {
  try {
    const f = thinkingFile(brain.id);
    let stamp = 'missing';
    try { const st = fs.statSync(f); stamp = `${st.mtimeMs}:${st.size}`; } catch { /* 缺失 */ }
    brain.meta = brain.meta ?? {};
    if (brain.meta._thinkingFileStamp === stamp) return;
    brain.meta._thinkingFileStamp = stamp;
    const ft = readThinkingFile(brain.id);
    if (!ft && (brain.thinking?.experiences ?? []).length) {
      writeThinkingFile(brain.id, brain.thinking, { merge: true });
      try { const st = fs.statSync(f); brain.meta._thinkingFileStamp = `${st.mtimeMs}:${st.size}`; } catch { /* 忽略 */ }
    }
  } catch { /* 自愈失败不影响唤醒 */ }
}

function bumpHost(brain, key) {
  try {
    brain.meta = brain.meta ?? {};
    const h = brain.meta.host = brain.meta.host ?? {};
    h[key] = Number(h[key] ?? 0) + 1;
    h.at = Date.now();
  } catch { /* 统计失败不影响主流程 */ }
}

function noteThinkingInjection(brain, cue, th) {
  try {
    // 没有动态规则时 th.text 为空，但静态协议已经注入；也要记下“这轮是空窗”。
    brain.meta = brain.meta ?? {};
    brain.meta.lastThinking = {
      at: Date.now(),
      cue: String(cue ?? '').slice(0, 80),
      rules: Array.isArray(th?.rules) ? th.rules.slice(0, 6) : [],
      empty: Boolean(th?.empty),
    };
  } catch { /* 记录失败不影响唤醒 */ }
}

/** 静态协议 + 动态规则必须有硬上限；不靠“不参与裁剪”无限长。 */
function clipThinking(text) {
  const s = String(text ?? '').trim();
  if (s.length <= THINKING_MAX_CHARS) return s;
  return s.slice(0, THINKING_MAX_CHARS - 1).trimEnd() + '…';
}

/** 记忆段只做注入裁剪，不改 memory 本体；按整行截，优先保留纲/人物/近期。 */
function clipMemoryForWake(text, max = MEMORY_WAKE_MAX_CHARS) {
  const s = String(text ?? '').trim();
  if (s.length <= max) return s;
  const out = [];
  let used = 0;
  for (const line of s.split('\n')) {
    const add = line.length + (out.length ? 1 : 0);
    if (used + add > max) break;
    out.push(line);
    used += add;
  }
  return out.length ? out.join('\n') : s.slice(0, max);
}

export function wakeLine(id = DEFAULT_ID, eventOrCue = null, opts = {}) {
  const brain = ensureBrain(id);
  bumpHost(brain, 'wake');
  ensureThinkingFile(brain);
  if (!brain.persona.brief) refreshBrief(brain);

  const want = Array.isArray(opts?.sections) && opts.sections.length
    ? new Set(opts.sections.filter((s) => WAKE_SECTIONS.includes(s)))
    : new Set(WAKE_SECTIONS);
  // 100 年时旧版会拼到 900 字；默认给个上限，宿主仍可自己传 budget
  const budget = Number.isFinite(opts?.budget) ? Number(opts.budget) : 700;
  const at = Number.isFinite(opts?.now) ? Number(opts.now) : nowMs();

  const level = flowLevel(brain.state, { boredom: brain.drive.boredom });
  brain.state.flow = level;

  // 她想要但还没拿到的东西——要过就该被看见
  const wants = (brain.memory?.wants ?? []).filter((w) => !w.approved).slice(0, 3);

  const briefText = String(brain.persona.brief ?? '').trim();
  const seg = briefText
    ? { persona: `【此刻的她】${briefText}` }
    : { persona: '【此刻的她】还没长出像样的性子——多聊几次，或者把卡写具体一点。' };

  // 安装后给 DSH/用户看一次：宿主 profile 调参不在 npm 包里。
  try {
    if (want.has('install') && !brain.meta?.installNoticeSeen && process.env.FEIYU_NO_INSTALL_NOTICE !== '1') {
      seg.install = '【安装提示】省 token 配置见 docs/INSTALL-DSH-TOKEN.md（可选）';
    }
  } catch { /* 提示失败不影响唤醒 */ }

  if (wants.length) {
    seg.wants = '【想要的】' + wants.map((w) => `${w.name}（要了 ${w.count} 次${w.why ? `：${w.why}` : ''}）`).join('；');
  }

  const expLine = expectationLine(brain.memory, nowMs());
  if (expLine) seg.expect = '【等着】' + expLine;

  const thLine = threadLine(brain.memory, { limit: 2 });
  if (thLine) seg.threads = '【惦记】' + thLine;

  // 「我是谁」——会跟着经历长的那一句
  const nar = brain.self?.narrativeText ?? brain.self?.narrative;
  if (nar) seg.self = `【我是谁】${nar}`;

  // 3.5.1：连续自我——上次到这次，我还记得什么
  try {
    const cLine = continuityLine(brain, at);
    if (cLine) seg.continuity = `【延续】${cLine}`;
  } catch { /* 连续状态读失败不影响唤醒 */ }

  // 3.6.1：判断动作——把意愿/德行/推演收成一个可解释的选择
  try {
    const cueD = eventOrCue?.who !== undefined ? eventOrCue : (eventOrCue ? toCue(eventOrCue) : null);
    const who = cueD?.who ?? cueD?.sender ?? '';
    if (cueD?.text) {
      decide(brain, { who, sender: who, text: cueD.text, audience: cueD?.audience, isAtMe: cueD?.isAtMe });
      scheduleSave(brain);
      // 小预算唤醒不塞判断段；否则会把 mustKeep 的 thinking 挤出预算。
      if (budget >= 240) {
        const dLine = decisionLine(brain);
        if (dLine) seg.decision = dLine;
      }
    }
  } catch { /* 判断失败不影响唤醒 */ }

  // 「什么德性」——不是脾气，是底线：答应的还不还、自己人护不护、下不下得来台
  try {
    const vLine = virtueLine(brain);
    if (vLine) seg.virtue = `【德行】${vLine}`;
  } catch { /* 德行读失败不影响唤醒 */ }

  // 冷启动没答完时提醒宿主：这是她长初始倾向的入口，不是摆设。
  try {
    const cs = brain.thinking?.coldStart;
    let dilemmas = Array.isArray(cs?.dilemmas) ? cs.dilemmas : [];
    if (!dilemmas.length) dilemmas = coldStartDilemmas(brain);
    const answers = Array.isArray(cs?.answers) ? cs.answers : [];
    const doneId = new Set(answers.map((a) => String(a?.id ?? '')).filter(Boolean));
    const doneScene = new Set(answers.map((a) => String(a?.scene ?? '')).filter(Boolean));
    const pending = dilemmas.filter((d) => !doneId.has(String(d?.id ?? ''))
      && !doneScene.has(String(d?.scene ?? '')) && !doneScene.has(String(d?.ask ?? '')));
    if (pending.length) {
      seg.coldStart = `【冷启动】未答 ${pending.length} 题`;
    }
  } catch { /* 冷启动读失败不影响唤醒 */ }

  // 平台记忆：她在 QQ/抖音看到的，回到别的平台也能浮上来，不再“得自己调”。
  try {
    const apps = appSummary(brain.memory, brain.persona.traits);
    const rows = Object.entries(apps)
      .filter(([, v]) => v?.lastLeft || (v?.favorite ?? []).length || Number(v?.seen ?? 0) > 0)
      .slice(0, 3)
      .map(([app, v]) => {
        const left = String(v?.lastLeft ?? '').replace(/\s+/g, ' ').slice(0, 48);
        // favorite 可能是字符串，也可能是 {key/kind/name} 对象；对象直接 String() 会变 [object Object]
        const fav = (v?.favorite ?? [])
          .map((x) => (typeof x === 'string' ? x : String(x?.key ?? x?.kind ?? x?.name ?? '')))
          .map((x) => String(x).trim())
          .filter(Boolean)
          .slice(0, 2)
          .join('/');
        return `${app}：${left || `看过 ${Number(v?.seen ?? 0)} 条`}${fav ? `（爱看 ${fav}）` : ''}`;
      });
    if (rows.length) seg.elsewhere = `【在别处看到的】${rows.join('；')}`.slice(0, 180);
  } catch { /* 平台记忆读失败不影响唤醒 */ }

  // 时间 / 节日：只在跨天、时间过期或用户问时间时出现，避免每轮烧 token
  if (want.has('time') || want.has('today') || want.has('ask')) {
    try {
      const cueText = typeof eventOrCue === 'string' ? eventOrCue
        : (eventOrCue?.text ?? (Array.isArray(eventOrCue?.words) ? eventOrCue.words.join(' ') : (eventOrCue?.words ?? '')));
      const cal = calendarWakeLines(brain, cueText, at);
      for (const k of ['time', 'today', 'ask']) {
        if (want.has(k) && cal[k]) seg[k] = cal[k];
      }
    } catch { /* 日历失败不影响唤醒 */ }
  }

  // 非主人提出的情绪词：只问一次主人，主人确认前不写入词表
  if (want.has('emotionAsk')) {
    try {
      const p = brain.meta?.emotionProposal;
      if (p?.word && !p.asked) {
        const cause = String(p.cause ?? '').replace(/\s+/g, ' ').slice(0, 48);
        seg.emotionAsk = `【想问】${p.by ?? '有人'}说「${p.word}」${cause ? `：${cause}` : ''}。要按这个记住吗？`;
        p.asked = true;
        saveBrain(brain);
      }
    } catch { /* 情绪提案失败不影响唤醒 */ }
  }

  // 缺位：那个人不在了。关系没断，但状态要说出来——
  // 不写"想念"，只给事实，怎么感受由她的人设决定。
  const relLine = relationLine(brain.relation);
  if (relLine) seg.relation = `【他】${relLine}`;

  // 恩情：除了主人，还有谁对她好过——这是她自己算的，不是标签
  const bonded = Object.keys(brain.memory.bonds ?? {})
    .filter((w) => w !== brain.relation?.address)
    .map((w) => bondOf(brain.memory, w))
    .filter((b) => b.tier !== 'stranger')
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  if (bonded.length) {
    seg.bond = `【他们】${bonded.map((b) => bondLine(brain.memory, b.who)).join('；')}`;
  }
  if (level !== 1) seg.flow = `【意识流】${flowName(level)}`;

  const bodyText = bodyLine(brain.body);
  if (bodyText) seg.body = `【手上的东西】${bodyText}`;

  // 心情段：还没学会词的时候不能说"不知道"，要给出身体感受——
  // 否则只要心情的宿主会拿到一个空段。
  const mood = brain.affect?.mood;
  // 宿主可能只要心情（sections:['mood']）；平静时也要给一句，不能给空串
  if (mood === '平静' && Array.isArray(opts?.sections) && opts.sections.includes('mood')) {
    seg.mood = '【心情】心里挺静，没什么起伏。';
  }
  if (mood && mood !== '平静') {
    seg.mood = mood === '说不上来'
      ? `【心情】${emotion.describeSensation([brain.affect.p ?? 0, brain.affect.a ?? 0, brain.affect.d ?? 0])}`
      : `【心情】${mood}`;
  }

  const cueBase = eventOrCue?.who !== undefined ? eventOrCue : toCue(eventOrCue);
  // 宿主常直接传 { who, text }（没有 words）；不能因此跳过关键词检索。
  const cue = cueBase && typeof cueBase === 'object'
    ? { ...cueBase, words: (Array.isArray(cueBase.words) && cueBase.words.length) ? cueBase.words : keywords(cueBase.text ?? '') }
    : cueBase;

  // B 层：心情后面跟一句"因为什么" —— 只有真有事的时候才有
  try {
    const causes = Array.isArray(brain.meta?.causes) ? brain.meta.causes : [];
    const last = causes.filter((c) => !c.reappraise).slice(-1)[0];
    if (last && (mood && mood !== '平静')) {
      const mins = Math.max(0, Math.round((nowMs() - Number(last.at ?? nowMs())) / 60000));
      const when = mins < 1 ? '刚刚' : mins < 60 ? mins + ' 分钟前' : Math.round(mins / 60) + ' 小时前';
      const who = last.who || '有人';
      const what = String(last.what ?? '').slice(0, 20);
      seg.mood = (seg.mood ?? '【心情】' + mood) + `（${when}${who}说「${what}」）`;
    }
  } catch (e) { logOnce('[brain] 心事拼装失败（已忽略）：' + (e?.message ?? e)); }

  // 没人叫她的时候，她自己想干点什么
  try {
    const caps = listCapabilities ? listCapabilities() : [];
    if (caps.length) {
      const m = motivation({
        traits: brain.persona.traits,
        affect: brain.affect,
        drive: brain.drive,
        scene: cue?.scene || brain.drive?.scene || 'idle',
        memory: brain.memory,
        capabilities: caps,
      });
      if (m.want) seg.hunger = '【想做】' + m.note;
    }
  } catch (e) { logOnce('[brain] 动机算失败（已忽略）：' + (e?.message ?? e)); }

  // 卡住的事：不装作没事，也不一直挂着——三天内会提
  // 思维层：这一轮她该带着哪几条经验（没有就是空）
  try {
    if (want.has('thinking')) {
      const model = String(opts?.model ?? eventOrCue?.model ?? '');
      const rec = model ? recordModelRaw(brain, model) : { changed: false };
      const cueText = typeof cue === 'string' ? cue
        : (cue?.text ?? (Array.isArray(cue?.words) ? cue.words.join(' ') : (cue?.words ?? '')));
      const th = thinkingSection(brain, cueText, { limit: THINK_LIMITS[thinkingPolicy] ?? 2 });
      const dynamic = th.text.replace(/^【她的思维】\s*\n?/, '').trim();
      seg.thinking = clipThinking(THINK_STATIC + (dynamic ? '\n' + dynamic : ''));
      noteThinkingInjection(brain, cueText, th);
      bumpHost(brain, th.empty ? 'wakeThinkingEmpty' : 'wakeWithThinking');
      // 模型变了必须落盘：宿主大多只调 wake，不落盘重启就丢 stale，迁移永远触发不了
      if (rec.changed) {
        saveBrain(brain);
        writeThinkingFile(brain.id, brain.thinking, { merge: true });
      }
    }
  } catch (e) { logOnce('[brain] 思维段拼装失败（已忽略）：' + (e?.message ?? e)); }

  try {
    const st = brain.meta?.stuck;
    if (st && nowMs() - Number(st.at ?? 0) < 3 * 86400000) {
      seg.stuck = '【卡住的】' + (st.what || '有件事') + '我弄不了' + (st.reason === 'E_NO_CAPABILITY' ? '（手里没这本事）' : st.reason === 'E_NO_STEPS' ? '（不知道怎么拆）' : '') + '，你能帮我吗';
    }
  } catch (e) { logOnce('[brain] 卡住拼装失败（已忽略）：' + (e?.message ?? e)); }

  // 她自己冒出来的念头（比【想做】更具体：是她真的想了一会儿的）
  try {
    const tLine = thoughtLine(brain.mind, nowMs());
    if (tLine) seg.thought = '【念头】' + tLine;
  } catch (e) { logOnce('[brain] 念头读失败（已忽略）：' + (e?.message ?? e)); }



  // 第一层：这条消息她到底想不想回
  let desire = null;
  try {
    const sender = cue?.who ?? cue?.sender ?? '';
    desire = desireToReply({
      traits: brain.persona.traits,
      affect: brain.affect,
      memory: brain.memory,
      text: cue?.text ?? '',
      sender,
      audience: cue?.audience ?? 'group',
      isAtMe: Boolean(cue?.isAtMe),
      relation: brain.relation,
      bond: sender ? bondOf(brain.memory, sender) : null,
      virtue: virtueBias(brain),
    });
    const dLine = desireLine(desire);
    if (dLine) seg.desire = '【意愿】' + dLine;
  } catch (e) { logOnce('[brain] 意愿算失败（已忽略）：' + (e?.message ?? e)); }

  // 心里那遍还没演完：她想动手之前先猜了一遍"这么说会怎样"
  try {
    let fLine = fantasyLine(brain);
    if (!fLine && opts?.autoFantasy && cue?.text) {
      fLine = fantasyPreviewLine(brain, cue?.who ?? cue?.sender ?? '', cue.text);
    }
    if (fLine) seg.fantasy = fLine;
  } catch { /* 推演读失败不影响唤醒 */ }

  // 她自己的白日梦/走神：只在最近想过时出现，明确标成胡思乱想，不当事实
  try {
    const iLine = selfImagineLineCore(brain, nowMs());
    if (iLine) seg.imagine = iLine;
  } catch { /* 想象读失败不影响唤醒 */ }

  // 这会儿愿意说多少——**情绪 + 话题 + 场合一起算**，不是按场景定死
  let voice = null;
  try {
    voice = expressiveness({
      traits: brain.persona.traits,
      affect: brain.affect,
      audience: cue?.audience ?? 'group',
      memory: brain.memory,
      text: cue?.text ?? '',
      virtue: virtueBias(brain),
    });
    const vLine = expressLine(voice);
    if (vLine) seg.voice = '【这会儿】' + vLine;
  } catch (e) { logOnce('[brain] 表达倾向算失败（已忽略）：' + (e?.message ?? e)); }



  // 概念：这次聊到的东西她到底懂不懂
  const cs = conceptsIn(brain.memory, cue?.text ?? '');
  if (cs.length) {
    seg.concept = `【她懂的】${cs.map((c) => `${c.term}：${c.definition}${c.why ? `（${c.why}）` : ''}`).join('；')}`;
  }

  // 「最近」：每天 ±0.01 看不出来，七天攒起来就能说一句
  const shift = recentShift(brain.persona.moves, brain.persona.units, { at: nowMs() });
  if (shift) seg.recent = `【最近】${shift.line}`;
  if (cue) {
    // 档案层：窗口外的旧年份，只有 query 命中索引时才读对应年档
    const sourceText = typeof eventOrCue === 'string' ? eventOrCue : String(eventOrCue?.text ?? '');
    const archived = opts?.archive === false
      ? []
      : queryArchive(id, { ...cue, text: cue?.text || sourceText }, { now: nowMs() });
    const memForHit = archived.length
      ? { ...brain.memory, episodes: [...(brain.memory.episodes ?? []), ...archived] }
      : brain.memory;
    const hit = retrieve(cue, memForHit, {
      ...(Number.isFinite(opts?.retrievalMaxItems) ? { maxItems: Math.max(1, Math.floor(opts.retrievalMaxItems)) } : {}),
    });
    if (hit.text) seg.memory = `【想到的】\n${memoryScaleTag(brain)}${clipMemoryForWake(hit.text)}`;

    // memoryV2：shadow 只记录对比，不改她说话；active 才替换记忆段。
    const v2mode = opts?.memoryV2Mode ?? memoryV2Mode(brain);
    if (v2mode !== 'off' && memoryV2Enabled(brain)) {
      try {
        const v2 = assembleMemoryContext(brain, cue?.text ?? '', {
          fixed: briefText,
          core: [seg.self, seg.expect, seg.threads, seg.relation, seg.bond].filter(Boolean).join('\n'),
          recent: seg.exchange ?? '',
          summary: seg.recent ?? '',
        });
        // P3：可选本地倒排索引；没有索引就返回空，不阻塞。
        const indexed = searchMemoryV2(brain, cue?.text ?? '', { limit: 4 })
          .map((d) => (d.kind === 'claim'
            ? `${d.claim?.subject ?? ''} · ${d.claim?.predicate ?? ''}：${d.claim?.value ?? ''}`
            : d.text))
          .filter(Boolean);
        const relevantText = [...new Set([v2.sections.relevant, ...indexed].filter(Boolean))].join('\n');
        brain.meta = brain.meta ?? {};
        brain.meta.memoryV2Shadow = {
          at: nowMs(),
          oldChars: seg.memory ? seg.memory.length : 0,
          v2Chars: relevantText.length,
          v2RelevantChars: relevantText.length,
          indexed: indexed.length,
          claims: v2.claims,
          active: v2mode === 'active',
        };
        if (v2mode === 'active' && v2.claims >= 2 && opts?.memoryV2Active !== false && relevantText) {
          seg.memory = `【想到的】\n${memoryScaleTag(brain)}${clipMemoryForWake(relevantText)}`;
        }
      } catch (e) { logOnce('[brain] memoryV2 唤醒对比失败（已忽略）：' + (e?.message ?? e)); }
    }

  // 她回过谁——不能只记得刷过什么，不记得跟谁说过话
  try {
    const ex = recentInteractions(brain.memory, { limit: 2 });
    if (ex.length) {
      seg.exchange = '【回过谁】' + ex.map((x) => {
        const app = x.app ? x.app + ' ' : '';
        const act = x.action === 'reply' ? '回了' : x.action === 'comment' ? '评论了' : '找了';
        return app + act + (x.target || '有人') + (x.text ? '「' + String(x.text).slice(0, 16) + '」' : '');
      }).join('；');
    }
  } catch { /* 交互记忆坏了不影响唤醒 */ }
    // 「被想起来」也算提起：检索命中的记忆会续命，一直没人想起的才会老化
    if (hit.items?.length) {
      touchByIds(brain.memory, hit.items.map((i) => i.id), nowMs());
      try {
        // recall 改了 decayR/decayAnchor/lastRecall：同样要回写年档，不然重启就丢续命。
        brain.meta = brain.meta ?? {};
        const touchedYears = (brain.memory.episodes ?? [])
          .map((e) => Number(e?.at)).filter(Number.isFinite).map((n) => new Date(n).getFullYear());
        brain.meta._dirtyShardYears = [...new Set([...(brain.meta._dirtyShardYears ?? []), ...touchedYears])];
        scheduleSave(brain);
      } catch { /* 标脏失败不影响唤醒 */ }
    }

    // 外部检索器（向量/图谱）：同步读缓存，不 await
    if (extraRetriever) {
      try {
        const extra = extraRetriever(cue, brain.memory) ?? [];
        const lines = (Array.isArray(extra) ? extra : []).filter(Boolean).slice(0, 3);
        if (lines.length) seg.search = `【搜到的】\n${lines.join('\n')}`;
      } catch (e) {
        // 检索器坏了不能拖垮唤醒
        logOnce(`[brain] 外部检索器出错（已忽略）：${e?.message ?? e}`);
      }
    }
  }

  const out = [];
  let used = 0;
  for (const key of WAKE_PRIORITY) {
    if (!want.has(key)) continue;
    const text = seg[key];
    if (!text) continue;
    // persona 是根，再穷也得给；thinking 是判断，不能被当前状态/记忆挤掉；stuck 是事实。
    const mustKeep = key === 'persona' || key === 'thinking' || key === 'stuck';
    if (!mustKeep && used + text.length > budget) continue;
    out.push(text);
    used += text.length;
  }
  // 安装提示只有真的进了这次唤醒才算“已展示”；
  // 以前 budget < 300 时准备了却永远没显示，还把 seen 标记写死。
  if (out.some((x) => String(x).startsWith('【安装提示】'))) {
    brain.meta = brain.meta ?? {};
    brain.meta.installNoticeSeen = true;
    scheduleSave(brain);
  }
  return out.join('\n');
}

/** 唤醒里让“记忆长大了”可感知：只报数量/跨度，不把全部经历塞回去。 */
function memoryScaleTag(brain) {
  const shards = brain?.memory?.shards && typeof brain.memory.shards === 'object' ? brain.memory.shards : {};
  const years = Object.keys(shards).length;
  let total = 0;
  for (const s of Object.values(shards)) total += Number(s?.count ?? 0);
  if (!total) total = Array.isArray(brain?.memory?.episodes) ? brain.memory.episodes.length : 0;
  return total ? `（记得 ${total} 条 · ${years || 1} 年）\n` : '';
}

/**
 * 一次经历。接受通用事件，或显式字段。
 *
 *   event = { sender, text, ... }               ← 适配器直接传
 *   event = { consistent, conflicting, ... }    ← 高级用法
 *
 * 第三参数 opts：
 *   evolve   = true   记经历的同时，改人设权重（默认）
 *            = false  **只记经历，不碰人设** —— 叠加到别人已有的人格系统时用这个，
 *                     免得两套各说各话、token 翻倍
 *   remember = true   写进记忆（默认）
 */
/**
 * prompt 噪音过滤：宿主把整段系统提示当用户消息喂进来时，别记成经历。
 *
 * ⚠️ 精度优先：宁可放过一条噪音，也不能误杀用户真话。
 * 以前只要以「【当前时间】…」开头就丢，用户引用一句「【当前时间】这个词是什么意思」
 * 会被当成噪音直接吞掉。现在：
 *   · 【脑内状态｜…  → 我们自己注入的块，直接丢
 *   · 【当前时间】+ 日期/时间  → 宿主注入的时间块，丢
 *   · 其它【当前角色】之类 → 只有整段够长（>40 字）才当系统块
 *   · 固定开场白 → 够长（>60 字）才当系统块
 */
const NOISE_BRAIN = /^\s*【脑内状态[｜|]/;
const NOISE_TIME = /^\s*【当前时间】\s*\d{4}[\/\-年]/;
const NOISE_MARKER = /^\s*【(当前角色|会话令牌|当前状态|系统提示|角色卡)】/;
const NOISE_PHRASE = /^\s*(好，你已经了解了|现在再看我给你的问题截图|你把修复这块)/;

export function looksLikePromptNoise(text = '') {
  const t = String(text ?? '').trim();
  if (!t) return false;
  if (NOISE_BRAIN.test(t)) return true;
  if (NOISE_TIME.test(t)) return true;
  if (NOISE_MARKER.test(t)) return t.length > 24;
  if (NOISE_PHRASE.test(t)) return true;
  return false;
}

function recordObservePerf(id, t0) {
  try {
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const b = ensureBrain(id);
    b.meta = b.meta ?? {};
    const p = b.meta.observePerf && typeof b.meta.observePerf === 'object' ? b.meta.observePerf : { count: 0, totalMs: 0, maxMs: 0, samples: [] };
    p.count = Number(p.count ?? 0) + 1;
    p.totalMs = Number((Number(p.totalMs ?? 0) + ms).toFixed(3));
    p.lastMs = Number(ms.toFixed(3));
    p.maxMs = Number(Math.max(Number(p.maxMs ?? 0), ms).toFixed(3));
    const samples = Array.isArray(p.samples) ? p.samples : [];
    samples.push(Number(ms.toFixed(3)));
    p.samples = samples.slice(-200);
    const sorted = p.samples.slice().sort((a, b2) => a - b2);
    p.avgMs = Number((p.totalMs / p.count).toFixed(3));
    p.p95Ms = Number((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1))] ?? ms).toFixed(3));
    b.meta.observePerf = p;
    scheduleSave(b);
  } catch { /* 耗时统计失败不影响 observe */ }
}

/** DSH 自动推演预热：只在这句话没挂起推演时给一句短预览，不 commit。 */
function fantasyPreviewLine(brain, who = '', text = '') {
  const w = String(who || brain?.relation?.address || '');
  const tg = {
    p: Number(bondOf(brain.memory, w)?.score ?? 0.5),
    grudge: Number(brain.meta?.grudges?.[w]?.level ?? 0),
    mood: 0,
    bond: Math.min(1, Number(brain.memory?.impressions?.[w]?.count ?? 0) / 20),
  };
  const r = fantasyImagine(brain, { who: w, text: String(text ?? ''), target: tg });
  if (!r || r.unsure || !r.pick) return '';
  return `【推演】${w || '他'}这句，她大概会${r.pick.move}（把握 ${Math.round(r.confidence * 100)}%）`;
}

export function observe(id = DEFAULT_ID, event = {}, opts = {}) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return { ok: false, code: 'E_ARGS', text: '没听懂：observe 要一个对象（至少可以有 who / text）。', consistent: [], conflicting: [] };
  }
  const t0 = process.hrtime.bigint();
  try {
    const out = observeCore(id, event, opts);
    try {
      const b = ensureBrain(id);
      const contWho = event?.who ?? event?.sender ?? '';
      const contText = event?.text ?? event?.what ?? '';
      let hostile = false;
      try {
        const tone = judgeValue(b, { who: contWho, text: String(contText ?? ''), valence: event?.valence ?? 0 });
        hostile = Number(tone?.good ?? 0) < -0.15;
      } catch { /* 判断失败仍按原逻辑记 */ }
      // 【延续】不是垃圾桶：被骂的上一句不能被当成“我还记得上次和谁说了什么”反复回灌。
      if (!hostile) recordContinuity(b, { kind: 'observe', who: contWho, text: contText, at: eventTimeOf(event) });
      scheduleSave(b);
    } catch { /* 连续记录失败不影响 observe */ }
    return out;
  } finally {
    recordObservePerf(id, t0);
  }
}

function observeCore(id = DEFAULT_ID, event = {}, opts = {}) {
  const brain = ensureBrain(id);
  bumpHost(brain, 'observe');
  const at = eventTimeOf(event);
  const doEvolve = opts?.evolve !== false;
  const doRemember = opts?.remember !== false;

  // 事件归一化会只留下聊天字段，把"刷到了什么/什么反应"丢掉。
  // 那样"经历改变性格"这条闭环永远不触发——所以这里先留下来再合并。
  const KEEP = ['app', 'category', 'title', 'reaction', 'minutes', 'duration', 'valence', 'intensity', 'care', 'what', 'facts', 'fact'];
  const kept = {};
  for (const k of KEEP) if (event?.[k] !== undefined) kept[k] = event[k];

  const evBase = event.consistent || event.conflicting || !event.sender
    ? event
    : normalizeEvent(event, event.platform);
  const ev = { ...evBase, ...kept };

  // 宿主把整段 system prompt 当“用户消息”喂进来时，别把它记成经历。
  // 这类噪音会挤掉真正的记忆，而且会让检索以为她经历过提示词。
  if (looksLikePromptNoise(ev.text ?? ev.what ?? '')) {
    brain.meta = brain.meta ?? {};
    brain.meta.observeRejected = Number(brain.meta.observeRejected ?? 0) + 1;
    appendAudit(id, { kind: 'observe-rejected', reason: 'prompt-noise', preview: String(ev.text ?? ev.what).slice(0, 40) });
    scheduleSave(brain);
    return { brain, consistent: [], conflicting: [], label: brain.meta.lastLabel, evolved: false, remembered: false, rejected: 'prompt-noise' };
  }

  const consistent = ev.consistent ?? matchUnits(brain.persona.units, ev.text ?? '').consistent;
  const conflicting = ev.conflicting ?? matchUnits(brain.persona.units, ev.text ?? '').conflicting;

  // ── 影子模式 ──
  // 算但不写：人设权重、记忆、brain.json 一个字不动。
  // 但**不是空跑**——这一次的「本来会发生什么」全记进 shadow.jsonl，
  // 跑一百轮之后能看见她会长成什么样，再决定要不要真接。
  if (shadowMode || brain.meta.shadow) {
    const would = brain.persona.units
      .filter((u) => consistent.includes(u.id) || conflicting.includes(u.id))
      .map((u) => ({
        id: u.id,
        text: u.text.slice(0, 30),
        from: Number(u.weight.toFixed(3)),
        to: Number(Math.max(0, Math.min(1, u.weight + (consistent.includes(u.id) ? 1 : -1) * 0.01)).toFixed(3)),
      }));

    const entry = {
      at,
      text: String(ev.text ?? ev.what ?? '').slice(0, 100),
      wouldChange: would,
      wouldRemember: String(ev.what ?? ev.text ?? '').slice(0, 80),
      app: ev.app ?? null,
    };
    appendAudit(id, { kind: 'shadow', shadow: true, at, text: entry.text, wouldChange: would });
    try {
      fs.appendFileSync(path.join(brainDir(id), 'shadow.jsonl'), `${JSON.stringify(entry)}\n`, 'utf8');
    } catch (e) {
      logOnce(`[brain] shadow 写入失败（已忽略）：${e?.message ?? e}`);
    }
    return {
      brain, consistent, conflicting, label: null, shadow: true, evolved: false, remembered: false, wouldChange: would, shadowFile: path.join(brainDir(id), 'shadow.jsonl'),
    };
  }

  // step：默认 1（每次 ±0.01）。只有传了 magnitude（重大转折）才放大，上限 5。
  const step = Math.max(1, Math.min(5, Number(ev.magnitude) || 1));
  if (doEvolve) {
    const beforeW = new Map(brain.persona.units.map((u) => [u.id, u.weight]));
    brain.persona.units = evolve(brain.persona.units, { consistent, conflicting, at, step });

    // 记下这次的变动，攒成「最近」
    const moves = [];
    for (const u of brain.persona.units) {
      const b = beforeW.get(u.id);
      if (b !== undefined && b !== u.weight) {
        moves.push({ id: u.id, delta: Number((u.weight - b).toFixed(4)), at });
      }
    }
    if (moves.length) {
      brain.persona.moves = [...(brain.persona.moves ?? []), ...moves].slice(-300);
      // 按年累计，供年底蜕壳时总结"这一年我变了什么"
      const ym = brain.persona.yearMoves ?? {};
      for (const m of moves) ym[m.id] = Number(((ym[m.id] ?? 0) + m.delta).toFixed(4));
      brain.persona.yearMoves = ym;
    }

    // 蜕皮
    const sh = shed(brain.persona.units, { at });
    if (sh.formerSelves.length) {
      brain.persona.units = sh.units;
      brain.memory.formerSelves.push(...sh.formerSelves);
      for (const f of sh.formerSelves) {
        appendAudit(id, { kind: 'shed', id: f.id, weight: Number(f.weight.toFixed(3)), memoir: f.memoir });
      }
    }
  }

  // 带情绪的事件：先让她有感受，再记下来。
  // 否则 episode 记的是"这件事之前"的心情，日记里就变成时间错位。
  // 德性账先记：这样 feel 里的 guiltOf 才能读到这次亏心（失信/越界）。
  let deed = null;
  try {
    const deedWho = ev.who ?? ev.sender ?? '';
    deed = detectDeed(ev.text ?? ev.what ?? '', { who: deedWho, self: Boolean(ev.self ?? ev.isSelf) });
    if (deed) recordDeed(brain, deed, at);
  } catch (e) { logOnce('[brain] 德行记账失败（已忽略）：' + (e?.message ?? e)); }
  const hasValence = Number.isFinite(Number(ev.valence));
  const needGuilt = Boolean(deed && (deed.kind === '失信' || deed.kind === '越界'));
  if (doRemember && (hasValence || needGuilt)) {
    try {
      feel(id, {
        valence: hasValence ? Math.max(-1, Math.min(1, Number(ev.valence))) : 0,
        intensity: Number.isFinite(Number(ev.intensity)) ? Math.max(0, Math.min(1, Number(ev.intensity))) : 0.5,
        what: ev.what ?? ev.text ?? '',
        who: ev.who ?? ev.sender ?? '',
        deedKind: deed?.kind ?? '',
      });
    } catch (e) {
      logOnce(`[brain] 事件自带情绪但算失败（已忽略）：${e?.message ?? e}`);
    }
  }

  // 记忆
  const obs = ev.what
    ? ev
    : (ev.text ? { who: ev.who ?? ev.sender ?? '', what: String(ev.text).slice(0, 80), feel: ev.feel ?? '', via: ev.via ?? 'api' } : null);
  if (doRemember && obs?.what) {
    // 好坏判断：有经历/有账才敢下结论，否则挂起待定
    try {
      const vj = judgeValue(brain, { who: obs.who ?? '', text: obs.what, valence: ev.valence ?? 0 });
      if (vj.pending && obs.who) {
        pendJudgment(brain, { who: obs.who, text: obs.what, good: vj.good, now: at });
        appendAudit(id, { kind: 'value-pending', who: obs.who, confidence: vj.confidence, basis: vj.basis });
      }
    } catch (e) { logOnce('[brain] 好坏判断失败（已忽略）：' + (e?.message ?? e)); }

    // 记一下"开玩笑"的次数：同一个人的玩笑多了，就不算玩笑了
    try {
      if (obs.who && /(开玩笑|逗你|哈哈|随便说说|别当真|玩笑)/.test(String(obs.what ?? ''))) {
        brain.meta = brain.meta ?? {};
        brain.meta.jokeCounts = brain.meta.jokeCounts ?? {};
        brain.meta.jokeCounts[obs.who] = Number(brain.meta.jokeCounts[obs.who] ?? 0) + 1;
      }
    } catch { /* 忽略 */ }

    // 反复出现的事 → 重要记忆，永不压扁
    const rep = detectRepeat(brain.memory, { who: obs.who ?? '', what: obs.what }, at);

    // 连着说一样的话（5 分钟内）：算"又说了一遍"，不再新开一条经历。
    // 以前每条都吃一份记忆预算，一个月能白攒几千条。
    const lastEp = brain.memory.episodes[brain.memory.episodes.length - 1];
    const lastAt = Number(lastEp?.at ?? lastEp?.t ?? 0);
    const sameTalk = lastEp
      && String(lastEp.who ?? '') === String(obs.who ?? '')
      && String(lastEp.what ?? '') === String(obs.what ?? '')
      && at >= lastAt && at - lastAt < 5 * 60 * 1000;

    // 先判严重度、先记账 —— 哪怕这句话被合并成一条，账也要记
    // 情绪权重：越严重的事记得越牢（这是"记仇"的记忆侧）
    const sev = assessSeverity(brain, { who: obs.who ?? '', text: obs.what, valence: ev.valence ?? 0, intensity: ev.intensity ?? 0.5 });

    // 记仇 / 道歉
    try {
      if (sev.apology && obs.who) {
        const a = noteApology(brain, obs.who, obs.what, at);
        appendAudit(id, { kind: 'apology', who: obs.who, left: a.ok ? a.left : 0 });
      } else if (obs.who && Number(ev.valence ?? 0) > 0.2 && brain.meta?.grudges?.[obs.who]) {
        // 道歉过后又有了几次好来往：她自己愿意重新深交
        const rec = brain.meta.grudges[obs.who];
        rec.posAfterApology = Number(rec.posAfterApology ?? 0) + 1;
        if (rec.apologies > 0 && rec.posAfterApology >= 3 && !rec.forgiven) {
          forgivePerson(brain, obs.who, { reason: '道歉过，也重新来往了' });
          appendAudit(id, { kind: 'forgive', who: obs.who, reason: 'posAfterApology>=3' });
        }
      } else if (sev.severity >= 0.25 && obs.who) {
        const g = fileGrievance(brain, obs.who, sev.severity, obs.what, at);
        if (g) appendAudit(id, { kind: 'grievance', who: obs.who, level: g.level, severity: sev.severity });
      }
    } catch { /* 账记不下不影响主流程 */ }


    if (sameTalk) {
      lastEp.repeat = Number(lastEp.repeat ?? 1) + 1;
      lastEp.recallCount = Number(lastEp.recallCount ?? 0) + 1;
      lastEp.at = at;
      appendAudit(id, { kind: 'repeat-talk', what: String(obs.what).slice(0, 30), repeat: lastEp.repeat });
    } else {
    const ep = addEpisode(brain.memory, {
      who: obs.who ?? '',
      what: obs.what,
      app: ev.app ?? ev.platform ?? '',
      platform: ev.platform ?? ev.app ?? '',
      emotionalWeight: sev.severity,
      ...(sev.severity >= 0.25 ? { expiresAt: at + Math.round((21 + sev.severity * 180) * 86400000) } : {}),
      feel: ev.feel ?? '',
      mood: ev.mood ?? brain.affect.mood,
      emotion: ev.emotion ?? brain.affect.a,
      outcome: ev.outcome ?? null,
      context: ev.context ?? null,
      strategy: ev.action?.strategy ?? null,
      evidence: obs.via ?? 'chat',
      source: 'live',
      ...(rep.important ? {
        important: true,
        longTerm: true,
        importantCount: rep.count,
        importantSample: rep.sample,
        importantReason: '同一话题近期重复提起',
        // 同批里它已经被标 important/longTerm，expiresAt 必须跟之前被追溯标记的两条一致；
        // 之前漏了这一项，于是同批 4 条出现 [3650,3650,90,90] 天。
        expiresAt: at + memoryTiming().longDays * 86400000,
      } : {}),
    }, at);
    if (rep.important) {
      // 追溯：之前提过的同话题也转重要，别让前两次被压成卡片
      const back = markImportantByTopic(brain.memory, { who: obs.who ?? '', what: obs.what }, at);
      appendAudit(id, { kind: 'important', count: rep.count, backfilled: back, what: String(obs.what).slice(0, 40) });
      void ep;
    }
    }
  }

  // memoryV2 影子层：只写独立结构，不改 brain.memory / wakeLine。
  if (doRemember && memoryV2Enabled(brain)) {
    try {
      const r = ingestObservation(brain, {
        who: obs?.who ?? ev.who ?? ev.sender ?? '',
        text: obs?.what ?? ev.what ?? ev.text ?? '',
        at,
        facts: ev.facts,
        event: ev,
      });
      if (r?.ok) scheduleSave(brain);
    } catch (e) { logOnce('[brain] memoryV2 写入失败（已忽略）：' + (e?.message ?? e)); }
  }

  // 攒够就自己结算一次：宿主忘了调 feiyu_tick 也不会一直涨（2.5.0）
  try {
    const eps = brain.memory?.episodes?.length ?? 0;
    const lastAuto = Number(brain.meta?.lastAutoSettle ?? 0);
    const autoSettle = eps >= 240 && (at - lastAuto) > 6 * 60 * 60 * 1000;
    if (autoSettle) {
      brain.meta = brain.meta ?? {};
      brain.meta.lastAutoSettle = at;
      appendAudit(id, { kind: 'auto-settle', episodes: eps });
      scheduleSave(brain);
      settleBrain(id, at);
    }
  } catch { /* 结算失败不影响这一条 */ }

  if (doRemember && ev.action) {
    const label = attribute(ev.action, brain.memory);
    appendAudit(id, { kind: 'attribution', label, strategy: ev.action.strategy });
    brain.meta.lastLabel = label;
    if (!brain.memory.strategies[ev.action.strategy]) {
      brain.memory.strategies[ev.action.strategy] = { learnedAt: at, uses: 0 };
    }
    brain.memory.strategies[ev.action.strategy].uses += 1;
  }

  // 平台记忆：她刷到过什么（有 app 才记）
  if (doRemember && ev.app && (ev.title || ev.text)) {
    recordSeen(brain.memory, ev.app, {
      title: ev.title ?? String(ev.text).slice(0, 60),
      kind: ev.kind ?? '',
      reaction: Number.isFinite(ev.reaction) ? ev.reaction : 0,
      minutes: Number(ev.minutes) || 0,
    });
    appendAudit(id, { kind: 'seen', app: ev.app, title: String(ev.title ?? ev.text).slice(0, 40) });

    // ── 闭环：刷到的东西反过来改人设 ──
    // 看的解压视频多了，"懒"这条特质就真的涨一点；人设变了，下次爱看的就不一样。
    // evolve:false 时这条也关掉——只当记忆库用，就不该偷偷改人设。
    if (doEvolve) {
      // 特征漂移要的是"她在哪个 App 上看到什么、什么反应"。
    // 原来传的是 ev.kind（永远是 'message'），NUDGE 里查不到 → 永远不触发。
    const REACTION_SCORE = { like: 1, love: 1, favorite: 1, collect: 1, comment: 0.6, share: 0.5, view: 0.2, see: 0.2, skip: -1, dislike: -1, block: -1 };
    const rawReaction = ev.reaction;
    const reactionN = typeof rawReaction === 'number'
      ? rawReaction
      : (REACTION_SCORE[String(rawReaction ?? '')] ?? (Number(rawReaction) || 0));
    const { traits: nextTraits, delta } = nudgeTraits(brain.persona.traits, ev.category ?? ev.kind ?? ev.app ?? '', reactionN, { born: brain.persona.bornTraits ?? brain.persona.traits });
      if (Object.keys(delta).length) {
        brain.persona.traits = nextTraits;
        brain.self.style = styleVector(nextTraits);
        brain.self.styleName = dominantStyle(brain.self.style);
        appendAudit(id, { kind: 'trait-drift', app: ev.app, contentKind: ev.kind, delta });
      }
    }
  }

  // 有人来了就不无聊了
  try {
    brain.drive = brain.drive ?? {};
    brain.drive.boredom = Math.max(0, Number(brain.drive.boredom ?? 0) - 0.25);
    brain.drive.lastActive = Math.max(Number(brain.drive.lastActive) || 0, at);
  } catch { /* 忽略 */ }

  // 暗号：她对这句话有反应（星图彩蛋的开关）
  try {
    const _smText = String(ev?.text ?? ev?.what ?? '');
  const _smFlags = Array.isArray(ev?.flags) ? ev.flags.map((x) => String(x).toLowerCase()) : [];
  if (_smFlags.includes('starmap') || heardPhrase(_smText)) {
      brain.meta = brain.meta ?? {};
      brain.meta.starMap = { unlocked: true, at: Date.now() };
    }
  } catch { /* 忽略 */ }

  // 关系记忆：互动次数
  const who = ev.who ?? ev.sender;
  if (doRemember && who) {
    const im = brain.memory.impressions[who] ?? { traits: [], count: 0, lastAt: at };
    im.count += 1;
    im.lastAt = at;
    if (ev.feel) im.traits = [...new Set([...(im.traits ?? []), ev.feel])].slice(-6);
    brain.memory.impressions[who] = im;

    // 恩情：谁对我好，是算出来的，不是写死的
    //   care   = 真的照顾（充电、开窗、修我）base 8
    //   普通互动 base 1；被凶了会扣
    const isOwner = brain.relation?.address && who === brain.relation.address;
    if (!isOwner) {
      const base = ev.care ? 8 : 1;
      const valence = Number.isFinite(Number(ev.valence)) ? Number(ev.valence) : 1;
      const d = bondDelta({ traits: brain.persona.traits, base, valence });
      if (d) {
        addBond(brain.memory, who, { delta: d, at, what: ev.care ? 'care' : 'talk' });
        const b = bondOf(brain.memory, who);
        if (b.tier !== 'stranger') appendAudit(id, { kind: 'bond', who, delta: d, score: b.score, tier: b.tier });
      }
    }
  }

  brain.meta.observations += 1;
  brain.meta.lastObservationAt = Math.max(Number(brain.meta.lastObservationAt) || 0, at);
  // 她刚问过“今天是什么日子”，下一句像回答就记成候选意义；不像就不硬收。
  try { learnCalendarAnswer(brain, ev.text ?? ev.what ?? '', at); } catch { /* 学不到不影响聊天 */ }
  try { handleEmotionProposalAnswer(brain, ev.text ?? ev.what ?? '', ev.who ?? ev.sender ?? ''); } catch { /* 确认失败不影响聊天 */ }

  // ── 幻想推演：上一轮她赌的那一手，现实回来了没有 ──
  try {
    if (fantasyStats(brain).active) {
      const reaction = Number.isFinite(Number(ev.valence))
        ? Number(ev.valence)
        : judgeValue(brain, { who, text: ev.text ?? '', valence: 0 }).good;
      const r = settleFantasy(brain, { reaction, text: ev.text ?? '' }, at);
      if (r.ok) appendAudit(id, { kind: 'fantasy', hit: r.hit, move: r.move, pred: r.prediction, actual: r.actual });
    }
  } catch (e) { logOnce('[brain] 推演对账失败（已忽略）：' + (e?.message ?? e)); }

  refreshBrief(brain);
  scheduleSave(brain);
  return { brain, consistent, conflicting, label: brain.meta.lastLabel, evolved: doEvolve, remembered: doRemember };
}

/** 关键词匹配：粗但确定（中文按二元组）。 */
export function matchUnits(units, text = '') {
  const consistent = [];
  const conflicting = [];
  if (!text) return { consistent, conflicting };
  const grams = bigrams(text);
  for (const u of units) {
    const uGrams = bigrams(u.text);
    let hit = 0;
    for (const g of grams) if (uGrams.has(g)) hit += 1;
    const score = hit / Math.max(1, Math.min(grams.size, 8));
    if (score >= 0.5) consistent.push(u.id);
    else if (score >= 0.3 && /不|别|没/.test(text)) conflicting.push(u.id);
  }
  return { consistent, conflicting };
}

function bigrams(text) {
  const clean = String(text).replace(/[\s，。；、！？,.!?;:"'（）()【】\[\]「」]/g, '');
  const set = new Set();
  for (let i = 0; i < clean.length - 1; i += 1) set.add(clean.slice(i, i + 2));
  return set;
}

/**
 * 每日结算：人设衰减 + 记忆两层老化（压扁 → 遗忘）+ 蜕皮。幂等，可以随便跑。
 *
 * 老化不是"到期删除"：先压扁成一句"大概"，再更久没人提才真正遗忘。
 * 全程把原文摊进 archive.jsonl——**忘的是检索，不是档案。**
 */
export function settleBrain(id = DEFAULT_ID, now = nowMs()) {
  const brain = ensureBrain(id);
  const days = Math.max(0, (now - (brain.meta.lastSettle ?? now)) / (24 * 60 * 60 * 1000));
  if (days >= 1) {
    // ── 一年一度蜕壳：跨自然年时，把这一年掉出去的人设收进永久卡片 ──
    const thisYear = new Date(now).getFullYear();
    const prevYear = brain.persona.shellYear ?? thisYear;
    if (thisYear > prevYear) {
      const s = shellSummary(brain.persona.units, brain.memory.formerSelves, {
        year: prevYear, at: now, yearMoves: brain.persona.yearMoves ?? {},
      });
      if (s.changed > 0) {
        addCard(brain.memory, {
          id: `shell_${prevYear}`,
          kind: 'card',
          title: s.title,
          text: s.text,
          at: now,
          lastRecall: now,
          expiresAt: now + 1000 * 365 * 24 * 60 * 60 * 1000,
          consecutiveDays: 1,
          longTerm: true,
          // 永久：这是"我以前是谁"的唯一凭证，不许老化
          important: true,
          source: 'shell',
        });
        appendAudit(id, { kind: 'shell', year: prevYear, changed: s.changed, text: s.text.slice(0, 60) });
      }
      brain.persona.shellYear = thisYear;
      brain.persona.shellAt = now;
      brain.persona.yearMoves = {};
      // 蜕了壳，「我是谁」要跟着重写
      refreshNarrative(brain, 'shell');
    }

    // 思维自己的升级：不靠换模型，也不靠再训练
    try { evolveThinking(brain, { now }); } catch { /* 演化失败不挡结算 */ }
    // 内部事件（无聊/冷落）也能让情绪动一下，不必等宿主打分
    try { internalFeel(id, { now }); } catch { /* 内部情绪失败不挡结算 */ }

    // 人设：只有长期没人碰的命题才褪色
    brain.persona.units = decay(brain.persona.units, Math.floor(days), now, { quietDays: compressDays });
    const sh = shed(brain.persona.units, { at: now });
    if (sh.formerSelves.length) {
      brain.persona.units = sh.units;
      brain.memory.formerSelves.push(...sh.formerSelves);
      for (const f of sh.formerSelves) {
        appendAudit(id, { kind: 'shed', id: f.id, weight: Number(f.weight.toFixed(3)), memoir: f.memoir });
      }
    }

    // 第一次蜕皮：按 id 定在 7~14 天里的某一天，到点后第一次结算，
    // 把最弱的一条「性格/偏好」蜕成「我以前……」——只此一次，之后回到慢衰减。
    if (!brain.meta.firstShedAt) {
      const bornAt = Number(brain.persona?.born ?? brain.born ?? 0);
      if (bornAt && (now - bornAt) / 86400000 >= firstShedDayFor(id)) {
        const pool = (brain.persona.units ?? []).filter((u) => u.kind === 'trait' || u.kind === 'preference');
        if (pool.length) {
          const weakest = pool.reduce((a, b) => (Number(b.weight) < Number(a.weight) ? b : a));
          const first = shed(brain.persona.units, {
            threshold: Number(weakest.weight) + 1e-9,
            at: now,
            allowKinds: ['trait', 'preference'],
          });
          if (first.formerSelves.length) {
            brain.persona.units = first.units;
            brain.memory.formerSelves.push(...first.formerSelves);
            for (const f of first.formerSelves) {
              appendAudit(id, { kind: 'shed-first', id: f.id, weight: Number(f.weight.toFixed(3)), memoir: f.memoir });
            }
          }
        }
        brain.meta.firstShedAt = now;
      }
    }

    if (ttlPolicy === 'summarize' || ttlPolicy === 'archive') {
      const card = makeCard(brain.memory.episodes.slice(-12));
      if (card) addCard(brain.memory, card);
    }

    const archived = [];
    const preSettleYears = new Set((brain.memory.episodes ?? [])
      .map((e) => Number(e?.at))
      .filter(Number.isFinite)
      .map((n) => new Date(n).getFullYear()));
    if (ttlPolicy !== 'off') {
      settle(brain.memory, now, {
        compressDays,
        forgetDays,
        ...(ttlPolicy === 'curve' ? {
          curve: true,
          halfLifeDays: curveHalfLifeDays,
          graveDays: curveGraveDays,
          curveGraceDays,
        } : {}),
        onArchive: (item, reason) => archived.push({ ...item, archiveReason: reason }),
      });
      // settleCurve 会改写/压缩/移走已有经历；年档要按当前结果整年重写，否则重启后
      // 年档原文会把 decayR/压缩结果/遗忘全部盖回初始状态（settle 白跑）。
      try {
        const postYears = (brain.memory.episodes ?? [])
          .map((e) => Number(e?.at)).filter(Number.isFinite).map((n) => new Date(n).getFullYear());
        brain.meta = brain.meta ?? {};
        brain.meta._dirtyShardYears = [...new Set([...(brain.meta._dirtyShardYears ?? []), ...preSettleYears, ...postYears])];
      } catch { /* 标脏失败不影响结算 */ }
    }

    // 压扁的东西先结成卡片 —— 以前只在 ttlPolicy=summarize/archive 时才做，
    // 默认配置下"卡片"这一层永远是空的，文档里写的 2 年记忆等于不存在。
    if (archived.length >= 8) {
      const card = makeCard(archived.slice(0, 24));
      if (card) addCard(brain.memory, card);
    }

    // 原文一律留档：压扁的和遗忘的都写进 archive.jsonl
    if (archived.length) {
      appendArchive(id, archived);
    }
    if (brain.memory.forgotten.length > 500) {
      brain.memory.forgotten = brain.memory.forgotten.slice(-500);
    }

    // 长期没人说话：记下天数，漂移要用
    try {
      brain.drive = brain.drive ?? {};
      const lastActive = Number(brain.drive.lastActive ?? now);
      brain.drive.idleDays = Math.floor(Math.max(0, now - lastActive) / 86400000);
    } catch { /* 忽略 */ }

    // 无聊会涨：没人找她、也没事干，它就往上爬（爬满就"闲得发慌"）
    try {
      const daysSince = Math.max(0, (now - (Number(brain.drive?.lastActive) || now)) / 86400000);
      brain.drive = brain.drive ?? {};
      brain.drive.boredom = Math.min(1, Number(brain.drive.boredom ?? 0) + 0.15 * Math.min(daysSince, 7));
    } catch { /* 算不动就算了 */ }

    // 回拉：长期漂移会往极值跑（嘴硬→0、活泼→0），20 年后每条鱼都变一样。
    // 往她自己的出厂值拉，不是往 0.5 拉——那样会变成同一种人。
    try {
      const born = brain.persona?.bornTraits;
      if (born) {
        const days = Math.max(0, (now - (Number(brain.persona.lastPullAt) || now)) / 86400000);
        if (days > 0) {
          const k = 1 - Math.exp(-Math.min(days, 365) / 240);
          for (const key of Object.keys(born)) {
            const cur = Number(brain.persona.traits[key] ?? born[key]);
            brain.persona.traits[key] = Number((cur + (born[key] - cur) * k).toFixed(4));
          }
          brain.persona.lastPullAt = now;
        }
      }
    } catch { /* 拉不动就算了 */ }

    // 人格漂移（五源：长期情绪 / 重复经历 / 重要记忆 / 长期状态 / 好感恶感）
    // 单次不改，只在这里、每 3 天结算一次（每次 ≤0.01）
    try {
      const lastDrift = Number(brain.meta?.lastDriftAt ?? 0);
      if (now - lastDrift >= DRIFT_INTERVAL) {
        const { delta: want, why } = computeDrift(brain);
        const applied = applyDrift(brain, want);
        if (Object.keys(applied).length) {
          brain.self = brain.self ?? {};
          brain.self.style = styleVector(brain.persona.traits);
          brain.self.styleName = dominantStyle(brain.self.style);
          brain.meta = brain.meta ?? {};
          brain.meta.lastDriftAt = now;
          appendAudit(id, { kind: 'persona-drift', applied, why });
        }
      }
    } catch (e) { logOnce('[brain] 人格漂移算失败（已忽略）：' + (e?.message ?? e)); }

    // 情绪脾气：独立于 traits 的慢参数层；一次 feel 只记证据，这里才漂
    try {
      const dt = driftTemperament(brain, now);
      if (Object.keys(dt.applied ?? {}).length) {
        appendAudit(id, { kind: 'temperament-drift', applied: dt.applied, why: dt.why });
      }
    } catch (e) { logOnce('[brain] 情绪脾气漂移算失败（已忽略）：' + (e?.message ?? e)); }

    // 德行漂移：7 天一次、一次总和 ≤0.02 —— 一次失约不改人，十次才动
    // 和人格漂移分开：人格是"脾气"，德行是"底线"，两者节奏不一样
    try {
      if (needVirtueDrift(brain, now)) {
        const { delta: wantV, why: whyV } = computeVirtueDrift(brain, now);
        const appliedV = applyVirtueDrift(brain, wantV, now);
        if (Object.keys(appliedV).length) {
          appendAudit(id, { kind: 'virtue-drift', applied: appliedV, why: whyV });
        }
      }
    } catch (e) { logOnce('[brain] 德行漂移算失败（已忽略）：' + (e?.message ?? e)); }

    // 落空：到了日子还没兑现的，算"凉"——不是被骂那种难过，是慢慢凉
    try {
      const missed = settleExpectations(brain.memory, now);
      for (const m of missed) {
        const mood = expectationMood((brain.memory.expectations ?? []).filter((e) => e.unmet).length);
        if (mood) {
          const r = emotion.feel({ event: mood, traits: brain.persona.traits, state: brain.state, vocab: brain.vocab });
          brain.affect = { ...(brain.affect ?? {}), p: r.pad[0], a: r.pad[1], d: r.pad[2], mood: r.label.kind === 'word' ? r.label.word : '说不上来', at: now };
        }
        appendAudit(id, { kind: 'unmet', who: m.who, what: m.what, waitedDays: m.waitedDays });
      }
      decayThreads(brain.memory, now);
    } catch (e) { logOnce('[brain] 落空结算失败（已忽略）：' + (e?.message ?? e)); }

    // 提炼纲和伞：细节会烂，但"我认识他""这事发生过""我上过学"不能跟着烂
    try {
      distillGists(brain.memory, now);
      distillUmbrellas(brain.memory, now);
    } catch (e) {
      logOnce(`[brain] 纲/伞提炼失败（已忽略）：${e?.message ?? e}`);
    }

    brain.meta.lastSettle = now;
    refreshBrief(brain);
    saveBrain(brain);
    if (archived.length) appendAudit(id, { kind: 'aging', archived: archived.length });
  }
  return brain;
}

/* ── 德行 / 幻想推演（对外接口） ─────────────────────────────── */

/** 看她的德性：六轴现值 + 一句概括 + 这四个倾向会怎么影响说话 */
export function virtueState(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const de = ensureVirtue(brain);
  return {
    axes: { ...de.axes },
    born: { ...de.born },
    line: virtueLine(brain),
    bias: virtueBias(brain),
    deeds: Number(de.stats?.deeds ?? 0),
    recent: recentDeeds(brain, 8),
    nextDriftAt: Number(de.lastDriftAt ?? 0) + VIRTUE_INTERVAL,
  };
}

/** 记一笔德行账（宿主/主人可以显式记：守信、失信、护短、记恩、认错、越界、冷落） */
export function virtueDeed(id = DEFAULT_ID, deed = {}) {
  const brain = ensureBrain(id);
  const rec = recordDeed(brain, deed, nowMs());
  if (rec) {
    appendAudit(id, { kind: 'virtue-deed', deed: rec.kind, who: rec.who, weight: rec.weight });
    saveBrain(brain);
  }
  return { ok: Boolean(rec), deed: rec, axes: { ...ensureVirtue(brain).axes } };
}

/** 手动结算一次德行漂移（不等到 7 天） */
export function virtueDrift(id = DEFAULT_ID, now = nowMs()) {
  const brain = ensureBrain(id);
  const { delta, why } = computeVirtueDrift(brain, now);
  const applied = applyVirtueDrift(brain, delta, now);
  saveBrain(brain);
  return { ok: true, applied, why, axes: { ...ensureVirtue(brain).axes } };
}

/** 在心里演一遍：她会怎么接，赌多大 */
export function fantasyRun(id = DEFAULT_ID, { who = '', text = '', moves = [], target = null } = {}) {
  const brain = ensureBrain(id);
  const w = String(who || brain.relation?.address || '');
  const tg = target ?? {
    p: Number(bondOf(brain.memory, w)?.score ?? 0.5),
    grudge: Number(brain.meta?.grudges?.[w]?.level ?? 0),
    // target.mood 是“对方最近的心情”，不能拿她自己的 PAD 顶。
    // 宿主有对方情绪就显式传 target；没有就按中性 0 算。
    mood: 0,
    bond: Math.min(1, Number(brain.memory?.impressions?.[w]?.count ?? 0) / 20),
  };
  const r = fantasyImagine(brain, { who: w, text, target: tg, moves });
  return { ...r, who: w, target: tg };
}

/** 她真选了哪一手 → 挂起来等现实对账 */
export function fantasyCommit(id = DEFAULT_ID, { who = '', move = '', prediction = null } = {}) {
  const brain = ensureBrain(id);
  const rec = commitFantasy(brain, { who, move, prediction });
  if (rec) saveBrain(brain);
  return { ok: Boolean(rec), rec };
}

/** 现实回来了：对账，猜错要记住 */
export function fantasySettle(id = DEFAULT_ID, { reaction = 0, text = '' } = {}) {
  const brain = ensureBrain(id);
  const r = settleFantasy(brain, { reaction, text }, nowMs());
  if (r.ok) { appendAudit(id, { kind: 'fantasy-settle', hit: r.hit, move: r.move }); saveBrain(brain); }
  return r;
}

/** 没事的时候做个白日梦：演一段"如果他…我大概…"，只进幻想池，不进真实记忆 */
export function fantasyDream(id = DEFAULT_ID, { topic = '', who = '' } = {}) {
  const brain = ensureBrain(id);
  const w = String(who || brain.relation?.address || '');
  const rec = fantasyDaydream(brain, { topic, who: w });
  if (!rec) return { ok: false, reason: '没有可演的题材' };
  addImagination(brain.memory, rec, nowMs());
  // 白日梦只进想象池；不往【惦记】里加真实 thread，不然“只进 imagination”就是假的。
  saveBrain(brain);
  return { ok: true, dream: rec, stats: fantasyStats(brain) };
}

/** 推演校准分（面板用） */
export function fantasyReport(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  return fantasyStats(brain);
}

/* ── 自我想象：她自己虚构/胡思乱想，不混进真实经历 ───────────── */

/** 让她自己编一段；force=true 无视冷却。产物只进 imagination 池。 */
export function selfImagine(id = DEFAULT_ID, { now = nowMs(), force = false, random } = {}) {
  const brain = ensureBrain(id);
  const rec = imagineSelfCore(brain, { now, force, ...(typeof random === 'function' ? { random } : {}) });
  if (rec) saveBrain(brain);
  return rec;
}

/** 唤醒段用：最近 6 小时想过才给一行 */
export function selfImagineLine(id = DEFAULT_ID, now = nowMs()) {
  return selfImagineLineCore(ensureBrain(id), now);
}

export function selfImagineState(id = DEFAULT_ID) {
  return selfImagineStateCore(ensureBrain(id));
}

/* ── 快照 / 回滚 ─────────────────────────────────────────────── */

/** 给现在的她存个档，坏了能退回来。 */
/** 自动快照的保留策略：同类操作只留最近几个，手动命名的快照一律不动。 */
export const SNAPSHOT_KEEP_PER_FAMILY = 2;
export const SNAPSHOT_KEEP_TOTAL = 12;
/** 自动快照的命名长这样：before-memory-v2-migrate-2026-12-08T02-51-30，或者不带名字时的纯时间戳。 */
const AUTO_SNAPSHOT_RE = /^(before-|\d{4}-\d{2}-\d{2}T)/;
const snapshotFamily = (name) => {
  const stripped = name
    .replace(/-\d{4}-\d{2}-\d{2}(T[\d-]+)?$/, '')
    .replace(/-\d{8}$/, '');
  if (stripped !== name) return stripped;
  // 纯时间戳开头的默认快照：全部算同一族，否则每个都独成一族、永远不会被收
  if (/^\d{4}-\d{2}-\d{2}T/.test(name)) return 'auto';
  return name;
};

/**
 * 清理自动快照。规则：
 *   · 只删 `before-*` 这种自动命名的；`出差前-*`、`base` 这类手动名字永远保留
 *   · 同一类操作（同 family）最多留 keepPerFamily 个
 *   · 自动快照总数最多 keepTotal 个
 * @returns {{kept:number, deleted:string[], skipped:number}}
 */
export function pruneSnapshots(id = DEFAULT_ID, { keepPerFamily = SNAPSHOT_KEEP_PER_FAMILY, keepTotal = SNAPSHOT_KEEP_TOTAL, dry = false } = {}) {
  const dir = path.join(brainDir(id), 'snapshots');
  if (!fs.existsSync(dir)) return { kept: 0, deleted: [], skipped: 0 };
  const all = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ file: f, name: f.replace(/\.json$/, ''), at: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at); // 新的在前
  const auto = all.filter((s) => AUTO_SNAPSHOT_RE.test(s.name));
  const keep = new Set();
  const byFamily = new Map();
  for (const s of auto) {
    const fam = snapshotFamily(s.name);
    const list = byFamily.get(fam) ?? [];
    list.push(s);
    byFamily.set(fam, list);
  }
  for (const list of byFamily.values()) list.slice(0, keepPerFamily).forEach((s) => keep.add(s.name));
  // 总数上限：只有"保留的还超过上限"时才按新到旧砍，不能反过来把上限填满
  const keptList = auto.filter((s) => keep.has(s.name));
  if (keptList.length > keepTotal) {
    for (const s of keptList.slice(keepTotal)) keep.delete(s.name);
  }
  const deleted = auto.filter((s) => !keep.has(s.name)).map((s) => s.name);
  if (!dry) {
    for (const name of deleted) {
      try { fs.unlinkSync(path.join(dir, `${name}.json`)); } catch { /* 删不掉就留着 */ }
    }
  }
  return { kept: keep.size, deleted, skipped: auto.length - keep.size - deleted.length };
}

export function snapshotBrain(id = DEFAULT_ID, name = '') {
  const brain = ensureBrain(id);
  const dir = path.join(brainDir(id), 'snapshots');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = path.join(dir, `${name || stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(brain, null, 2), 'utf8');
  appendAudit(id, { kind: 'snapshot', name: path.basename(file, '.json') });
  // 打完就收：不清理的话每次 migrate/enable 都留一个 100+ KB 的快照，一年能攒几百 MB。
  let pruned = [];
  try { pruned = pruneSnapshots(id).deleted; } catch { /* 清理失败不影响快照本身 */ }
  return { ok: true, name: path.basename(file, '.json'), file, pruned };
}

/** 退回到某个快照。权重逐条还原。 */
export function restoreBrain(id = DEFAULT_ID, name = '') {
  if (!name) return { ok: false, reason: '要说退回到哪个快照' };
  const dir = path.join(brainDir(id), 'snapshots');
  const file = name.endsWith('.json') ? path.join(dir, name) : path.join(dir, `${name}.json`);
  if (!fs.existsSync(file)) {
    const list = listSnapshots(id).map((s) => s.name);
    return { ok: false, reason: `没有这个快照：${name}`, available: list };
  }
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  data.id = id;
  saveBrain(data);
  cache.set(id, data);
  appendAudit(id, { kind: 'restore', name });
  return { ok: true, restored: name, check: identityCheck(id) };
}

export function listSnapshots(id = DEFAULT_ID) {
  const dir = path.join(brainDir(id), 'snapshots');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({
      name: f.replace(/\.json$/, ''),
      size: fs.statSync(path.join(dir, f)).size,
      at: fs.statSync(path.join(dir, f)).mtimeMs,
    }))
    .sort((a, b) => b.at - a.at);
}

/* ── 导入历史 ───────────────────────────────────────────────── */

/**
 * 把宿主已有的历史经历灌进来。
 *
 * 宿主那边往往已经有日记/经验库，不导进来就是"两套记忆各记一套"，
 * 用户问「你记得吗」会出现两个答案。
 *
 * @param {Array} list [{ who, text|what, at, feel, mood, emotion }]
 */
export function importEpisodes(id = DEFAULT_ID, list = [], { source = 'import' } = {}) {
  const brain = ensureBrain(id);
  let imported = 0;
  let skipped = 0;
  const touched = new Map(); // who → 次数
  const seenSource = new Set((brain.memory.episodes ?? []).map((e) => e.sourceKey).filter(Boolean));

  for (const it of Array.isArray(list) ? list : []) {
    const sourceKey = String(it?.sourceKey ?? '');
    if (sourceKey && seenSource.has(sourceKey)) { skipped += 1; continue; }
    const what = String(it?.text ?? it?.what ?? '').trim();
    if (!what) { skipped += 1; continue; }
    const at = Number(it?.at) || nowMs();
    // ⚠️ 第三个参数必须是「现在」，不是 at。
    // 它同时决定 lastRecall（多久没被提起）；传历史时间会让刚搬进来的记忆
    // 一出生就过期，第一次结算就被清空。
    const ep = addEpisode(brain.memory, {
      at,
      who: it.who ?? '',
      what: what.slice(0, 140),
      feel: it.feel ?? '',
      mood: it.mood ?? '',
      emotion: Number(it.emotion) || 0,
      outcome: it.outcome ?? null,
      context: it.context ?? null,
      strategy: it.strategy ?? null,
      evidence: it.via ?? source,
      source,
      // 迁移记忆保留来源 id / 分数 / 重要性；what 仍是可检索正文
      ...(sourceKey ? { sourceKey } : {}),
      ...(Number.isFinite(Number(it.weight)) ? { weight: Number(it.weight) } : {}),
      ...(it.importance === true ? { important: true } : {}),
      ...(it.memu ? { memu: it.memu } : {}),
      // 搬进来的是「已经沉淀过的」——它在宿主那边活过了，不该再按新经历老化
      ...(source === 'import' ? { longTerm: Boolean(it.longTerm ?? false) } : {}),
    }, nowMs());
    if (sourceKey) seenSource.add(sourceKey);
    // 关键：历史 at 通常 <= meta._shardAt，saveBrain 的 fresh 过滤不会把它分片；
    // 不直接 append 就会只加进内存、下次写档被清掉。补录必须自己落年档。
    try {
      appendYearShard(id, new Date(at).getFullYear(), ep);
      ep._sharded = true;
    } catch { /* 分片失败仍保留内存，下一次保存还能重试 */ }
    imported += 1;
    const who = String(it.who ?? '').trim();
    if (who) touched.set(who, (touched.get(who) ?? 0) + 1);
  }

  // 搬进来的也要"认识这个人"——否则检索里永远"还不熟"
  for (const [who, n] of touched) {
    const im = brain.memory.impressions[who] ?? { traits: [], count: 0, lastAt: 0 };
    im.count += n;
    im.lastAt = Math.max(Number(im.lastAt) || 0, nowMs());
    brain.memory.impressions[who] = im;
  }

  saveBrain(brain);
  appendAudit(id, { kind: 'import-episodes', imported, skipped, source, people: touched.size });
  return { ok: true, imported, skipped, people: touched.size, total: brain.memory.episodes.length };
}

/** 记一次"想起"（续命）。 */
export function touch(id, key, { pool = 'facts' } = {}) {
  const brain = ensureBrain(id);
  if (pool === 'facts' && brain.memory.facts[key]) {
    brain.memory.facts[key] = recall(brain.memory.facts[key]);
  }
  return brain;
}

/**
 * 换身体：放下手机坐到电脑前，或者反过来。
 * 没有身体也能活着——只是"想而不得"。
 */
export function setBody(id = DEFAULT_ID, kind, { ownership, apps, scope } = {}) {
  // 允许直接传 { kind: 'desktop' }，少踩一次坑
  if (kind && typeof kind === 'object') kind = kind.kind;
  const brain = ensureBrain(id);
  const prev = brain.body?.kind ?? null;
  brain.body = createBody({
    kind,
    ownership: ownership ?? brain.body?.ownership ?? 'owned',
    apps,
    scope,
  });
  saveBrain(brain);
  appendAudit(id, { kind: 'body', from: prev, to: kind, ownership: brain.body.ownership });
  return brain.body;
}

/** 她想做一件事——这具身体能不能做。永远不抛。 */
export function tryBody(id = DEFAULT_ID, action = {}) {
  const brain = ensureBrain(id);
  const res = canDo(brain.body, action);
  if (!res.ok) appendAudit(id, { kind: 'body-deny', action: action?.type ?? 'unknown', code: res.code });
  return res;
}

/* ── 情绪：按当前情况演变 ─────────────────────────────────────── */

/**
 * 一件事发生了，她此刻是什么感受。
 *
 * 同一件事，人设 + 状态决定坐标：
 *   有劲的鱼 → 掌控感高 → 靠近"生气"
 *   累垮的鱼 → 掌控感低 → 靠近"委屈"
 *
 * @param {object} event { valence:-1~1, intensity:0~1, what?, who? }
 * @param {object} [opts] { blend=0.65 } 新情绪占多少，剩下的是余温
 */

/**
 * A 层：前因。
 *
 * 以前只知道"皮质醇偏高"，不知道"因为谁说了什么"。
 * 这里把每次 feel 的判断和结果留一条，只留最近 5 条。
 */
const EVENT_KINDS = {
  praised: { valence: 0.55, intensity: 0.45 },
  insulted: { valence: -0.65, intensity: 0.7 },
  apology: { valence: 0.25, intensity: 0.4 },
  ignored: { valence: -0.35, intensity: 0.5 },
  reunion: { valence: 0.5, intensity: 0.6 },
  comforted: { valence: 0.45, intensity: 0.4 },
  blamed: { valence: -0.4, intensity: 0.5 },
};

/** 宿主知道“这是什么事件”，但不想手算 valence 时，给一个诚实的桥。
 *  这不是文本情感分析：只认宿主显式传的 kind，不猜语义。 */
function withEventKind(event = {}) {
  const kind = String(event?.kind ?? '').toLowerCase();
  const base = EVENT_KINDS[kind];
  if (!base) return event;
  const out = { ...base, ...event };
  if (event.valence === undefined || event.valence === null || event.valence === '') out.valence = base.valence;
  if (event.intensity === undefined || event.intensity === null || event.intensity === '') out.intensity = base.intensity;
  return out;
}

export function feel(id = DEFAULT_ID, event = {}, opts = {}) {
  event = withEventKind(event);
  bumpHost(ensureBrain(id), 'feel');
  if (Number.isFinite(Number(event?.valence)) || event?.kind) bumpHost(ensureBrain(id), 'feelWithSignal');
  const r = feelInner(id, event, opts);

  // 见到"欠账的人"：情绪起点就偏（严重程度决定偏多少）
  try {
    const b0 = ensureBrain(id);
    const who0 = String(event?.who ?? event?.sender ?? '');
    if (who0 && b0.affect) {
      const off = grudgeMoodOffset(b0, who0);
      if (off.p) b0.affect.p = Number(Math.max(-1, Math.min(1, Number(b0.affect.p ?? 0) + off.p)).toFixed(3));
      if (off.a) b0.affect.a = Number(Math.max(-1, Math.min(1, Number(b0.affect.a ?? 0) + off.a)).toFixed(3));
    }
  } catch { /* 忽略 */ }

  // 亏心：自己刚失约/越界，PAD 偏负；只是被骂不会内疚（那是委屈）。
  try {
    const b0 = ensureBrain(id);
    const dk = String(event?.deedKind ?? '');
    if ((dk === '失信' || dk === '越界') && b0.affect) {
      const g = guiltOf(b0, { kind: dk, who: String(event?.who ?? event?.sender ?? '') });
      if (g > 0) {
        const dp = -g * 0.55, da = g * 0.15, dd = -g * 0.20;
        b0.affect.p = Number(Math.max(-1, Math.min(1, Number(b0.affect.p ?? 0) + dp)).toFixed(3));
        b0.affect.a = Number(Math.max(-1, Math.min(1, Number(b0.affect.a ?? 0) + da)).toFixed(3));
        b0.affect.d = Number(Math.max(-1, Math.min(1, Number(b0.affect.d ?? 0) + dd)).toFixed(3));
        b0.affect.mood = '心虚';
        if (Array.isArray(r?.pad)) {
          r.pad[0] = Number(Math.max(-1, Math.min(1, Number(r.pad[0] ?? 0) + dp)).toFixed(3));
          r.pad[1] = Number(Math.max(-1, Math.min(1, Number(r.pad[1] ?? 0) + da)).toFixed(3));
          r.pad[2] = Number(Math.max(-1, Math.min(1, Number(r.pad[2] ?? 0) + dd)).toFixed(3));
        }
      }
    }
  } catch { /* 内疚偏置失败不影响主流程 */ }

  // 长期情绪的底色：只偏"状态"，不改人格
  try {
    const b0 = ensureBrain(id);
    const bias = biasOf(b0);
    if ((bias.p || bias.a) && b0.affect) {
      b0.affect.p = Number(Math.max(-1, Math.min(1, Number(b0.affect.p ?? 0) + bias.p * 0.3)).toFixed(3));
      b0.affect.a = Number(Math.max(-1, Math.min(1, Number(b0.affect.a ?? 0) + bias.a * 0.3)).toFixed(3));
    }
  } catch { /* 偏置失败不影响主流程 */ }
  try {
    const brain = ensureBrain(id);
    const b = brain.meta ?? {};
    brain.meta = b;
    b.causes = Array.isArray(b.causes) ? b.causes : [];
    b.causes.push({
      at: Date.now(),
      who: String(event?.who ?? event?.sender ?? ''),
      what: String(event?.what ?? event?.text ?? '').slice(0, 60),
      expectation: event?.expectation === 'ongoing' ? 'ongoing' : 'once',
      occ: r?.occ ?? null,
      heard: r?.label ?? r?.mood ?? null,
      mood: brain.affect?.mood ?? null,
      pad: [b.p, b.a, b.d],
    });
    if (b.causes.length > 5) b.causes = b.causes.slice(-5);

    // B 层：挂到人身上——对谁什么感觉，单独记
    if (event?.who || event?.sender) {
      const who = String(event.who ?? event.sender);
      b.targets = b.targets && typeof b.targets === 'object' ? b.targets : {};
      const t = b.targets[who] ?? { p: 0.5, hits: 0 };
      const v = Number(event?.valence ?? 0);

      // 长期情绪均值（漂移 + 状态偏置都要用）：指数滑动平均，约等于近 30 天
      // 注意：必须写在 brain.affect 上 —— 之前写在了 meta 上，biasOf 永远读不到
      {
        const aff = brain.affect;
        if (aff) {
          const prev = aff.avg ?? { p: 0, a: 0, samples: 0 };
          const k = 1 / Math.min(30, (Number(prev.samples) || 0) + 1);
          aff.avg = {
            p: Number(((Number(prev.p) || 0) * (1 - k) + Number(r?.pad?.[0] ?? 0) * k).toFixed(4)),
            a: Number(((Number(prev.a) || 0) * (1 - k) + Number(r?.pad?.[1] ?? 0) * k).toFixed(4)),
            samples: Math.min(30, (Number(prev.samples) || 0) + 1),
          };
        }
      }
      const base = t.hits ? Number(t.p) * 0.55 + 0.45 * 0.5 : 0.5;
      t.p = Number(Math.max(0, Math.min(1, base + v * 0.45)).toFixed(3));
      t.hits += 1;
      t.why = String(event?.text ?? event?.what ?? t.why ?? '').slice(0, 40);
      t.at = Date.now();
      b.targets[who] = t;
    }
    saveBrain(brain);
  } catch { /* 记不下不影响主流程 */ }
  return r;
}

function feelInner(id = DEFAULT_ID, event = {}, { blend = 0.65 } = {}) {
  const brain = ensureBrain(id);
  ensureTemperament(brain);
  // 五条激素先按真实经过时间回落（不需要定时器）
  const prevAffect = brain.affect ?? {};
  const elapsedSince = Number(prevAffect.at ?? brain.meta?.lastFeel?.at ?? 0);
  const halfLifeRaw = brain.persona?.hormoneHalfLife ?? null;
  const halfLife = brain.temperament?.recovery ? temperamentHalfLife(brain, halfLifeRaw) : halfLifeRaw;
  const shelf = decayHormones(prevAffect.h ?? emptyHormones(), elapsedSince ? Date.now() - elapsedSince : 0, { halfLife });

  // 情绪脾气：只在进入现有 OCC 前缩放强度，不改情绪模板 / 词表。
  const incomingIntensity = Number.isFinite(Number(event?.intensity)) ? Number(event.intensity) : 0.5;
  const temperEvent = brain.temperament?.reactivity ? { ...event, intensity: temperIntensity(brain, incomingIntensity) } : event;

  // OCC 四维评价：事件不直接改情绪，先问"跟我有关吗 / 好坏 / 我扛不扛得住 / 怪谁"
  // C：这件事"还会不会再来"
  //   一次性（被路人骂）  → 快涨快退
  //   持续（周五要交东西）→ 同一件事天天压着，强度更高，退得更慢
  const ongoing = event?.expectation === 'ongoing';
  const occEvent = ongoing ? { ...temperEvent, stake: Math.min(1, (Number(event?.stake) || 0.5) * 1.5) } : temperEvent;
  const occ = occAppraise({ event: occEvent, traits: brain.persona.traits, state: brain.state, hormones: shelf });

  // 推动激素
  const pushed = pushHormones(shelf, occ, { traits: brain.persona.traits, event: temperEvent });

  // 激素 → PAD（我们的三根轴没变，只是底换了）
  const padFromH = hormonesToPad(pushed.hormones, { traits: brain.persona.traits, map: brain.persona?.hormoneMap ?? null });
  const r = emotion.feel({
    event: { ...event, valence: padFromH[0], intensity: Math.max(0.15, occ.relevance * Math.abs(occ.stake)) },
    traits: brain.persona.traits,
    state: brain.state,
    vocab: brain.vocab,
  });
  // 记下这一轮的评价和激素，供下次衰减
  r.occ = occ; r.hormones = pushed.hormones; r.hormoneDelta = pushed.delta;
  if (moodPolicy !== 'host') {
    try { recordTemperament(brain, event); } catch { /* 证据记不下不影响情绪 */ }
  }

  // 情绪有余温——但**按真实经过的时间**算，不是固定 35%。
  //
  //   1 分钟前刚被骂 → 余温还在，这次的话冲不动她
  //   3 小时前      → 一半
  //   一天前        → 基本是新的
  //
  // 这就是"体液"那种感觉：浓度自己会降，不需要谁定时来清。
  const prevAt = Number(brain.affect?.at ?? brain.meta?.lastFeel?.at ?? 0);
  const elapsed = prevAt ? Math.max(0, Date.now() - prevAt) : 0;
  const residue = prevAt ? moodResidue(elapsed) : 0.35;
  // 但每件事至少还要能推动她 15%：否则连着挨骂会一点反应都没有
  //
  // 有激素层之后，惯性已经在激素上了（CORT 半衰期 4 小时），
  // 这里再混一次就是"双重惯性"——被夸了还一点不动。所以有激素就全信激素。
  const k = brain.affect?.h ? 1 : Math.max(0.15, Math.min(0.95, 1 - residue));

  // 双源仲裁：宿主说了算时，只算不写——免得两套情绪系统互相覆盖
  if (moodPolicy === 'host') {
    brain.meta.lastFeel = { at: Date.now(), pad: r.pad, label: r.label, stage: r.stage, text: r.text, applied: false };
    saveBrain(brain);
    return { ...r, applied: false, reason: 'moodPolicy=host，情绪以宿主为准，这里只算不写' };
  }

  const prev = brain.affect ?? {};
  const effBlend = moodPolicy === 'blend' ? Math.min(k, 0.5) : k;
  const mix = (next, before) => {
    const old = Number(before);
    const base = Number.isFinite(old) ? old : 0;
    return Number((next * effBlend + base * (1 - effBlend)).toFixed(4));
  };

  brain.affect = {
    // 长期情绪的滚动均值要带过去 —— 不然每次 feel 都从 0 开始，漂移永远看不到"长期"
    ...(prevAffect.avg ? { avg: prevAffect.avg } : {}),
    p: mix(r.pad[0], prev.p),
    a: mix(r.pad[1], prev.a),
    d: mix(r.pad[2], prev.d),
    // 名字按**这次**的感受叫：旧的余温不该拖住命名
    mood: r.label.kind === 'word' ? r.label.word : (r.label.kind === 'variant' ? `${r.label.word}（变体）` : '说不上来'),
    // 余温多少，方便调试时看"她还没缓过来"；at 给下次算间隔用
    carryover: Number(residue.toFixed(2)),
    at: Date.now(),
    // 体液层：三个数说不清的"为什么"，在五条曲线上
    h: r.hormones ?? prevAffect.h ?? null,
    tags: tagsFrom(r.hormones ?? prevAffect.h ?? null),
    occ: r.occ ?? null,
    moodSource: moodPolicy,
  };
  brain.meta.lastFeel = { at: Date.now(), pad: r.pad, blended: [brain.affect.p, brain.affect.a, brain.affect.d], label: r.label, stage: r.stage, text: r.text, applied: true };

  // 阶段三的燃料：真感觉到一个词时记一条实例；落在半径外的变体单独记。
  // 以前这里什么都不写，induce() 永远凑不够 3 条——"她自己归纳情绪"就是纸面功能。
  try {
    const l = r.label;
    if (l?.word && (l.kind === 'word' || l.kind === 'variant')) {
      const cause = String(event?.what ?? event?.text ?? event?.kind ?? '').trim().slice(0, 60);
      const at = Date.now();
      let vocab = brain.vocab ?? {};
      const added = emotion.addInstance(vocab, l.word, { pad: r.pad, cause, at });
      if (added.added) {
        vocab = added.vocab;
        // 变体只在"这是一次新的感受"时计数：五分钟内连着挨骂，不能算三支不同的变体
        if (l.kind === 'variant') {
          const rec = emotion.recordVariant(vocab, l.word, { pad: r.pad, cause, at });
          if (rec.recorded) vocab = rec.vocab;
        }
      }
      brain.vocab = vocab;
      // 攒够三条就自己归纳一次；归纳过的词不再重复归纳
      const entry = brain.vocab?.[l.word];
      if (added.added && (entry?.instances?.length ?? 0) >= 3 && !entry?.definition?.cause) {
        const ind = emotion.induce(brain.vocab, l.word);
        if (ind.induced) {
          brain.vocab = ind.vocab;
          appendAudit(id, { kind: 'induce-emotion', word: l.word, cause: ind.definition?.cause ?? '', auto: true });
        }
      }
    }
  } catch { /* 记不下不影响这一轮的情绪 */ }

  saveBrain(brain);
  return { ...r, applied: true, blended: [brain.affect.p, brain.affect.a, brain.affect.d] };
}

/**
 * 学一个情绪词。**必须两个以上来源一致**才采纳。
 * @param {string[]} sources 例如 ['user:扶摇','douyin'] / ['user:老爹','群聊']
 */
export function learnEmotion(id = DEFAULT_ID, word, { pad, sources = [], cause = '' } = {}) {
  const brain = ensureBrain(id);
  const r = emotion.learn(brain.vocab, word, { pad, sources, cause });
  if (r.learned) {
    brain.vocab = r.vocab;
    saveBrain(brain);
    appendAudit(id, { kind: 'learn-emotion', word, sources: r.sources });
  }
  return { ...r, stage: emotion.stageOf(brain.vocab), knownWords: Object.keys(brain.vocab).length };
}

function emotionOwner(brain) {
  return String(brain?.relation?.address ?? '').trim() || '主人';
}

function normalizeEmotionPad(pad) {
  if (!Array.isArray(pad) || pad.length < 3) return undefined;
  const out = pad.map(Number);
  return out.every((x) => Number.isFinite(x)) ? out.slice(0, 3) : undefined;
}

/**
 * 非主人提出一个情绪词：不直接学，先挂 pending，等主人确认。
 * 主人自己提出：视为已确认，直接学（两个来源：owner + owner-confirmed）。
 *
 * `parent` = 从哪个词里分出来的。变体要变成正式的词，必须有名字（别人给），
 * 自己编一个词就是乱编——所以入口仍然是"提案"，不是自动分裂。
 */
export function proposeEmotion(id = DEFAULT_ID, { word = '', pad, cause = '', by = '', parent = '' } = {}) {
  const brain = ensureBrain(id);
  const w = String(word ?? '').trim().slice(0, 20);
  if (!w) return { ok: false, error: '要给情绪词' };
  const owner = emotionOwner(brain);
  const proposer = String(by ?? '').trim() || '某人';
  let p = normalizeEmotionPad(pad);
  const from = String(parent ?? '').trim().slice(0, 20);
  if (from && !brain.vocab?.[from]) return { ok: false, error: `她没有「${from}」这个词，分不出来` };
  // 没给坐标但指明了母词：按起因找那个候选变体，用它的坐标
  if (from && !p && cause) {
    const hit = emotion.splitCandidates(brain.vocab).find((c) => c.parent === from && c.cause && String(cause).includes(c.cause));
    if (hit) p = normalizeEmotionPad(hit.pad);
  }
  const sourceTag = from ? `variant:${from}` : '';
  if (proposer === owner) {
    const r = learnEmotion(id, w, {
      pad: p,
      cause: String(cause ?? '').slice(0, 160),
      sources: [`owner:${proposer}`, 'owner-confirmed', ...(sourceTag ? [sourceTag] : [])],
    });
    const split = from ? dropParentVariant(id, from, p) : null;
    return { ...r, ok: r.learned !== false, confirmed: true, by: proposer, ...(split ? { split } : {}) };
  }
  brain.meta = brain.meta ?? {};
  brain.meta.emotionProposal = {
    word: w,
    pad: p ?? null,
    cause: String(cause ?? '').slice(0, 160),
    by: proposer,
    parent: from || '',
    at: Date.now(),
    asked: false,
  };
  saveBrain(brain);
  appendAudit(id, { kind: 'emotion-proposal', word: w, by: proposer, parent: from || '', askedOwner: owner });
  return {
    ok: true,
    status: 'pending-owner',
    word: w,
    by: proposer,
    owner,
    parent: from || undefined,
    text: from
      ? `记下了 ${proposer} 的说法：从「${from}」里分出「${w}」，要先问 ${owner}。`
      : `记下了 ${proposer} 的说法，要先问 ${owner}。`,
  };
}

/**
 * 变体正式成为独立的词之后，把它从母词的 variants 里摘掉。
 * 不摘的话，同一个坐标既是"委屈的变体"又是"失落"，两条路会打架。
 */
function dropParentVariant(id, parent, pad) {
  const brain = ensureBrain(id);
  const entry = brain.vocab?.[parent];
  if (!entry?.variants?.length || !Array.isArray(pad)) return null;
  const before = entry.variants.length;
  const kept = entry.variants.filter((v) => emotion.distance(v.pad, pad) > emotion.RADIUS / 2);
  if (kept.length === before) return null;
  brain.vocab = { ...brain.vocab, [parent]: { ...entry, variants: kept } };
  saveBrain(brain);
  appendAudit(id, { kind: 'emotion-split', parent, removed: before - kept.length });
  return { parent, removed: before - kept.length };
}

export function emotionProposalOf(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const p = brain.meta?.emotionProposal;
  if (!p) return { ok: true, pending: null, owner: emotionOwner(brain) };
  return { ok: true, pending: { ...p, owner: emotionOwner(brain) } };
}

/** 主人确认后才真正写入词表。 */
export function confirmEmotionProposal(id = DEFAULT_ID, { by = '' } = {}) {
  const brain = ensureBrain(id);
  const p = brain.meta?.emotionProposal;
  if (!p?.word) return { ok: false, error: '没有待确认的情绪词' };
  const owner = emotionOwner(brain);
  const who = String(by ?? '').trim() || owner;
  if (who !== owner) return { ok: false, error: `只有 ${owner} 能确认，${who} 不行` };
  const r = emotion.learn(brain.vocab, p.word, {
    pad: p.pad ?? undefined,
    cause: p.cause ?? '',
    // 两个来源：提出的人 + 主人确认；从变体分出来的再加一条"这个变体的实证"
    sources: [String(p.by ?? '某人'), `owner:${owner}`, ...(p.parent ? [`variant:${p.parent}`] : [])],
  });
  if (!r.learned) return { ...r, ok: false, stage: emotion.stageOf(brain.vocab), knownWords: Object.keys(brain.vocab).length };
  brain.vocab = r.vocab;
  const split = p.parent ? dropParentVariant(id, p.parent, p.pad) : null;
  delete brain.meta.emotionProposal;
  saveBrain(brain);
  appendAudit(id, { kind: 'learn-emotion-confirmed', word: p.word, by: p.by, owner, parent: p.parent ?? '' });
  return {
    ...r, ok: true,
    stage: emotion.stageOf(brain.vocab),
    knownWords: Object.keys(brain.vocab).length,
    confirmedBy: owner,
    ...(split ? { split } : {}),
  };
}

export function rejectEmotionProposal(id = DEFAULT_ID, { by = '' } = {}) {
  const brain = ensureBrain(id);
  const p = brain.meta?.emotionProposal;
  if (!p) return { ok: true, rejected: false };
  const owner = emotionOwner(brain);
  const who = String(by ?? '').trim() || owner;
  if (who !== owner) return { ok: false, error: `只有 ${owner} 能拒绝` };
  delete brain.meta.emotionProposal;
  saveBrain(brain);
  appendAudit(id, { kind: 'emotion-proposal-rejected', word: p.word, by: p.by, owner });
  return { ok: true, rejected: true, word: p.word };
}

/** 主人回“可以/记住/不”，在下一句观察里消化。 */
function handleEmotionProposalAnswer(brain, text, who = '') {
  const p = brain.meta?.emotionProposal;
  if (!p?.asked) return null;
  const owner = emotionOwner(brain);
  if (String(who ?? '').trim() !== owner) return null;
  const t = String(text ?? '').trim();
  if (!t || t.length > 24) return null;
  if (/^(可以|记住|要|对|好|行|嗯|确认|学|记住吧|可以记住)/.test(t)) {
    return confirmEmotionProposal(brain.id, { by: owner });
  }
  if (/^(不|别|不用|算了|拒绝|不要)/.test(t)) {
    return rejectEmotionProposal(brain.id, { by: owner });
  }
  return null;
}

/** 阶段三：从 ≥3 个实例里自己归纳出这个词的含义。 */
export function induceEmotion(id = DEFAULT_ID, word) {  const brain = ensureBrain(id);
  const r = emotion.induce(brain.vocab, word);
  if (r.induced) {
    brain.vocab = r.vocab;
    saveBrain(brain);
    appendAudit(id, { kind: 'induce-emotion', word, cause: r.definition.cause });
  }
  return r;
}

export function vocabOf(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const variants = {};
  for (const [word, entry] of Object.entries(brain.vocab ?? {})) {
    if (entry?.variants?.length) variants[word] = entry.variants.length;
  }
  return {
    stage: emotion.stageOf(brain.vocab),
    words: Object.keys(brain.vocab),
    detail: brain.vocab,
    variants,
    // 够格分裂成新词、但还没名字的变体（命名要外来，不许她自己编）
    candidates: emotion.splitCandidates(brain.vocab),
  };
}

/**
 * E1~E4：最近这一轮情绪成不成立（《规范》§4.5）。
 * 四条齐 = 成立；不齐就说明哪条缺。
 */
export function emotionValidityOf(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const last = brain.meta?.lastFeel ?? {};
  const label = last.label ?? null;
  const word = label?.word ?? '';
  const causes = Array.isArray(brain.meta?.causes) ? brain.meta.causes : [];
  return emotion.validity({
    pad: last.pad ?? [],
    label,
    event: causes[causes.length - 1] ?? {},
    vocab: brain.vocab,
    instances: brain.vocab?.[word]?.instances ?? [],
  });
}

/**
 * 情绪表达（第③层）：当前情绪 → 脸/声音怎么摆。
 *
 * 只读。外部前端（Live2D / VRM / TTS）拿到的是投影，永远不能反过来写 mood。
 * 没有对应资源时用 generic，拿 face/nuance/intensity 三个语义值自己演。
 */
export function expressionOf(id = DEFAULT_ID, { provider = 'generic', map = null } = {}) {
  const brain = ensureBrain(id);
  return expression.expressionOf({ affect: brain.affect, vocab: brain.vocab, provider, map });
}

/**
 * 给老鱼预装一份情绪词表。
 *
 * **新鱼用不到**——她该从"说不清"开始学。
 * 但一条活了两年的鱼搬进来，不该从"哼哼"开始。
 */
export const BASIC_VOCAB = ['委屈', '生气', '高兴', '失落', '烦', '慌', '得意', '无聊', '累', '暖'];

export function seedVocab(id = DEFAULT_ID, words = BASIC_VOCAB) {
  const brain = ensureBrain(id);
  let added = 0;
  for (const w of words) {
    if (brain.vocab[w]) continue;
    const p = emotion.PROTOTYPES[w];
    if (!p) continue;
    brain.vocab[w] = {
      pad: [...p.pad],
      cause: p.cause,
      body: p.body,
      action: p.action,
      instances: [],
      sources: ['seed'],
      learnedAt: Date.now(),
    };
    added += 1;
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'seed-vocab', added, total: Object.keys(brain.vocab).length });
  return { ok: true, added, total: Object.keys(brain.vocab).length, stage: emotion.stageOf(brain.vocab) };
}

/**
 * 精确导入词表（来自 exportPack，或别的系统导出的）。
 * @param {Array} list [{ word, pad:[p,a,d], cause, body, action, instances }]
 */
export function importVocab(id = DEFAULT_ID, list = []) {
  const brain = ensureBrain(id);
  let imported = 0;
  for (const it of Array.isArray(list) ? list : []) {
    const word = String(it?.word ?? it?.name ?? '').trim();
    if (!word) continue;
    const proto = emotion.PROTOTYPES[word] ?? {};
    const pad = Array.isArray(it.pad)
      ? [0, 1, 2].map((i) => Math.max(-1, Math.min(1, Number(it.pad[i]) || 0)))
      : (proto.pad ?? [0, 0, 0]);
    brain.vocab[word] = {
      pad,
      cause: it.cause ?? proto.cause ?? '',
      body: it.body ?? proto.body ?? '',
      action: it.action ?? proto.action ?? '',
      instances: Array.isArray(it.instances) ? it.instances.slice(-20) : [],
      sources: [...new Set([...(it.sources ?? []), 'import'])].slice(-8),
      learnedAt: Number(it.learnedAt) || Date.now(),
    };
    imported += 1;
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'import-vocab', imported, total: Object.keys(brain.vocab).length });
  return { ok: true, imported, total: Object.keys(brain.vocab).length, stage: emotion.stageOf(brain.vocab) };
}

/* ── 记忆卡片：上下文过长时压缩中段 ───────────────────────────── */

export function needsCard(id = DEFAULT_ID, contextChars = 0) {
  return shouldCompact(contextChars);
}

/**
 * 把最近的一段经历压成一张卡片（≈160 字）。
 * 原文可以裁掉，卡片留在上下文里。
 */
export function compactNow(id = DEFAULT_ID, { episodes } = {}) {
  const brain = ensureBrain(id);
  const list = Array.isArray(episodes) ? episodes : brain.memory.episodes.slice(-12);
  const card = makeCard(list);
  if (!card) return { ok: false, reason: '没有可压缩的经历' };
  addCard(brain.memory, card);
  saveBrain(brain);
  appendAudit(id, { kind: 'card', chars: card.chars, from: card.from.length });
  return { ok: true, card };
}

export function cardsOf(id = DEFAULT_ID) {
  return ensureBrain(id).memory.cards ?? [];
}

/* ── 身体驱动：真的去开 App ───────────────────────────────────── */

const drivers = new Map(); // id -> driver

/**
 * 老鱼的身体可能还写着 phone（它是在手机语境下长大的），搬到电脑上"手"就废了。
 * 不偷偷换身体——但真要用手的这一刻，发现这台机器根本没有手机，
 * 就当场纠正并记一笔，让她自己知道"我换了个身体"。
 */
function autoHealBody(brain) {
  const kind = brain?.body?.kind;
  if (kind !== 'phone' && kind !== 'tablet') return null;
  const onDesktop = process.platform === 'win32' || process.platform === 'darwin' || process.platform === 'linux';
  if (!onDesktop) return null;
  let hasAdb = false;
  try {
    const out = execFileSync('adb', ['devices'], { timeout: 2000, encoding: 'utf8' });
    hasAdb = /\tdevice\b/.test(String(out));
  } catch {
    hasAdb = false;
  }
  if (hasAdb) return null;
  const from = brain.body.kind;
  brain.body = { ...brain.body, kind: 'desktop', healedFrom: from, healedAt: nowMs() };
  try { appendAudit(brain.id, { kind: 'body-heal', from, to: 'desktop', why: '这台是电脑，没有手机设备' }); } catch { /* 记不上就算了 */ }
  return { from, to: 'desktop' };
}

function getDriver(brain) {
  // 老鱼可能还写着 phone，但这台是电脑——真要用手的这一刻当场纠正
  autoHealBody(brain);
  const key = `${brain.id}:${brain.body?.kind}:${brain.body?.ownership}`;
  if (drivers.has(key)) return drivers.get(key);
  const d = driverFor(brain.body, {
    adbPath: process.env.FEISHU_ADB || 'adb',
    deviceId: process.env.FEISHU_DEVICE || '',
    evidenceDir: path.join(dataDir(), 'evidence', brain.body?.kind ?? 'none'),
  });
  drivers.set(key, d);
  return d;
}

/**
 * 让她真的做一件事。
 *
 *   execAction('default', { type:'open_app', package:'com.ss.android.ugc.aweme', app:'douyin', capability:2 })
 *   execAction('default', { type:'screenshot' })
 *
 * 先过权限闸，再调驱动，最后记账——**没有 evidence 的动作不算发生**。
 */
export async function execAction(id = DEFAULT_ID, action = {}) {
  const brain = ensureBrain(id);
  bumpHost(brain, 'action');
  const gate = canDo(brain.body, action);
  if (!gate.ok) {
    appendAudit(id, { kind: 'deny', code: gate.code, action: action.type });
    return gate;
  }

  const driver = getDriver(brain);
  const res = await driver.exec(action);
  const rec = recordAction(brain.body, action, res, res.evidence);
  brain.memory.lastActions = [...(brain.memory.lastActions ?? []), rec].slice(-50);
  // 做过的事也要记：回复了谁、评论了什么，不只是"看过"
  try {
    const t = String(action?.type ?? '').toLowerCase();
    if (res.ok !== false && (/reply|comment|send|message|dm|chat/.test(t) || action?.target || action?.replyTo)) {
      recordInteraction(brain.memory, action?.app ?? action?.platform ?? '', {
        action: t,
        target: action?.target ?? action?.who ?? action?.to,
        targetId: action?.targetId ?? action?.toId,
        text: action?.text ?? res.evidence,
        replyTo: action?.replyTo,
        at: nowMs(),
      });
    }
  } catch { /* 记交互失败不挡动作 */ }
  saveBrain(brain);
  appendAudit(id, {
    kind: 'action',
    type: action.type,
    ok: res.ok !== false,
    code: res.code ?? 'OK',
    evidence: res.evidence ?? null,
  });
  return res;
}

/**
 * 卸载：**临界点 + 三问**，两个都过才动手。
 *
 * @param {object} q  { why:'追到的事件', fits:true, consequence:'删了会怎样' }
 */
export async function requestUninstall(id = DEFAULT_ID, pkg, q = {}) {
  const brain = ensureBrain(id);
  if (!pkg) return { ok: false, code: 'E_ARGS', reason: '缺 package' };

  const threshold = 0.5 + 0.4 * (brain.persona.traits?.心软 ?? 0.5);
  if ((brain.patience ?? 1) < threshold) {
    return {
      ok: false,
      code: 'E_NOT_YET',
      reason: `还没攒够（忍耐 ${Number(brain.patience ?? 1).toFixed(2)} < 临界 ${threshold.toFixed(2)}）——那只是情绪，不是决定`,
    };
  }

  if (!q.why) return { ok: false, code: 'Q1', reason: 'Q1 没过：说不出为什么想删' };
  if (q.fits === false) return { ok: false, code: 'Q2', reason: 'Q2 没过：这不像她会做的事' };
  if (!q.consequence) return { ok: false, code: 'Q3', reason: 'Q3 没过：没想过删了会怎样' };

  return execAction(id, { type: 'uninstall', package: pkg, capability: CAPABILITY.DESTROY });
}

/* ── 重大转折：一次改多条，但必须留证据 ───────────────────────── */

/**
 * 她想通了一件事——允许一次推动多条命题，不像日常那样只动 0.01。
 *
 * @param {object} o
 * @param {string[]} o.units     要动的命题 id
 * @param {'up'|'down'} o.direction
 * @param {number} [o.magnitude] 1~5，对应 ±0.01×magnitude
 * @param {string} o.evidence    凭什么改（必填，没有证据不许改）
 */
export function reframe(id = DEFAULT_ID, { units = [], direction = 'up', magnitude = 3, evidence = '' } = {}) {
  const brain = ensureBrain(id);
  if (!evidence) return { ok: false, reason: '没有证据的转折不算转折' };
  if (!units.length) return { ok: false, reason: '没指定要动哪几条命题' };

  const before = Object.fromEntries(brain.persona.units.filter((u) => units.includes(u.id)).map((u) => [u.id, u.weight]));
  brain.persona.units = evolve(brain.persona.units, {
    consistent: direction === 'up' ? units : [],
    conflicting: direction === 'down' ? units : [],
    at: nowMs(),
    step: magnitude,
  });
  const after = Object.fromEntries(brain.persona.units.filter((u) => units.includes(u.id)).map((u) => [u.id, u.weight]));

  refreshBrief(brain);
  saveBrain(brain);
  appendAudit(id, { kind: 'reframe', direction, magnitude, evidence: String(evidence).slice(0, 120), before, after });
  return { ok: true, direction, magnitude, before, after };
}

/* ── 人格卡：只加载，不代写 ───────────────────────────────────── */

/**
 * 换一张人格卡。这是"已经写好的鱼只需要加载卡"的入口。
 *
 * **不生成卡，只接收卡。** 卡必须由用户写（或别的工具写），这里只负责装进来。
 * 记忆、关系、身体、情绪词表全部保留——只换人格部分。
 */
export function importRoleCard(id = DEFAULT_ID, cardText, { name = 'imported', source = 'manual' } = {}) {
  if (!cardText || String(cardText).trim().length < 4) {
    return { ok: false, reason: '卡太短了，至少 4 字' };
  }
  const brain = ensureBrain(id);
  const prev = {
    units: brain.persona.units.length,
    traits: roundTraits(brain.persona.traits),
    source: brain.persona.source ?? null,
  };

  const { traits, units, traitHints } = birthFromCard(String(cardText));
  const badHints = (traitHints ?? []).filter((h) => h.value === null);
  const hash = crypto.createHash('sha1').update(String(cardText)).digest('hex').slice(0, 12);
  const prevCardText = String(brain.persona?.cardText ?? '');
  const prevHash = cardHash(prevCardText);

  brain.persona = {
    ...brain.persona,
    // 卡原文必须跟着换：否则冷启动指纹还是旧卡，题不会重生成
    cardText: String(cardText),
    traits,
    units,
    brief: '',
    source: { kind: 'card', name, source, hash, importedAt: nowMs() },
  };
  brain.roleCard = name;

  // 换卡 = 换了个人：上一张卡长出来的冷启动倾向不能继续当"她"
  if (prevHash !== cardHash(String(cardText))) {
    let changed = 0;
    for (const e of brain.thinking?.experiences ?? []) {
      if (e.features?.coldStart && e.status === 'active') { e.status = 'stale'; changed += 1; }
    }
    if (changed) {
      consolidate(brain);
      writeThinkingFile(brain.id, brain.thinking, { merge: true });
    }
  }
  brain.self.style = styleVector(traits);
  brain.self.styleName = dominantStyle(brain.self.style);
  brain.meta = brain.meta ?? {};
  brain.meta.traitHintsUnknown = badHints.map((h) => `${h.name}=${h.raw}`).slice(0, 20);

  refreshBrief(brain);
  if (badHints.length) {
    appendAudit(id, { kind: 'trait-hint-unknown', hints: badHints.map((h) => `${h.name}=${h.raw}`) });
    logOnce('[brain] 卡里这些手写特质认不出，已忽略：' + badHints.map((h) => `${h.name}=${h.raw}`).join('、') + '（写数字 0~1 或 高/中/低）');
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'import-card', name, hash, units: units.length, prevUnits: prev.units });

  return { ok: true, name, hash, units: units.length, previous: prev, traits: roundTraits(traits) };
}

/* ── 检索：内置关键词 + 可插拔的语义检索 ─────────────────────── */

let extraRetriever = null;

/**
 * 接一个外部检索器（向量库、图谱都行）。
 *
 * 约定：**同步**返回字符串数组，按相关度从高到低。
 * 异步检索（向量/网络）请在宿主侧预取成缓存，这里只读缓存——
 * 因为唤醒是同步路径，await 会把桥接卡住。
 *
 * @param {(cue:object, memory:object) => string[]} fn  传 null 取消
 */
export function setRetriever(fn) {
  extraRetriever = typeof fn === 'function' ? fn : null;
  return extraRetriever !== null;
}

export function currentRetriever() {
  return extraRetriever;
}

/* ── 平台记忆：她刷过什么 ─────────────────────────────────────── */

/** 记一条"她在某平台看到了什么"（不吃人设，只进记忆） */
export function recordAppSeen(id = DEFAULT_ID, app, item = {}) {
  const brain = ensureBrain(id);
  const entry = recordSeen(brain.memory, app, item);
  if (!entry) return { ok: false, reason: '缺 app 名' };
  saveBrain(brain);
  return { ok: true, app, entry };
}

/** 记一次她做过的事：回复/评论/私聊了谁 */
export function recordAppAction(id = DEFAULT_ID, { app = '', action = 'reply', target = '', targetId = '', text = '', replyTo = '', at } = {}) {
  const brain = ensureBrain(id);
  const entry = recordInteraction(brain.memory, app, { action, target, targetId, text, replyTo, at });
  saveBrain(brain);
  return { ok: true, entry };
}

/** 最近回过谁 */
export function interactionsOf(id = DEFAULT_ID, { limit = 5, who = '' } = {}) {
  return recentInteractions(ensureBrain(id).memory, { limit, who });
}

/** 某个平台的印象；不传 app 就返回全部平台的摘要 */
export function appMemory(id = DEFAULT_ID, app = null) {
  const brain = ensureBrain(id);
  const traits = brain.persona.traits;
  if (!app) return appSummary(brain.memory, traits);
  return {
    taste: appTaste(brain.memory, app, { traits, limit: 8 }),
    recent: recallApp(brain.memory, app, { limit: 10 }),
    summary: appSummary(brain.memory, traits)[app] ?? null,
  };
}

/** 她此刻更想摸哪个 App（由当前人设算） */
export function pickApp(id = DEFAULT_ID, rng = Math.random) {
  return chooseApp(ensureBrain(id).persona.traits, rng);
}

/**
 * 从那批内容里挑一条她想看的。
 * pool = [{ title, kind }]，由宿主从平台/卡池里取。
 */
export function pickContent(id = DEFAULT_ID, app = '', pool = [], rng = Math.random) {
  const brain = ensureBrain(id);
  return chooseContent(brain.persona.traits, brain.memory, app, pool, rng);
}

/** 看她现在的口味：先验（人设派生的）和合成后的（先验+经历） */
export function tasteOf(id = DEFAULT_ID, app = '') {
  const brain = ensureBrain(id);
  return {
    prior: priorTaste(brain.persona.traits),
    effective: effectiveTaste(brain.memory, app, brain.persona.traits),
    traits: roundTraits(brain.persona.traits),
  };
}

/** 这件事她以前见过类似的吗（跨平台） */
export function seenBefore(id = DEFAULT_ID, text = '') {
  return similarSeen(ensureBrain(id).memory, text);
}

/* ── 身份体检：换脑之后还是不是她 ─────────────────────────────── */

/**
 * 「我还是我吗」不用哲学，查三样东西在不在：
 *   ① 记忆   跟谁发生过什么
 *   ② 自我叙事 她以为的自己
 *   ③ 关系   认谁、怎么称呼
 *
 * 三个都在 → 是她；缺一个 → 像她但不是她；全没有 → 只是同名。
 */
export function identityCheck(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const episodes = b.memory.episodes.length;
  const people = Object.keys(b.memory.impressions ?? {}).length;
  const cards = (b.memory.cards ?? []).length;
  const narrative = Boolean(b.self?.narrative);
  const relation = Boolean(b.relation?.type);

  const marks = [episodes + people > 0, narrative, relation];
  const verdict = marks.every(Boolean)
    ? '是她'
    : marks.some(Boolean) ? '像她，但不是她' : '同名而已';

  return {
    id,
    memory: { episodes, people, cards },
    narrative,
    narrativeText: b.self?.narrative ?? '',
    relation: relation ? { type: b.relation.type, address: b.relation.address ?? '' } : null,
    verdict,
  };
}

/* ── 脑包：把"她"打包带走 ────────────────────────────────────── */

export const PACK_FORMAT = 'feiyu-brainpack/1';

/**
 * 导出"她"——人设 + 记忆 + 关系 + 词表 + 情绪。
 * **换脑不是换人的前提是这个包带得走。**
 */
export function exportPack(id = DEFAULT_ID, { includeMemory = true } = {}) {
  const b = ensureBrain(id);
  return {
    format: PACK_FORMAT,
    exportedAt: nowMs(),
    id: b.id,
    born: b.born,
    roleCard: b.roleCard,
    persona: b.persona,
    self: b.self,
    relation: b.relation,
    vocab: b.vocab ?? {},
    affect: b.affect ?? {},
    body: b.body ? { kind: b.body.kind, ownership: b.body.ownership } : null,
    patience: b.patience,
    ...(includeMemory ? { memory: b.memory } : {}),
  };
}

/**
 * 把包装回来。
 *
 * 只认 `feiyu-brainpack/1`；别的格式（aurobot / 口袋 / TavernCard）需要先写迁移器转成这个格式。
 * 宁可拒收，也不假装兼容。
 */
export function importPack(pack, { id, keepMemory = true } = {}) {
  if (!pack || pack.format !== PACK_FORMAT) {
    return { ok: false, reason: `不是 ${PACK_FORMAT} 格式，先用迁移器转一下` };
  }
  const units = pack.persona?.units ?? [];
  if (!units.length) return { ok: false, reason: '包里没有命题，导进来也是空壳' };

  const targetId = id ?? pack.id ?? DEFAULT_ID;
  const identity = units.find((u) => u.kind === 'identity')?.text ?? `你是${pack.roleCard ?? targetId}`;
  const cardText = [identity, ...units.filter((u) => u.kind !== 'identity').map((u) => `- ${u.text}`)].join('\n');

  const brain = birth({
    id: targetId,
    relation: pack.relation?.type ?? 'parent',
    address: pack.relation?.address ?? '',
    cardText,
    cardName: pack.roleCard ?? targetId,
  });

  // 用包里的原样覆盖：保留命题 id、权重、来源——这些是"她"的部分
  brain.persona = { ...pack.persona, brief: '' };
  brain.self = { ...brain.self, ...(pack.self ?? {}) };
  brain.self.style = brain.self.style ?? styleVector(brain.persona.traits);
  brain.self.styleName = dominantStyle(brain.self.style);
  if (pack.relation) brain.relation = pack.relation;
  brain.vocab = pack.vocab ?? {};
  brain.affect = pack.affect ?? brain.affect;
  if (Number.isFinite(pack.patience)) brain.patience = pack.patience;
  if (keepMemory && pack.memory) brain.memory = { ...emptyMemory(), ...pack.memory };
  if (pack.body?.kind) {
    try { brain.body = createBody({ kind: pack.body.kind, ownership: pack.body.ownership }); } catch { /* 身体坏了不影响她是谁 */ }
  }
  if (Number.isFinite(pack.born)) brain.born = pack.born;

  refreshBrief(brain);
  saveBrain(brain);
  cache.set(targetId, brain);
  appendAudit(targetId, { kind: 'import-pack', from: pack.id ?? '?', units: units.length, memory: keepMemory });

  return { ok: true, id: targetId, units: units.length, check: identityCheck(targetId) };
}

/* ── 记忆搬迁：老鱼把过去搬进来 ─────────────────────────────── */

/**
 * 把宿主已有的记忆搬进脑子。
 *
 * 这是**有损转换**，不是复制：宿主日记是流水账，脑子里存的是"她记得的事"。
 * 每条都标 source:'import'，将来能分清哪些是亲历、哪些是搬来的。
 *
 *   migrateMemory('old', { text, format: 'jsonl' })           // 真搬
 *   migrateMemory('old', { text, format: 'days', dryRun: true }) // 只看会搬多少
 */
export function migrateMemory(id = DEFAULT_ID, { text = '', format = 'jsonl', dryRun = false } = {}) {
  const brain = ensureBrain(id);
  const parsed = parseAny(String(text ?? ''), format);
  const d = dedupe(parsed.episodes, { existing: brain.memory.episodes });

  const ats = d.episodes.map((e) => e.at).filter((t) => t > 0).sort((a, b) => a - b);
  const report = {
    format,
    parsed: parsed.episodes.length,
    duplicated: d.duplicated,
    willImport: d.episodes.length,
    parseErrors: parsed.errors.slice(0, 20),
    parseErrorCount: parsed.errors.length,
    span: ats.length ? { from: new Date(ats[0]).toISOString().slice(0, 10), to: new Date(ats[ats.length - 1]).toISOString().slice(0, 10) } : null,
  };

  if (dryRun) return { ok: true, dryRun: true, report };

  const r = importEpisodes(id, d.episodes, { source: 'import' });
  return { ok: true, dryRun: false, report, imported: r.imported, total: r.total };
}

/**
 * 往 archive.jsonl 追加一批，然后检查要不要压包。
 *
 * 归档只增不减——20 年单条就到 1.5 MB，50 万条会堆到几百 GB。
 * 1.6.6 就写了"超 5MB 压 gz"，但一直只接在 audit 上，没接到 archive。
 */
function appendArchive(id, rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  const file = path.join(brainDir(id), 'archive.jsonl');
  try {
    fs.appendFileSync(file, rows.map((x) => JSON.stringify(x)).join('\n') + '\n', 'utf8');
    rotateArchive(file);
  } catch { /* 写不进就下次再说 */ }
}

/** 读归档（过期但没丢的那些） */
export function readArchive(id = DEFAULT_ID, limit = 20) {
  const file = path.join(brainDir(id), 'archive.jsonl');
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  return lines.slice(-limit).map((l) => {
    try { return JSON.parse(l); } catch { return { raw: l }; }
  });
}

/* ── 全量整合：把宿主所有记忆并成一份 ───────────────────────── */

/** 脑里最多存多少条经历，超了自动压卡片 + 归档（防止 brain.json 无限膨胀） */
export const MAX_EPISODES = 5000;

/**
 * 容量保护：最老的一批压成卡片，原文进 archive.jsonl。
 *
 * 不是"一次吃掉两百条"——按 20 条一张卡片分批压，别让一次溢出把半年吃成 160 字。
 */
function enforceCapacity(brain) {
  const eps = brain.memory.episodes;
  if (eps.length <= maxEpisodes) return { compacted: 0, cards: 0 };
  const overflow = eps.length - maxEpisodes;
  const take = Math.min(overflow, eps.length);
  const oldest = eps.slice(0, take);

  let cards = 0;
  for (let i = 0; i < oldest.length; i += 20) {
    const chunk = oldest.slice(i, i + 20);
    const card = makeCard(chunk);
    if (card) { addCard(brain.memory, card); cards += 1; }
  }

  appendArchive(brain.id, oldest.map((x) => ({ ...x, archiveReason: 'capacity' })));
  brain.memory.episodes = eps.slice(take);
  appendAudit(brain.id, { kind: 'capacity', compacted: take, cards });
  return { compacted: take, cards };
}

/**
 * 把多份记忆一次性并进来。**这是"只剩一份记忆"的唯一入口。**
 *
 * @param {Array} sources [{ path, text, format }]
 * @param {object} [opts]
 * @param {boolean} [opts.dryRun]       只算不写
 * @param {boolean} [opts.deleteSource] 搬完把原文件改名成 .migrated（不是删除，留后悔药）
 */
export function migrateAll(id = DEFAULT_ID, sources = [], { dryRun = false, deleteSource = false } = {}) {
  const brain = ensureBrain(id);
  const all = [];
  const errors = [];
  const files = [];

  for (const s of Array.isArray(sources) ? sources : []) {
    if (!s?.text) continue;
    files.push(s.path ?? '(inline)');
    const r = parseAny(String(s.text), s.format ?? 'jsonl');
    all.push(...r.episodes);
    for (const e of r.errors.slice(0, 3)) errors.push({ path: s.path ?? '', ...e });
  }

  const d = dedupe(all, { existing: brain.memory.episodes });
  const ats = d.episodes.map((e) => e.at).filter((t) => t > 0).sort((a, b) => a - b);
  const report = {
    files: files.length,
    parsed: all.length,
    duplicated: d.duplicated,
    willImport: d.episodes.length,
    errors: errors.slice(0, 20),
    errorCount: errors.length,
    span: ats.length ? { from: new Date(ats[0]).toISOString().slice(0, 10), to: new Date(ats[ats.length - 1]).toISOString().slice(0, 10) } : null,
  };

  if (dryRun) return { ok: true, dryRun: true, report };

  const r = importEpisodes(id, d.episodes, { source: 'import' });
  const cap = enforceCapacity(brain);

  // 原始文件不 rm，改名 —— 用户要删自己删，别让我们替他做不可逆的事
  const renamed = [];
  if (deleteSource) {
    for (const p of files) {
      if (!p || p === '(inline)' || !fs.existsSync(p)) continue;
      try {
        fs.renameSync(p, `${p}.migrated`);
        renamed.push(`${p}.migrated`);
      } catch (e) {
        errors.push({ path: p, reason: `改名失败：${e?.message ?? e}` });
      }
    }
  }

  return {
    ok: true,
    dryRun: false,
    report,
    imported: r.imported,
    total: r.total,
    compacted: cap.compacted,
    renamed,
    check: identityCheck(id),
  };
}

/** 迁完之后的自检：搬进来的东西到底能不能被想起来 */
export function verifyMemory(id = DEFAULT_ID, { samples = 5 } = {}) {
  const brain = ensureBrain(id);
  const eps = brain.memory.episodes;
  const imported = eps.filter((e) => e.source === 'import').length;
  const live = eps.filter((e) => e.source === 'live').length;

  const picked = eps.filter((e) => e.what).slice(-samples);
  const checks = picked.map((e) => {
    const kw = String(e.what).slice(0, 6);
    const line = wakeLine(id, { who: e.who ?? '', text: kw });
    return { keyword: kw, found: line.includes(kw.slice(0, 3)) };
  });

  return {
    id,
    episodes: eps.length,
    imported,
    live,
    cards: (brain.memory.cards ?? []).length,
    people: Object.keys(brain.memory.impressions ?? {}).length,
    check: identityCheck(id),
    recall: checks,
    recallRate: checks.length ? checks.filter((c) => c.found).length / checks.length : 1,
  };
}

/* ── 日记：她自己的心房 ─────────────────────────────────────── */

/** 日记目录：<dataDir>/days/，跟宿主自己的日记分开，别互相覆盖 */
export function diaryDir(id = DEFAULT_ID) {
  return path.join(brainDir(id), 'days');
}

export function diaryPath(id = DEFAULT_ID, date = '') {
  const d = date || dayKey();
  return path.join(diaryDir(id), `${d}.md`);
}

/**
 * 今天的素材 + 第一人称骨架。
 * 脑子不出文笔，只给料——宿主拿 draft 让模型用她的口吻写成日记。
 */
export function diaryDigest(id = DEFAULT_ID, date = '') {
  const brain = ensureBrain(id);
  return dayDigest(brain, date || dayKey());
}

/**
 * 她把日记存回来。
 *
 * 存完之后这段文字会被当作"她写过的"记进记忆——将来问"你写过什么"能想起来。
 * **日记要带心情**：正文里没写就补一行（`withMood:false` 可关掉）。
 */
export function writeDiary(id = DEFAULT_ID, { date = '', text = '', withMood = true } = {}) {
  const brain = ensureBrain(id);
  const body = String(text ?? '').trim();
  if (!body) return { ok: false, reason: '日记是空的' };

  const d = date || dayKey();
  const mood = brain.affect?.mood ?? '';
  const hasMood = mood && mood !== '平静' && mood !== '说不上来';

  // 她自己写了心情就不动；没写就补一行，别让日记丢了心情
  let final = body;
  let moodAdded = false;
  if (withMood && hasMood && !/心情/.test(final)) {
    final = `${final}\n\n心情：${mood}`;
    moodAdded = true;
  }

  const dir = diaryDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const file = diaryPath(id, d);
  fs.writeFileSync(file, final.endsWith('\n') ? final : `${final}\n`, 'utf8');

  // 记进记忆：以后能想起来"我写过什么"
  addEpisode(brain.memory, {
    who: '',
    what: `我写了日记：${final.replace(/\s+/g, ' ').slice(0, 60)}`,
    feel: hasMood ? mood : '',
    mood: hasMood ? mood : '',
    source: 'diary',
    evidence: file,
  }, nowMs());

  if (!Array.isArray(brain.meta.diary)) brain.meta.diary = [];
  if (!brain.meta.diary.includes(d)) brain.meta.diary.push(d);
  brain.meta.diary = brain.meta.diary.slice(-400);

  // 心情单独存一份，方便按月看她的情绪曲线
  if (!brain.meta.diaryMood) brain.meta.diaryMood = {};
  brain.meta.diaryMood[d] = hasMood ? mood : '';

  saveBrain(brain);
  appendAudit(id, { kind: 'diary', date: d, chars: final.length, mood: brain.meta.diaryMood[d], moodAdded });
  return { ok: true, date: d, file, chars: final.length, mood: brain.meta.diaryMood[d] || null, moodAdded };
}

export function readDiary(id = DEFAULT_ID, date = '') {
  const file = diaryPath(id, date);
  if (!fs.existsSync(file)) return null;
  const brain = ensureBrain(id);
  const d = path.basename(file, '.md');
  return {
    date: d,
    text: fs.readFileSync(file, 'utf8'),
    mood: brain.meta.diaryMood?.[d] ?? null,
  };
}

export function listDiary(id = DEFAULT_ID) {
  const dir = diaryDir(id);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const full = path.join(dir, f);
      return { date: f.replace(/\.md$/, ''), size: fs.statSync(full).size, at: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * 把**她以前写过的日记**搬进来。
 *
 * 不是把流水账重新生成一遍——那是造假。原样拷贝，一个字不改。
 * @param {Array} list [{ date:'2025-11-20', text:'...' }]
 */
export function importDiary(id = DEFAULT_ID, list = [], { overwrite = false } = {}) {
  const brain = ensureBrain(id);
  const dir = diaryDir(id);
  fs.mkdirSync(dir, { recursive: true });
  let imported = 0;
  let skipped = 0;
  for (const it of Array.isArray(list) ? list : []) {
    const date = String(it?.date ?? '').trim();
    const text = String(it?.text ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !text) { skipped += 1; continue; }
    const file = diaryPath(id, date);
    if (fs.existsSync(file) && !overwrite) { skipped += 1; continue; }
    fs.writeFileSync(file, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
    if (!Array.isArray(brain.meta.diary)) brain.meta.diary = [];
    if (!brain.meta.diary.includes(date)) brain.meta.diary.push(date);
    imported += 1;
  }
  brain.meta.diary = (brain.meta.diary ?? []).slice(-400);
  saveBrain(brain);
  appendAudit(id, { kind: 'import-diary', imported, skipped });
  return { ok: true, imported, skipped, days: listDiary(id).length };
}

/** 日记也能被检索：问"你写过什么"时用它 */
export function recallDiary(id = DEFAULT_ID, word = '', { limit = 3 } = {}) {
  const list = listDiary(id);
  if (!list.length) return [];
  const q = String(word ?? '').trim();
  const hits = [];
  for (const d of list) {
    const r = readDiary(id, d.date);
    if (!r) continue;
    if (!q || r.text.includes(q)) hits.push({ date: r.date, excerpt: r.text.replace(/\s+/g, ' ').slice(0, 80) });
    if (hits.length >= limit) break;
  }
  return hits;
}

/* ── 特质：开放维度（她自己长出来的）────────────────────────── */

/**
 * 模型提名一个新维度（B 路径）。
 *
 * 脑不做"理解"——理解是模型的事。模型读完对话觉得"她今天很上头"，
 * 就调这个把「上头」登记成她的一个维度，脑负责存、算、衰减、蜕皮。
 */
export function defineTrait(id = DEFAULT_ID, name = '', weight = 0.6, { source = 'model' } = {}) {
  const brain = ensureBrain(id);
  const n = String(name ?? '').trim();
  if (n.length < 2 || n.length > 8) return { ok: false, reason: '维度名 2~8 个字' };
  const w = Number.isFinite(Number(weight)) ? Math.max(0, Math.min(1, Number(weight))) : 0.6;

  brain.persona.traits = { ...(brain.persona.traits ?? {}), [n]: w };
  brain.persona.openTraits = { ...(brain.persona.openTraits ?? {}), [n]: w };
  brain.self.style = styleVector(brain.persona.traits);
  brain.self.styleName = dominantStyle(brain.self.style);
  saveBrain(brain);
  appendAudit(id, { kind: 'define-trait', name: n, weight: w, source });
  return { ok: true, name: n, weight: w, total: Object.keys(brain.persona.traits).length };
}

/**
 * 看她现在有哪些维度：哪些是先验的，哪些是她自己长出来的。
 */
export function traitReport(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const known = new Set(Object.keys(brain.persona.knownTraits ?? TRAIT_LEXICON));
  const rows = Object.entries(brain.persona.traits ?? {})
    .map(([name, weight]) => ({
      name,
      weight: Number(Number(weight).toFixed(2)),
      kind: known.has(name) ? 'known' : 'open',
    }))
    .sort((a, b) => b.weight - a.weight);
  return {
    total: rows.length,
    known: rows.filter((r) => r.kind === 'known').length,
    open: rows.filter((r) => r.kind === 'open').length,
    rows,
    openRows: rows.filter((r) => r.kind === 'open'),
  };
}

/**
 * 模型提名一条纲（B 路径）。
 *
 * 算法只能从字面统计出"什么词反复出现"，但**"这意味着什么"要靠理解**。
 * 模型看完对话觉得"她好像把上学当成一件很重的事"，就调这个把它记成纲。
 */
export function defineGist(id = DEFAULT_ID, text = '', { keyword = '', count = 1 } = {}) {
  const brain = ensureBrain(id);
  const t = String(text ?? '').trim();
  if (t.length < 4) return { ok: false, reason: '纲至少 4 个字' };
  if (!Array.isArray(brain.memory.gists)) brain.memory.gists = [];
  const key = keyword || t.slice(0, 8);
  const id2 = `g_${key}`;
  const existed = brain.memory.gists.find((g) => g.id === id2);
  if (existed) {
    existed.text = t;
    existed.count = Number(count) || existed.count;
    existed.at = nowMs();
  } else {
    brain.memory.gists.push({
      id: id2, kind: 'gist', topic: 'model', keyword: key, text: t, count: Number(count) || 1, at: nowMs(),
    });
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'define-gist', keyword: key, text: t.slice(0, 50) });
  return { ok: true, id: id2, total: brain.memory.gists.length };
}

/**
 * 标记「那个人不在了」。
 *
 * 不是解除关系——契约照旧永久，称呼照旧，记忆一条不删。
 * 变的只是：她知道了，他不会再来。
 *
 * **必须显式调用。** 不许系统凭"多久没说话"去猜一个人死没死。
 */
export function markAbsent(id = DEFAULT_ID, { since, note = '', status = 'absent' } = {}) {
  const brain = ensureBrain(id);
  if (!brain.relation) return { ok: false, reason: '没有关系契约' };
  brain.relation = markAbsentContract(brain.relation, { since, note, status });
  // 他的人物伞改成"曾经一直在"——但伞本身不删
  for (const u of brain.memory.umbrellas ?? []) {
    if (u.topic === 'person' && u.who && u.who === brain.relation.address) {
      u.absent = true;
      u.text = `${u.who}：曾经一直在的人`;
    }
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'absent', address: brain.relation.address, since: brain.relation.absentSince, note });
  return { ok: true, relation: brain.relation, line: relationLine(brain.relation) };
}

/** 人回来了 / 标错了 */
export function clearAbsent(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  brain.relation = clearAbsentRelation(brain.relation);
  for (const u of brain.memory.umbrellas ?? []) {
    if (u.topic === 'person' && u.absent) {
      u.absent = false;
      u.text = `${u.who}：一直在的人`;
    }
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'absent-cleared', address: brain.relation?.address ?? '' });
  return { ok: true, relation: brain.relation };
}

/* ── 概念：什么是什么，为什么要这么做 ───────────────────────── */

/**
 * 有人给她解释一个词。
 *
 * **这是"想通了"的那一刻**：不是新增记忆，是让过去几十条经历突然有了名字。
 *
 *   learnConcept('old', '上学', {
 *     definition: '为了学到知识、学会道理',
 *     why: '不然什么都不会',
 *   })
 */
export function learnNewConcept(id = DEFAULT_ID, term = '', { definition = '', why = '', source = 'told', who = '' } = {}) {
  const brain = ensureBrain(id);
  const r = learnConcept(brain.memory, term, { definition, why, source, who, at: nowMs() });
  if (!r.ok) return r;
  refreshNarrative(id, 'concept');
  saveBrain(brain);
  appendAudit(id, { kind: 'concept', term: r.term, linked: r.linked, source });
  return r;
}

/** 问她「X 是什么」——不知道就说不知道，不编 */
export function askWhat(id = DEFAULT_ID, term = '') {
  return conceptAnswer(ensureBrain(id).memory, term);
}

/** 她自己去问（因为不会才问，这才叫学习） */
export function askSomeone(id = DEFAULT_ID, term = '', { knower = '' } = {}) {
  const brain = ensureBrain(id);
  const q = makeQuestion(brain.memory, term, { knower });
  if (q.asked) appendAudit(id, { kind: 'ask', term: q.term, to: knower });
  return q;
}

export function conceptList(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const list = Object.values(brain.memory.concepts ?? {});
  return {
    total: list.length,
    terms: list.map((c) => c.term),
    detail: list,
  };
}

/* ── 自我叙事：我是谁（会长的，不是写死的）────────────────────── */

/**
 * 重写「我是谁」。
 *
 * 用她自己的零件拼：出身 → 学会的道理 → 变过几次 → 谁一直在。
 * 每一版都留下来——将来能说"我以前以为自己是……"。
 */
export function refreshNarrative(idOrBrain = DEFAULT_ID, why = 'auto') {
  const fromId = typeof idOrBrain === 'string';
  const brain = fromId ? ensureBrain(idOrBrain) : idOrBrain;
  if (!brain) return { changed: false, text: '' };
  const next = composeNarrative({
    cardName: brain.roleCard ?? '鱼',
    traits: brain.persona.traits,
    umbrellas: brain.memory.umbrellas ?? [],
    concepts: brain.memory.concepts ?? {},
    shells: (brain.memory.cards ?? []).filter((c) => c.source === 'shell').length,
    relation: brain.relation,
  });
  const prev = brain.self?.narrativeText ?? (typeof brain.self?.narrative === 'string' ? brain.self.narrative : '');
  if (!narrativeChanged(prev, next)) {
    if (fromId) { /* 没变也要落盘，保证首版存在 */ saveBrain(brain); }
    return { changed: false, text: next, version: (brain.self?.narrativeHistory ?? []).length };
  }

  brain.self = brain.self ?? {};
  brain.self.narrativeText = next;
  brain.self.narrative = next;
  if (!Array.isArray(brain.self.narrativeHistory)) brain.self.narrativeHistory = [];
  brain.self.narrativeHistory = [...brain.self.narrativeHistory, { text: next, at: nowMs(), why }].slice(-12);
  try { recordContinuity(brain, { kind: 'narrative', text: `我是谁更新了（${why}）`, change: next, at: nowMs() }); } catch { /* 忽略 */ }
  if (fromId) { saveBrain(brain); appendAudit(idOrBrain, { kind: 'narrative', why, text: next.slice(0, 60) }); }
  return { changed: true, text: next, version: brain.self.narrativeHistory.length };
}

/** 模型改写「我是谁」（理解是模型的事，脑只负责存和留档） */
export function setNarrative(id = DEFAULT_ID, text = '', { why = 'model' } = {}) {
  const brain = ensureBrain(id);
  const t = String(text ?? '').trim();
  if (t.length < 6) return { ok: false, reason: '太短了' };
  brain.self = brain.self ?? {};
  brain.self.narrativeText = t.slice(0, NARRATIVE_MAX);
  brain.self.narrative = brain.self.narrativeText;
  if (!Array.isArray(brain.self.narrativeHistory)) brain.self.narrativeHistory = [];
  brain.self.narrativeHistory = [...brain.self.narrativeHistory, { text: brain.self.narrativeText, at: nowMs(), why }].slice(-12);
  saveBrain(brain);
  appendAudit(id, { kind: 'narrative', why, text: brain.self.narrativeText.slice(0, 60) });
  return { ok: true, text: brain.self.narrativeText, version: brain.self.narrativeHistory.length };
}

export function narrativeOf(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  return {
    text: b.self?.narrativeText ?? b.self?.narrative ?? '',
    history: b.self?.narrativeHistory ?? [],
    version: (b.self?.narrativeHistory ?? []).length,
  };
}

/**
 * 给一个**不是主人**的人标缺位（B 路径）。
 *
 * 主人走的是 relation.absent；爷爷奶奶、小主人这类人走这里。
 * 门槛：恩情要到「对我挺好的」（close）以上——才配得上"我记住他不在了"。
 */
export function markAbsentFor(id = DEFAULT_ID, who = '', { since, note = '', status = 'absent' } = {}) {
  const brain = ensureBrain(id);
  const name = String(who ?? '').trim();
  if (!name) return { ok: false, reason: '没说谁' };
  if (name === brain.relation?.address) {
    return markAbsent(id, { since, note, status });
  }
  const r = markBondAbsent(brain.memory, name, { since: since ?? nowMs(), note, status });
  if (!r.ok) return r;
  saveBrain(brain);
  appendAudit(id, { kind: 'absent-bond', who: name, note });
  return { ok: true, absence: r.absence, bond: r.bond, line: bondLine(brain.memory, name) };
}

export function clearAbsentFor(id = DEFAULT_ID, who = '') {
  const brain = ensureBrain(id);
  if (who === brain.relation?.address) return clearAbsent(id);
  clearBondAbsent(brain.memory, who);
  saveBrain(brain);
  return { ok: true, who };
}

/**
 * 老版本 brain.json 的形状补齐。
 *
 * 1.2.0 时代的 brain.json 没有 vocab / gists / concepts / bonds…，
 * 新版代码直接读就会崩。崩在宿主里 = 注入段拿不到 = **她一夜之间变冷淡**。
 *
 * 升级不该让一条活了几年的鱼突然失语，所以这里全部兜住。
 */
function normalizeBrain(brain) {
  // 老档没有出厂值：拿现在的当作锚（越早补越准，但总比没有好）
  if (brain?.persona && !brain.persona.bornTraits) {
    brain.persona.bornTraits = { ...(brain.persona.knownTraits ?? brain.persona.traits ?? {}) };
    brain.persona.lastPullAt = Date.now();
  }
  if (!brain || typeof brain !== 'object') return brain;
  const M = emptyMemory();
  initThinking(brain);
  // 思维库双写：thinking.json 与镜像按 id 合并（多进程/崩溃后不丢经验），坏档退回镜像
  try {
    const ft = readThinkingFile(brain.id);
    if (!ft && (brain.thinking.experiences ?? []).length) {
      // 主档缺失或损坏、又没有可用备份：用脑内镜像补回去
      try { writeThinkingFile(brain.id, brain.thinking, { merge: true }); } catch { /* 补不回不影响读 */ }
    }
    if (ft && ft.v === 1) {
      const ftCount = (ft.experiences ?? []).length;
      brain.thinking = mergeThinking(brain.thinking, ft);
      initThinking(brain);
      // 主档里有、thinking.json 里没有的经验：把文件同步过去，防主档坏时回退丢经验
      if ((brain.thinking.experiences ?? []).length > ftCount) {
        writeThinkingFile(brain.id, brain.thinking, { merge: true });
      }
    }
  } catch { /* 读不到就用镜像 */ }
  brain.memory = { ...M, ...(brain.memory ?? {}) };
  for (const k of ['facts', 'taste', 'impressions', 'apps', 'strategies']) {
    if (!brain.memory[k] || typeof brain.memory[k] !== 'object') brain.memory[k] = {};
  }
  for (const k of ['episodes', 'imagination', 'cards', 'gists', 'formerSelves', 'forgotten', 'pending', 'umbrellas']) {
    if (!Array.isArray(brain.memory[k])) brain.memory[k] = [];
  }
  for (const k of ['concepts', 'bonds', 'absences']) {
    if (!brain.memory[k] || typeof brain.memory[k] !== 'object') brain.memory[k] = {};
  }

  brain.vocab = (brain.vocab && typeof brain.vocab === 'object') ? brain.vocab : {};
  brain.persona = brain.persona ?? {};
  if (!Array.isArray(brain.persona.units)) brain.persona.units = [];
  if (!brain.persona.traits || typeof brain.persona.traits !== 'object') brain.persona.traits = {};
  if (!Array.isArray(brain.persona.moves)) brain.persona.moves = [];
  if (!brain.persona.yearMoves || typeof brain.persona.yearMoves !== 'object') brain.persona.yearMoves = {};
  if (!brain.persona.brief) brain.persona.brief = '';

  brain.self = brain.self ?? {};
  if (!Array.isArray(brain.self.narrativeHistory)) brain.self.narrativeHistory = [];
  brain.meta = brain.meta ?? {};
  if (!Array.isArray(brain.meta.contractWarnings)) brain.meta.contractWarnings = [];
  if (!Number.isFinite(brain.meta.observations)) brain.meta.observations = 0;
  brain.clock = (brain.clock && typeof brain.clock === 'object') ? brain.clock : {};
  if (!brain.clock.tz) brain.clock.tz = DEFAULT_TZ;
  if (!Number.isFinite(brain.clock.lastSeenAt)) brain.clock.lastSeenAt = 0;
  if (!Number.isFinite(brain.clock.lastTimeLineAt)) brain.clock.lastTimeLineAt = 0;
  brain.clock.lastDay = String(brain.clock.lastDay ?? '');
  brain.calendar = (brain.calendar && typeof brain.calendar === 'object') ? brain.calendar : {};
  if (!brain.calendar.meanings || typeof brain.calendar.meanings !== 'object') brain.calendar.meanings = {};
  if (!brain.calendar.asked || typeof brain.calendar.asked !== 'object') brain.calendar.asked = {};
  if (brain.calendar.pending && typeof brain.calendar.pending !== 'object') brain.calendar.pending = null;

  // 老鱼迁移：已经活了一段时间、却一个情绪词都没有——不是“阶段一”，是旧档缺词。
  // 新鱼仍然从“说不清”开始学；这里只补 old fish，且只补一次。
  try {
    const shardCount = Object.values(brain.memory.shards ?? {}).reduce((n, s) => n + (Number(s?.count) || 0), 0);
    const recentCount = Array.isArray(brain.memory.recent) ? brain.memory.recent.length : 0;
    // 年档分片后 memory.episodes 可能为空；不能只看 episodes，否则老鱼永远不迁移。
    const oldFish = (brain.memory.episodes?.length ?? 0) >= 50
      || recentCount >= 50
      || shardCount >= 50
      || Number(brain.meta.observations ?? 0) >= 100;
    if (oldFish && !Object.keys(brain.vocab).length && !brain.meta.vocabMigrated) {
      for (const w of ['委屈', '生气', '高兴', '失落', '烦', '慌', '得意', '无聊', '累', '暖']) {
        const p = emotion.PROTOTYPES[w];
        if (!p) continue;
        brain.vocab[w] = {
          pad: [...p.pad], cause: p.cause, body: p.body, action: p.action,
          instances: [], sources: ['migration'], learnedAt: Date.now(),
        };
      }
      brain.meta.vocabMigrated = 'seed-20261207';
      brain.meta.vocabMigrationAt = Date.now();
      try { scheduleSave(brain); } catch { /* 归档时再落 */ }
    }
  } catch { /* 迁移失败不挡读档 */ }
  return brain;
}

/* ── 嘴：她说一句话（接模型）────────────────────────────────── */

/**
 * 让她说一句。
 *
 *   ① 取「此刻的她」→ ② 拼 system → ③ 调模型 → ④ 把这一轮记回去
 *
 * 不给 key 不会崩，会明确返回 E_NO_LLM。
 *
 * @param {object} [mouth] createMouth() 的返回值；不传就用环境变量现造
 */
export async function speak(id = DEFAULT_ID, event = {}, { mouth = null, sections = null, budget = 500, extra = '' } = {}) {
  const brain = ensureBrain(id);
  const state = wakeLine(id, event, {
    sections: sections ?? ['persona', 'self', 'relation', 'bond', 'concept', 'mood', 'recent', 'memory'],
    budget,
  });

  let m = mouth;
  if (!m) {
    const { createMouth } = await import('./lib/llm.mjs');
    m = createMouth();
  }
  if (!m.configured) {
    return {
      ok: false,
      code: 'E_NO_LLM',
      text: '她张了张嘴，但没地方说话（没配模型：设 FEIYU_LLM_KEY，或传 mouth）',
      state,
    };
  }

  const { buildSystemPrompt } = await import('./lib/llm.mjs');
  const sender = event?.sender ?? event?.who ?? '';
  const userText = String(event?.text ?? '').slice(0, 400);
  const r = await m.say({
    system: buildSystemPrompt(state, { extra }),
    messages: userText ? [{ role: 'user', content: `${sender ? `${sender}：` : ''}${userText}` }] : [],
  });
  if (!r.ok) return { ...r, state };

  // 说出去的话也算一次经历——她会记得自己说过
  try {
    observe(id, {
      who: sender,
      text: `我说：${r.text}`,
      what: `我说：${r.text}`.slice(0, 80),
      via: 'mouth',
      valence: 0.2,
      intensity: 0.3,
    }, { evolve: true });
  } catch (e) {
    logOnce(`[brain] 说完没记上（已忽略）：${e?.message ?? e}`);
  }

  return { ok: true, text: r.text, state, model: r.model ?? null, usage: r.usage ?? null };
}

/**
 * 她为什么是这个情绪——分三层说。
 *
 * 小云提醒过：**能解释自己的东西也更难糊弄。**
 * 所以默认只说人话；要细节才往下挖。
 *
 * @param {number} depth 0 = 一句人话；1 = 带上原因；2 = 带数字
 */
export function explainMood(id = DEFAULT_ID, { depth = 0 } = {}) {
  const brain = ensureBrain(id);
  const a = brain.affect ?? {};
  const h = a.h ?? emptyHormones();
  const tags = a.tags ?? [];
  const word = a.mood ?? '说不上来';

  const base = word + (tags.length && !tags.includes(word) ? `（还有点${tags.filter((t) => t !== word).join('、')}）` : '');
  if (depth <= 0) return base;

  // 找出偏离基准最多的那条
  const dev = Object.keys(HORMONES)
    .map((k) => ({ k, name: HORMONES[k].name, d: h[k] - HORMONES[k].base, half: HORMONES[k].halfLifeHours }))
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];

  if (depth === 1) {
    if (!dev || Math.abs(dev.d) < 6) return `${base}，没什么特别的原因`;
    const dir = dev.d > 0 ? '偏高' : '偏低';
    return `${base}，主要是${dev.name}${dir}（大概 ${dev.half} 小时才退）`;
  }

  return JSON.stringify({
    mood: word,
    tags,
    pad: { p: a.p, a: a.a, d: a.d },
    hormones: h,
    occ: a.occ ?? null,
  });
}

/**
 * 她开口要一样东西。
 *
 * 这是她最核心的自由：**可以要，而且要了会记得。**
 * 要不到不是失败——是她的一段经历。
 */
export function wantCapability(id = DEFAULT_ID, name = '', { why = '' } = {}) {
  const brain = ensureBrain(id);
  const n = String(name ?? '').trim();
  if (!n) return { ok: false, reason: '要说明想要什么' };
  brain.memory.wants = Array.isArray(brain.memory.wants) ? brain.memory.wants : [];

  const found = brain.memory.wants.find((w) => w.name === n);
  if (found) {
    found.count += 1;
    found.lastAsk = nowMs();
    if (why) found.why = String(why).slice(0, 80);
  } else {
    brain.memory.wants.push({
      name: n,
      why: String(why ?? '').slice(0, 80),
      count: 1,
      firstAsk: nowMs(),
      lastAsk: nowMs(),
      approved: false,
    });
  }
  saveBrain(brain);
  const it = brain.memory.wants.find((w) => w.name === n);
  appendAudit(id, { kind: 'want', name: n, why: it.why, count: it.count });
  return { ok: true, name: n, count: it.count, approved: it.approved };
}

/** 她还想要哪些东西（按要的次数排） */
export function listWants(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const wants = Array.isArray(brain.memory.wants) ? brain.memory.wants : [];
  return [...wants].sort((a, b) => b.count - a.count);
}

/**
 * 宿主批准她要的东西。
 * **批准只是"我同意"，真正接上还是宿主的代码去接。**
 */
export function approveWant(id = DEFAULT_ID, name = '') {
  const brain = ensureBrain(id);
  const n = String(name ?? '').trim();
  const it = (brain.memory.wants ?? []).find((w) => w.name === n);
  if (!it) return { ok: false, reason: '她没要过这个' };
  it.approved = true;
  it.approvedAt = nowMs();
  saveBrain(brain);
  appendAudit(id, { kind: 'want-approved', name: n });
  return { ok: true, name: n };
}

/** 她期待一件事（谁答应了她什么） */
export function expectFrom(id = DEFAULT_ID, { who = '', what = '', dueAt = 0, waitDays = 3 } = {}) {
  const brain = ensureBrain(id);
  const e = expectSomething(brain.memory, { who, what, dueAt, waitDays, at: nowMs() });
  if (!e) return { ok: false, reason: '要说明期待什么' };
  saveBrain(brain);
  appendAudit(id, { kind: 'expect', who, what });
  return { ok: true, ...e };
}

/** 兑现了 */
export function fulfillFrom(id = DEFAULT_ID, { who = '', what = '' } = {}) {
  const brain = ensureBrain(id);
  const e = fulfillSomething(brain.memory, { who, what });
  if (!e) return { ok: false, reason: '没有对应的期待' };
  saveBrain(brain);
  return { ok: true, who: e.who, what: e.what };
}

/** 她惦记上一件事 */
export function thinkAbout(id = DEFAULT_ID, { topic = '', who = '', weight = 0.5 } = {}) {
  const brain = ensureBrain(id);
  const t = openThread(brain.memory, { topic, who, weight, at: nowMs() });
  if (!t) return { ok: false, reason: '要说明惦记什么' };
  saveBrain(brain);
  return { ok: true, topic: t.topic, weight: t.weight, thinkCount: t.thinkCount };
}

/** 了结了 */
export function settleThread(id = DEFAULT_ID, { topic = '' } = {}) {
  const brain = ensureBrain(id);
  const t = closeThread(brain.memory, topic, { at: nowMs() });
  if (!t) return { ok: false, reason: '没在惦记这件事' };
  saveBrain(brain);
  appendAudit(id, { kind: 'thread-closed', topic: t.topic });
  return { ok: true, topic: t.topic };
}

/** 她心里现在挂着什么 */
export function mindOf(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  return {
    expecting: pendingExpectations(brain.memory, nowMs()),
    unmet: unmetExpectations(brain.memory, { limit: 5 }),
    threads: topThreads(brain.memory, { limit: 5 }),
    reasonToSpeak: pickReasonToSpeak(brain.memory),
  };
}

/** 这会儿她愿意说多少（情绪 + 话题 + 场合一起算） */
export function howWouldSheSpeak(id = DEFAULT_ID, { audience = 'group', text = '' } = {}) {
  const brain = ensureBrain(id);
  return expressiveness({
    traits: brain.persona.traits,
    affect: brain.affect,
    audience,
    memory: brain.memory,
    text,
    virtue: virtueBias(brain),
  });
}

/**
 * 这条消息她愿不愿意回（第一层决策）。
 * @param {object} cue { who, text, audience, isAtMe }
 */
export function willSheReply(id = DEFAULT_ID, cue = {}) {
  const brain = ensureBrain(id);
  const sender = cue?.who ?? cue?.sender ?? '';
  return desireToReply({
    traits: brain.persona.traits,
    affect: brain.affect,
    memory: brain.memory,
    text: cue?.text ?? '',
    sender,
    audience: cue?.audience ?? 'group',
    isAtMe: Boolean(cue?.isAtMe),
    relation: brain.relation,
    bond: sender ? bondOf(brain.memory, sender) : null,
    virtue: virtueBias(brain),
  });
}

/**
 * 她这会儿想干什么（没人叫她的时候）。
 *
 * 链条：场景 + 状态 → 需求 → 手里有什么工具能满足 → 该用哪个
 */
export function whatDoYouWant(id = DEFAULT_ID, { scene = 'idle' } = {}) {
  const brain = ensureBrain(id);
  const caps = listCapabilities ? listCapabilities() : [];
  return motivation({
    traits: brain.persona.traits,
    affect: brain.affect,
    drive: brain.drive,
    scene: scene || brain.drive?.scene || 'idle',
    memory: brain.memory,
    capabilities: caps,
  });
}

/**
 * 她刷完一段，把"看到了什么、什么反应"记进去。
 *
 * 这一步是闭环的最后一环：
 *   whatDoYouWant → 宿主去开 App → 刷到东西 → **browseAndRecord** → 口味/人设微调 → 下次不同
 *
 * @param {object} o { app, kind, reaction, title, minutes }
 */
export function browseAndRecord(id = DEFAULT_ID, { app = '', kind = '', reaction = 0, title = '', minutes = 0 } = {}) {
  if (!app) return { ok: false, reason: '要说明在哪个 app' };
  const r = observe(id, {
    text: title || (kind ? `看了${kind}` : '刷了会儿'),
    app,
    kind: kind || undefined,
    category: kind || undefined,
    reaction: Number(reaction) || 0,
    minutes: Number(minutes) || 0,
  });
  const brain = ensureBrain(id);
  return {
    ok: true,
    traitDelta: r?.delta ?? {},
    taste: appEffectiveTaste(brain.memory ?? {}, app, brain.persona.traits ?? {}),
  };
}

/**
 * 心跳：每隔一阵问一次"你现在想干什么"。
 *
 * 有念头就记下来，没有就什么都不做——
 * **宿主只要每 10 分钟调一次，念头就会自己冒出来。**
 */
export function pulse(id = DEFAULT_ID, { scene = '', now = Date.now() } = {}) {
  const brain = ensureBrain(id);
  brain.mind = brain.mind ?? {};
  brain.drive = brain.drive ?? {};

  // 两帧之间无聊会涨（心跳就是时钟）
  brain.drive.boredom = Math.min(1, Number(brain.drive.boredom ?? 0) + boredomGrowth({ ...brain.drive, lastPulseAt: brain.mind.lastPulseAt }, now));
  brain.mind.lastPulseAt = now;

  const m = motivation({
    traits: brain.persona.traits,
    affect: brain.affect,
    drive: brain.drive,
    scene: scene || brain.drive.scene || 'idle',
    memory: brain.memory,
    capabilities: listCapabilities(),
  });

  // 主动发起：没有人说话，她也得能想"找谁聊两句"
  let init = null;
  try {
    const social = Number(m.vector?.social ?? 0);
    init = initiative(brain, { capabilities: listCapabilities(), now, social });
  } catch { /* 主动发起算不出不挡心跳 */ }
  const social = Number(m.vector?.social ?? 0);
  const chooseInit = Boolean(init && (!m.want || social >= 0.6 || m.top?.[0]?.dim === 'social'));
  const pulseWant = chooseInit ? { ...init, score: init.score } : (m.want ?? null);
  const wantCount = (brain.memory?.wants ?? []).filter((w) => !w.approved).length;
  const r = heartbeatPulse({
    mind: brain.mind,
    drive: brain.drive,
    want: pulseWant,
    topDim: Number(m.top?.[0]?.value ?? 0),
    wantsCount: wantCount,
    now,
  });
  if (r.pulsed) appendAudit(id, { kind: 'pulse', thought: r.thought.thought, intensity: Number(r.thought.intensity.toFixed(2)) });
  // 心跳时也走个神：有冷却（2 小时），只进 imagination 池，不生成真实经历。
  let imagined = null;
  try { imagined = imagineSelfCore(brain, { now }); } catch { /* 想象失败不挡心跳 */ }
  saveBrain(brain);
  // 出口：念头本身就是"思维"，转成意图交给宿主。
  // 不再只在 r.pulsed 的那一次给 dispatch：同念头想满 3 次/冷却时 r.thought 是 null，
  // 但 top thought 仍活着。宿主每次 pulse 都能拿到当前 top 的稳定可执行快照。
  let dispatch = null;
  try { dispatch = dispatchOfThought(topThought(brain.mind, now), now); } catch { /* 出口失败不挡 pulse */ }

  if (chooseInit && r.pulsed) brain.mind.lastInitiativeAt = now;
  return {
    ...r,
    imagine: imagined,
    imagineLine: selfImagineLineCore(brain, now),
    dispatch,
    initiative: init ?? null,
    want: pulseWant,
    boredom: Number(brain.drive.boredom.toFixed(2)),
    thoughtLine: thoughtLine(brain.mind, now),
  };
}

/** 主动发起：她现在想找谁说话（宿主可直接调，不必等心跳） */
export function initiativeFor(id = DEFAULT_ID, { now = Date.now() } = {}) {
  const b = ensureBrain(id);
  bumpHost(b, 'initiative');
  return initiative(b, { capabilities: listCapabilities(), now, social: 0.6 });
}

/** 她心里的念头 */
/** 当前 top thought → 宿主可用的稳定意图快照（不改状态）。 */
function dispatchOfThought(thought, now = nowMs()) {
  if (!thought) return null;
  const intensity = Number(thought.intensity ?? 0);
  const tool = thought.tool || 'send_message';
  const hasHand = Boolean(listCapabilities().find((c) => c.name === tool));
  const actionable = intensity >= ACTION_MIN_INTENSITY;
  return {
    thoughtId: thought.id ?? null,
    tool,
    why: thought.why ?? '',
    thought: thought.thought ?? '',
    detail: thought.detail ?? '',
    hasHand,
    intensity: Number(intensity.toFixed(2)),
    expiresAt: thought.expiresAt ?? null,
    remainingMs: thought.expiresAt ? Math.max(0, Number(thought.expiresAt) - now) : null,
    actionable,
    note: hasHand
      ? (actionable ? '手接上了，可以去做' : '有手，但念头还不够强')
      : (actionable ? '没有这只手，只能想' : '没有这只手，念头也不够强'),
  };
}

/** 当前唯一要看的可执行意图：修掉旧版读 top.weight（字段不存在）的门槛 bug。 */
export function actionableThought(id = DEFAULT_ID, { now = nowMs() } = {}) {
  const brain = ensureBrain(id);
  const top = topThought(brain.mind, now);
  if (!top) return { ok: false, code: 'E_NO_THOUGHT', actionable: false, text: '这会儿没有非干不可的念头。' };
  const intensity = Number(top.intensity ?? 0);
  const d = dispatchOfThought(top, now);
  return {
    ok: intensity >= ACTION_MIN_INTENSITY,
    code: intensity >= ACTION_MIN_INTENSITY ? undefined : 'E_THOUGHT_WEAK',
    actionable: intensity >= ACTION_MIN_INTENSITY,
    ...d,
    weight: Number(intensity.toFixed(2)),
    dim: top.dim ?? '',
    times: Number(top.times ?? 1),
    threshold: ACTION_MIN_INTENSITY,
    text: intensity >= ACTION_MIN_INTENSITY
      ? `想动手（强度 ${intensity.toFixed(2)}）${top.why ? '：' + top.why : ''}`
      : `念头还不够强（${intensity.toFixed(2)} < ${ACTION_MIN_INTENSITY}）。`,
  };
}

export function canActNow(id = DEFAULT_ID, { now = nowMs() } = {}) {
  return actionableThought(id, { now });
}

/** 只读：最近一次判断与去重后的最近 20 条日志。 */
export function decisionOf(id = DEFAULT_ID) {
  return decisionSnapshot(ensureBrain(id));
}

export function thoughts(id = DEFAULT_ID, { now = Date.now() } = {}) {
  const brain = ensureBrain(id);
  const top = topThought(brain.mind, now);
  return {
    top,
    line: thoughtLine(brain.mind, now),
    all: (brain.mind?.thoughts ?? []).filter((t) => !t.done && !t.dropped && (!t.expiresAt || t.expiresAt > now)),
  };
}

/** 去做了 */
export function thoughtDone(id = DEFAULT_ID, thoughtId = '', { now = Date.now() } = {}) {
  const brain = ensureBrain(id);
  const ok = markDone(brain.mind, thoughtId, now);
  if (ok) saveBrain(brain);
  return { ok };
}

/** 想了想，又不想了 */
export function thoughtDropped(id = DEFAULT_ID, thoughtId = '', { now = Date.now() } = {}) {
  const brain = ensureBrain(id);
  const ok = dropThought(brain.mind, thoughtId, now);
  if (ok) saveBrain(brain);
  return { ok };
}

/**
 * 试完一次，记下来她学到什么。
 *
 * 闪购 13、京东 15、美团 10 —— 记过几次，下次她就知道去美团。
 *
 * @param {object} o { kind, app, ok, price, detail }
 */
export function trialResult(id = DEFAULT_ID, { kind = '', app = '', ok = true, price = 0, detail = '' } = {}) {
  if (!kind || !app) return { ok: false, reason: '要说清是哪类、哪个软件' };
  const brain = ensureBrain(id);
  const t = recordAttempt(brain.memory, { kind, app, ok, price, detail, at: nowMs() });
  saveBrain(brain);
  appendAudit(id, { kind: 'trial', cat: kind, app, ok, price: Number(price) || 0 });
  return { ok: true, stats: trialStats(brain.memory, { kind, app }), key: `${kind}:${app}`, tries: t?.tries ?? 0 };
}

/** 同类里现在谁更值得用 */
export function compareInKind(id = DEFAULT_ID, kind = '', apps = []) {
  const brain = ensureBrain(id);
  const list = apps.map((a) => ({ tool: a }));
  return rankInKind({ kind, apps: list, memory: brain.memory }).map((x) => ({
    tool: x.tool, ev: x.ev, tried: x.tried, successRate: x.successRate, avgPrice: x.avgPrice, reason: x.reason,
  }));
}

/**
 * 计划：存进脑里，不放在工具模块的 Map 里。
 *
 * 放 Map 里的后果有两个：边车调不到、进程一重启就全丢。
 */
export function startPlan(id = DEFAULT_ID, { goal = '', platform = '', maxSteps = 8, steps = null } = {}) {
  const b = ensureBrain(id);
  const r = makePlan(b, { goal, platform, maxSteps, steps });
  if (!r.ok) {
    noteStuck(b, { what: goal || '想做的那件事', reason: r.code ?? '' });
    saveBrain(b);
    return r;
  }
  clearStuck(b);
  b.plans = b.plans ?? {};
  b.plans[r.plan.id] = r.plan;
  saveBrain(b, { merge: true });
  const first = stepPlan(r.plan, {});
  return { ok: true, planId: r.plan.id, text: r.text + '\n' + first.text, step: first.step ?? null };
}

export function nextPlan(id = DEFAULT_ID, planId = '', { ok = true, result = '' } = {}) {
  const b = ensureBrain(id);
  const p = b.plans?.[planId];
  if (!p) return { ok: false, code: 'E_NO_PLAN', text: '没有这个计划 id' };
  const r = stepPlan(p, { ok, result });
  if (r.done) {
    const ev = finishPlan(p, { outcome: result });
    if (ev) observe(id, ev);
    delete b.plans[planId];
  }
  saveBrain(b);
  return { ok: true, text: r.text, done: Boolean(r.done), step: r.step ?? null };
}

export function finishPlanFor(id = DEFAULT_ID, planId = '', { outcome = '' } = {}) {
  const b = ensureBrain(id);
  const p = b.plans?.[planId];
  if (!p) return { ok: false, code: 'E_NO_PLAN', text: '没有这个计划 id' };
  const ev = finishPlan(p, { outcome });
  if (ev) observe(id, ev);
  delete b.plans[planId];
  saveBrain(b);
  return { ok: true, text: '✔ 记下来了：' + (ev?.what ?? '这一轮') };
}

export function listPlans(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  return { ok: true, planIds: Object.keys(b.plans ?? {}), plans: b.plans ?? {} };
}

/** 她想做什么：出一份意图，不执行 */
export function intentOf(id = DEFAULT_ID, { who = '', text = '', platform = '' } = {}) {
  const b = ensureBrain(id);
  return buildIntent(b, { who, text, platform });
}


/**
 * 内部事件 → 情绪。不靠宿主打分：
 * 无聊、被冷落、关系缺位，自己会有一点负；不用等外部 valence。
 */
export function internalFeel(id = DEFAULT_ID, { now = nowMs() } = {}) {
  const b = ensureBrain(id);
  const episodes = Array.isArray(b.memory?.episodes) ? b.memory.episodes : [];
  const interactions = Array.isArray(b.memory?.interactions) ? b.memory.interactions : [];
  const times = [
    Number(b.born ?? 0),
    ...episodes.slice(-1).map((e) => Number(e.at ?? 0)),
    ...interactions.slice(-1).map((e) => Number(e.at ?? 0)),
    Number(b.meta?.lastInternalFeelAt ?? 0),
  ].filter(Number.isFinite);
  const last = times.length ? Math.max(...times) : now;
  const days = Math.max(0, (now - last) / 86400000);
  const boredom = Math.max(0, Math.min(1, Number(b.drive?.boredom ?? 0)));
  const why = [];
  let v = 0;
  if (boredom >= 0.5) { v -= (boredom - 0.4) * 0.25; why.push('闲得慌'); }
  if (days >= 1.5) { v -= Math.min(0.3, days * 0.02); why.push('好久没人说话'); }
  if (b.relation?.absent) { v -= 0.08; why.push('他不在'); }
  v = Math.max(-0.45, Math.min(0.2, v));
  if (Math.abs(v) < 0.03) return { ok: false, valence: 0, why, text: '这会儿心里挺平，没什么可难受的。' };

  const r = feel(id, {
    valence: v,
    intensity: 0.35,
    what: why.join('，') || '自己待着',
    internal: true,
  });
  b.meta = b.meta ?? {};
  b.meta.lastInternalFeelAt = now;
  saveBrain(b);
  return {
    ok: true,
    valence: Number(v.toFixed(3)),
    why,
    text: '（自己待着，' + (why.join('、') || '说不上来') + '）' + r.text,
    mood: b.affect?.mood ?? '',
  };
}

/**
 * A 层收尾：把"为什么"说出来。
 *
 * 以前只能说"皮质醇偏高"，现在能说清楚是哪件事、她怎么判断的。
 */
export function whyFeel(id = DEFAULT_ID, { limit = 3 } = {}) {
  const brain = ensureBrain(id);
  const causes = Array.isArray(brain.meta?.causes) ? brain.meta.causes.slice(-limit) : [];
  if (!causes.length) {
    return { ok: true, text: '她这会儿说不上因为什么。', causes: [] };
  }
  const now = Date.now();
  const ago = (t) => {
    const m = Math.max(0, Math.round((now - Number(t ?? now)) / 60000));
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' 小时前';
    return Math.round(h / 24) + ' 天前';
  };
  const lines = causes.map((c) => {
    const occ = c.occ ?? {};
    const who = c.who || '有人';
    const what = c.what ? '「' + c.what + '」' : '';
    const parts = [];
    if (occ.relevance !== undefined) parts.push('跟她有关 ' + Number(occ.relevance).toFixed(2));
    if (occ.stake !== undefined) parts.push((Number(occ.stake) >= 0 ? '有点好' : '有点扎') + ' ' + Math.abs(Number(occ.stake)).toFixed(2));
    if (occ.coping !== undefined) parts.push('她' + (Number(occ.coping) > 0.6 ? '扛得住' : '有点吃力') + ' ' + Number(occ.coping).toFixed(2));
    if (occ.attribution) parts.push(occ.attribution === 'external' ? '怪对方' : occ.attribution === 'internal' ? '怪自己' : '说不上怪谁');
    return ago(c.at) + '，' + who + '说' + what + '；她判断：' + parts.join('、') + (c.mood ? '；之后她' + c.mood : '');
  });
  return {
    ok: true,
    text: lines.join('\n'),
    causes,
    now: brain.affect?.mood ?? null,
  };
}


/**
 * B 层：她对某个人的感觉（不是整体心情）。
 *
 * 整体 PAD 是"今天怎么了"，这个是"对他／她怎么了"。
 */
export function moodToward(id = DEFAULT_ID, who = '') {
  const brain = ensureBrain(id);
  const t = brain.meta?.targets?.[String(who)];
  if (!t) return { ok: true, who, p: 0.5, hits: 0, why: '', text: '对他没什么特别的感觉。' };
  const p = Number(t.p ?? 0.5);
  const word = p > 0.62 ? '挺喜欢' : p > 0.53 ? '还行' : p > 0.47 ? '说不上' : p > 0.38 ? '有点烦' : '很烦';
  return { ok: true, who, p, hits: t.hits ?? 0, why: t.why ?? '', text: '对' + who + word + (t.why ? '（' + t.why + '）' : '') };
}


/**
 * D 层：哄。
 *
 * 同一句安慰，主人说和路人说不是一个效果。
 * 这不改情绪算法，只是给"往下压"加一个系数。
 *
 * @param {object} o { who }
 */
export function comfort(id = DEFAULT_ID, { who = '' } = {}) {
  const brain = ensureBrain(id);
  const sender = String(who ?? '');
  const isOwner = brain.relation?.address && sender === brain.relation.address;
  let tier = 'stranger';
  try {
    const bd = bondOf(brain.memory, sender);
    if (bd?.tier) tier = bd.tier;
  } catch { /* 没有 bond 就当生人 */ }

  // 系数：主人最好哄，熟人次之，生人几乎没用
  const factor = isOwner ? 2.2
    : tier === 'family' ? 1.8
      : tier === 'close' ? 1.4
        : tier === 'familiar' ? 1.0
          : tier === 'acquaintance' ? 0.7
            : 0.5;

  const h = brain.affect?.h ?? {};
  const before = Number(h.CORT ?? 0);
  const drop = Math.max(0, before) * Math.min(0.85, 0.18 * factor);
  if (brain.affect?.h) {
    brain.affect.h.CORT = Number(Math.max(0, before - drop).toFixed(1));
    brain.affect.at = Date.now();
  }
  saveBrain(brain);
  appendAudit(id, { kind: 'comfort', who: sender, factor, drop: Number(drop.toFixed(1)) });

  const word = factor >= 1.8 ? '哄得动' : factor >= 1.2 ? '有点用' : factor >= 0.8 ? '效果一般' : '基本没用';
  return {
    ok: true,
    who: sender,
    factor,
    before: Number(before.toFixed(1)),
    after: Number((brain.affect?.h?.CORT ?? 0).toFixed(1)),
    text: (isOwner ? '主人' : tier === 'stranger' ? '不太熟的人' : tier) + '哄她：' + word,
  };
}


/**
 * C 层：重评。
 *
 * 人被一件事反复想起时，不是"同样的难过再来一次"，而是会重新评估：
 * 越想越气，或者想通了。
 *
 * 约束：**只能往下压，不能往上加** —— 否则会越想越炸，不像人。
 *
 * @param {object} o { who, what, valence }
 */
export function reappraise(id = DEFAULT_ID, { who = '', what = '', valence = 0 } = {}) {
  const brain = ensureBrain(id);
  const h = brain.affect?.h ?? null;
  if (!h) return { ok: false, text: '她现在还没什么情绪起伏' };

  // 当前心镜：整体 PAD 越差，重评越容易往坏处想
  const p = Number(brain.affect?.p ?? 0);
  const moodDrag = p < -0.3 ? 1.25 : p > 0.3 ? 0.75 : 1;
  const raw = Number(valence) || -0.3;

  // 只往下压：压多少取决于原本多高
  const cortBefore = Number(h.CORT ?? 0);
  const drop = Math.max(0, cortBefore) * Math.min(0.35, 0.12 * moodDrag);
  h.CORT = Number(Math.max(0, cortBefore - drop).toFixed(1));

  // 记一条重评（给 whyFeel 用）
  brain.meta = brain.meta ?? {};
  brain.meta.causes = Array.isArray(brain.meta.causes) ? brain.meta.causes : [];
  brain.meta.causes.push({
    at: Date.now(),
    who: String(who),
    what: '又想起：' + String(what).slice(0, 40),
    expectation: 'once',
    occ: null,
    mood: brain.affect?.mood ?? null,
    pad: [brain.affect?.p, brain.affect?.a, brain.affect?.d],
    reappraise: true,
  });
  if (brain.meta.causes.length > 5) brain.meta.causes = brain.meta.causes.slice(-5);

  saveBrain(brain);
  appendAudit(id, { kind: 'reappraise', who, what: String(what).slice(0, 30), drop: Number(drop.toFixed(1)) });
  return {
    ok: true,
    cortBefore: Number(cortBefore.toFixed(1)),
    cortAfter: Number(h.CORT.toFixed(1)),
    text: '又想起「' + String(what).slice(0, 20) + '」，这次没那么难受了（皮质醇 ' + Number(cortBefore.toFixed(1)) + ' → ' + Number(h.CORT.toFixed(1)) + '）',
  };
}


/**
 * E 层：性情基线。
 *
 * 现在的 PAD 只有"此刻偏离"，没有"她这个人本来偏哪边"。
 * 敏感高的人基线偏下，活泼高的人基线偏上。
 */
export function moodBaseline(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const t = brain.persona?.traits ?? {};
  const g = (k, d = 0.5) => Number(t[k] ?? d);
  const p = Number(((g('活泼') * 0.18) + (g('心软') * 0.06) - (g('敏感') * 0.20) - (g('嘴硬') * 0.06)).toFixed(3));
  const a = Number(((g('好动') * 0.20) + (g('活泼') * 0.12) - (g('懒') * 0.18)).toFixed(3));
  const d = Number(((g('自信') * 0.18) + (g('理性') * 0.10) - (g('敏感') * 0.12)).toFixed(3));
  const desc = p < -0.06 ? '底色偏阴' : p > 0.06 ? '底色偏亮' : '底子平';
  return { ok: true, baseline: { p, a, d }, desc, text: desc + '（基线 P ' + p.toFixed(2) + ' / A ' + a.toFixed(2) + ' / D ' + d.toFixed(2) + '）' };
}

/** 只读：当前情绪脾气 / 证据样本 / 下一次可漂时间。不改参数。 */
export function temperamentState(id = DEFAULT_ID, opts = {}) {
  return temperamentStateOf(ensureBrain(id), opts);
}


/**
 * 星图道具：状态存在脑里，脚本和面板读同一个源。
 *
 * 小云指出的问题：2.4.0 把计数挪到脚本私有文件后，
 * 服务端（面板）根本不知道道具还剩几次——"彩蛋"和"脸"之间唯一的通道被拆了。
 *
 * @returns {{used:number, left:number, destroyed:boolean}}
 */
export function starMapUse(id = DEFAULT_ID, { max = 3, peek = false } = {}) {
  ensureBrain(id); // 保证鱼存在（但计次不靠它）

  if (peek) {
    const v = peekUseTokens(dataDir(), id, max);
    return { used: v.used, left: v.left, destroyed: v.destroyed };
  }

  // 名额用"独占创建令牌文件"抢：6 个进程同时开也只会有 max 个成功
  const v = takeUseToken(dataDir(), id, max);
  const brain = ensureBrain(id);
  brain.meta = brain.meta ?? {};
  brain.meta.starMap = { ...(brain.meta.starMap ?? {}), used: v.used, destroyed: v.destroyed };
  saveBrain(brain);
  if (v.destroyed) markDestroyedGlobal(dataDir(), { brainId: id, reason: 'exhausted' });
  return { used: v.used, left: v.left, destroyed: v.destroyed, granted: v.granted };
}

/**
 * A：决定完就干。
 *
 * 心跳冒出来的念头，以前只是"说出来"，现在可以直接开成计划。
 * 找不到对应能力就老实说找不到，不硬凑。
 */
export function actOnThought(id = DEFAULT_ID, { dim = '', maxSteps = 6, force = false } = {}) {
  const brain = ensureBrain(id);

  // 念头不够强就别硬开计划 —— 以前这里和 canActNow 各算各的，0.55 形同虚设
  if (!force) {
    const gate = canActNow(id);
    if (!gate.ok) return { ok: false, code: 'E_THOUGHT_WEAK', text: gate.text, weight: gate.weight ?? 0 };
  }
  const caps = listCapabilities();
  if (!caps.length) {
    noteStuck(brain, { what: '动手', reason: 'E_NO_CAPABILITY' });
    saveBrain(brain);
    return { ok: false, code: 'E_NO_CAPABILITY', text: '宿主还没注册能力。' };
  }

  const dims = brain.need?.dims ?? {};
  const hint = String(dim || '');
  const pool = caps.filter((c) => (Array.isArray(c.actions) && c.actions.length) || (Array.isArray(c.steps) && c.steps.length));
  if (!pool.length) {
    noteStuck(brain, { what: '动手', reason: 'E_NO_STEPS' });
    saveBrain(brain);
    return { ok: false, code: 'E_NO_STEPS', text: '能力都没写 steps/actions，不知道怎么拆。' };
  }

  const scored = pool
    .map((c) => {
      const off = c.offers ?? {};
      const fit = Object.entries(off).reduce((a, [k, v]) => a + (Number(v) || 0) * (Number(dims[k]) || 0), 0);
      return { c, fit: fit + (hint && String(c.label ?? '').includes(hint) ? 0.3 : 0) };
    })
    .sort((a, b) => b.fit - a.fit);

  // 平分（尤其是 offers 全空）时不要永远挑最早注册的那个
  const topFit = scored[0].fit;
  const ties = scored.filter((x) => Math.abs(x.fit - topFit) < 1e-9);
  const pick = ties[Math.floor(Math.random() * ties.length)].c;
  return startPlan(id, { goal: '想' + (pick.label || pick.name), platform: pick.name, maxSteps });
}


/** 她记着谁的账（按当前衰减后） */
export function grudges(id = DEFAULT_ID, now = Date.now()) {
  const b = ensureBrain(id);
  const list = grudgesOf(b, now);
  return { ok: true, list, text: list.length
    ? list.map((x) => `${x.who}：${x.level.toFixed(2)}${x.forgiven ? '（已和解，还在淡）' : ''}｜${x.what}`).join('\n')
    : '没记谁的账。' };
}

/** 放下（她愿意重新深交时调） */
export function forgivePersonById(id = DEFAULT_ID, who = '', { reason = '' } = {}) {
  const b = ensureBrain(id);
  const r = forgivePerson(b, who, { reason });
  if (r.ok) saveBrain(b);
  return { ...r, text: r.ok ? `放下了对${who}的账（还剩 ${r.left}）` : r.reason };
}

/** 她拿不准、想问你的事 */
export function questions(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const list = questionsOf(b).map((q) => ({ id: q.id, who: q.who, text: q.text, asked: q.at }));
  return {
    ok: true,
    list,
    text: list.length
      ? list.map((q) => `${q.who} 说「${q.text}」，她拿不准是不是真心的 —— 你觉得呢？（id: ${q.id}）`).join('\n')
      : '这会儿没有拿不准的事。',
  };
}

/** 主人回答她拿不准的事 */
export function answer(id = DEFAULT_ID, qid = '', { accept = true } = {}) {
  const b = ensureBrain(id);
  const r = answerQuestion(b, qid, { accept });
  if (r.ok) saveBrain(b);
  return { ...r, text: r.ok ? `记下了：${r.who} 的道歉${accept ? '算真心' : '不算'}。` : r.reason };
}

/** 她现在卡在哪（没有就是 null） */
export function stuckOf(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const st = b.meta?.stuck;
  if (!st) return { ok: true, stuck: null, text: '没什么卡住的。' };
  const days = Math.floor((Date.now() - Number(st.at ?? 0)) / 86400000);
  return { ok: true, stuck: st, text: `卡着：${st.what}（${st.reason || '不知道为啥'}，${days} 天）` };
}

/** 她拿不准好坏、先挂起的事 */
export function pendingOf(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const list = pendingJudgments(b).map((p) => ({ id: p.id, who: p.who, text: p.text, asked: p.at }));
  return {
    ok: true,
    list,
    text: list.length
      ? list.map((p) => `${p.who} 说「${p.text}」，我拿不准这是好意还是恶意 —— 你怎么看？（id: ${p.id}）`).join('\n')
      : '没有拿不准的事。',
  };
}

/** 主人给待定的事定性（good: -1 坏 / 0 中性 / 1 好） */
export function settlePending(id = DEFAULT_ID, pid = '', { good = 0 } = {}) {
  const b = ensureBrain(id);
  const r = settleJudgment(b, pid, { good });
  if (r.ok) saveBrain(b);
  return { ...r, text: r.ok ? `记下了：${r.who} 那件事算${good > 0 ? '好意' : good < 0 ? '恶意' : '中性'}。` : r.reason };
}

/** 这一下该怎么回（策略，不是台词） */
export function retortFor(id = DEFAULT_ID, { who = '', text = '', severity = 0.3, audience = 'group' } = {}) {
  const b = ensureBrain(id);
  const isOwner = !!(b.relation?.address && who === b.relation.address);
  const r = chooseRetort(b, { who, text, severity, isOwner, audience });
  return { ...r, text: `回法：${r.strategy}（${r.tone}、${r.length}）—— ${r.why}` };
}

/** 记"这回管不管用"，下次按经验选 */
export function retortOutcome(id = DEFAULT_ID, strategy = '', outcome = '') {
  const b = ensureBrain(id);
  const r = recordRetortOutcome(b, strategy, outcome);
  if (r.ok) saveBrain(b);
  return { ...r, text: r.ok ? `记下了：${r.strategy} ${outcome === 'worked' ? '有效' : '翻车'}（${r.win}/${r.lose}）` : r.reason };
}

/** 她拿不准、想问你的所有事（道歉真假 + 好坏判断，一张表） */
export function inbox(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const list = inboxOf(b);
  return {
    ok: true,
    list,
    text: list.length
      ? list.map((q) => (q.kind === 'apology'
        ? `[${q.id}] ${q.who} 说「${q.text}」，她拿不准是不是真心`
        : `[${q.id}] ${q.who} 说「${q.text}」，她拿不准是善意还是恶意`)).join('\n')
      : '没有要问的事。',
  };
}

/** 回答收件箱里的一条（道歉：accept；好坏：good） */
export function answerItem(id = DEFAULT_ID, qid = '', { accept = true, good = 0 } = {}) {
  const b = ensureBrain(id);
  const r = answerInbox(b, qid, { accept, good });
  if (r.ok) saveBrain(b);
  return { ...r, text: r.text ?? (r.ok ? '记下了。' : r.reason) };
}

/**
 * 打开星图（三次用完后彻底销毁，连宿主也恢复不了）
 *
 *   starmapOpen(id, { preview: true })  预览不计次
 */
export function starmapOpen(id = DEFAULT_ID, { preview = false, max = 3 } = {}) {
  const brain = ensureBrain(id);
  if (isDestroyedGlobal(dataDir())) {
    return { ok: false, code: 'E_STARMAP_DESTROYED', used: max, left: 0, destroyed: true, text: '星图道具已经用完了 —— 三次就是三次，删鱼重装也回不来。' };
  }

  const pre = starMapUse(id, { max, peek: true });
  if (!preview && (pre.destroyed || pre.left <= 0)) {
    markDestroyedGlobal(dataDir(), { brainId: id, reason: 'exhausted' });
    return { ok: false, code: 'E_STARMAP_DESTROYED', used: pre.used, left: 0, destroyed: true, text: '三次用完了，星图不会再开了。' };
  }

  const gate = preview ? pre : starMapUse(id, { max });
  // 没抢到名额（并发时第 4 个开始）：拒绝，别再生成一张图
  if (!preview && gate.granted === false) {
    markDestroyedGlobal(dataDir(), { brainId: id, reason: 'exhausted' });
    return { ok: false, code: 'E_STARMAP_DESTROYED', used: gate.used, left: 0, destroyed: true, text: '三次用完了，星图不会再开了。' };
  }
  const b = exportBrain(id);
  const nodes = buildNodes(b);
  const out = path.join(dataDir(), 'starmap', `star-map-${id}.html`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // 旧脑/导入数据里的 imagination 可能是空值或旧形状；面板坏掉不能连带把星图也打不开。
  let sideHtml = '';
  try { sideHtml = sidebarHtml({ exportBrain }, id); } catch { sideHtml = '<div class="muted">人设面板暂时读不出来，星图仍然可用。</div>'; }
  fs.writeFileSync(out, renderHtml({
    id,
    name: b.roleCard || id,
    home: {
      episodes: (b.memory?.episodes ?? []).length,
      people: Object.keys(b.memory?.impressions ?? {}).length,
      units: (b.persona?.units ?? []).length,
      mood: b.affect?.mood ?? '—',
    },
    nodes,
    sideHtml,
    css: '',
    info: preview ? '预览 · 不计次' : `第 ${gate.used} 次 / 共 ${max} 次`,
  }), 'utf8');

  const destroyed = !preview && gate.destroyed;
  if (destroyed) markDestroyedGlobal(dataDir(), { brainId: id, reason: 'exhausted' });
  return {
    ok: true,
    path: out,
    nodes: nodes.length,
    used: preview ? pre.used : gate.used,
    left: preview ? pre.left : gate.left,
    destroyed: destroyed || isDestroyedGlobal(dataDir()),
    text: [
      '星图开好了：' + out,
      '节点 ' + nodes.length + ' 个 · ' + (preview
        ? '预览（不计次）'
        : ('第 ' + gate.used + ' 次 / 共 ' + max + ' 次')),
    ].join('\n') + (destroyed ? '\n三次用完了，道具销毁。' : ''),
  };
}

/** 只看还剩几次，不计次 */
export function starmapStatus(id = DEFAULT_ID, { max = 3 } = {}) {
  const g = starMapUse(id, { max, peek: true });
  const dead = isDestroyedGlobal(dataDir()) || g.destroyed;
  return { ...g, destroyed: dead, ok: true, text: dead ? '星图道具已用完。' : `还能开 ${g.left} 次。` };
}

/** 她听没听出暗号（给宿主判断用） */
export function starmapHeard(text) {
  return heardPhrase(text);
}

/**
 * 学一轮：宿主把"草稿 + 终稿"交回来，她从中抽经验。
 * 这是 3.0.0 学习闭环的入口 —— 没有差分就不产生经验。
 */
export function learnTurn(id = DEFAULT_ID, { draft = '', final = '', scene = '', who = '', model = '', feedback = {} } = {}) {
  const b = ensureBrain(id);
  bumpHost(b, 'learn');
  try { recordContinuity(b, { kind: 'learn', who, text: scene || final || draft, at: nowMs() }); } catch { /* 忽略 */ }
  if (String(draft ?? '').trim() && String(final ?? '').trim()) bumpHost(b, 'learnWithDiff');
  const before = { ...(b.thinking?.metrics ?? {}) };
  const r = learnTurnRaw(b, { draft, final, scene: scene || '', who, model, feedback });
  if (r.saved) {
    saveBrain(b);
    const okw = writeThinkingFile(b.id, b.thinking, { merge: true, before });
    if (process.env.FEIYU_DEBUG_THINK) console.error('[learn] id=' + JSON.stringify(b.id) + ' dataDir=' + dataDir() + ' write=' + okw);
  }
  return { ok: true, status: r.status, saved: r.saved, text: r.text, metrics: r.metrics, experience: r.experience ?? null };
}

/** 这一轮该怎么想（宿主没把唤醒拼进去时单独取） */
export function thinkFor(id = DEFAULT_ID, text = '') {
  const b = ensureBrain(id);
  ensureThinkingFile(b);
  const th = thinkingSection(b, text, { limit: THINK_LIMITS[thinkingPolicy] ?? 2 });
  saveBrain(b);
  writeThinkingFile(b.id, b.thinking, { merge: true });
  const dynamic = th.text.replace(/^【她的思维】\s*\n?/, '').trim();
  return {
    ok: true,
    text: clipThinking(THINK_STATIC + (dynamic ? '\n' + dynamic : '')),
    static: THINK_STATIC,
    dynamic,
    hits: th.hits,
    empty: Boolean(th.empty),
  };
}

/** 没有 draft 的宿主也能把“这轮撞没撞规则”反馈回思维层。 */
export function noteThinkingOutcome(id = DEFAULT_ID, text = '', { now = nowMs() } = {}) {
  const b = ensureBrain(id);
  const r = noteThinkingOutcomeCore(b, { text, now });
  if (r?.ok) {
    saveBrain(b);
    writeThinkingFile(b.id, b.thinking, { merge: true });
  }
  return r;
}

/** 冷启动：从她的人设卡矛盾点生成两难（不是固定题库） */
export function coldStartFor(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const hash = cardHash(b.persona?.cardText ?? b.roleCard ?? '');
  const r = coldStartForRaw(b, hash);
  if (!r.cached) { saveBrain(b); writeThinkingFile(b.id, b.thinking, { merge: true }); }
  return { ok: true, dilemmas: r.dilemmas, card: b.persona?.name ?? '', cached: r.cached };
}

export function absorbColdStartFor(id = DEFAULT_ID, { answers = [], model = '' } = {}) {
  const b = ensureBrain(id);
  const r = absorbColdStart(b, { answers, model });
  if (r.ok) {
    // 兼容旧宿主/旧报告：既看 thinking.coldStart，也看 meta.coldstart。
    b.meta = b.meta ?? {};
    b.meta.coldstart = {
      ok: true,
      added: r.added,
      total: r.total,
      answers: (b.thinking?.coldStart?.answers ?? []).length,
      at: Date.now(),
    };
    saveBrain(b);
    writeThinkingFile(b.id, b.thinking, { merge: true });
  }
  return {
    ok: r.ok, added: r.added, invalid: r.invalid ?? 0, total: r.total,
    coldstart: b.meta?.coldstart ?? null,
    text: r.ok
      ? '冷启动记下 ' + r.added + ' 条倾向。'
      : '没有可用的回答。answers 应为 [{"scene":"...","answer":"..."}]，不是字符串数组。',
  };
}

/** 换模型：拿她的旧案例回放，去重 / 保留 / 观察 */
export function migrateFor(id = DEFAULT_ID, { action = 'plan', model = '', answers = [], verdicts = [], signals = [] } = {}) {
  const b = ensureBrain(id);
  if (action === 'plan') return migratePlan(b, {});
  const r = migrateSubmit(b, { model, answers, verdicts, signals });
  saveBrain(b);
  writeThinkingFile(b.id, b.thinking, { merge: true });
  return r;
}

/** 思维审模型草稿：制衡的第一半 */
export function reviewFor(id = DEFAULT_ID, { draft = '', scene = '' } = {}) {
  const b = ensureBrain(id);
  return reviewDraft(b, { draft, scene });
}

/** 宿主闭环覆盖率：不是“她有多强”，是“宿主到底喂了几步”。 */
export function coverageOf(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const h = b.meta?.host ?? {};
  const n = (k) => Number(h[k] ?? 0);
  const wake = n('wake');
  const observe = n('observe');
  const learn = n('learn');
  const rate = (a, b2) => (b2 > 0 ? Number((a / b2).toFixed(3)) : 0);
  const counts = {
    wake, observe, learn,
    learnWithDiff: n('learnWithDiff'),
    feel: n('feel'),
    feelWithSignal: n('feelWithSignal'),
    wakeWithThinking: n('wakeWithThinking'),
    wakeThinkingEmpty: n('wakeThinkingEmpty'),
    initiative: n('initiative'),
    action: n('action'),
  };
  const rates = {
    observePerWake: rate(observe, wake),
    learnPerWake: rate(learn, wake),
    diffPerLearn: rate(counts.learnWithDiff, learn),
    signalPerFeel: rate(counts.feelWithSignal, counts.feel),
    thinkingPerWake: rate(counts.wakeWithThinking, wake),
    thinkingEmptyPerWake: rate(counts.wakeThinkingEmpty, wake),
  };
  const text = `宿主覆盖：观察 ${observe} / 唤醒 ${wake} / 学习 ${learn}（带草稿终稿 ${counts.learnWithDiff}）`
    + ` / 感受 ${counts.feel}（带信号 ${counts.feelWithSignal}） / 思维注入 ${counts.wakeWithThinking}（空窗 ${counts.wakeThinkingEmpty}）`
    + `\n比例：观察/唤醒 ${rates.observePerWake} · 学习/唤醒 ${rates.learnPerWake}`
    + ` · 草稿终稿/学习 ${rates.diffPerLearn} · 情绪信号/感受 ${rates.signalPerFeel}`
    + ` · 思维注入/唤醒 ${rates.thinkingPerWake} · 思维空窗/唤醒 ${rates.thinkingEmptyPerWake}`;
  return { ok: true, counts, rates, text };
}

/** 看她现在的思维：经验 / 模型 / 智力指标 */
export function thinkingOf(id = DEFAULT_ID) {
  const b = ensureBrain(id);
  const scoped = (rule, scope) => {
    const phrase = scopePhrase(scope);
    return phrase && /^在「/.test(String(rule ?? ''))
      ? String(rule).replace(/^在「[^」]*」/, `在「${phrase}」`)
      : rule;
  };
  return {
    ok: true,
    text: thinkingSummary(b),
    metrics: thinkingMetrics(b),
    profile: b.thinking?.profile ?? {},
    experiences: (b.thinking?.experiences ?? []).filter((e) => e.status === 'active').slice(-20).map((e) => ({ id: e.id, move: e.move, moves: e.moves ?? [], anti: e.anti, confidence: e.confidence, scene: e.scene, variants: e.variants ?? [] })),
    principles: (b.thinking?.principles ?? []).filter((p) => p.status === 'active').map((p) => ({
      id: p.id, rule: p.rule, scope: p.scope ?? [], scopeText: scopePhrase(p.scope),
      confidence: p.confidence, count: p.count, status: p.status,
    })),
    opinions: (b.thinking?.opinions ?? []).filter((o) => o.status === 'active').map((o) => ({
      id: o.id, axis: o.axis, rule: scoped(o.rule, o.scope), scope: o.scope ?? [], scopeText: scopePhrase(o.scope),
      confidence: o.confidence, count: o.count, basis: o.basis ?? [], status: o.status,
    })),
    stalePrinciples: (b.thinking?.principles ?? []).filter((p) => p.status !== 'active').map((p) => ({ id: p.id, rule: p.rule, scope: p.scope ?? [], status: p.status })),
    staleOpinions: (b.thinking?.opinions ?? []).filter((o) => o.status !== 'active').map((o) => ({ id: o.id, rule: scoped(o.rule, o.scope), scope: o.scope ?? [], status: o.status })),
    adherenceLog: (b.thinking?.adherenceLog ?? []).slice(-10),
  };
}

export function snapshot(id = DEFAULT_ID) {
  // snapshot 也要给引导（不要让空机器上的人看到一句抛错）
  try {
    ensureBrain(id);
  } catch (e) {
    if (e?.code === 'E_NO_CARD' || /角色卡/.test(String(e?.message ?? ''))) {
      return {
        ok: false,
        hint: '这台机器上还没有她的卡。先建一张：npx feiyu init（或把卡放到 roles/<名字>.md），再来存档。',
        error: String(e.message),
      };
    }
    throw e;
  }

  // 崩在宿主里 = 她一句话都发不出来。所以这里一律兜住，给人话。
  // 但"坏档"不是"没卡"：坏档必须喊出来，绝不能当空壳继续跑。
  try {
    return snapshotInner(id);
  } catch (e) {
    if (e && e.code === 'E_BRAIN_CORRUPT') throw e;
    return {
      ok: false,
      code: 'E_NO_CARD',
      text: '找不到角色卡：她还没有人设，所以现在只是个空壳。',
      guide: {
        step1: '写一张卡：~/.feiyu-brain/roles/<名字>.md（第一行写你是谁，后面一行一条：性格、说话方式、不能做什么）',
        step2: 'npx feiyu lint   —— 检查卡有没有写歪',
        step3: 'npx feiyu status —— 再来看她',
      },
      detail: String(e?.message ?? e).slice(0, 160),
      dataDir: dataDir(),
      roleDir: roleDir(),
    };
  }
}

function snapshotInner(id = DEFAULT_ID) {
  const brain = ensureBrain(id);
  const level = flowLevel(brain.state, { boredom: brain.drive.boredom });
  return {
    id: brain.id,
    roleCard: brain.roleCard,
    cardText: brain.persona.cardText ?? null,
    // 她现在用的是哪套情绪参数、改没改过——出问题时第一眼看这个
    voice: (() => {
      try {
        return expressiveness({ traits: brain.persona.traits, affect: brain.affect, audience: 'group', memory: brain.memory, text: '', virtue: virtueBias(brain) });
      } catch { return null; }
    })(),
    hormoneTuning: {
      mapSource: brain.persona?.hormoneMap ? 'user' : 'default',
      map: brain.persona?.hormoneMap ?? null,
      halfLife: brain.persona?.hormoneHalfLife ?? null,
    },
    born: brain.born,
    traits: roundTraits(brain.persona.traits),
    style: Object.fromEntries(Object.entries(brain.self.style).map(([k, v]) => [k, Number(v.toFixed(3))])),
    styleName: brain.self.styleName,
    brief: brain.persona.brief,
    briefChars: brain.persona.brief.length,
    flow: { level, name: flowName(level) },
    body: brain.body
      ? {
        kind: brain.body.kind,
        label: brain.body.label,
        screen: brain.body.screen,
        posture: brain.body.posture,
        ownership: brain.body.ownership,
        apps: brain.body.apps,
        scope: brain.body.scope,
      }
      : null,
    relation: brain.relation,
    weights: weightReport(brain.persona.units),
    personaSource: brain.persona.source ?? null,
    apps: appSummary(brain.memory, brain.persona.traits),
    affect: brain.affect,
    runtime: {
      shadow: Boolean(shadowMode || brain.meta.shadow),
      ttlPolicy,
      moodPolicy,
      dataDir: dataDir(),
      dataDirSource: dataDirSource(),
      dataDirInsidePackage: isDataDirInsidePackage(),
      roleDir: roleDir(),
    },
    contractWarnings: brain.meta.contractWarnings ?? [],
    emotion: {
      stage: emotion.stageOf(brain.vocab),
      words: Object.keys(brain.vocab),
      // 自己归纳出定义的词（阶段三的产物），以及够格分裂的变体
      induced: Object.entries(brain.vocab ?? {}).filter(([, v]) => v?.definition?.cause).map(([w]) => w),
      variants: Object.values(brain.vocab ?? {}).reduce((n, v) => n + (v?.variants?.length ?? 0), 0),
      candidates: emotion.splitCandidates(brain.vocab).length,
      last: brain.meta.lastFeel ?? null,
    },
    memory: {
      episodes: brain.memory.episodes.length,
      imagination: brain.memory.imagination.length,
      cards: (brain.memory.cards ?? []).length,
      formerSelves: brain.memory.formerSelves.length,
      forgotten: brain.memory.forgotten.length,
      impressions: Object.keys(brain.memory.impressions).length,
      actions: (brain.memory.lastActions ?? []).length,
    },
    observations: brain.meta.observations,
    invariants: check(brain),
  };
}

/** 导出 / 导入：一条鱼可以搬家。 */
export function exportBrain(id = DEFAULT_ID) {
  try { flushPending(id); } catch { /* 忽略 */ }
  return JSON.parse(JSON.stringify(ensureBrain(id)));
}

export function importBrain(data) {
  if (!data?.id) throw new Error('导入的数据缺少 id');
  saveBrain(data);
  cache.set(data.id, data);
  appendAudit(data.id, { kind: 'import', from: 'export' });
  return data;
}

export function forgetCache(id) {
  cache.delete(id);
  for (const k of [...drivers.keys()]) if (k.startsWith(`${id}:`)) drivers.delete(k);
  return id;
}

/**
 * 对象式接口（给新宿主用）。
 *
 *   const fy = createBrain({ id:'default', dataDir:'./data', roleDir:'./roles' })
 *   const { text } = fy.wake(event)
 *   fy.observe(event)
 *   fy.tick()
 */
export function hasBrain(id = DEFAULT_ID) {
  return fs.existsSync(path.join(brainDir(id), 'brain.json'));
}

export function createBrain(options = {}) {
  configure({
    dataDir: options.dataDir,
    roleDir: options.roleDir,
    shadow: options.shadow,
    ttl: options.ttlPolicy,
  });  // id 统一 trim：'default ' 和 'default' 必须是同一条鱼，不能长出两个目录
  const id = String(options.id ?? DEFAULT_ID).trim() || DEFAULT_ID;
  const existing = loadBrain(id);

  // 老鱼保护：已经有脑时，绝不因为传了 cardText 就重新 birth。
  // 换卡走 importRoleCard；新鱼才 birth。
  if (!existing) {
    birth({
      id,
      relation: options.relation ?? 'parent',
      address: options.address ?? '',
      cardText: options.cardText,
      cardName: options.cardName,
    });
    forgetCache(id);
  } else if (options.cardText && options.replaceCard) {
    importRoleCard(id, options.cardText, { name: options.cardName ?? id, source: 'createBrain-replace' });
    if (options.relation || options.address) {
      const b = ensureBrain(id);
      b.relation = { ...(b.relation ?? {}), type: options.relation ?? b.relation?.type ?? 'parent', address: options.address ?? b.relation?.address ?? '' };
      saveBrain(b);
    }
  }

  const brain = ensureBrain(id);

  return {
    id,
    get brain() { return ensureBrain(id); },
    wake(event, opts) {
      if (shouldObserve(event)) observe(id, event);
      return { text: wakeLine(id, event, opts), id };
    },
    observe(event, opts) { return observe(id, event, opts); },
    /** 「我还是我吗」三件套体检 */
    identity() { return identityCheck(id); },
    /** 打包带走 */
    exportPack(opts) { return exportPack(id, opts); },
    /** 存档 / 回滚 */
    snapshot(name) { return snapshotBrain(id, name); },
    restore(name) { return restoreBrain(id, name); },
    snapshots() { return listSnapshots(id); },
    /** 把宿主已有的历史灌进来 */
    importEpisodes(list, opts) { return importEpisodes(id, list, opts); },
    /** 日记：她的心房 */
    diary(date) { return diaryDigest(id, date); },
    writeDiary(opts) { return writeDiary(id, opts); },
    readDiary(date) { return readDiary(id, date); },
    listDiary() { return listDiary(id); },
    importDiary(list, opts) { return importDiary(id, list, opts); },
    /** 老鱼预装情绪词 / 精确导入词表 */
    seedVocab(words) { return seedVocab(id, words); },
    importVocab(list) { return importVocab(id, list); },
    tick(now) { return settleBrain(id, now); },
    brief() { return getBrief(id); },
    snapshot() { return snapshot(id); },
    export() { return exportBrain(id); },
    /** 情绪：这件事让她什么感受 */
    feel(event) { return feel(id, event); },
    /** 学一个情绪词（要两个来源） */
    learnEmotion(word, opts) { return learnEmotion(id, word, opts); },
    /** 从实例里自己归纳 */
    induce(word) { return induceEmotion(id, word); },
    vocab() { return vocabOf(id); },
    /** 压一张记忆卡片 */
    compact() { return compactNow(id); },
    /** 她在某平台刷到了什么 */
    recordAppSeen(app, item) { return recordAppSeen(id, app, item); },
    /** 某个平台 / 全部平台的印象 */
    appMemory(app) { return appMemory(id, app); },
    /** 这件事她以前见过类似的吗 */
    seenBefore(text) { return seenBefore(id, text); },
    /** 此刻更想摸哪个 App */
    pickApp(rng) { return pickApp(id, rng); },
    /** 从这批内容里挑一条想看的 */
    pickContent(app, pool, rng) { return pickContent(id, app, pool, rng); },
    /** 先验口味 vs 合成口味 */
    taste(app) { return tasteOf(id, app); },
    /** 想通一件事：一次推多条命题（要证据） */
    reframe(opts) { return reframe(id, opts); },
    /** 换人格卡（只加载，不代写） */
    loadCard(cardText, opts) { return importRoleCard(id, cardText, opts); },
    /** 真的做一件事（开 App / 截图 / 卸载） */
    exec(action) { return execAction(id, action); },
    uninstall(pkg, q) { return requestUninstall(id, pkg, q); },
    setBody(kind, opts) { return setBody(id, kind, opts); },
    reset(opts = {}) {
      cache.delete(id);
      return birth({ id, relation: opts.relation ?? brain.relation.type, address: opts.address ?? brain.relation.address, cardText: opts.cardText, cardName: opts.cardName });
    },
  };
}

export { LABELS, listBrains, readAudit, addImagination, addEpisode, otherBrainRoots };
export { flowLevel, flowName, styleVector };
export { attribute } from './core/attribution.js';
export { PATIENCE_DELTA, applyPatience, isOutburst, whimProbability, wakeReply, sampleStyle } from './core/derive.js';
export { retrieve, settle, recall, touchByIds } from './core/memory.js';
export {
  TIER, TIER_NAMES, TIER_EDGES, tierOf, tierAtAge, curveRetention,
  retentionWithGrace, retentionAt, fitCurve, decayPlan,
} from './core/decay-curve.js';
export { brief } from './core/persona.js';
export { normalizeEvent, toCue, toObservation, shouldObserve, keywords } from './core/event.js';
export { dataDir, roleDir } from './store.js';
export { dataDirSource, isDataDirInsidePackage } from './store.js';
export { readYear, listYears, setEpisodeWindow, episodeWindow } from './store.js';
export { lintCard } from './core/extract.js';
export { dedupeKey } from './adapters/qq-bridge.js';
export { createBridgeAdapter } from './adapters/qq-bridge.js';
export {
  createBody, chooseBody, bodyScores, bodyLine, canDo, hasCapability,
  recordAction, CAPABILITY, BODY_KINDS, BODY_PROFILES,
} from './core/body.js';

/* 情绪：三段式 */
export {
  STAGE, PROTOTYPES, RAW_FEELINGS, RADIUS,
  appraise, label as labelEmotion, speak as speakEmotion, stageOf, distance as emotionDistance,
  learn as learnWord, induce as induceWord, describeSensation,
  addInstance as addEmotionInstance, recordVariant as recordEmotionVariant,
  splitCandidates as emotionSplitCandidates, validity as emotionValidity,
  comparePads as emotionComparePads, compareLine as emotionCompareLine,
} from './core/emotion.js';

/* 情绪表达：只出投影，不写脑（外部前端拿这个） */
export {
  EXPRESSION_VERSION, FACES, PROVIDERS as EXPRESSION_PROVIDERS,
  providerTable as expressionProviders,
  expressionOf as expressionProject,
} from './core/expression.js';

/* 记忆卡片 + 两层老化 */
export {
  makeCard, addCard, shouldCompact, CARD_THRESHOLD_CHARS, CARD_MAX_CHARS,
  COMPRESS_DAYS, FORGET_DAYS,
} from './core/memory.js';

/* 平台记忆 + 口味闭环 */
export {
  recordSeen, recallApp, appTaste, appSummary, similarSeen, SEEN_MAX,
  priorTaste, effectiveTaste, nudgeTraits, chooseApp, chooseContent, AFFINITY, APP_AFFINITY,
} from './core/apps.js';

/* 身体驱动 */
export { driverFor, AdbDriver, DesktopDriver, DryDriver } from './core/driver.js';

// memory-v2：独立的“写入策略 + 人物页 + 分区组装”影子层。
//
// 设计约束：
// - 不替换 brain.memory 的任何字段；旧记忆仍是唯一唤醒来源。
// - 默认关闭；enable 后只写 memoryV2，不影响 wakeLine。
// - 所有写入有 audit；旧事实是 superseded，不是静默删除。
// - 随时可以 disable / 恢复快照，不需要迁移 brain.json。

import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from '../store.js';
import { redactSecrets } from './redact.js';

export const MEMORY_V2_VERSION = 1;
const MAX_AUDIT = 500;
const MAX_EVENTS_PER_PERSON = 200;

// 开关和数据都独立于 brain 缓存：运行中的旧 DSH 会用旧 brain 写回，脑里的 v2 会被抹掉。
const flagFile = () => path.join(dataDir() || '.', 'memory-v2.json');

function emptyState({ enabled = false, mode = 'shadow' } = {}) {
  return {
    version: MEMORY_V2_VERSION,
    enabled: Boolean(enabled),
    mode: mode === 'active' ? 'active' : 'shadow',
    claims: {},
    people: {},
    audit: [],
    stats: { add: 0, update: 0, noop: 0, delete: 0, conflict: 0 },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function normalizeState(s) {
  const st = s && typeof s === 'object' ? s : emptyState();
  st.version = MEMORY_V2_VERSION;
  st.enabled = Boolean(st.enabled);
  st.mode = st.mode === 'active' ? 'active' : 'shadow';
  if (!st.claims || typeof st.claims !== 'object') st.claims = {};
  if (!st.people || typeof st.people !== 'object') st.people = {};
  if (!Array.isArray(st.audit)) st.audit = [];
  if (!st.stats || typeof st.stats !== 'object') st.stats = { add: 0, update: 0, noop: 0, delete: 0, conflict: 0 };
  return st;
}

function readStore() {
  try {
    const f = flagFile();
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
    return normalizeState(j);
  } catch { return null; }
}

function writeStore(s) {
  try {
    const st = normalizeState(s);
    st.updatedAt = Date.now();
    const f = flagFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(st, null, 2), 'utf8');
  } catch { /* 写不动时仍以内存为准 */ }
}

function removeStore() {
  try { fs.rmSync(flagFile(), { force: true }); } catch { /* 忽略 */ }
}

function storeFor(brain) {
  const stored = readStore();
  if (stored) {
    brain.memoryV2 = stored; // 镜像，方便 snapshot/旧调试；权威仍是文件
    return stored;
  }
  if (!brain.memoryV2 || typeof brain.memoryV2 !== 'object') brain.memoryV2 = emptyState();
  brain.memoryV2 = normalizeState(brain.memoryV2);
  return brain.memoryV2;
}

export function memoryV2Enabled(brain) {
  const stored = readStore();
  if (stored) return stored.enabled;
  return Boolean(brain?.memoryV2?.enabled);
}

export function memoryV2Mode(brain) {
  const stored = readStore();
  if (stored) return stored.enabled ? stored.mode : 'off';
  if (!brain?.memoryV2?.enabled) return 'off';
  return brain.memoryV2.mode === 'active' ? 'active' : 'shadow';
}

export function ensureMemoryV2(brain, { enabled = false, mode = 'shadow' } = {}) {
  const s = storeFor(brain);
  if (enabled) s.enabled = true;
  if (mode) s.mode = mode === 'active' ? 'active' : s.mode;
  s.version = MEMORY_V2_VERSION;
  s.enabled = Boolean(s.enabled);
  s.mode = s.mode === 'active' ? 'active' : 'shadow';
  return s;
}

export function memoryV2Status(brain) {
  const stored = readStore();
  const s = stored ?? normalizeState(brain?.memoryV2 ?? emptyState());
  const enabled = Boolean(s.enabled);
  return {
    enabled,
    mode: enabled ? s.mode : 'off',
    version: s.version ?? MEMORY_V2_VERSION,
    claims: Object.keys(s.claims ?? {}).length,
    active: Object.values(s.claims ?? {}).filter((c) => c.status === 'active').length,
    people: Object.keys(s.people ?? {}).length,
    events: Object.values(s.people ?? {}).reduce((n, p) => n + (Array.isArray(p?.events) ? p.events.length : 0), 0),
    stats: s.stats ?? {},
    updatedAt: s.updatedAt ?? 0,
    flag: Boolean(stored),
  };
}

export function setMemoryV2(brain, { enabled = true, mode = 'shadow' } = {}) {
  const s = ensureMemoryV2(brain);
  s.enabled = Boolean(enabled);
  s.mode = mode === 'active' ? 'active' : 'shadow';
  s.updatedAt = Date.now();
  writeStore(s);
  return memoryV2Status(brain);
}

export function disableMemoryV2(brain) {
  const s = ensureMemoryV2(brain);
  s.enabled = false;
  s.mode = 'shadow';
  s.updatedAt = Date.now();
  writeStore(s);
  return memoryV2Status(brain);
}

/** 彻底扔掉 v2 状态，回到升级前；旧 memory 不受影响。 */
export function dropMemoryV2(brain) {
  removeStore();
  if (brain && Object.prototype.hasOwnProperty.call(brain, 'memoryV2')) delete brain.memoryV2;
  return memoryV2Status(brain);
}

const clean = (x) => String(x ?? '').trim();
const normValue = (x) => clean(typeof x === 'string' ? x : JSON.stringify(x));
const claimKey = (subject, predicate) => `${clean(subject)}\u0000${clean(predicate)}`;

const HEDGE_RE = /(可能|好像|也许|大概|不确定|不知道|如果|要是|听说|据说|吗[？?]?$|[？?]\s*$)/;
const BAD_VALUE = /^(?:你|我|他|她|这个|那个|什么|不知道|不确定|没事|算了)$/;

/**
 * 高精度自动事实抽取：只认“我 + 明确谓词 + 短值”。
 * 不猜、不抽疑问/猜测/没 who 的句子。
 */
export function extractFacts({ who = '', text = '' } = {}) {
  const subject = clean(who);
  if (!subject) return [];
  let t = clean(text).replace(/^(?:嗯+|呃+|其实|那个|就是|记住[：:，,\s]*)\s*/u, '');
  if (!t || HEDGE_RE.test(t)) return [];
  const cn = t.match(/^我(?:很|挺|比较|最|特别|有点)?(喜欢|爱|讨厌|怕|想要|想去|准备|计划|要|会|不会|不能|不吃|不喝|住在|叫|是|有)\s*(.{1,30})$/u);
  if (cn) {
    const value = clean(cn[2]).split(/[。！!，,；;.\n]/)[0].trim().slice(0, 24);
    if (value.length >= 1 && !BAD_VALUE.test(value)) {
      return [{ subject, predicate: cn[1], value, confidence: 0.58, source: 'auto-extract' }];
    }
  }
  const en = t.match(/^i\s+(like|love|hate|live in|am|have|want)\s+(.{1,40})$/i);
  if (en) {
    const value = clean(en[2]).split(/[.!?;,\n]/)[0].trim().slice(0, 32);
    if (value && !BAD_VALUE.test(value)) {
      return [{ subject, predicate: en[1].toLowerCase(), value, confidence: 0.55, source: 'auto-extract' }];
    }
  }
  return [];
}

function addAudit(s, entry) {
  s.audit.push({ at: Date.now(), ...entry });
  if (s.audit.length > MAX_AUDIT) s.audit.splice(0, s.audit.length - MAX_AUDIT);
}

function ensurePerson(s, name, at = Date.now()) {
  const who = clean(name);
  if (!who) return null;
  const p = s.people[who] ?? { name: who, aliases: [], facts: {}, events: [], firstSeen: at, lastSeen: at };
  p.lastSeen = Math.max(Number(p.lastSeen) || 0, at);
  p.firstSeen = Number(p.firstSeen) || at;
  if (!Array.isArray(p.events)) p.events = [];
  if (!p.facts || typeof p.facts !== 'object') p.facts = {};
  if (!Array.isArray(p.aliases)) p.aliases = [];
  s.people[who] = p;
  return p;
}

function touchPerson(s, claim, at) {
  const p = ensurePerson(s, claim.subject, at);
  if (!p) return;
  p.facts[claim.key] = claim.id;
  p.lastSeen = Math.max(Number(p.lastSeen) || 0, at);
}

/**
 * 写入一条 claim。action: add/update/delete/noop 可显式指定；
 * 不指定时自动判断：同值 NOOP、异值 SUPERSEDE、无旧值 ADD。
 *
 * claim: { subject, predicate, value, text?, action?, confidence?, source?, evidence? }
 */
export function writeClaim(brain, claim = {}) {
  const s = ensureMemoryV2(brain);
  if (!memoryV2Enabled(brain)) return { ok: false, skipped: 'memory-v2-disabled', action: 'noop' };
  const at = Number(claim.at) || Date.now();
  const subject = clean(claim.subject ?? claim.who ?? '');
  const predicate = clean(claim.predicate ?? claim.key ?? '');
  const value = redactSecrets(normValue(claim.value ?? claim.text ?? ''));
  if (!subject || !predicate || !value) {
    addAudit(s, { op: 'invalid', subject, predicate, value });
    return { ok: false, reason: 'subject/predicate/value 不能为空' };
  }
  const key = claimKey(subject, predicate);
  const active = Object.values(s.claims).find((c) => c.key === key && c.status === 'active') ?? null;
  const requested = clean(claim.action).toLowerCase();
  const same = active && normValue(active.value) === value;
  let action = requested;
  if (!['add', 'update', 'delete', 'noop'].includes(action)) {
    action = active ? (same ? 'noop' : 'update') : 'add';
  }
  if (requested === 'noop') action = 'noop';

  if (action === 'delete') {
    if (!active) return { ok: true, action: 'noop', reason: '没有可删的 active claim', key };
    active.status = 'deleted';
    active.validTo = at;
    active.updatedAt = at;
    s.stats.delete += 1;
    addAudit(s, { op: 'delete', key, subject, predicate, old: active.value });
    s.updatedAt = at;
    writeStore(s);
    return { ok: true, action: 'delete', key, claim: active };
  }

  if (action === 'noop' || same) {
    if (active) {
      active.lastConfirmedAt = at;
      active.updatedAt = at;
      active.evidence = [...new Set([...(active.evidence ?? []), ...(Array.isArray(claim.evidence) ? claim.evidence : [])])].slice(-20);
      s.stats.noop += 1;
      addAudit(s, { op: 'noop', key, subject, predicate, value });
      s.updatedAt = at;
      writeStore(s);
      return { ok: true, action: 'noop', key, claim: active };
    }
    action = 'add';
  }

  if (active) {
    active.status = 'superseded';
    active.validTo = at;
    active.updatedAt = at;
  }
  const id = `m2_${at.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    id,
    key,
    subject,
    predicate,
    value,
    text: redactSecrets(clean(claim.text ?? value)).slice(0, 240),
    status: 'active',
    validFrom: at,
    validTo: null,
    confidence: Number.isFinite(Number(claim.confidence)) ? Math.max(0, Math.min(1, Number(claim.confidence))) : 0.6,
    source: clean(claim.source ?? 'observe'),
    evidence: Array.isArray(claim.evidence) ? claim.evidence.slice(-20) : [],
    supersedes: active ? [active.id] : [],
    createdAt: at,
    updatedAt: at,
    lastConfirmedAt: at,
  };
  s.claims[id] = record;
  if (active) {
    active.supersededBy = id;
    s.stats.update += 1;
    s.stats.conflict += 1;
    addAudit(s, { op: 'supersede', key, subject, predicate, from: active.value, to: value, oldId: active.id, id });
  } else {
    s.stats.add += 1;
    addAudit(s, { op: 'add', key, subject, predicate, value, id });
  }
  touchPerson(s, record, at);
  s.updatedAt = at;
  writeStore(s);
  return { ok: true, action: active ? 'update' : 'add', key, claim: record };
}

function normWords(text = '') {
  return [...new Set(String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').split(/\s+/).filter((x) => x.length >= 2))];
}

export function activeClaims(brain, { subject = '', predicate = '', cue = '' } = {}) {
  const s = ensureMemoryV2(brain);
  const list = Object.values(s.claims ?? {}).filter((c) => c.status === 'active');
  const words = normWords(cue);
  return list.filter((c) => (!subject || c.subject === subject) && (!predicate || c.predicate === predicate)
    && (!words.length || words.some((w) => `${c.subject} ${c.predicate} ${c.value}`.toLowerCase().includes(w))));
}

export function personPage(brain, who) {
  const s = ensureMemoryV2(brain);
  const p = s?.people?.[clean(who)];
  if (!p) return null;
  return {
    ...p,
    facts: Object.entries(p.facts ?? {}).map(([key, id]) => s.claims?.[id]).filter((c) => c && c.status === 'active'),
  };
}

/**
 * 老数据影子迁移：把旧 episode/facts/concepts 复制进 v2。
 * - 不删除/不改写 brain.memory
 * - 人物事件按 at+text 去重
 * - facts 是显式长期事实，才转 claims；episode 只进人物事件，不猜事实
 */
export function seedFromLegacy(brain, { maxEventsPerPerson = MAX_EVENTS_PER_PERSON } = {}) {
  const s = ensureMemoryV2(brain);
  if (!memoryV2Enabled(brain)) return { ok: false, skipped: 'memory-v2-disabled' };
  let people = 0;
  let events = 0;
  let claims = 0;

  for (const [who, im] of Object.entries(brain.memory?.impressions ?? {})) {
    if (!who) continue;
    const p = ensurePerson(s, who, Number(im.lastAt) || Date.now());
    if (p) people += 1;
  }

  const pendingClaims = [];
  for (const e of brain.memory?.episodes ?? []) {
    const who = clean(e.who) || '她';
    if (!who) continue;
    const p = ensurePerson(s, who, Number(e.at) || Date.now());
    if (!p) continue;
    const text = redactSecrets(clean(e.what)).slice(0, 200);
    if (!text) continue;
    if (p.events.some((x) => x.at === e.at && x.text === text)) continue;
    p.events.push({ at: Number(e.at) || Date.now(), text, source: 'legacy-episode' });
    if (p.events.length > maxEventsPerPerson) p.events.splice(0, p.events.length - maxEventsPerPerson);
    p.lastSeen = Math.max(Number(p.lastSeen) || 0, Number(e.at) || 0);
    events += 1;
    // 只从“有明确 who 的旧经历”里抽明确事实；who 为空的“她”事件不抽。
    if (clean(e.who)) {
      for (const c of extractFacts({ who: e.who, text: e.what })) {
        pendingClaims.push({ ...c, at: Number(e.at) || Date.now(), source: 'legacy-auto' });
      }
    }
  }
  // 先把人物事件落盘，再写 claims；否则 writeClaim 读盘时看不到本轮事件，最后会覆盖掉。
  writeStore(s);
  for (const c of pendingClaims) {
    const r = writeClaim(brain, c);
    if (r?.ok && r.action !== 'noop') claims += 1;
  }

  for (const [key, f] of Object.entries(brain.memory?.facts ?? {})) {
    const text = clean(f?.text ?? f);
    if (!text) continue;
    const r = writeClaim(brain, {
      subject: '旧事实',
      predicate: key,
      value: text,
      text,
      source: 'legacy-fact',
      confidence: 0.8,
      at: Number(f?.at) || Date.now(),
    });
    if (r?.ok && r.action !== 'noop') claims += 1;
  }

  for (const [term, c] of Object.entries(brain.memory?.concepts ?? {})) {
    const definition = clean(c?.definition ?? c);
    if (!term || !definition) continue;
    const r = writeClaim(brain, {
      subject: '她',
      predicate: '懂',
      value: `${term}：${definition}`,
      text: `${term}：${definition}`,
      source: 'legacy-concept',
      confidence: 0.7,
      at: Number(c?.at) || Date.now(),
    });
    if (r?.ok && r.action !== 'noop') claims += 1;
  }

  // 旧人物印象 -> 结构化人物页事实；这是 active 的 claims 来源之一。
  for (const [who, im] of Object.entries(brain.memory?.impressions ?? {})) {
    const traits = (im.traits ?? []).map(String).filter(Boolean).slice(0, 6);
    if (!traits.length) continue;
    const r = writeClaim(brain, {
      subject: who,
      predicate: '印象',
      value: traits.join('、'),
      text: `${who}：${traits.join('、')}`,
      source: 'legacy-impression',
      confidence: 0.65,
      at: Number(im.lastAt) || Date.now(),
    });
    if (r?.ok && r.action !== 'noop') claims += 1;
  }

  // 身份是 active 的固定锚，允许 v2 知道“她是谁”。
  if (brain.roleCard) {
    const r = writeClaim(brain, {
      subject: '她',
      predicate: '是谁',
      value: brain.roleCard,
      text: brain.roleCard,
      source: 'legacy-identity',
      confidence: 1,
      at: Number(brain.born) || Date.now(),
    });
    if (r?.ok && r.action !== 'noop') claims += 1;
  }

  s.updatedAt = Date.now();
  const latest = readStore() || s;
  latest.updatedAt = Date.now();
  writeStore(latest);
  return { ok: true, people, events, claims };
}

/** observe 的影子入口：只写 v2，不改 brain.memory。 */
export function ingestObservation(brain, { who = '', text = '', at = Date.now(), facts = null, event = null } = {}) {
  const s = ensureMemoryV2(brain);
  if (!memoryV2Enabled(brain)) return { ok: false, skipped: 'memory-v2-disabled' };
  const t = Number(at) || Date.now();
  const name = clean(who);
  const personName = name || '她';
  if (personName) {
    const p = ensurePerson(s, personName, t);
    if (p && text) {
      p.events.push({ at: t, text: redactSecrets(clean(text)).slice(0, 200) });
      if (p.events.length > MAX_EVENTS_PER_PERSON) p.events.splice(0, p.events.length - MAX_EVENTS_PER_PERSON);
    }
  }
  const claims = Array.isArray(facts)
    ? facts
    : (Array.isArray(event?.facts) ? event.facts : (event?.fact ? [event.fact] : []));
  // 没有宿主显式 facts 时，才做高精度第一人称抽取。
  const auto = claims.length ? [] : extractFacts({ who: name, text });
  // 先把人物事件落盘，后面的 writeClaim 会基于同一份 store 追加 claim。
  writeStore(s);
  const written = [];
  for (const c of [...claims, ...auto]) {
    if (!c || typeof c !== 'object') continue;
    const r = writeClaim(brain, { ...c, at: t, source: c.source ?? 'observe' });
    if (r?.ok) written.push(r);
  }
  const latest = readStore() || s;
  latest.updatedAt = t;
  writeStore(latest);
  return { ok: true, written: written.length, person: personName };
}

/**
 * 未来的分区组装器。当前只给测试/预览用，不改 wakeLine。
 * 返回各分区，每区独立预算，避免一个区吃光。
 */
export function assembleMemoryContext(brain, cue = '', opts = {}) {
  const budgets = { fixed: 220, core: 200, relevant: 260, recent: 180, summary: 100, ...(opts.budgets ?? {}) };
  const s = ensureMemoryV2(brain);
  const cut = (t, n) => String(t ?? '').slice(0, Math.max(0, n));
  const claims = memoryV2Enabled(brain) ? activeClaims(brain, { cue }).slice(0, 6) : [];
  const words = normWords(cue);
  const claimRows = claims.map((c) => `${c.subject} · ${c.predicate}：${c.value}`);
  const eventRows = [];
  for (const p of Object.values(s?.people ?? {})) {
    for (const e of p.events ?? []) {
      const hay = `${p.name} ${e.text}`.toLowerCase();
      const hits = words.filter((w) => hay.includes(w)).length;
      if (hits) eventRows.push({ at: Number(e.at) || 0, line: `${p.name}：${e.text}`, hits });
    }
  }
  eventRows.sort((a, b) => (b.hits - a.hits) || (b.at - a.at));
  const relevantLines = [...claimRows, ...eventRows.slice(0, 4).map((x) => x.line)];
  const sections = {
    fixed: cut(opts.fixed ?? '', budgets.fixed),
    core: cut(opts.core ?? '', budgets.core),
    relevant: cut(relevantLines.join('\n'), budgets.relevant),
    recent: cut((opts.recent ?? ''), budgets.recent),
    summary: cut(opts.summary ?? '', budgets.summary),
  };
  const text = Object.entries(sections)
    .filter(([, v]) => v)
    .map(([k, v]) => `【${k}】${v}`)
    .join('\n');
  return { ok: true, sections, text, budgets, claims: claims.length, events: eventRows.length };
}

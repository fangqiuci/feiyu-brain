#!/usr/bin/env node
// DSH 会话记忆补录：把一段 DSH 聊天里没被 observe 的真实用户消息补回鱼脑。
//
//   # 先预览，不写任何东西（默认）
//   node scripts/recover-dsh.mjs --workspace state/slang-agent --since 2026-11-01
//
//   # 确认后补记忆
//   node scripts/recover-dsh.mjs --workspace state/slang-agent --since 2026-11-01 --apply
//
//   # 额外回放人格权重（可选；不是精确历史，只是补方向）
//   node scripts/recover-dsh.mjs --workspace state/slang-agent --since 2026-11-01 --apply --rebuild-personality
//
// 只读 DSH 会话日志；不删除日志；写脑前自动备份 brain.json / thinking.json。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const eq = a.indexOf('=');
  if (eq > 0) args.set(a.slice(2, eq), a.slice(eq + 1));
  else if (process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) { args.set(a.slice(2), process.argv[i + 1]); i += 1; }
  else args.set(a.slice(2), true);
}

const packageDir = path.resolve(String(args.get('package') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const sessionsRoot = path.resolve(String(args.get('sessions') || path.join(os.homedir(), '.dsh', 'sessions')));
const brainId = String(args.get('brain-id') || 'default');
const dataDir = args.get('data-dir') ? path.resolve(String(args.get('data-dir'))) : '';
const workspace = String(args.get('workspace') || '');
const match = String(args.get('match') || '');
const preset = String(args.get('preset') || '');
const who = String(args.get('who') || '用户');
const apply = args.get('apply') === true || args.get('apply') === 'true';
const rebuildPersonality = args.get('rebuild-personality') === true || args.get('rebuild-personality') === 'true';
const json = args.get('json') === true;
const max = Math.max(1, Number(args.get('max') || 5000));
const since = args.get('since') ? parseDate(String(args.get('since')), false) : 0;
const until = args.get('until') ? parseDate(String(args.get('until')), true) : Date.now();
const noDedupe = args.get('no-dedupe') === true;

function parseDate(s, endOfDay) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00`);
    if (endOfDay) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  const n = Date.parse(s);
  if (!Number.isFinite(n)) throw new Error(`日期看不懂：${s}`);
  return endOfDay ? n + 86400000 : n;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile() && /^session\.v\d+\.jsonl\.zstd$/.test(e.name)) out.push(p);
  }
  return out;
}

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const textOf = (content) => (Array.isArray(content) ? content : [])
  .filter((b) => b?.type === 'text')
  .map((b) => String(b?.text ?? ''))
  .join('\n')
  .trim();

function decodeSession(file) {
  const buf = fs.readFileSync(file);
  const rows = [];
  let at = 0;
  while ((at = buf.indexOf(MAGIC, at)) >= 0) {
    try {
      const txt = zlib.zstdDecompressSync(buf.subarray(at)).toString('utf8');
      for (const line of txt.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try { rows.push(JSON.parse(line)); } catch { /* 跳过坏行 */ }
      }
    } catch { /* 不是帧起点 */ }
    at += 4;
  }
  const head = rows.find((r) => r.type === 'session') ?? {};
  const systemText = rows
    .filter((r) => r.type === 'system/message')
    .map((r) => textOf(r.data?.message?.content ?? r.data?.content))
    .join('\n');
  const title = rows.find((r) => r.type === 'session/title')?.data?.title ?? '';
  return {
    rows,
    sessionId: head.id ?? path.basename(path.dirname(file)),
    cwd: head.cwd ?? '',
    createdAt: Number(head.createdAt) || 0,
    systemText,
    title,
  };
}

if (!fs.existsSync(sessionsRoot)) {
  console.error(`找不到 DSH 会话目录：${sessionsRoot}`);
  process.exit(1);
}
if (!fs.existsSync(path.join(packageDir, 'index.js'))) {
  console.error(`找不到 feiyu-brain 包：${packageDir}`);
  process.exit(1);
}

const brain = await import(pathToFileURL(path.join(packageDir, 'index.js')).href);
const store = await import(pathToFileURL(path.join(packageDir, 'store.js')).href);
if (typeof store.appendYearShard !== 'function') {
  console.error('这个 feiyu-brain 版本没有 appendYearShard；请升级到 3.1.2+');
  process.exit(1);
}
if (dataDir) brain.configure({ dataDir });
const current = brain.ensureBrain(brainId);
const existing = new Set((current.memory?.episodes ?? []).map((e) => norm(e.what)));
const prior = new Set((current.memory?.cards ?? []).map((e) => norm(e.text)));

const files = walk(sessionsRoot);
const picked = [];
const sessions = [];
let totalUser = 0;
let skippedRange = 0;
let skippedEmpty = 0;
let skippedDup = 0;
let skippedMax = 0;
let skippedMatch = 0;

const presetCache = path.join(os.homedir(), '.dsh', 'storages', 'session_projcache', 'sessions');
const presetOf = (sessionId) => {
  try {
    const f = path.join(presetCache, `${sessionId}.json`);
    if (!fs.existsSync(f)) return '';
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    return String(j?.record?.rows?.agentPreset?.val ?? '');
  } catch { return ''; }
};

for (const file of files) {
  let s;
  try { s = decodeSession(file); } catch { continue; }
  if (workspace && !String(s.cwd).toLowerCase().includes(workspace.toLowerCase())) continue;
  if (match && !`${s.systemText}\n${s.title}`.toLowerCase().includes(match.toLowerCase())) { skippedMatch += 1; continue; }
  if (preset && presetOf(s.sessionId) !== preset) { skippedMatch += 1; continue; }
  const sessionPicked = [];
  for (const r of s.rows) {
    if (r.type !== 'user/message') continue;
    if (r.data?.source?.kind !== 'user') continue;
    totalUser += 1;
    const at = Number(r.time) || s.createdAt;
    if (at < since || at > until) { skippedRange += 1; continue; }
    const text = norm(textOf(r.data?.content));
    if (!text) { skippedEmpty += 1; continue; }
    if (!noDedupe && (existing.has(text) || prior.has(text))) { skippedDup += 1; continue; }
    if (picked.length >= max) { skippedMax += 1; continue; }
    if (!noDedupe) existing.add(text);
    const item = { at, who, text: text.slice(0, 500), sessionId: s.sessionId, cwd: s.cwd };
    picked.push(item);
    sessionPicked.push(item);
  }
  if (sessionPicked.length) {
    sessionPicked.sort((a, b) => a.at - b.at);
    sessions.push({ sessionId: s.sessionId, cwd: s.cwd, count: sessionPicked.length, first: sessionPicked[0].at, last: sessionPicked[sessionPicked.length - 1].at });
  }
}
picked.sort((a, b) => a.at - b.at);

const report = {
  ok: true,
  mode: apply ? (rebuildPersonality ? 'memory+personality' : 'memory') : 'preview',
  brainId,
  dataDir: brain.dataDir(),
  sessionsRoot,
  workspace: workspace || null,
  match: match || null,
  preset: preset || null,
  since: since ? new Date(since).toISOString() : null,
  until: new Date(until).toISOString(),
  sessionsScanned: files.length,
  userMessages: totalUser,
  recoverable: picked.length,
  skippedRange,
  skippedEmpty,
  skippedDuplicates: skippedDup,
  skippedOverMax: skippedMax,
  skippedMatch,
  sessions: sessions.slice(0, 50),
  sample: picked.slice(0, 10).map((x) => ({ at: new Date(x.at).toISOString(), who: x.who, text: x.text.slice(0, 100), sessionId: x.sessionId })),
};

if (!picked.length) {
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('没有可补录的消息。');
    console.log(JSON.stringify({ userMessages: totalUser, skippedRange, skippedEmpty, skippedDuplicates: skippedDup, skippedOverMax: skippedMax }, null, 2));
  }
  process.exit(0);
}

if (!apply) {
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('=== 预览（未写入） ===');
    console.log(`可补 ${picked.length} 条；扫描 ${totalUser} 条真实用户消息；跳过：范围 ${skippedRange} / 空 ${skippedEmpty} / 已存在 ${skippedDup} / 超上限 ${skippedMax}`);
    console.log(`范围：${new Date(picked[0].at).toLocaleString()} → ${new Date(picked[picked.length - 1].at).toLocaleString()}`);
    console.log('前 10 条：');
    for (const x of report.sample) console.log(`  ${x.at} [${x.who}] ${x.text}`);
    console.log('\n确认后加 --apply。');
  }
  process.exit(0);
}

// ── 写前备份 ─────────────────────────────────────────────
const brainDir = path.join(brain.dataDir(), 'brains', brainId);
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
for (const name of ['brain.json', 'thinking.json']) {
  const src = path.join(brainDir, name);
  if (fs.existsSync(src)) fs.copyFileSync(src, `${src}.recovery-bak-${stamp}`);
}

const imported = { imported: 0, skipped: 0, people: 0 };
const now = Date.now();
const people = new Set();
for (const x of picked) {
  try {
    const at = x.at;
    const ep = {
      id: `rec_${at}_${Math.random().toString(36).slice(2, 8)}`,
      kind: 'episode',
      at,
      lastRecall: now,
      expiresAt: now + 21 * 86400000,
      consecutiveDays: 1,
      longTerm: false,
      who: x.who,
      what: x.text,
      feel: '',
      mood: '',
      emotion: 0,
      evidence: 'recovery',
      source: 'recovery',
      recoveredAt: now,
    };
    // 直接写年档：不依赖 importEpisodes 的窗口/分片行为，
    // 3.1.0/3.1.1 上也能真正落盘。
    store.appendYearShard(brainId, new Date(at).getFullYear(), ep);
    imported.imported += 1;
    people.add(x.who);
  } catch {
    imported.skipped += 1;
  }
}
imported.people = people.size;

let persona = null;
if (rebuildPersonality) {
  // 只补“方向”：不新增 episode，不伪造情绪；observe(remember:false) 只动人格权重。
  for (const x of picked) {
    try { brain.observe(brainId, { sender: x.who, text: x.text }, { remember: false, evolve: true }); } catch { /* 单条失败不挡 */ }
  }
  persona = { replayed: picked.length };
}

const out = {
  ...report,
  mode: rebuildPersonality ? 'memory+personality' : 'memory',
  backupSuffix: `.recovery-bak-${stamp}`,
  imported: imported.imported,
  skipped: imported.skipped,
  people: imported.people,
  persona,
  doneAt: new Date().toISOString(),
};
if (json) console.log(JSON.stringify(out, null, 2));
else {
  console.log('=== 补录完成 ===');
  console.log(`导入记忆 ${imported.imported} 条；跳过 ${imported.skipped} 条；涉及 ${imported.people} 个人。`);
  console.log(`备份后缀：${out.backupSuffix}`);
  if (persona) console.log(`人格权重回放：${persona.replayed} 条（只补方向，不伪造情绪/思维）。`);
  console.log('思维经验与情绪无法从 DSH 日志可靠恢复；这次只补记忆' + (persona ? '和人格权重方向' : '') + '。');
}

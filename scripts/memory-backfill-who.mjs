// 给"无主"经历补上是谁说的。默认只报告，--apply 才写。
//
//   node scripts/memory-backfill-who.mjs --data <dataDir> --id default
//   node scripts/memory-backfill-who.mjs --data <dataDir> --id default --apply
//
// 只补 evidence=api / dsh 的那批：它们来自 DSH 桌面会话，说话的人就是主人。
// QQ/群聊来的（qq-window / onebot）一律不碰——那里的"空"可能是真没识别出来，
// 猜错会把陌生人记成主人。
//
// 写前备份到 brains/<id>/backups/backfill-who-<时间>/，写后回读校验。

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const dataDir = path.resolve(flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state')));
const id = flag('id', 'default');
const owner = flag('who', '主人');
const apply = args.includes('--apply');
const brainDir = path.join(dataDir, 'brains', id);
const yearsDir = path.join(brainDir, 'years');
const brainFile = path.join(brainDir, 'brain.json');

if (!fs.existsSync(brainFile)) {
  console.error('找不到 brain.json：' + brainFile);
  process.exit(1);
}

// 只有这两个来源算"桌面主人亲自说的"
const OWNER_SOURCES = new Set(['api', 'dsh']);
const shouldFill = (row) => row && !row.who && OWNER_SOURCES.has(String(row.evidence ?? row.via ?? ''));

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const backupDir = path.join(brainDir, 'backups', `backfill-who-${stamp}`);
const report = { brainDir, owner, apply, years: {}, recentFilled: 0, totalFilled: 0, backup: '' };

const yearFiles = fs.existsSync(yearsDir)
  ? fs.readdirSync(yearsDir).filter((n) => n.endsWith('.jsonl'))
  : [];
const rewritten = new Map();
const filledIds = new Set();
for (const name of yearFiles) {
  const file = path.join(yearsDir, name);
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());
  let filled = 0;
  const out = lines.map((line) => {
    let row;
    try { row = JSON.parse(line); } catch { return line; }
    if (!shouldFill(row)) return line;
    row.who = owner;
    if (row.id) filledIds.add(row.id);
    filled += 1;
    return JSON.stringify(row);
  });
  report.years[name] = { rows: lines.length, filled };
  report.totalFilled += filled;
  if (filled) rewritten.set(file, out.join('\n') + '\n');
}

// brain.json 里的 recent 副本也补，否则第二天兜底恢复又变回无主。
// recent 不带 evidence，只能按 id 认：只补刚才在年档里确实补过的那几条。
const brain = JSON.parse(fs.readFileSync(brainFile, 'utf8'));
const recent = Array.isArray(brain.memory?.recent) ? brain.memory.recent : [];
for (const row of recent) {
  if (!row?.who && row?.id && filledIds.has(row.id)) {
    row.who = owner;
    report.recentFilled += 1;
  }
}

// 补完 who 之后，印象表还停在"补之前"（只有补过的那几条才涨过 count）。
// 用年档重算每个人"聊过几次 / 最近一次"，traits 原样保留——不凭空造性格。
function rebuildImpressions() {
  const counts = new Map();
  for (const name of yearFiles) {
    const file = path.join(yearsDir, name);
    const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    for (const row of rows) {
      if (!row?.who) continue;
      const cur = counts.get(row.who) ?? { count: 0, lastAt: 0 };
      cur.count += 1;
      cur.lastAt = Math.max(cur.lastAt, Number(row.at) || 0);
      counts.set(row.who, cur);
    }
  }
  brain.memory = brain.memory ?? {};
  brain.memory.impressions = brain.memory.impressions ?? {};
  let changed = 0;
  for (const [who, info] of counts) {
    const old = brain.memory.impressions[who] ?? {};
    if (old.count !== info.count || old.lastAt !== info.lastAt) changed += 1;
    brain.memory.impressions[who] = {
      ...old,
      count: info.count,
      lastAt: info.lastAt,
      traits: old.traits ?? [],
    };
  }
  return changed;
}
report.impressionsRebuilt = rebuildImpressions();

if (!apply) {
  console.log(JSON.stringify({ ...report, note: '只报告；确认后加 --apply' }, null, 2));
  process.exit(0);
}

if (!report.totalFilled && !report.recentFilled && !report.impressionsRebuilt) {
  console.log(JSON.stringify({ ...report, note: '没有需要补的' }, null, 2));
  process.exit(0);
}

fs.mkdirSync(backupDir, { recursive: true });
for (const file of rewritten.keys()) fs.copyFileSync(file, path.join(backupDir, path.basename(file)));
fs.copyFileSync(brainFile, path.join(backupDir, 'brain.json'));
report.backup = backupDir;

for (const [file, content] of rewritten) fs.writeFileSync(file, content, 'utf8');
fs.writeFileSync(brainFile, JSON.stringify(brain, null, 2) + '\n', 'utf8');

// 回读校验：补过的行确实有 who 了，没补的没变
let checkFail = '';
for (const file of rewritten.keys()) {
  const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const stuck = rows.filter((r) => shouldFill(r)).length;
  if (stuck) { checkFail = `${path.basename(file)} 还有 ${stuck} 条没补上`; break; }
}
const after = JSON.parse(fs.readFileSync(brainFile, 'utf8'));
const recentStuck = (after.memory?.recent ?? []).filter((r) => shouldFill(r)).length;
if (!checkFail && recentStuck) checkFail = `recent 还有 ${recentStuck} 条没补上`;
if (checkFail) {
  for (const file of rewritten.keys()) fs.copyFileSync(path.join(backupDir, path.basename(file)), file);
  fs.copyFileSync(path.join(backupDir, 'brain.json'), brainFile);
  console.error('回读不一致，已还原：' + checkFail);
  process.exit(4);
}

console.log(JSON.stringify({ ...report, ok: true }, null, 2));

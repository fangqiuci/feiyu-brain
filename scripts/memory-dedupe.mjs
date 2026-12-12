// 清年档里的重复经历。默认只报告，--apply 才动文件。
//
//   node scripts/memory-dedupe.mjs --data <dataDir> --id default
//   node scripts/memory-dedupe.mjs --data <dataDir> --id default --apply
//
// 重复的来源（2026-12-09 查到的）：
//   年档读不到时用 brain.json 的 recent 30 条兜底，但那批副本没标 _sharded，
//   下一次 saveBrain 又被当成新经历追加一遍；反复几次就成了同一 id 三份。
//   代码已经改成"副本标 _sharded、写过就标记"，这个脚本负责清历史存量。
//
// 去重口径（保守）：
//   同一个 id 只留第一条；没有 id 的按 (at, who, what) 完全一致才算重复。
//   内容相似但时间不同的两条都保留——她可能真的听过两遍。

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const dataDir = path.resolve(flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state')));
const id = flag('id', 'default');
const apply = args.includes('--apply');
const brainDir = path.join(dataDir, 'brains', id);
const yearsDir = path.join(brainDir, 'years');
const brainFile = path.join(brainDir, 'brain.json');

if (!fs.existsSync(brainDir)) {
  console.error('找不到脑目录：' + brainDir);
  process.exit(1);
}

const report = { brainDir, apply, years: {}, total: 0, removed: 0, backup: '' };
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const backupDir = path.join(brainDir, 'backups', `dedupe-${stamp}`);

if (!fs.existsSync(yearsDir)) {
  console.log(JSON.stringify({ ...report, note: '没有年档，什么都不用做' }, null, 2));
  process.exit(0);
}

const rewritten = new Map();
for (const name of fs.readdirSync(yearsDir).filter((n) => n.endsWith('.jsonl')).sort()) {
  const file = path.join(yearsDir, name);
  const raw = fs.readFileSync(file, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim());
  const seenId = new Set();
  const seenKey = new Set();
  const keep = [];
  let dup = 0;
  for (const line of lines) {
    let row;
    try { row = JSON.parse(line); } catch { keep.push(line); continue; }
    const key = row?.id ? 'id:' + row.id : `k:${row?.at}|${row?.who ?? ''}|${row?.what ?? row?.text ?? ''}`;
    const set = row?.id ? seenId : seenKey;
    if (row?.id) {
      if (seenId.has(key)) { dup += 1; continue; }
      seenId.add(key);
    } else if (seenKey.has(key)) { dup += 1; continue; } else seenKey.add(key);
    keep.push(JSON.stringify(row));
  }
  report.years[name] = { rows: lines.length, kept: keep.length, removed: dup };
  report.total += lines.length;
  report.removed += dup;
  rewritten.set(file, keep.join('\n') + (keep.length ? '\n' : ''));
}

if (!apply) {
  console.log(JSON.stringify({ ...report, note: '只报告；确认后加 --apply' }, null, 2));
  process.exit(0);
}

// 备份 → 写回 → 修 shards 计数
fs.mkdirSync(backupDir, { recursive: true });
for (const file of rewritten.keys()) {
  fs.copyFileSync(file, path.join(backupDir, path.basename(file)));
}
report.backup = backupDir;

const shards = {};
for (const [file, content] of rewritten) {
  fs.writeFileSync(file, content, 'utf8');
  const rows = content.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const ats = rows.map((r) => Number(r.at) || 0).filter(Boolean);
  const y = Number(path.basename(file).replace(/\.jsonl$/, ''));
  shards[y] = { count: rows.length, ...(ats.length ? { from: Math.min(...ats), to: Math.max(...ats) } : {}) };
}

const brain = JSON.parse(fs.readFileSync(brainFile, 'utf8'));
brain.memory = brain.memory ?? {};
brain.memory.shards = { ...(brain.memory.shards ?? {}), ...shards };
const bak = brainFile + '.bak-dedupe-' + stamp;
fs.copyFileSync(brainFile, bak);
fs.writeFileSync(brainFile, JSON.stringify(brain, null, 2) + '\n', 'utf8');
report.brainBackup = bak;

console.log(JSON.stringify(report, null, 2));

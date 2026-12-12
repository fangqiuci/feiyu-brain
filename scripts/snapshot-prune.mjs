// 清理自动快照（同类只留最近几个，手动命名的永远保留）。
//
//   node scripts/snapshot-prune.mjs --data <dataDir> --id default            # 只报告
//   node scripts/snapshot-prune.mjs --data <dataDir> --id default --apply    # 备份后删除
//
// 规则同 index.js 的 pruneSnapshots：只删 before-*，同 family 留 keep-family 个，
// 自动快照总数不超过 keep-total。手动名字（出差前-2026-11-23、base…）不碰。

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const dataDir = path.resolve(flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state')));
const id = flag('id', 'default');
const apply = args.includes('--apply');
const keepPerFamily = Number(flag('keep-family', 2));
const keepTotal = Number(flag('keep-total', 12));

const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir });
if (!B.hasBrain(id)) {
  console.error('没有脑：' + id);
  process.exit(1);
}
const dir = path.join(dataDir, 'brains', id, 'snapshots');
const before = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
const plan = B.pruneSnapshots(id, { keepPerFamily, keepTotal, dry: true });
const report = {
  dataDir, id, snapshotDir: dir,
  filesBefore: before.length,
  keepPerFamily, keepTotal,
  willDelete: plan.deleted,
  willDeleteCount: plan.deleted.length,
  apply,
};

if (!apply) {
  console.log(JSON.stringify({ ...report, note: '只报告；确认后加 --apply' }, null, 2));
  process.exit(0);
}

if (plan.deleted.length) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backup = path.join(dataDir, 'brains', id, 'backups', `snapshots-${stamp}`);
  fs.mkdirSync(backup, { recursive: true });
  for (const name of plan.deleted) {
    fs.copyFileSync(path.join(dir, `${name}.json`), path.join(backup, `${name}.json`));
  }
  report.backup = backup;
}
const done = B.pruneSnapshots(id, { keepPerFamily, keepTotal, dry: false });
report.deleted = done.deleted;
report.filesAfter = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
// 回读校验：手动命名的还在
const remaining = new Set(fs.readdirSync(dir).filter((f) => f.endsWith('.json')));
const customLost = before.filter((f) => !/^before-/.test(f) && !remaining.has(f));
if (customLost.length) {
  report.error = '手动命名的快照被误删：' + customLost.join(', ');
  process.exitCode = 4;
}
console.log(JSON.stringify({ ...report, ok: !report.error }, null, 2));

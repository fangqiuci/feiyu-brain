// 旧 memory vs memoryV2 的 30 条评估。
// v2 没有 claims 时不应该假装召回；这里如实输出基线。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const dataDir = flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state'));
const id = flag('id', 'default');
const casesFile = flag('cases', path.join(process.cwd(), 'scripts', 'memory-cases-v2.json'));
const asJson = args.includes('--json');

const B = await import(pathToFileURL(path.resolve('index.js')).href);
const M = await import(pathToFileURL(path.resolve('core/memory-v2.js')).href);
const I = await import(pathToFileURL(path.resolve('core/memory-v2-index.js')).href);
B.configure({ dataDir });
if (!B.hasBrain(id)) {
  console.error(`没有脑：${id}（${dataDir}）`);
  process.exit(1);
}
const brain = B.ensureBrain(id);
const cases = JSON.parse(fs.readFileSync(casesFile, 'utf8'));
const rows = [];
for (const c of cases) {
  const oldText = String(B.wakeLine(id, { text: c.cue }, { budget: 700 }) ?? '');
  // 真 active 预览：只换记忆段，人格/心情/念头/最近都保留。
  const v2Text = String(B.wakeLine(id, { text: c.cue }, { budget: 700, memoryV2Mode: 'active' }) ?? '');
  const ctx = M.assembleMemoryContext(brain, c.cue, { budgets: { relevant: 500 } });
  const oldHit = (c.expect ?? []).some((x) => oldText.includes(x));
  const v2Hit = (c.expect ?? []).some((x) => v2Text.includes(x));
  rows.push({
    id: c.id, cue: c.cue, oldHit, v2Hit,
    oldChars: oldText.length, v2Chars: v2Text.length,
    v2MemoryChars: ctx.sections.relevant.length,
  });
}
const summary = {
  cases: rows.length,
  oldHits: rows.filter((r) => r.oldHit).length,
  v2Hits: rows.filter((r) => r.v2Hit).length,
  v2Claims: M.memoryV2Status(brain).active ?? 0,
  oldAvgChars: Math.round(rows.reduce((s, r) => s + r.oldChars, 0) / rows.length),
  v2AvgChars: Math.round(rows.reduce((s, r) => s + r.v2Chars, 0) / rows.length),
};
if (asJson) {
  console.log(JSON.stringify({ summary, rows }, null, 2));
} else {
  for (const r of rows) console.log(`${r.oldHit ? '旧✔' : '旧✘'} ${r.v2Hit ? 'v2✔' : 'v2✘'} ${r.id.padEnd(14)} ${r.cue}`);
  console.log(JSON.stringify(summary, null, 2));
}

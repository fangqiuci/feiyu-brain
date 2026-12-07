#!/usr/bin/env node
// 记忆召回评估：npx feiyu eval-memory --cases cases.json --data <dataDir>
// cases: [{ "cue": "...", "expect": ["关键词1","关键词2"] }]
import fs from 'node:fs';
import * as B from '../index.js';
function arg(n, d = '') { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; }
const data = arg('data', process.env.FEIYU_DATA_DIR || '');
const file = arg('cases', '');
const id = arg('id', 'default');
if (!data || !file) { console.error('要给 --data 和 --cases'); process.exit(2); }
const cases = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!Array.isArray(cases)) { console.error('cases 必须是数组'); process.exit(2); }
B.configure({ dataDir: data });
let hit = 0;
for (const c of cases) {
  const wake = B.wakeLine(id, { text: String(c.cue || '') }, { budget: 700 });
  const expected = Array.isArray(c.expect) ? c.expect : [c.expect].filter(Boolean);
  const ok = expected.some((e) => wake.includes(String(e)));
  if (ok) hit += 1;
  console.log(`${ok ? '✔' : '✘'} ${String(c.cue).slice(0, 40)}  expect=${expected.join('/')}`);
}
console.log(`\n召回 ${hit}/${cases.length}`);
process.exit(hit === cases.length ? 0 : 1);

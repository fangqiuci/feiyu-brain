// 检查 217 个导出的边界：每个都要归组，不能重复，不能多也不能少。
//   node scripts/check-api.mjs [--write]
import fs from 'node:fs';
import * as B from '../index.js';
import { GROUPS, GROUP_DESCRIPTIONS, api } from '../lib/api.mjs';

const all = Object.keys(B).sort();
const flat = [];
const seen = new Map();
const problems = [];

for (const [group, names] of Object.entries(GROUPS)) {
  if (!names.length) problems.push('空组：' + group);
  for (const name of names) {
    if (!(name in B)) problems.push('组里有、但 index 没导出：' + group + '.' + name);
    if (seen.has(name)) problems.push('重复分组：' + name + '（' + seen.get(name) + ' / ' + group + '）');
    seen.set(name, group);
    flat.push(name);
  }
}
for (const name of all) if (!seen.has(name)) problems.push('未分组：' + name);
for (const [group, obj] of Object.entries(api)) {
  for (const name of Object.keys(obj)) if (typeof obj[name] === 'undefined') problems.push('api.' + group + '.' + name + ' 是 undefined');
}

const counts = Object.fromEntries(Object.entries(GROUPS).map(([g, n]) => [g, n.length]));
console.log('导出总数 ' + all.length + ' · 已分组 ' + flat.length);
console.log(Object.entries(counts).map(([g, n]) => g + ' ' + n).join(' · '));

if (problems.length) {
  console.log('\n✘ 问题 ' + problems.length + '：');
  for (const p of problems) console.log('  · ' + p);
  process.exit(1);
}

if (process.argv.includes('--write')) {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const lines = ['# API 边界（' + pkg.version + '）', '', '> 由 `node scripts/check-api.mjs --write` 生成，不要手改。', '', `共 ${all.length} 个导出。`, ''];
  for (const [group, names] of Object.entries(GROUPS)) {
    lines.push('## ' + group + '（' + names.length + '）', '', GROUP_DESCRIPTIONS[group] ?? '', '', '```');
    lines.push(...names.map((n) => 'api.' + group + '.' + n));
    lines.push('```', '');
  }
  fs.writeFileSync('docs/API.md', lines.join('\n'));
  console.log('✔ docs/API.md');
}

console.log('\nAPI 边界检查通过 ✔');

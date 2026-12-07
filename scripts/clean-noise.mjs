#!/usr/bin/env node
// 清理历史年档里的 prompt 噪音；默认 dry-run。
//   node scripts/clean-noise.mjs --data <dataDir> [--id default] [--apply]
import fs from 'node:fs';
import path from 'node:path';
import * as B from '../index.js';

function arg(name, fallback = '') {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : fallback;
}
const data = arg('data', process.env.FEIYU_DATA_DIR || '');
const id = arg('id', 'default');
const apply = process.argv.includes('--apply');
if (!data || !fs.existsSync(data)) {
  console.error('要给 --data <鱼脑数据目录>');
  process.exit(2);
}
B.configure({ dataDir: data });
const years = path.join(data, 'brains', id, 'years');
if (!fs.existsSync(years)) {
  console.error(`没有年档：${years}`);
  process.exit(2);
}

let total = 0;
let noise = 0;
const examples = [];
for (const name of fs.readdirSync(years).filter((f) => /^\d{4}\.jsonl$/.test(f))) {
  const file = path.join(years, name);
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  const keep = [];
  let removed = 0;
  for (const line of lines) {
    total += 1;
    let e;
    try { e = JSON.parse(line); } catch { keep.push(line); continue; }
    const what = String(e?.what ?? e?.text ?? '');
    if (B.looksLikePromptNoise(what)) {
      noise += 1;
      removed += 1;
      if (examples.length < 8) examples.push(what.slice(0, 100));
      continue;
    }
    keep.push(line);
  }
  if (apply && removed > 0) {
    const backup = `${file}.noise-bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.copyFileSync(file, backup);
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, keep.join('\n') + (keep.length ? '\n' : ''), 'utf8');
    fs.renameSync(tmp, file);
    console.log(`  ${name}: 删除 ${removed}，备份 ${path.basename(backup)}`);
  } else if (removed > 0) {
    console.log(`  ${name}: 会删除 ${removed}`);
  }
}
console.log(`总计 ${total} 条，prompt 噪音 ${noise} 条`);
if (examples.length) {
  console.log('样例：');
  for (const e of examples) console.log('  - ' + e.replace(/\s+/g, ' '));
}
if (!apply) console.log('\n这是 dry-run。确认后加 --apply；执行后重启 DSH 让缓存重载。');

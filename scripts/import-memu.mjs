#!/usr/bin/env node
// 用法：
//   node scripts/import-memu.mjs --db ~/.memu/memu.sqlite3 --id default --data <brain数据目录>
//   node scripts/import-memu.mjs --json memu-export.json --id default --data <brain数据目录>
//   node scripts/import-memu.mjs ... --apply
//
// 默认 dry-run，不加 --apply 不写入。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as B from '../index.js';
import { collectFromJson, collectFromSqlite, importMemu } from '../lib/memu-import.mjs';

function arg(name, fallback = '') {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : fallback;
}
function has(name) { return process.argv.includes(`--${name}`); }

function defaultMemuDb() {
  const p = path.join(os.homedir(), '.memu', 'memu.sqlite3');
  return fs.existsSync(p) ? p : '';
}

function memuDbFromConfig() {
  try {
    const envFile = path.join(os.homedir(), '.memu', 'config.env');
    if (!fs.existsSync(envFile)) return '';
    const raw = fs.readFileSync(envFile, 'utf8');
    const m = raw.match(/^MEMU_DB\s*=\s*(.+)$/m);
    if (!m) return '';
    let v = m[1].trim().replace(/^["']|["']$/g, '');
    if (v.startsWith('sqlite:///')) v = v.slice('sqlite:///'.length);
    return fs.existsSync(v) ? v : '';
  } catch { return ''; }
}

const id = arg('id', 'default');
// 不强制用户猜 dataDir：优先 --data / 环境变量 / 当前 brain.dataDir()
let data = arg('data', process.env.FEIYU_DATA_DIR || '');
if (!data) { try { data = B.dataDir(); } catch { data = ''; } }
const db = arg('db', '') || defaultMemuDb() || memuDbFromConfig();
const json = arg('json', '');
const fallbackWho = arg('who', '');
const apply = has('apply');

if (!db && !json) {
  console.error('要给 --db <memu.sqlite3> 或 --json <export.json>');
  process.exit(2);
}
if (!data) {
  console.error('要给 --data <鱼脑数据目录>（brains/<id> 的上一级），别猜默认目录');
  process.exit(2);
}
if (!fs.existsSync(data)) {
  console.error(`数据目录不存在：${data}`);
  process.exit(2);
}

B.configure({ dataDir: data });
try { B.ensureBrain(id); } catch (e) {
  console.error(`鱼 ${id} 加载失败：${e.message}`);
  process.exit(1);
}

const source = db ? { kind: 'sqlite', path: db } : { kind: 'json', path: json };
const episodes = db
  ? await collectFromSqlite(db, { source: 'memu-sqlite', fallbackWho })
  : collectFromJson(JSON.parse(fs.readFileSync(json, 'utf8')), { source: 'memu-json', fallbackWho });

console.log(`来源：${source.kind} ${source.path}`);
console.log(`目标：${id} @ ${data}`);

const result = importMemu(B, id, episodes, { dryRun: !apply, source: source.kind });
console.log(JSON.stringify(result, null, 2));
if (!apply) {
  console.log('\n这是 dry-run。确认后加 --apply 写入。');
  process.exit(0);
}
console.log(`\n写入完成：${result.imported ?? 0} 条，跳过 ${result.skipped ?? 0} 条。`);

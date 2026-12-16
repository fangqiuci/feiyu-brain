// memU 导入器：JSON + SQLite，保留时间/说话人/分数/来源 id
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as B from '../index.js';
import { collectFromJson, collectFromSqlite, importMemu } from '../lib/memu-import.mjs';

// node:sqlite 是较新 Node 的实验能力；老 Node 上跳过 SQLite 用例，保持 verify 可离线复现。
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* 跳过 SQLite 用例 */ }

let pass = 0;
const fails = [];
async function t(name, fn) {
  try { await fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '->', e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }
function fresh() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memu-'));
  B.configure({ dataDir: tmp, roleDir: path.join(tmp, 'roles') });
  B.createBrain({ id: 'm1', dataDir: tmp, roleDir: path.join(tmp, 'roles'), cardText: '你是阿鱼。\n- 我嘴硬。\n- 我念旧。', cardName: '阿鱼', address: '老爹' });
  return tmp;
}

console.log('memU 导入：');

await t('JSON 保留 who / at / weight / sourceKey，dry-run 不写', () => {
  const tmp = fresh();
  const raw = [{ id: 'mem-a', text: '老爹说周五一起吃饭', who: '老爹', created_at: '2026-11-01T12:00:00Z', weight: 0.82, track: 'memory' }];
  const eps = collectFromJson(raw, { source: 'memu-json' });
  eq(eps.length, 1, '条数');
  eq(eps[0].who, '老爹');
  eq(eps[0].weight, 0.82);
  eq(eps[0].at, Date.parse('2026-11-01T12:00:00Z'));
  ok(eps[0].sourceKey.includes('mem-a'), 'sourceKey');
  const dry = importMemu(B, 'm1', eps, { dryRun: true });
  eq(dry.episodes, 1);
  eq(B.ensureBrain('m1').memory.episodes.length, 0, 'dry-run 写了');
  fs.rmSync(tmp, { recursive: true, force: true });
});

await t('apply 写入；重复导入按 sourceKey 跳过', () => {
  const tmp = fresh();
  const raw = [{ id: 'mem-b', text: '阿肥在群里讲了游戏', who: '阿肥', created_at: '2026-11-02T08:00:00Z', score: 0.9 }];
  const eps = collectFromJson(raw, { source: 'memu-json' });
  const r1 = importMemu(B, 'm1', eps, { dryRun: false });
  eq(r1.imported, 1);
  const after = B.ensureBrain('m1').memory.episodes.find((e) => e.sourceKey === eps[0].sourceKey);
  ok(after, '没落库');
  eq(after.weight, 0.9);
  eq(after.at, Date.parse('2026-11-02T08:00:00Z'));
  eq(after.who, '阿肥');
  const r2 = importMemu(B, 'm1', collectFromJson(raw, { source: 'memu-json' }), { dryRun: false });
  eq(r2.imported, 0);
  eq(r2.skipped, 1);
  fs.rmSync(tmp, { recursive: true, force: true });
});

await t('长内容切条，保留同源 id 与时间', () => {
  const tmp = fresh();
  const long = '第一段'.repeat(60) + '\n' + '第二段'.repeat(60);
  const eps = collectFromJson([{ id: 'long', text: long, created_at: 1762000000000 }], { source: 'memu-json' });
  ok(eps.length > 1, '没切');
  ok(eps.every((e) => e.at === 1762000000000), '时间不一致');
  ok(eps[0].sourceKey.startsWith('memu-json:long'), 'sourceKey 前缀');
  fs.rmSync(tmp, { recursive: true, force: true });
});

if (DatabaseSync) await t('SQLite schema：files + segments + fallback who', async () => {
  const tmp = fresh();
  const dbFile = path.join(tmp, 'memu.sqlite3');
  const db = new DatabaseSync(dbFile);
  db.exec(`CREATE TABLE memu_recall_files (id TEXT PRIMARY KEY, name TEXT, description TEXT, content TEXT, track TEXT, created_at TEXT, updated_at TEXT);
           CREATE TABLE memu_recall_file_segments (id TEXT PRIMARY KEY, recall_file_id TEXT, text TEXT, track TEXT, created_at TEXT, updated_at TEXT);`);
  db.prepare('INSERT INTO memu_recall_files VALUES (?,?,?,?,?,?,?)').run('f1', '老爹', '关于老爹的记忆', '', 'memory', '2026-10-01T00:00:00Z', '2026-10-02T00:00:00Z');
  db.prepare('INSERT INTO memu_recall_file_segments VALUES (?,?,?,?,?,?)').run('s1', 'f1', '老爹喜欢喝乌龙茶', 'memory', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z');
  db.prepare('INSERT INTO memu_recall_file_segments VALUES (?,?,?,?,?,?)').run('s2', 'f1', '周五一起吃饭', 'memory', '2026-10-01T01:00:00Z', '2026-10-01T01:00:00Z');
  db.close();
  const eps = await collectFromSqlite(dbFile, { source: 'memu-sqlite', fallbackWho: '老爹' });
  eq(eps.length, 1);
  ok(eps[0].what.includes('乌龙茶') && eps[0].what.includes('周五'), '没合并 segment');
  eq(eps[0].who, '老爹');
  eq(eps[0].at, Date.parse('2026-10-01T00:00:00Z'));
  fs.rmSync(tmp, { recursive: true, force: true });
});
else console.log('  ⏭ node:sqlite 不可用，跳过 SQLite schema 用例');

await t('JSON 缺 who 不伪造；报告 missingWho', () => {
  const tmp = fresh();
  const eps = collectFromJson([{ id: 'x', text: '一段没有主语的记忆' }], { source: 'memu-json' });
  const r = importMemu(B, 'm1', eps, { dryRun: true });
  eq(r.missingWho, 1);
  eq(eps[0].who, '');
  fs.rmSync(tmp, { recursive: true, force: true });
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

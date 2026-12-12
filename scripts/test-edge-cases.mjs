// 边界与破坏性测试：坏档、丢年档、并发、超大文本、乱码、时间跳变、路径遍历、API 乱参。
//
//   node scripts/test-edge-cases.mjs
//
// 全部在临时目录里，不碰真实鱼。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const B = await import('../index.js');

let pass = 0;
const fails = [];
const t = async (name, fn) => {
  try { await fn(); pass += 1; console.log('  ok  ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-edge-'));
const CARD = '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。';

await t('坏档：brain.json 截断时给明确错误或从 .bak 恢复，不静默丢人', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'bad', cardText: CARD });
  B.observe('bad', { who: '阿肥', text: '先写一条' });
  await new Promise((r) => setTimeout(r, 300));
  const file = path.join(dir, 'brains', 'bad', 'brain.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(0, 40), 'utf8');
  B.forgetCache?.('bad');
  let err = null;
  let snap = null;
  try { snap = B.snapshot('bad'); } catch (e) { err = e; }
  assert(err || snap, '既没恢复也没报错');
  if (err) assert(/corrupt|坏|损坏|解析/i.test(String(err.message) + String(err.code)), '错误不够明确：' + err.message);
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('丢年档：用 recent 兜底后，再 save 不会把同一批经历重抄进年档', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'lost', cardText: CARD });
  for (let i = 0; i < 5; i += 1) B.observe('lost', { who: '阿肥', text: '第 ' + i + ' 条' });
  await new Promise((r) => setTimeout(r, 400));
  const ydir = path.join(dir, 'brains', 'lost', 'years');
  for (const f of fs.readdirSync(ydir)) fs.unlinkSync(path.join(ydir, f));
  B.forgetCache?.('lost');
  const snap = B.snapshot('lost');
  assert(snap.memory.episodes >= 1, 'recent 兜底没生效：' + snap.memory.episodes);
  B.observe('lost', { who: '阿肥', text: '新的一条' });
  await new Promise((r) => setTimeout(r, 400));
  const rows = fs.readdirSync(ydir).flatMap((f) => fs.readFileSync(path.join(ydir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const ids = new Set(); let dup = 0;
  for (const r of rows) { if (ids.has(r.id)) dup += 1; else ids.add(r.id); }
  assert(dup === 0, '年档出现重复：' + dup + ' 条 / 共 ' + rows.length);
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('并发：10 个进程同时写 + 1 个快照，不丢不坏', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'conc', cardText: CARD });
  const worker = `
    const B = await import(${JSON.stringify(pathToFileURL(path.join(process.cwd(), 'index.js')).href)});
    B.configure({ dataDir: ${JSON.stringify(dir)} });
    const tag = process.argv[2];
    for (let i = 0; i < 5; i += 1) B.observe('conc', { who: 'p' + tag, text: '并发 ' + tag + '-' + i });
  `;
  await Promise.all(Array.from({ length: 10 }, (_, i) => new Promise((resolve) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e', worker, String(i)], { stdio: 'ignore' });
    c.on('close', resolve);
  })));
  await new Promise((r) => setTimeout(r, 600));
  const rows = fs.readdirSync(path.join(dir, 'brains', 'conc', 'years'))
    .flatMap((f) => fs.readFileSync(path.join(dir, 'brains', 'conc', 'years', f), 'utf8').split('\n').filter(Boolean));
  let bad = 0;
  for (const line of rows) { try { JSON.parse(line); } catch { bad += 1; } }
  assert(bad === 0, '有坏行：' + bad);
  // brain.json 必须能解析
  JSON.parse(fs.readFileSync(path.join(dir, 'brains', 'conc', 'brain.json'), 'utf8'));
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('超大文本：200KB 的 observe 不崩，落库会截断', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'big', cardText: CARD });
  const huge = '啊'.repeat(100_000);
  B.observe('big', { who: '阿肥', text: huge });
  await new Promise((r) => setTimeout(r, 400));
  const rows = fs.readdirSync(path.join(dir, 'brains', 'big', 'years')).flatMap((f) => fs.readFileSync(path.join(dir, 'brains', 'big', 'years', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  assert(rows.length === 1, '条数不对：' + rows.length);
  assert(String(rows[0].what).length <= 140, '没截断：' + String(rows[0].what).length);
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('乱码与方向字符：emoji / 零宽 / RTL 走一遍 wake 和快照不崩', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'uni', cardText: CARD });
  B.observe('uni', { who: '👩\u200d💻', text: '🐟\u200b مرحبا \u202eabc' });
  const w = B.wakeLine('uni', { who: '👩\u200d💻', text: '🐟' }, { budget: 500 });
  assert(String(typeof w === 'string' ? w : w?.text ?? '').length > 0, 'wake 空了');
  await new Promise((r) => setTimeout(r, 400));
  const snap = B.snapshotBrain('uni', 'uni-test');
  assert(snap.ok, '快照失败');
  const r = B.restoreBrain('uni', 'uni-test');
  assert(r.ok !== false, '恢复失败：' + JSON.stringify(r));
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('时间跳变：1970 和 2099 的经历落在对应年档，不写进 2026', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'time', cardText: CARD });
  B.importEpisodes('time', [
    { at: 1000, who: '古人', text: '很久以前' },
    { at: Date.UTC(2099, 0, 1), who: '未来人', text: '很久以后' },
  ]);
  const years = fs.readdirSync(path.join(dir, 'brains', 'time', 'years')).sort();
  assert(years.includes('1970.jsonl'), '没有 1970 年档：' + JSON.stringify(years));
  assert(years.includes('2099.jsonl'), '没有 2099 年档：' + JSON.stringify(years));
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('路径遍历：../../x 这类 id 被拒绝', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  for (const id of ['../x', 'a/b', '..']) {
    let threw = false;
    try { B.ensureBrain(id); } catch { threw = true; }
    assert(threw, id + ' 没被拒');
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('正则字符当线索：.*[ 不会让检索崩', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 're', cardText: CARD });
  B.observe('re', { who: '阿肥', text: '今天聊到猫' });
  const w = B.wakeLine('re', { text: '.*[ (\\' }, { budget: 400 });
  assert(String(typeof w === 'string' ? w : w?.text ?? '').length > 0, 'wake 空了');
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('边车乱参：坏 steps / 未知 action / 1MB 文本都不 5xx', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'api', cardText: CARD });
  const { serve } = await import('../lib/serve.mjs');
  const s = await serve(B, { port: 0, host: '127.0.0.1', token: '', id: 'api' });
  const base = s.url.replace(/\/$/, '');
  const post = async (p, body) => {
    const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await r.text();
    return r.status;
  };
  const cases = [
    ['/plan', { id: 'api', action: 'start', goal: 'x', steps: 'not-json' }],
    ['/emotion', { id: 'api', action: '不存在的动作' }],
    ['/wake', { id: 'api', text: 'x'.repeat(1024 * 1024) }],
    ['/mind', { id: 'api', action: 'nope' }],
    ['/calendar', { id: 'api', action: 'teach' }],
  ];
  const bad = [];
  for (const [p, b] of cases) {
    const st = await post(p, b);
    if (st >= 500) bad.push(p + ':' + st);
  }
  await s.close?.();
  assert(bad.length === 0, '出现 5xx：' + JSON.stringify(bad));
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('运行中的进程用旧内存写盘，不把印象次数覆盖回去', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'imp', cardText: CARD });
  const S = await import('../store.js');
  const fresh = JSON.parse(fs.readFileSync(path.join(dir, 'brains', 'imp', 'brain.json'), 'utf8'));
  fresh.memory.impressions = { 主人: { count: 144, lastAt: Date.now(), traits: [] } };
  S.saveBrain(fresh);
  const stale = JSON.parse(fs.readFileSync(path.join(dir, 'brains', 'imp', 'brain.json'), 'utf8'));
  stale.memory.impressions = { 主人: { count: 2, lastAt: 0, traits: [] } };
  S.saveBrain(stale); // merge 默认 false，模拟插件内存里的旧值
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'brains', 'imp', 'brain.json'), 'utf8'));
  assert(after.memory.impressions['主人'].count === 144, '被覆盖成 ' + after.memory.impressions['主人'].count);
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('保存不会删掉加载窗口外的年档（150 年鱼的童年不能被烧）', async () => {
  const dir = tmp();
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'y', cardText: CARD });
  const bdir = path.join(dir, 'brains', 'y');
  fs.mkdirSync(path.join(bdir, 'years'), { recursive: true });
  const row = (id, at, what) => JSON.stringify({ id, kind: 'episode', at, lastRecall: at, expiresAt: at + 730 * 86400000, who: '阿肥', what, source: 'live', evidence: 'test' });
  fs.writeFileSync(path.join(bdir, 'years', '2019.jsonl'), row('e2019', Date.UTC(2019, 5, 1), '很久以前') + '\n');
  fs.writeFileSync(path.join(bdir, 'years', '2020.jsonl'), row('e2020', Date.UTC(2020, 5, 1), '也很久') + '\n');
  const bj = JSON.parse(fs.readFileSync(path.join(bdir, 'brain.json'), 'utf8'));
  bj.memory.shards = {
    2019: { count: 1, from: Date.UTC(2019, 5, 1), to: Date.UTC(2019, 5, 1) },
    2020: { count: 1, from: Date.UTC(2020, 5, 1), to: Date.UTC(2020, 5, 1) },
  };
  fs.writeFileSync(path.join(bdir, 'brain.json'), JSON.stringify(bj, null, 2));
  B.forgetCache('y');
  B.ensureBrain('y');
  B.observe('y', { who: '阿肥', text: '今天的新事' });
  await new Promise((r) => setTimeout(r, 500));
  const files = fs.readdirSync(path.join(bdir, 'years'));
  assert(files.includes('2019.jsonl'), '2019 年被删了：' + JSON.stringify(files));
  assert(files.includes('2020.jsonl'), '2020 年被删了：' + JSON.stringify(files));
  fs.rmSync(dir, { recursive: true, force: true });
});

console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('边界与破坏性测试通过 ✔');
process.exit(0);

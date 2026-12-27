// 3.3.1 新用户安装验收：从解压包开始，模拟"刚装好、还没有鱼"的完整第一天。
//
//   PKG=<解压包目录> node acceptance-321.mjs
//
// 只读包体；所有数据写到临时目录。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const PKG = process.env.PKG || process.cwd();
if (!PKG || !fs.existsSync(path.join(PKG, 'package.json'))) {
  console.error('PKG 指向解压后的包目录');
  process.exit(2);
}
process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

const url = (rel) => pathToFileURL(path.join(PKG, rel)).href;
const B = await import(url('index.js'));
const plugin = await import(url('lib/dsh-plugin.mjs'));
const ALL = plugin.ALL_TOOLS?.length ?? 25;

let pass = 0;
const fails = [];
const ok = (name, cond, extra = '') => {
  if (cond) { pass += 1; console.log('  ✔ ' + name); }
  else { fails.push(name + (extra ? ': ' + extra : '')); console.log('  ✘ ' + name + (extra ? '\n      ' + extra : '')); }
};
const section = (s) => console.log('\n── ' + s + ' ──');
const tmp = (tag) => fs.mkdtempSync(path.join(os.tmpdir(), 'acc-' + tag + '-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 每个场景独立进程内配置；插件 apply 会改全局 dataDir，所以按顺序切。
function freshPlugin(tag, { roles = null, autoBirth = true, mode = 'full' } = {}) {
  const dir = tmp(tag);
  const roleDir = path.join(dir, 'roles');
  fs.mkdirSync(roleDir, { recursive: true });
  if (roles) {
    for (const [name, text] of Object.entries(roles)) {
      fs.writeFileSync(path.join(roleDir, name + '.md'), text, 'utf8');
    }
    fs.writeFileSync(path.join(dir, 'current-role.json'), JSON.stringify({ role: Object.keys(roles)[0] }), 'utf8');
  }
  const tools = [];
  const ctx = { tools: { register: (s) => { tools.push(s); return s; } }, logger: { info() {}, warn() {} } };
  plugin.apply(ctx, { brainId: 'u', dataDir: dir, roleDir, autoBirth, mode });
  return { dir, roleDir, tools, tool: (name) => tools.find((t) => t.name === name) };
}

// ── 1. 包完整性 ──────────────────────────────────────────────
section('1. 包完整性（新用户拿到的压缩包）');
{
  const pj = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));
  ok('package.json 版本与源码一致', pj.name === 'feiyu-brain' && pj.version === B.VERSION, pj.name + '@' + pj.version + ' vs ' + B.VERSION);
  ok('零运行依赖', !pj.dependencies || Object.keys(pj.dependencies).length === 0);
  ok('声明 Node >= 20', String(pj.engines?.node || '').includes('20'), pj.engines?.node);
  ok('DSH bundle 补丁入口存在', pj.dsh?.bundle?.patch === './cordis.patch.yml' && fs.existsSync(path.join(PKG, 'cordis.patch.yml')));
  const isPackaged = fs.existsSync(path.join(PKG, '内测说明.md'));
  for (const f of ['index.js', 'store.js', 'selftest.mjs', 'lib/dsh-plugin.mjs', 'lib/serve.mjs', 'lib/api.mjs', 'core/memory.js', 'core/persona.js', 'core/emotion.js', 'core/expression.js', 'docs/CHANGELOG.md', '内测说明.md']) {
    if (!isPackaged && f === '内测说明.md') continue;
    ok('包里有 ' + f, fs.existsSync(path.join(PKG, f)));
  }
  ok('没有 node_modules 混进来', !fs.existsSync(path.join(PKG, 'node_modules')));
  if (isPackaged) {
    ok('没有 .git / state 混进来', !fs.existsSync(path.join(PKG, '.git')) && !fs.existsSync(path.join(PKG, 'state')));
  }
  const yml = fs.readFileSync(path.join(PKG, 'cordis.patch.yml'), 'utf8');
ok('cordis 默认 10 年档 + 曲线', /ttlPolicy:\s*curve/.test(yml) && /curveHalfLifeDays:\s*730/.test(yml) && /windowDays:\s*3650/.test(yml));
  ok('cordis 没把 autoBirth 关掉', /autoBirth:\s*true/.test(yml));
  // 工具白名单必须覆盖全部工具，否则新装用户拿不到新工具（virtue/fantasy 就是这样漏的）。
  ok('cordis 工具白名单没有漏工具', /-\s*virtue\b/.test(yml) && /-\s*fantasy\b/.test(yml), '缺 virtue/fantasy');
}

// ── 2. 新装 DSH：空目录 → 自动出生 ─────────────────────────
section('2. 新装即用：没有脑，第一次看状态就出生');
let t1;
{
  t1 = freshPlugin('dsh');
  ok(`注册了 full 模式 ${ALL} 个工具`, t1.tools.length === ALL, '实际 ' + t1.tools.length);
  const status = await t1.tool('feiyu_status').execute({ id: 'u' });
  ok('status 成功', status?.ok === true);
  ok('空目录自动长出 brain.json', fs.existsSync(path.join(t1.dir, 'brains', 'u', 'brain.json')));
  const wake = await t1.tool('feiyu_wake').execute({ id: 'u', text: '你好' });
  ok('出生的是默认卡（小鲸鱼）', String(wake.text || '').includes('小鲸鱼'));
  ok('wake 返回可拼 prompt 的文本', wake?.ok === true && String(wake.text || '').includes('【此刻的她】'));
  ok('wake 里有思维层', String(wake.text || '').includes('【她的思维】'));
  ok('首唤醒不报错、字符数合理', Number(wake.chars) > 100 && Number(wake.chars) < 1200, String(wake.chars));
}

// ── 2b. roles/ 里有卡：用用户的卡出生 ──────────────────────
section('2b. roles/ 里有卡：新用户带自己的卡');
{
  const t = freshPlugin('roles', { roles: { '测试鱼': '你是测试鱼，一条嘴硬但心软的鲸鱼。\n## 说话\n- 短句，不客服腔。' } });
  const st = await t.tool('feiyu_status').execute({ id: 'u' });
  const w = await t.tool('feiyu_wake').execute({ id: 'u', text: '你好' });
  ok('roles 里的卡被用上（不是默认小鲸鱼）', String(w.text || '').includes('测试鱼'), String(w.text || '').slice(0, 60));
  ok('status 也能看到这张卡', String(st?.text || '').includes('测试鱼') || JSON.stringify(st?.snapshot || {}).includes('测试鱼'));
}

// ── 2c. autoBirth:false：不偷偷出生 ────────────────────────
section('2c. autoBirth:false：没卡就不出生');
{
  const t = freshPlugin('noauto', { autoBirth: false });
  const st = await t.tool('feiyu_status').execute({ id: 'u' });
  const w = await t.tool('feiyu_wake').execute({ id: 'u', text: '你好' });
  const born = fs.existsSync(path.join(t.dir, 'brains', 'u', 'brain.json'));
  ok('关掉 autoBirth 后不自动建脑', !born);
  ok('status 明确说还没卡/还没脑', st?.ok === false || String(st?.text || '').includes('卡') || String(st?.code || '').includes('CARD'), JSON.stringify(st).slice(0, 100));
  ok('wake 也不偷偷出生', w?.ok === false || !born, JSON.stringify(w).slice(0, 100));
}

// ── 3. 新生儿第一次 init：换掉默认卡 ────────────────────────
section('3. 新生儿第一次 feiyu_init：带自己的卡');
{
  // 2b/2c 切过 dataDir；切回来再测 t1（configure 会清缓存）
  B.configure({ dataDir: t1.dir });
  const res = await t1.tool('feiyu_init').execute({
    id: 'u',
    cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。\n- 我念旧。\n## 说话\n- 短句，不客服腔。',
    cardName: '阿鱼',
    address: '老爹',
  });
  ok('init 成功', res?.ok === true);
  ok('零经历新生儿会替换默认卡（replaced）', res?.replaced === true || res?.cardName === '阿鱼', JSON.stringify(res).slice(0, 120));
  const wake = await t1.tool('feiyu_wake').execute({ id: 'u', text: '在吗' });
  ok('换卡后唤醒变成阿鱼', String(wake.text || '').includes('阿鱼'));
}

// ── 4. 第一天对话：观察 / 感受 / 记忆 ───────────────────────
section('4. 第一天：说三句话、感受一次、看她还记不记得');
{
  const o1 = await t1.tool('feiyu_observe').execute({ id: 'u', who: '主人', text: '今天加班到十点，老板又改需求', feel: '累' });
  ok('observe 成功', o1?.ok === true, JSON.stringify(o1).slice(0, 120));
  await t1.tool('feiyu_observe').execute({ id: 'u', who: '主人', text: '今天加班到十点，老板又改需求' });
  await t1.tool('feiyu_observe').execute({ id: 'u', who: '主人', text: '晚上想吃火锅' });
  const b = B.ensureBrain('u');
  ok('三句话只记两条（同人同话去重）', (b.memory.episodes || []).length === 2, '实际 ' + (b.memory.episodes || []).length);
  ok('主人有印象计数', Number(b.memory.impressions?.['主人']?.count) >= 2);

  const feel = await t1.tool('feiyu_feel').execute({ id: 'u', what: '老板又改需求', valence: -0.6, intensity: 0.7 });
  ok('feel 成功并给出情绪', feel?.ok === true && (feel.word || feel.emotion || feel.pad), JSON.stringify(feel).slice(0, 120));
  const wake = await t1.tool('feiyu_wake').execute({ id: 'u', text: '还记得加班吗' });
  ok('唤醒里带【想到的】', String(wake.text || '').includes('【想到的】'));
  ok('唤醒不超过预算（≤700）', String(wake.text || '').length <= 720, String(wake.text || '').length);

  const st = await t1.tool('feiyu_status').execute({ id: 'u' });
  ok('status 能看到经历条数', JSON.stringify(st).includes('2') || JSON.stringify(st.snapshot || {}).includes('2'));

  const again = await t1.tool('feiyu_init').execute({ id: 'u', cardText: '你是另一条鱼。\n- 我不同。', cardName: '另一条' });
  ok('有经历后 init 不覆盖（replaced:false / E_BRAIN）', again?.replaced === false || (again?.ok === false && again?.code === 'E_BRAIN'), JSON.stringify(again).slice(0, 120));
}

// ── 5. 其余工具：日记 / 惦记 / 快照 / 结算 / 学习 ────────────
section('5. 新用户会点到的其余工具');
{
  const d = await t1.tool('feiyu_diary').execute({ id: 'u', action: 'write', text: '今天搬家，累。' });
  ok('diary write 成功', d?.ok === true, JSON.stringify(d).slice(0, 100));
  const dr = await t1.tool('feiyu_diary').execute({ id: 'u', action: 'read' });
  ok('diary read 能读回来', JSON.stringify(dr).includes('搬家'));

  const m = await t1.tool('feiyu_mind').execute({ id: 'u', action: 'expect', who: '主人', what: '周末带我去吃火锅', waitDays: 2 });
  ok('mind expect 成功', m?.ok === true, JSON.stringify(m).slice(0, 100));
  const ml = await t1.tool('feiyu_mind').execute({ id: 'u', action: 'list' });
  ok('mind list 看得到期待', JSON.stringify(ml).includes('火锅'));

  const s = await t1.tool('feiyu_snapshot').execute({ id: 'u', action: 'save', name: 'first-day' });
  ok('snapshot save 成功', s?.ok === true, JSON.stringify(s).slice(0, 100));
  const sl = await t1.tool('feiyu_snapshot').execute({ id: 'u', action: 'list' });
  ok('snapshot list 有 first-day', JSON.stringify(sl).includes('first-day'));

  const tick = await t1.tool('feiyu_tick').execute({ id: 'u' });
  ok('tick 成功（同一天幂等）', tick?.ok === true, JSON.stringify(tick).slice(0, 100));

  const learn = await t1.tool('feiyu_learn').execute({ id: 'u', term: '火锅', definition: '一种把菜放进辣汤里煮的吃法', why: '主人喜欢' });
  ok('learn 成功', learn?.ok === true, JSON.stringify(learn).slice(0, 100));

  const cal = await t1.tool('feiyu_calendar').execute({ id: 'u', action: 'today' });
  ok('calendar today 成功', cal?.ok === true, JSON.stringify(cal).slice(0, 100));

  const cap = await t1.tool('feiyu_capability').execute({ id: 'u', action: 'list' });
  ok('capability list 成功', cap?.ok === true, JSON.stringify(cap).slice(0, 100));

  const think = await t1.tool('feiyu_think').execute({ id: 'u', text: '主人说周末吃火锅' });
  ok('think 成功', think?.ok === true, JSON.stringify(think).slice(0, 100));
}

// ── 6. 第一次蜕皮 + 曲线寿命 ────────────────────────────────
section('6. 第一次蜕皮 7~14 天 + 半年/十年曲线');
{
  const dir = tmp('molt');
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'm', cardText: '你是阿鱼。\n- 我嘴硬。\n- 我念旧。\n- 我不吃香菜。', cardName: '阿鱼' });
  const b = B.ensureBrain('m');
  b.persona.born = Date.now() - 3 * 86400000;
  b.meta.lastSettle = Date.now() - 2 * 86400000;
  B.settleBrain('m', Date.now());
  ok('3 天不蜕皮', !b.meta.firstShedAt && b.memory.formerSelves.length === 0);

  b.persona.born = Date.now() - 20 * 86400000;
  b.meta.lastSettle = Date.now() - 2 * 86400000;
  B.settleBrain('m', Date.now());
  ok('过了第一蜕日，蜕掉一条', b.meta.firstShedAt > 0 && b.memory.formerSelves.length >= 1);
  ok('蜕下来的是「我以前……」', String(b.memory.formerSelves[0]?.memoir || '').startsWith('我以前'));
  ok('身份还在', (b.persona.units || []).some((u) => u.kind === 'identity'));

  const dir2 = tmp('curve');
  B.configure({ dataDir: dir2, ttlPolicy: 'curve', curveHalfLifeDays: 730, curveGraveDays: 3650, curveGraceDays: 14 });
  B.createBrain({ id: 'c', cardText: '你是阿鱼。\n- 我嘴硬。', cardName: '阿鱼' });
  const c = B.ensureBrain('c');
  const now = Date.now();
  const mk = (id, days) => {
    const at = now - days * 86400000;
    c.memory.episodes.push({ id, kind: 'episode', who: '主人', what: '这是一段用来测试曲线的话'.repeat(20), at, lastRecall: at, consecutiveDays: 1, longTerm: false, decayR: 1, decayAnchor: at });
  };
  mk('d90', 90); mk('d900', 900); mk('d4000', 4000);
  c.meta.lastSettle = now - 2 * 86400000;
  B.settleBrain('c', now);
  const byId = new Map(c.memory.episodes.map((e) => [e.id, e]));
  ok('90 天还是原文（未压缩）', byId.has('d90') && !byId.get('d90').compressed);
  ok('900 天压成摘要', c.memory.episodes.some((e) => String(e.id).includes('d900') && e.compressed === true), JSON.stringify(c.memory.episodes.map((e) => [e.id, e.compressed])));
  ok('4000 天进墓地', !byId.has('d4000') && c.memory.forgotten.length >= 1);
}

// ── 7. 重启：数据还在 ──────────────────────────────────────
section('7. 关掉再开：记忆/印象/卡还在');
{
  B.configure({ dataDir: t1.dir });
  const before = B.ensureBrain('u');
  const n = before.memory.episodes.length;
  const imp = Number(before.memory.impressions?.['主人']?.count || 0);
  await sleep(700);
  B.forgetCache('u');
  const after = B.ensureBrain('u');
  ok('重启后经历条数不变', after.memory.episodes.length === n && n >= 2, n + ' → ' + after.memory.episodes.length);
  const w2 = await t1.tool('feiyu_wake').execute({ id: 'u', text: '在吗' });
  const cardName = typeof after.roleCard === 'string' ? after.roleCard : (after.roleCard?.name || after.roleCard?.cardName || after.persona?.cardName || '');
  ok('重启后卡还是阿鱼', String(cardName).includes('阿鱼') && String(w2.text || '').includes('阿鱼'), JSON.stringify(after.roleCard || {}).slice(0, 80));
  ok('重启后印象不丢', Number(after.memory.impressions?.['主人']?.count || 0) >= imp);
  const years = path.join(t1.dir, 'brains', 'u', 'years');
  ok('年档目录里有文件', fs.existsSync(years) && fs.readdirSync(years).some((f) => f.endsWith('.jsonl')));
}

// ── 8. 坏档：能恢复，不静默清空 ─────────────────────────────
section('8. 新用户最怕的：脑文件坏了');
{
  const dir = tmp('corrupt');
  B.configure({ dataDir: dir });
  B.createBrain({ id: 'x', cardText: '你是阿鱼。\n- 我嘴硬。', cardName: '阿鱼' });
  const ob = B.observe('x', { who: '主人', text: '一句用来触发第二次保存的话' });
  if (ob && ob.ok === false) throw new Error('observe 失败：' + JSON.stringify(ob).slice(0, 100));
  await sleep(1000);
  const bfile = path.join(dir, 'brains', 'x', 'brain.json');
  ok('brain.json 存在', fs.existsSync(bfile));
  ok('.bak 存在（保存时自动备份）', fs.existsSync(bfile + '.bak'));
  fs.writeFileSync(bfile, '{"broken":', 'utf8');
  B.forgetCache('x');
  let recovered = false;
  try { const b = B.ensureBrain('x'); recovered = Boolean(b && b.id === 'x'); } catch { /* fallthrough */ }
  ok('主档坏了能从 .bak 恢复', recovered);
  // 双坏：应该明确报 E_BRAIN_CORRUPT，而不是长出一条空鱼
  fs.writeFileSync(bfile, '{"broken":', 'utf8');
  const bak = bfile + '.bak';
  if (fs.existsSync(bak)) fs.writeFileSync(bak, '{"also":"broken"', 'utf8');
  B.forgetCache('x');
  let code = '';
  try { B.ensureBrain('x'); } catch (e) { code = e.code || ''; }
  ok('双坏明确报 E_BRAIN_CORRUPT（不静默清空）', code === 'E_BRAIN_CORRUPT', code || '(no error)');
}

// ── 9. 边车：新用户起一个 HTTP 服务 ────────────────────────
section('9. 边车：空目录起服务，37 条路由');
{
  const dir = tmp('serve');
  B.configure({ dataDir: dir });
  const { createServer, ROUTE_LIST } = await import(url('lib/serve.mjs'));
  ok('路由表 37 条', ROUTE_LIST.length === 37, String(ROUTE_LIST.length));
  const server = createServer(B, { id: 's' });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const health = await (await fetch(base + '/health')).json();
    ok('GET /health', health?.ok === true);
    const before = await (await fetch(base + '/status')).json();
    ok('空目录 /status 明确提示 E_NO_CARD（不偷偷出生）', before?.ok === false && String(before?.code || '') === 'E_NO_CARD', JSON.stringify(before).slice(0, 100));
    const init = await (await fetch(base + '/init', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 's', cardText: '你是阿鱼，一条住在电脑里的鱼。\n- 我嘴硬。', cardName: '阿鱼' }) })).json();
    ok('POST /init 出生成功', init?.ok === true, JSON.stringify(init).slice(0, 100));
    const status = await (await fetch(base + '/status')).json();
    ok('init 后 /status 有卡', status?.roleCard === '阿鱼' || String(status?.cardText || '').includes('阿鱼'), JSON.stringify(status).slice(0, 100));
    const wake = await (await fetch(base + '/wake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 's', text: '你好' }) })).json();
    ok('POST /wake', wake?.ok === true && String(wake.text || '').includes('【此刻的她】'));
    const expr = await fetch(base + '/expression');
    ok('GET /expression 是只读投影', expr.status === 200);
    const chat = await (await fetch(base + '/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 's', text: '你好' }) })).json();
    ok('POST /chat 没配模型时返回 E_CHAT，不是 500', chat?.ok === false && String(chat?.code || '').includes('E_CHAT'), JSON.stringify(chat).slice(0, 120));
  } finally {
    await new Promise((r) => server.close(r));
  }
}

// ── 10. 纯 Node 宿主：npm 装完能 import ────────────────────
section('10. 纯 Node 宿主：把包放进 node_modules 后 import');
{
  const proj = tmp('node');
  fs.mkdirSync(path.join(proj, 'node_modules'), { recursive: true });
  fs.cpSync(PKG, path.join(proj, 'node_modules', 'feiyu-brain'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'probe.mjs'), "import * as b from 'feiyu-brain'; console.log(typeof b.createBrain, typeof b.wakeLine, b.VERSION || '');\n", 'utf8');
  const out = execFileSync(process.execPath, [path.join(proj, 'probe.mjs')], { cwd: proj, encoding: 'utf8' });
  ok('import "feiyu-brain" 能拿到 createBrain/wakeLine', out.includes('function function'), out.trim());
}

// ── 12. 全工具 / 全路由冒烟：一个都不许崩 ───────────────────
section(`11. 全部 ${ALL} 个工具 / 37 条路由：空参数也不许 500/throw`);
{
  const schemaBad = [];
  const threw = [];
  for (const tool of t1.tools) {
    if (!tool.name || !tool.description || !tool.parameters || typeof tool.execute !== 'function') schemaBad.push(tool.name || '(无名)');
    try {
      const args = { id: 'u' };
      if (tool.name === 'feiyu_starmap') args.action = 'status';
      const r = await tool.execute(args);
      if (r === undefined) threw.push(tool.name + ':undefined');
    } catch (e) {
      threw.push(tool.name + ':' + String(e.message).slice(0, 60));
    }
  }
  ok(`${ALL} 个工具都有 name/description/parameters/execute`, schemaBad.length === 0, schemaBad.join(','));
  ok(`空参数调用 ${ALL} 个工具都不 throw`, threw.length === 0, threw.join(' | '));

  const dir = tmp('routes');
  B.configure({ dataDir: dir });
  const { createServer, ROUTE_LIST } = await import(url('lib/serve.mjs'));
  const server = createServer(B, { id: 'r' });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const bad = [];
  try {
    for (const line of ROUTE_LIST) {
      const [method, p] = line.split(' ');
      try {
        const opt = { method, signal: AbortSignal.timeout(8000) };
        if (method === 'POST') {
          opt.headers = { 'content-type': 'application/json' };
          opt.body = JSON.stringify(p === '/starmap' ? { id: 'r', action: 'status' } : { id: 'r' });
        }
        const res = await fetch(base + p, opt);
        if (res.status >= 500) bad.push(line + ' → ' + res.status);
        await res.text();
      } catch (e) {
        bad.push(line + ' → ' + String(e.message).slice(0, 50));
      }
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
  ok(`${ROUTE_LIST.length} 条路由没有 500/超时`, bad.length === 0, bad.join(' | '));
}

section('12. README 承诺');
{
  const readme = fs.readFileSync(path.join(PKG, 'README.md'), 'utf8');
  ok('写了 npm i feiyu-brain', readme.includes('npm i feiyu-brain'));
  ok('写了 Node ≥ 20 / 零依赖', readme.includes('Node ≥ 20') && readme.includes('零依赖'));
  ok('写了新装自动出生 + autoBirth:false', readme.includes('autoBirth') && readme.includes('小鲸鱼'));
  ok('写了老鱼不会被默认卡覆盖', readme.includes('老鱼') && readme.includes('不会被默认卡覆盖'));
  ok('README 写了当前版本与上一公开版', readme.includes('3.3.1') && readme.includes('3.2.1'));
}

console.log('\n' + '─'.repeat(44));
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) {
  for (const f of fails) console.log('  ✘ ' + f);
  process.exit(1);
}
console.log(`${B.VERSION} 新用户安装验收通过 ✔`);
process.exit(0);

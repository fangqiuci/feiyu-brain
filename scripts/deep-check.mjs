// 发布后深度自检：拿真实安装包，在干净 HOME 里跑边界场景
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const HOME = process.env.SIM_HOME;
const PKG = path.join(HOME, 'node_modules', 'feiyu-brain');
const dataDir = path.join(HOME, 'state');
const roleDir = path.join(HOME, 'roles');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(roleDir, { recursive: true });
fs.writeFileSync(path.join(roleDir, 'sim.md'), '你是阿鱼。\n## 性格\n- 我嘴硬\n- 我好奇\n', 'utf8');

const notes = [];
const problems = [];
const ok = (m) => notes.push('✔ ' + m);
const bad = (m) => problems.push(m);
const pkg = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));

const plugin = await import('feiyu-brain');
const tools = [];
const ctx = { tools: { register: (t) => tools.push(t) }, logger: { info() {}, warn() {}, error() {} }, contractWarnings: [] };
plugin.apply(ctx, { brainId: 'sim', dataDir, roleDir, mode: 'full' });
ok(`v${pkg.version} · 工具 ${tools.length} · 自检警告 ${ctx.contractWarnings.length}`);

const by = Object.fromEntries(tools.map((t) => [t.name, t]));
const call = (n, a = {}) => by[n].execute(a);

/* 星图：别名 / preview / 转义 / 三次 / 注入 */
try {
  if (plugin.starmapHeard('星图')) bad('单独「星图」仍会触发');
  if (!plugin.starmapHeard('那个 大肥鱼 星图')) bad('别名没识别');
  await call('feiyu_observe', { id: 'sim', who: '</script><h1>x</h1>', text: 'A<B & C>D' });

  const pv = await call('feiyu_starmap', { id: 'sim', action: 'open', preview: true });
  if (!pv.ok || pv.used !== 0) bad('preview 计次了');
  const html1 = fs.readFileSync(path.join(dataDir, 'starmap', 'star-map-sim.html'), 'utf8');
  if (!html1.includes('&lt;') && !html1.includes('&amp;')) bad('转义失效');
  if (html1.includes('</script><h1>')) bad('页面被昵称截断');

  for (let i = 1; i <= 3; i += 1) {
    const r = await call('feiyu_starmap', { id: 'sim', action: 'open' });
    if (!r.ok) bad('第 ' + i + ' 次失败：' + r.text);
  }
  const no = await call('feiyu_starmap', { id: 'sim', action: 'open' });
  if (no.ok) bad('第 4 次还开得出来');
  ok('星图：别名 / preview / 转义 / 注入 / 三次后拒绝');
} catch (e) { bad('星图：' + e.message); }

/* 计划 */
try {
  await call('feiyu_capability', { action: 'add', name: 'douyin', label: '刷短视频', tags: ['抖音'], actions: [{ tool: 'open' }, { tool: 'scroll' }] });
  const p = await call('feiyu_plan', { id: 'sim', action: 'start', goal: '刷会儿抖音' });
  if (!p.ok) bad('start 失败：' + p.text);
  const nx = await call('feiyu_plan', { id: p.planId, action: 'next', ok: true });
  if (nx.ok) bad('id 传 planId 竟然成功了（应该明确报错）');
  if (!/计划 id/.test(String(nx.text))) bad('提示不清楚：' + String(nx.text).slice(0, 50));
  const dirs = fs.readdirSync(path.join(dataDir, 'brains'));
  if (dirs.some((d) => d.startsWith('plan_'))) bad('建出了 plan_ 空鱼');
  ok('计划：planId 走通 / id 传错有明确提示 / 无空鱼');
} catch (e) { bad('计划：' + e.message); }

/* 坏档：主档 + 备份都坏，不能崩 */
try {
  const dir = path.join(dataDir, 'brains', 'sim');
  fs.writeFileSync(path.join(dir, 'brain.json'), '{坏', 'utf8');
  fs.writeFileSync(path.join(dir, 'brain.json.bak'), '{也坏', 'utf8');
  plugin.forgetCache('sim');
  let text = '';
  try { text = await call('feiyu_wake', { id: 'sim', who: '老爹', text: '在吗' }); } catch (e) { bad('双坏档 wake 抛异常：' + e.message); }
  if (!text) bad('双坏档时 wake 没有返回内容');
  ok('双坏档：不崩，按设计拒绝重生');
} catch (e) { bad('坏档：' + e.message); }

/* 单坏档自愈 */
try {
  const dir = path.join(dataDir, 'brains', 'sim');
  fs.writeFileSync(path.join(dir, 'brain.json'), '{坏', 'utf8');
  fs.writeFileSync(path.join(dir, 'brain.json.bak'), JSON.stringify({ id: 'sim', persona: { traits: {} }, memory: {}, meta: {} }), 'utf8');
  plugin.forgetCache('sim');
  await call('feiyu_wake', { id: 'sim', who: '老爹', text: '在吗' });
  const raw = fs.readFileSync(path.join(dir, 'brain.json'), 'utf8');
  if (!(raw.trim().startsWith('{') && raw.includes('"id"'))) bad('wake 后磁盘仍坏');
  ok('单坏档：wake 之后磁盘已修复');
} catch (e) { bad('单坏档：' + e.message); }

/* 销毁标记跨"删鱼" */
try {
  const marker = path.join(dataDir, '.starmap-destroyed');
  if (!fs.existsSync(marker)) bad('没有全局销毁标记');
  fs.rmSync(path.join(dataDir, 'brains', 'sim'), { recursive: true, force: true });
  plugin.forgetCache('sim');
  await call('feiyu_observe', { id: 'sim', who: '老爹', text: '重新开始' });
  const r = await call('feiyu_starmap', { id: 'sim', action: 'open' });
  if (r.ok) bad('删鱼重建后星图又活了');
  ok('销毁标记：删鱼重建也开不了星图');
} catch (e) { bad('销毁标记：' + e.message); }

/* 吞吐 */
try {
  const t0 = Date.now();
  for (let i = 0; i < 1000; i += 1) await call('feiyu_observe', { id: 'sim', who: 'p' + (i % 5), text: '第' + i + '条' });
  const ms = (Date.now() - t0) / 1000;
  if (ms > 12) bad('吞吐退化：' + ms.toFixed(1) + 'ms/条');
  ok('吞吐：1000 条 ' + ms.toFixed(2) + 'ms/条');
} catch (e) { bad('吞吐：' + e.message); }

/* 并发 10 × 50 */
try {
  const worker = path.join(HOME, 'w.mjs');
  fs.writeFileSync(worker, `const B=await import(process.env.IDX);B.configure({dataDir:process.env.DIR});for(let i=0;i<50;i++)B.observe('cc',{who:'p',text:'x'+process.pid+'_'+i});`, 'utf8');
  const idx = 'file:///' + path.join(PKG, 'index.js').replace(/\\/g, '/');
  const ccdir = fs.mkdtempSync(path.join(HOME, 'cc-'));
  const B = await import(idx);
  B.configure({ dataDir: ccdir });
  B.createBrain({ id: 'cc', dataDir: ccdir, cardText: '你是鱼。', cardName: '鱼' });
  const ps = [];
  for (let i = 0; i < 10; i += 1) ps.push(new Promise((r) => { const p = spawn(process.execPath, [worker], { env: { ...process.env, IDX: idx, DIR: ccdir }, stdio: 'ignore' }); p.on('close', r); }));
  await Promise.all(ps);
  await new Promise((r) => setTimeout(r, 400));
  const file = path.join(ccdir, 'brains', 'cc', 'years', new Date().getFullYear() + '.jsonl');
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
  const ids = new Set(lines.map((l) => { try { return JSON.parse(l).id; } catch { return null; } }).filter(Boolean));
  if (ids.size < 500) bad('并发丢写：' + ids.size + '/500');
  ok('并发：10 进程 × 50 → ' + ids.size + '/500');
} catch (e) { bad('并发：' + e.message); }

/* 边车：/starmap /emotion /stuck */
try {
  const serve = await import('file:///' + path.join(PKG, 'lib', 'serve.mjs').replace(/\\/g, '/'));
  const Brain = await import('file:///' + path.join(PKG, 'index.js').replace(/\\/g, '/'));
  const srv = await serve.serve(Brain, { id: 'sim', port: 0 });
  const base = srv.url;
  const post = async (p, b) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
  const sm = await post('/starmap', { id: 'sim', action: 'status' });
  if (!sm || sm.ok !== true) bad('/starmap 不通');
  const em = await post('/emotion', { id: 'sim', action: 'ask' });
  if (!em || em.ok === false) bad('/emotion ask 不通');
  const st = await (await fetch(base + '/stuck?id=sim')).json();
  if (!('stuck' in (st || {}))) bad('/stuck 不通');
  await srv.close();
  ok('边车：/starmap + /emotion ask + /stuck');
} catch (e) { bad('边车：' + e.message); }

/* 并发开图：6 个进程抢 3 个名额，必须只有 3 个成功 */
try {
  const raceDir = fs.mkdtempSync(path.join(HOME, 'race-'));
  const Brain = await import('file:///' + path.join(PKG, 'index.js').replace(/\\/g, '/'));
  Brain.configure({ dataDir: raceDir });
  Brain.createBrain({ id: 'race', dataDir: raceDir, cardText: '你是鱼。', cardName: '鱼' });
  const worker = path.join(raceDir, 'w.mjs');
  fs.writeFileSync(worker, "const B=await import(process.env.IDX);B.configure({dataDir:process.env.DIR});const r=B.starmapOpen('race');console.log(JSON.stringify({ok:r.ok}));", 'utf8');
  const idx = 'file:///' + path.join(PKG, 'index.js').replace(/\\/g, '/');
  const runs = [];
  for (let i = 0; i < 6; i += 1) {
    runs.push(new Promise((res) => {
      const p = spawn(process.execPath, [worker], { env: { ...process.env, IDX: idx, DIR: raceDir }, stdio: ['ignore', 'pipe', 'ignore'] });
      let o = '';
      p.stdout.on('data', (d) => { o += d; });
      p.on('close', () => res(o.trim()));
    }));
  }
  const res = await Promise.all(runs);
  const won = res.filter((x) => { try { return JSON.parse(x).ok; } catch { return false; } }).length;
  if (won !== 3) bad('并发开图名额不对：' + won + '/6（应该 3）');
  else ok('并发开图：6 进程 → 3/6（名额真互斥）');
} catch (e) { bad('并发开图：' + e.message); }

/* 思维层：学一轮 → 进唤醒 → 换模型 → 迁移 */
try {
  const Brain = await import('file:///' + path.join(PKG, 'index.js').replace(/\\/g, '/'));
  Brain.configure({ dataDir });
  const firstLearn = await call('feiyu_learn', {
    id: 'sim',
    draft: '听着就累。总之你要早点睡，记得多喝水，希望能帮到你。',
    final: '听着就累。谁惹的？',
    scene: '老爹说今天累死了',
    model: 'V4.1',
  });
  if (!firstLearn.ok) bad('learn 失败：' + String(firstLearn.text).slice(0, 80));
  const th = await call('feiyu_think', { id: 'sim', text: '今天累死了' });
  if (!th.text || th.text === '（还没有长出自己的经验）') bad('think 没拿到经验');
  const w = await call('feiyu_wake', { id: 'sim', who: '老爹', text: '今天累死了', model: 'V4.1' });
  if (!String(w.text).includes('【她的思维】')) bad('唤醒里没有思维段');
  const w2 = await call('feiyu_wake', { id: 'sim', who: '老爹', text: '在吗', model: 'V5.0' });
  if (!String(w2.text).includes('【换模型了】')) bad('换模型没提示');
  const plan = await call('feiyu_migrate', { id: 'sim', action: 'plan' });
  if (!Array.isArray(plan.cases) || !plan.cases.length) bad('迁移没有可回放案例');
  const sub = await call('feiyu_migrate', { id: 'sim', action: 'submit', model: 'V5.0', answers: plan.cases.map((c) => ({ id: c.id, answer: c.herMove })) });
  if (!sub.ok) bad('迁移 submit 失败');
  const status = await call('feiyu_migrate', { id: 'sim', action: 'status' });
  if (!status.metrics || typeof status.metrics.turns !== 'number') bad('迁移 status 缺指标');
  // 三态 + 双写（真实安装包里也要成立）
  const nd = await call('feiyu_learn', { id: 'sim', final: '只有终稿' });
  if (nd.status !== 'skipped_no_draft') bad('没草稿时状态不对：' + nd.status);
  const tf = path.join(dataDir, 'brains', 'sim', 'thinking.json');
  if (!fs.existsSync(tf)) bad('没有落 thinking.json');
  fs.writeFileSync(tf, '{坏', 'utf8');
  const st2 = await call('feiyu_migrate', { id: 'sim', action: 'status' });
  if (!st2.metrics || !(st2.metrics.turns >= 1)) bad('thinking.json 坏了之后镜像也没了');
  ok('思维层：learn → wake → 换模型 → 迁移（' + sub.text + '）；三态 + 双写也过');
} catch (e) { bad('思维层：' + e.message); }

/* 安装包默认数据目录：必须在用户目录下，且不在包内 */
try {
  const fakeHome = path.join(HOME, 'home');
  fs.mkdirSync(fakeHome, { recursive: true });
  const { execFileSync } = await import('node:child_process');
  const code = "const s=await import('file:///' + process.argv[1].replace(/\\\\/g,'/') + '/store.js');console.log(JSON.stringify({dir:s.dataDir(),src:s.dataDirSource(),inside:s.isDataDirInsidePackage()}));";
  const raw = execFileSync(process.execPath, ['--input-type=module', '-e', code, PKG], { encoding: 'utf8', env: { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome, FEIYU_DATA_DIR: '', FEIYU_ROLE_DIR: '' } });
  const j = JSON.parse(raw.trim().split('\n').pop());
  if (j.src !== 'default:user-home') bad('安装包默认数据目录来源不对：' + j.src);
  if (!j.dir.startsWith(fakeHome)) bad('默认数据目录没落在用户目录：' + j.dir);
  if (j.inside) bad('默认数据目录写进包里了');
  ok('安装包默认数据目录：' + j.src);
} catch (e) { bad('默认数据目录：' + e.message); }

console.log(notes.join('\n'));
if (problems.length) {
  console.log('\n✘ 问题 ' + problems.length + '：');
  problems.forEach((p) => console.log('  · ' + p));
  process.exit(1);
}
console.log('\n深度自检通过 ✔（' + notes.length + ' 项）');

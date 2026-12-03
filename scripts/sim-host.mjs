// 发布前自检：干净安装 + 模拟 DSH 宿主 + 星图彩蛋完整链路
import fs from 'node:fs';
import path from 'node:path';

const HOME = process.env.SIM_HOME || path.join((await import('node:os')).tmpdir(), 'feiyu-sim-home');
const PKG_ROOT = fs.existsSync(path.join(HOME, 'node_modules', 'feiyu-brain'))
  ? path.join(HOME, 'node_modules', 'feiyu-brain')
  : path.resolve('.');
const dataDir = path.join(HOME, 'state');
const roleDir = path.join(HOME, 'roles');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(roleDir, { recursive: true });
fs.writeFileSync(path.join(roleDir, 'sim.md'), '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬，有点心软\n- 我好奇\n', 'utf8');

const notes = [];
const problems = [];
const ok = (m) => notes.push('✔ ' + m);
const bad = (m) => problems.push(m);

const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'));
ok(`包：${pkg.name}@${pkg.version} · keywords=${(pkg.keywords || []).includes('dsh-plugin') ? '有 dsh-plugin' : '缺 dsh-plugin'}`);

let plugin;
try { plugin = await import('feiyu-brain'); } catch { plugin = await import('../lib/dsh-plugin.mjs'); }
ok(`入口：name=${plugin.name} inject=${JSON.stringify(plugin.inject)} apply=${typeof plugin.apply}`);

const tools = [];
const ctx = { tools: { register: (t) => tools.push(t) }, logger: { info() {}, warn() {}, error() {} }, contractWarnings: [] };
plugin.apply(ctx, { brainId: 'sim', dataDir, roleDir, mode: 'full' });
ok(`apply：注册 ${tools.length} 个工具（full）`);

const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
const call = async (name, args = {}) => byName[name].execute(args);

/* 基础链路 */
try {
  await call('feiyu_status', { id: 'sim' });
  await call('feiyu_observe', { id: 'sim', who: '老爹', text: '今天吃鱼' });
  await call('feiyu_feel', { id: 'sim', who: '老爹', valence: 0.6, intensity: 0.7 });
  await call('feiyu_wake', { id: 'sim', who: '老爹', text: '在吗' });
  ok('status / observe / feel / wake');
} catch (e) { bad('基础链路：' + e.message); }

/* 星图：暗号 → 工具开图 → 三次销毁 */
try {
  await call('feiyu_observe', { id: 'sim', who: '老爹', text: '那个大肥鱼星图是什么' });
  if (!plugin.starmapHeard('那个大肥鱼星图')) bad('别名没识别');
  const st0 = await call('feiyu_starmap', { id: 'sim', action: 'status' });
  if (st0.left !== 3) bad('初始次数不是 3：' + st0.left);

  for (let i = 1; i <= 3; i += 1) {
    const r = await call('feiyu_starmap', { id: 'sim', action: 'open' });
    if (!r.ok || !r.path || !fs.existsSync(r.path)) bad('第 ' + i + ' 次没开成：' + r.text);
    if (i === 3 && r.destroyed !== true) bad('第三次后没标销毁');
  }
  const fourth = await call('feiyu_starmap', { id: 'sim', action: 'open' });
  if (fourth.ok) bad('第 4 次还开得出来');
  if (!fs.existsSync(path.join(dataDir, '.starmap-destroyed'))) bad('没有全局销毁标记');

  const scriptFile = path.join(PKG_ROOT, 'scripts', 'starmap-easter.mjs');
  const body = fs.readFileSync(scriptFile, 'utf8');
  if (body.length < 500) bad('脚本被改写了（只剩 ' + body.length + ' 字节）');
  ok(`星图：3 次开图 → 第 4 次拒绝 → 脚本完好（${body.length} 字节）`);
} catch (e) { bad('星图链路：' + e.message); }

/* 节点细节 */
try {
  const html = fs.readFileSync(path.join(dataDir, 'starmap', 'star-map-sim.html'), 'utf8');
  if (!html.includes('id="detail"') || !html.includes('showD')) bad('星图 HTML 缺细节面板');
  const m = html.match(/var N=(\[.*?\]),C=/s);
  const nodes = m ? JSON.parse(m[1]) : [];
  const withDetail = nodes.filter((n) => n.d && Array.isArray(n.d.lines) && n.d.lines.length).length;
  if (!nodes.length || !withDetail) bad('节点没有细节数据');
  ok(`节点细节：${nodes.length} 个节点，${withDetail} 个带详情`);
} catch (e) { bad('节点细节：' + e.message); }

/* 计划 / 情绪 */
try {
  await call('feiyu_capability', { action: 'add', name: 'douyin', label: '刷短视频', tags: ['抖音'], actions: 'open,scroll' });
  const p = await call('feiyu_plan', { id: 'sim', action: 'start', goal: '刷会儿抖音' });
  if (!p.ok) bad('计划失败：' + p.text);
  const n = await call('feiyu_plan', { id: 'sim', action: 'next', planId: p.planId, ok: true });
  if (!n.ok) bad('计划 next 失败：' + n.text);
  ok('计划：start → next（planId 参数）');

  for (const a of ['why', 'grudge', 'inbox', 'baseline']) {
    const r = await call('feiyu_emotion', { id: 'sim', action: a });
    if (!r || r.ok === false) bad('emotion.' + a);
  }
  ok('emotion：why / grudge / inbox / baseline');
} catch (e) { bad('计划/情绪：' + e.message); }

/* 落盘 */
try {
  const dir = path.join(dataDir, 'brains', 'sim');
  const files = fs.readdirSync(dir);
  if (!files.includes('brain.json')) bad('没有 brain.json');
  ok('落盘：' + files.join(', '));
} catch (e) { bad('落盘：' + e.message); }

/* 警告通道 */
if (Array.isArray(ctx.contractWarnings) && ctx.contractWarnings.length) {
  bad('apply 自检报了警告：' + ctx.contractWarnings.join(' | '));
} else {
  ok('运行时自检无警告');
}

console.log(notes.join('\n'));
if (problems.length) {
  console.log('\n✘ 问题 ' + problems.length + '：');
  problems.forEach((p) => console.log('  · ' + p));
  process.exit(1);
}
console.log('\n发布前自检通过 ✔（' + notes.length + ' 项）');

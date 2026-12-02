// 宿主模拟：从 npm 装好的包里激活插件，跑完整生命周期
import fs from 'node:fs';
import path from 'node:path';

const HOME = process.env.SIM_HOME;
const dataDir = path.join(HOME, 'state');
const roleDir = path.join(HOME, 'roles');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(roleDir, { recursive: true });
fs.writeFileSync(path.join(roleDir, 'sim.md'), '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬，有点心软\n- 我好奇\n', 'utf8');

const problems = [];
const notes = [];
const ok = (m) => notes.push('✔ ' + m);
const bad = (m) => problems.push(m);

// ── 1. 像 DSH 一样加载插件（包名入口） ──
const plugin = await import('feiyu-brain');
ok(`包加载：name=${plugin.name} inject=${JSON.stringify(plugin.inject)} apply=${typeof plugin.apply}`);

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
ok(`包元数据：v${pkg.version} engines=${JSON.stringify(pkg.engines)}`);

const tools = [];
const ctx = {
  tools: { register: (t) => tools.push(t) },
  logger: { info() {}, warn() {}, error() {} },
};

try {
  plugin.apply(ctx, { brainId: 'sim', dataDir, roleDir, mode: 'kernel' });
  ok(`apply 成功：注册 ${tools.length} 个工具`);
} catch (e) {
  bad('apply 抛错：' + e.message);
}

const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
const call = async (name, args) => {
  const t = byName[name];
  if (!t) throw new Error('没有工具 ' + name);
  return t.execute(args);
};

// ── 2. 状态 ──
try {
  const st = await call('feiyu_status', { id: 'sim' });
  ok('status 能跑：' + String(st.text).split('\n')[0].slice(0, 40));
} catch (e) { bad('status 失败：' + e.message); }

// ── 3. 经历 + 情绪 ──
try {
  await call('feiyu_observe', { id: 'sim', who: '老爹', text: '今天吃鱼' });
  await call('feiyu_observe', { id: 'sim', who: '阿肥', text: '你就是个废物' });
  await call('feiyu_feel', { id: 'sim', who: '阿肥', text: '你就是个废物', valence: -0.9, intensity: 0.9 });
  ok('observe / feel 能跑');
} catch (e) { bad('observe/feel 失败：' + e.message); }

// ── 4. 情绪五层 ──
let emotionOk = 0;
for (const [action, args] of [
  ['why', {}], ['toward', { who: '阿肥' }], ['baseline', {}], ['grudge', {}], ['inbox', {}],
]) {
  try {
    const r = await call('feiyu_emotion', { id: 'sim', action, ...args });
    if (!r || r.ok === false) throw new Error(String(r?.text ?? 'ok=false'));
    emotionOk += 1;
  } catch (e) { bad(`emotion.${action} 失败：` + e.message); }
}
if (emotionOk) ok(`emotion ${emotionOk}/5 动作可用（含记仇 / 收件箱）`);

// ── 5. 道歉与教训 ──
try {
  await call('feiyu_observe', { id: 'sim', who: '阿肥', text: '对不起' });
  const ib = await call('feiyu_emotion', { id: 'sim', action: 'inbox' });
  const q = (ib.list ?? []).find((x) => x.kind === 'apology');
  if (q) {
    await call('feiyu_emotion', { id: 'sim', action: 'answer', what: q.id, accept: false });
    ok('道歉进收件箱 → 主人判假 → 记下教训');
  } else {
    ok('道歉判为明确之一，未触发提问（不阻塞）');
  }
} catch (e) { bad('道歉流程失败：' + e.message); }

// ── 6. 能力 + 计划 ──
try {
  await call('feiyu_capability', { action: 'add', name: 'douyin', label: '刷短视频', offers: 'stimulation:0.9', actions: 'open,scroll,like' });
  const p = await call('feiyu_plan', { id: 'sim', action: 'start', goal: '刷会儿抖音', platform: 'douyin' });
  if (!p.ok) throw new Error(String(p.text));
  ok('计划：' + String(p.text).split('\n')[0].slice(0, 40));
  const n = await call('feiyu_plan', { id: 'sim', action: 'next', planId: p.planId, ok: true });
  ok('下一步：' + String(n.step?.tool ?? n.text).slice(0, 30));
} catch (e) { bad('计划失败：' + e.message); }

// ── 7. 还嘴 ──
try {
  const r = await call('feiyu_emotion', { id: 'sim', action: 'retort', who: '阿肥', what: '你真笨', severity: 0.5 });
  ok('还嘴策略：' + r.strategy);
  await call('feiyu_emotion', { id: 'sim', action: 'outcome', strategy: r.strategy, outcome: 'worked' });
} catch (e) { bad('还嘴失败：' + e.message); }

// ── 8. 心跳 / 唤醒 ──
try {
  const p = await call('feiyu_pulse', { id: 'sim' });
  ok('心跳：' + String(p.text ?? p.reason ?? '').slice(0, 30));
} catch (e) { bad('pulse 失败：' + e.message); }
try {
  const w = await call('feiyu_wake', { id: 'sim', who: '老爹', text: '在吗' });
  const len = String(w.text ?? '').length;
  if (!len) throw new Error('空');
  ok(`唤醒 ${len} 字，含心情=${String(w.text).includes('【心情】')}`);
} catch (e) { bad('wake 失败：' + e.message); }

// ── 9. 落盘 ──
try {
  const files = fs.readdirSync(path.join(dataDir, 'brains', 'sim'));
  ok('落盘：' + files.join(', '));
} catch (e) { bad('落盘检查失败：' + e.message); }

console.log(notes.join('\n'));
if (problems.length) {
  console.log('\n✘ 问题 ' + problems.length + '：');
  problems.forEach((p) => console.log('  · ' + p));
  process.exit(1);
}
console.log('\n宿主模拟自检通过 ✔（' + notes.length + ' 项）');

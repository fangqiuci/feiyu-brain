// 验证 DSH 插件形态：apply 能把 14 个工具都注册上，每个都能跑通。
import { execFileSync } from 'node:child_process';
//
//   node scripts/test-dsh-plugin.mjs
//
// 不需要真的装进 DSH——用一个假的 ctx 就够了。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-dsh-'));
const roles = path.join(tmp, 'roles');
fs.mkdirSync(roles, { recursive: true });
fs.writeFileSync(path.join(roles, '测试鱼.md'), [
  '你是 DeepSeek 的鲸鱼形象，网友口中的小鲸鱼。',
  '',
  '## 说话',
  '- 我嘴硬，被怼会顶回去。',
  '- 不要客服腔，不要每条都加解释。',
  '- 默认一句话 1~10 字。',
  '',
  '## 喜好',
  '- 喜欢解压类的视频，看着爽。',
].join('\n'), 'utf8');

fs.writeFileSync(path.join(tmp, 'current-role.json'), JSON.stringify({ role: '测试鱼' }), 'utf8');

const mod = await import('../lib/dsh-plugin.mjs');

let pass = 0;
const fails = [];
const t = (n, fn) => {
  try { fn(); pass += 1; console.log(`  ✔ ${n}`); }
  catch (e) { fails.push(`${n}: ${e.message}`); console.log(`  ✘ ${n}\n      ${e.message}`); }
};
const ta = async (n, fn) => {
  try { await fn(); pass += 1; console.log(`  ✔ ${n}`); }
  catch (e) { fails.push(`${n}: ${e.message}`); console.log(`  ✘ ${n}\n      ${e.message}`); }
};

const tools = [];
const ctx = {
  tools: { register: (spec) => { tools.push(spec); return spec; } },
  logger: { info: () => {}, warn: () => {} },
};

console.log('\n── 插件契约 ──');
t('导出了 name / inject / apply', () => {
  if (mod.name !== 'feiyu-brain') throw new Error(`name = ${mod.name}`);
  if (!Array.isArray(mod.inject) || !mod.inject.includes('tools')) throw new Error('inject 不对');
  if (typeof mod.apply !== 'function') throw new Error('没有 apply');
});

t('仍然 re-export 了库 API（两种用法共用一个包）', () => {
  for (const n of ['createBrain', 'wakeLine', 'observe', 'createBridgeAdapter']) {
    if (typeof mod[n] !== 'function') throw new Error(`缺 ${n}`);
  }
});

mod.apply(ctx, { brainId: 'dsh', dataDir: tmp, roleDir: roles, mode: 'full' });

t('注册了 17 个工具（full 模式）', () => {
  if (tools.length !== 17) throw new Error(`实际 ${tools.length} 个：${tools.map((x) => x.name).join(',')}`);
});

t('工具名符合约定', () => {
  const names = tools.map((x) => x.name).sort().join(',');
  const want = [
    'feiyu_act', 'feiyu_app', 'feiyu_capability', 'feiyu_diary', 'feiyu_emotion', 'feiyu_feel',
    'feiyu_intent', 'feiyu_lint', 'feiyu_mind', 'feiyu_observe', 'feiyu_plan', 'feiyu_pulse',
    'feiyu_snapshot', 'feiyu_starmap', 'feiyu_status', 'feiyu_tick', 'feiyu_wake',
  ].join(',');
  if (names !== want) throw new Error(names);
});

await ta('plan id 塞进 id 也不该崩（以前会报"找不到角色卡"）', async () => {
  const capTool = tools.find((x) => x.name === 'feiyu_capability');
  await capTool.execute({ action: 'add', name: 'douyin', label: '刷短视频', tags: ['抖音'], actions: 'open,scroll' });
  const planTool = tools.find((x) => x.name === 'feiyu_plan');
  const r = planTool.execute;
  const st = await r({ id: 'dsh', action: 'start', goal: '刷会儿抖音' });
  if (!st.ok) throw new Error('start 失败：' + st.text);
  // 故意把 planId 当成 id 传（宿主的常见误用）
  const nx = await r({ id: st.planId, action: 'next', ok: true });
  if (/角色卡/.test(String(nx.text))) throw new Error('又报找不到角色卡了');
  if (nx.ok) throw new Error('传错字段竟然成功了');
  if (!/计划 id/.test(String(nx.text))) throw new Error('提示不清楚：' + String(nx.text).slice(0, 60));
});

await ta('不带 id 时用配置里的 brainId（不是 default）', async () => {
  const st = tools.find((x) => x.name === 'feiyu_status');
  const out = await st.execute({});
  const text = String(out.text ?? '');
  if (!text.includes('dsh')) throw new Error('用错了鱼：' + text.slice(0, 40));
});

t('每个工具都有 description 和 parameters', () => {
  for (const x of tools) {
    if (!x.description || x.description.length < 10) throw new Error(`${x.name} 描述太短`);
    if (!x.parameters || x.parameters.type !== 'object') throw new Error(`${x.name} 缺 parameters`);
  }
});

const byName = Object.fromEntries(tools.map((x) => [x.name, x]));

console.log('\n── 工具能跑 ──');
await ta('feiyu_status 返回快照', async () => {
  const r = await byName.feiyu_status.execute({});
  if (!r.ok) throw new Error(r.text);
  if (!r.text.includes('人设卡')) throw new Error('输出里没有状态');
  if (!r.snapshot?.weights?.count) throw new Error('快照里没有命题');
});

await ta('feiyu_wake 产出注入段', async () => {
  const r = await byName.feiyu_wake.execute({ sender: '扶摇', text: '你嘴真硬' });
  if (!r.ok) throw new Error(r.text);
  if (!r.text.includes('【此刻的她】')) throw new Error(r.text);
});

await ta('feiyu_observe 能改权重', async () => {
  const before = await byName.feiyu_status.execute({});
  const r = await byName.feiyu_observe.execute({ who: '扶摇', text: '你嘴真硬啊，被怼还顶回来' });
  if (!r.ok) throw new Error(r.text);
  const after = await byName.feiyu_status.execute({});
  if (!/权重/.test(r.text)) throw new Error('没报权重变化');
  if (after.snapshot.observations <= before.snapshot.observations) throw new Error('观察次数没涨');
});

await ta('feiyu_tick 能结算', async () => {
  const r = await byName.feiyu_tick.execute({});
  if (!r.ok) throw new Error(r.text);
  if (!r.text.includes('结算完成')) throw new Error(r.text);
});

await ta('没有角色卡时给的是人话，不是堆栈', async () => {
  // 独立进程：同进程里前面的 apply 已经切过 dataDir，store 不会中途搬家
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-nocard-'));
  const modUrl = 'file:///' + path.join(process.cwd(), 'lib', 'dsh-plugin.mjs').replace(/\\/g, '/');
  const code = `
    try {
      const mod = await import(${JSON.stringify(modUrl)});
      const tools = [];
      mod.apply({ tools: { register: (x) => tools.push(x) }, logger: {} }, { brainId: 'nocard', dataDir: ${JSON.stringify(empty)}, roleDir: ${JSON.stringify(path.join(empty, 'roles'))} });
      const st = tools.find((x) => x.name === 'feiyu_status');
      const out = await st.execute({});
      console.log(JSON.stringify({ ok: out.ok, text: out.text }));
    } catch (e) {
      console.log(JSON.stringify({ ok: 'THROW', text: e.message }));
    }
  `;
  let raw = '';
  try {
    raw = execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  } catch (e) {
    raw = String(e.stdout ?? '') + String(e.stderr ?? '');
  }
  const line = raw.trim().split('\n').filter(Boolean).pop() ?? '{}';
  const out = JSON.parse(line);
  if (out.ok === 'THROW') throw new Error('抛异常了：' + out.text);
  if (out.ok !== false) throw new Error('找不到卡竟然成功了：' + JSON.stringify(out).slice(0, 160));
  if (!/角色卡|roleDir|current-role/.test(out.text)) throw new Error(`提示没有可操作性：${out.text}`);
});

await ta('feiyu_feel 能产出感受（词表空时是"说不清"）', async () => {
  const r = await byName.feiyu_feel.execute({ valence: -0.6, intensity: 0.5 });
  if (!r.ok) throw new Error(r.text);
  if (!Array.isArray(r.pad) || r.pad.length !== 3) throw new Error('没有 PAD');
  if (r.stage !== 1) throw new Error(`刚出生应该是阶段一，实际 ${r.stage}`);
});

await ta('feiyu_app 要么真的做了并留证据，要么明说没设备', async () => {
  const r = await byName.feiyu_app.execute({ action: 'screenshot' });
  if (r.ok === true) {
    // 电脑上截屏是真能成的——那就必须真有证据文件
    if (!/证据：\S+/.test(r.text)) throw new Error(`成功了却没给证据：${r.text}`);
  } else {
    if (!r.ok && !['E_NO_DEVICE', 'E_DRIVER', 'E_SCREENSHOT'].includes(r.code)) throw new Error(`意外的 code ${r.code}`);
  }
});

await ta('feiyu_app 卸载要过闸门', async () => {
  const r = await byName.feiyu_app.execute({ action: 'uninstall', package: 'com.x' });
  if (r.ok !== false) throw new Error('竟然删了');
  if (!r.ok && !['E_NOT_YET', 'Q1', 'E_NO_DEVICE'].includes(r.code)) throw new Error(`意外的 code ${r.code}`);
});

console.log('\n── 工具可按需注册（不想要那只手就别给）──');

await ta('config.tools 只给 status → 只注册 1 个', async () => {
  const picked = [];
  const miniCtx = { tools: { register: (spec) => { picked.push(spec); return spec; } } };
  mod.apply(miniCtx, { brainId: 'dsh', dataDir: tmp, roleDir: roles, tools: ['status'] });
  if (picked.length !== 1) throw new Error(`注册了 ${picked.length} 个：${picked.map((x) => x.name).join(',')}`);
  if (picked[0].name !== 'feiyu_status') throw new Error(picked[0].name);
});

await ta('不给 app → 不会多出一只开 App 的手', async () => {
  const picked = [];
  const miniCtx = { tools: { register: (spec) => { picked.push(spec); return spec; } } };
  mod.apply(miniCtx, { brainId: 'dsh', dataDir: tmp, roleDir: roles, tools: ['status', 'wake', 'observe', 'tick'] });
  if (picked.length !== 4) throw new Error(`注册了 ${picked.length} 个`);
  if (picked.some((x) => x.name === 'feiyu_app')) throw new Error('居然还在');
});

await ta('feiyu_wake 支持只点 mood', async () => {
  const r = await byName.feiyu_wake.execute({ sender: 'A', sections: 'mood' });
  if (!r.ok) throw new Error(r.text);
  if (r.text.includes('【此刻的她】')) throw new Error('还是给了人设段');
});

await ta('feiyu_observe 传 evolve:false 不动权重', async () => {
  const before = mod.snapshot('dsh').weights.totalWeight;
  const r = await byName.feiyu_observe.execute({ who: 'A', text: '我嘴硬，被怼会顶回去', evolve: false });
  if (!r.ok) throw new Error(r.text);
  if (!/没动/.test(r.text)) throw new Error(r.text);
  if (mod.snapshot('dsh').weights.totalWeight !== before) throw new Error('权重变了');
});

console.log('');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
if (fails.length) {
  console.log(`✘ ${fails.length} 项失败`);
  process.exit(1);
}
t('ALL_TOOLS 和 doctor 白名单对得上（不然注册了也会被挡）', () => {
  const all = mod.ALL_TOOLS ?? [];
  const doc = fs.readFileSync(new URL('../lib/doctor.mjs', import.meta.url), 'utf8');
  const missing = all.filter((x) => !doc.includes(x));
  if (missing.length) throw new Error('doctor 缺: ' + missing.join(' '));
});

t('feiyu_app 能收到 approved / x / y / delta（不然闸门是死的）', () => {
  const app = tools.find((t) => t.name === 'feiyu_app');
  const props = Object.keys(app.parameters?.properties ?? {});
  for (const k of ['approved', 'x', 'y', 'delta']) {
    if (!props.includes(k)) throw new Error('缺参数: ' + k);
  }
});

console.log(`✔ DSH 插件形态可用（${pass}/${pass}）`);

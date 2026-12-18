// 验证 DSH 插件形态：apply 能把全部工具注册上，每个都能跑通。
import { execFileSync } from 'node:child_process';
//
//   node scripts/test-dsh-plugin.mjs
//
// 不需要真的装进 DSH——用一个假的 ctx 就够了。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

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

// 3.1.9 起：除 init/status/capability/lint 外，所有工具都要求已有脑。
// 先让测试鱼出生，再测工具行为；空脑路径由 test-persona-card 单独覆盖。
const initTool = tools.find((x) => x.name === 'feiyu_init');
const initRes = await initTool.execute({
  id: 'dsh',
  cardText: '你是测试鱼，一条嘴硬但心软的鲸鱼。\n- 说话短，不客服腔。\n- 被怼会顶回去。',
  cardName: '测试鱼',
  address: '老爹',
});
if (!initRes.ok) throw new Error('测试前置 init 失败：' + JSON.stringify(initRes).slice(0, 160));

t(`注册了 ${mod.ALL_TOOLS?.length ?? 25} 个工具（full 模式）`, () => {
  if (tools.length !== (mod.ALL_TOOLS?.length ?? 25)) throw new Error(`实际 ${tools.length} 个：${tools.map((x) => x.name).join(',')}`);
});

t('cordis 工具白名单覆盖全部工具', () => {
  const yml = fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
  // autoInject 开启时 wake 是冗余工具，默认白名单可以故意不暴露；
  // 手动注入宿主可按 cordis 注释把 wake 加回来。
  const autoInject = /autoInject:\s*true/.test(yml);
  const missing = (mod.ALL_TOOLS ?? [])
    .map((x) => x.replace(/^feiyu_/, ''))
    .filter((n) => !(autoInject && n === 'wake'))
    .filter((n) => !new RegExp('^\\s*-\\s*' + n + '\\s*$', 'm').test(yml));
  if (missing.length) throw new Error('白名单漏了：' + missing.join(','));
});

t('工具名符合约定', () => {
  const names = tools.map((x) => x.name).sort().join(',');
  const want = [
    'feiyu_act', 'feiyu_app', 'feiyu_calendar', 'feiyu_capability', 'feiyu_coldstart', 'feiyu_diary', 'feiyu_emotion',
    'feiyu_feel', 'feiyu_virtue', 'feiyu_fantasy', 'feiyu_init', 'feiyu_intent', 'feiyu_learn', 'feiyu_lint', 'feiyu_migrate', 'feiyu_mind',
    'feiyu_observe', 'feiyu_plan', 'feiyu_pulse', 'feiyu_snapshot', 'feiyu_starmap', 'feiyu_status',
    'feiyu_think', 'feiyu_tick', 'feiyu_wake',
  ].sort().join(',');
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

await ta('没有角色卡（autoBirth 关）：给的是人话，不是堆栈', async () => {
  // 独立进程：同进程里前面的 apply 已经切过 dataDir，store 不会中途搬家
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-nocard-'));
  const modUrl = 'file:///' + path.join(process.cwd(), 'lib', 'dsh-plugin.mjs').replace(/\\/g, '/');
  const code = `
    try {
      const mod = await import(${JSON.stringify(modUrl)});
      const tools = [];
      mod.apply({ tools: { register: (x) => tools.push(x) }, logger: {} }, { brainId: 'nocard', dataDir: ${JSON.stringify(empty)}, roleDir: ${JSON.stringify(path.join(empty, 'roles'))}, autoBirth: false });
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
  // autoBirth:false 时 status 仍是只读的：给引导，不替用户出生默认卡。
  if (out.ok !== false) throw new Error('status 不该替用户出生：' + JSON.stringify(out).slice(0, 160));
  if (!/角色卡|人设/.test(out.text)) throw new Error(`没有给角色卡引导：${out.text}`);
});

await ta('新装用户（autoBirth 打开）：第一次 status 就出生默认卡', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-autobirth-'));
  const modUrl = 'file:///' + path.join(process.cwd(), 'lib', 'dsh-plugin.mjs').replace(/\\/g, '/');
  const code = `
    try {
      const mod = await import(${JSON.stringify(modUrl)});
      const tools = [];
      mod.apply({ tools: { register: (x) => tools.push(x) }, logger: {} }, { brainId: 'newfish', dataDir: ${JSON.stringify(empty)}, roleDir: ${JSON.stringify(path.join(empty, 'roles'))}, autoBirth: true });
      const st = tools.find((x) => x.name === 'feiyu_status');
      const out = await st.execute({});
      console.log(JSON.stringify({ ok: out.ok, text: String(out.text ?? '').slice(0, 200) }));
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
  if (out.ok !== true) throw new Error('没有自动出生：' + JSON.stringify(out).slice(0, 200));
  if (!/人设卡/.test(out.text)) throw new Error('出生了但状态不对：' + out.text);
  if (!fs.existsSync(path.join(empty, 'brains', 'newfish', 'brain.json'))) throw new Error('没落盘');
});

await ta('新装用户先说了话：autoBirth 开启时默认卡出生后，第一次 init 带卡能直接换掉', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-replace-'));
  const modUrl = 'file:///' + path.join(process.cwd(), 'lib', 'dsh-plugin.mjs').replace(/\\/g, '/');
  const code = `
    try {
      const mod = await import(${JSON.stringify(modUrl)});
      const tools = [];
      mod.apply({ tools: { register: (x) => tools.push(x) }, logger: {} }, { brainId: 'fresh', dataDir: ${JSON.stringify(empty)}, roleDir: ${JSON.stringify(path.join(empty, 'roles'))}, autoBirth: true });
      const by = (n) => tools.find((x) => x.name === n);
      const born = await by('feiyu_status').execute({});
      const init = await by('feiyu_init').execute({ cardText: '你是阿铁，一条住机箱里的鱼。\\n## 性格\\n- 我嘴硬。', cardName: '阿铁' });
      const after = await by('feiyu_status').execute({});
      console.log(JSON.stringify({ born: born.ok, init, afterText: String(after.text ?? '').slice(0, 120) }));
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
  if (out.init?.ok !== true) throw new Error('init 没换成卡：' + JSON.stringify(out.init).slice(0, 160));
  if (out.init?.replaced !== true) throw new Error('应该标记 replaced：' + JSON.stringify(out.init).slice(0, 160));
  if (!/阿铁/.test(out.afterText)) throw new Error('状态里没换成新卡：' + out.afterText);
});

await ta('桌面宿主没有 sender 时，记忆归到「主人」而不是无主', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-owner-'));
  const modUrl = 'file:///' + path.join(process.cwd(), 'lib', 'dsh-plugin.mjs').replace(/\\/g, '/');
  const code = `
    const fs = await import('node:fs');
    const path = await import('node:path');
    const mod = await import(${JSON.stringify(modUrl)});
    const handlers = new Map();
    const ctx = {
      tools: { register: () => {} },
      logger: { info: () => {}, warn: () => {} },
      systemPrompt: { context: () => {} },
      on: (name, fn) => { if (!handlers.has(name)) handlers.set(name, []); handlers.get(name).push(fn); },
    };
    mod.apply(ctx, { brainId: 'owner', dataDir: ${JSON.stringify(empty)}, roleDir: ${JSON.stringify(path.join(empty, 'roles'))} });
    // 先出生（autoBirth 默认开）
    const st = await import(${JSON.stringify(modUrl)});
    st.ensureBrain('owner');
    for (const fn of handlers.get('agent/inbox/inserted') ?? []) {
      fn({ agent: 'a1', message: { id: 'm1', source: { kind: 'user' }, content: '今天有点累' } });
    }
    await new Promise((r) => setTimeout(r, 400));
    const brain = JSON.parse(fs.readFileSync(path.join(${JSON.stringify(empty)}, 'brains', 'owner', 'brain.json'), 'utf8'));
    const recent = brain.memory?.recent ?? [];
    console.log(JSON.stringify({ who: recent[recent.length - 1]?.who ?? '', what: recent[recent.length - 1]?.what ?? '' }));
  `;
  let raw = '';
  try {
    raw = execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  } catch (e) {
    raw = String(e.stdout ?? '') + String(e.stderr ?? '');
  }
  const line = raw.trim().split('\n').filter(Boolean).pop() ?? '{}';
  const out = JSON.parse(line);
  if (out.who !== '主人') throw new Error('who 没兜底：' + JSON.stringify(out));
  if (!out.what.includes('今')) throw new Error('没记下内容：' + JSON.stringify(out));
});

await ta('feiyu_feel 能产出感受（词表空时是"说不清"）', async () => {
  const r = await byName.feiyu_feel.execute({ valence: -0.6, intensity: 0.5 });
  if (!r.ok) throw new Error(r.text);
  if (!Array.isArray(r.pad) || r.pad.length !== 3) throw new Error('没有 PAD');
  if (r.stage !== 1) throw new Error(`刚出生应该是阶段一，实际 ${r.stage}`);
});

await ta('feiyu_calendar 知道时间，意义要用户教', async () => {
  const a = await byName.feiyu_calendar.execute({ action: 'today' });
  if (!a.ok || !a.date) throw new Error('today 失败');
  const b = await byName.feiyu_calendar.execute({ action: 'teach', name: '测试节', meaning: '家里人吃饭' });
  if (!b.ok) throw new Error(b.text);
  const c = await byName.feiyu_calendar.execute({ action: 'today' });
  if (!(c.meanings || []).some((x) => x.name === '测试节' && x.meaning === '家里人吃饭')) throw new Error('没记住');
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
console.log('');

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

await ta('feiyu_learn / feiyu_think / feiyu_migrate 端到端', async () => {
  const l1 = await byName.feiyu_learn.execute({ id: 'dsh', draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '甲说累', model: 'V4' });
  if (l1.status !== 'recorded') throw new Error('learn 状态 ' + l1.status);
  const l2 = await byName.feiyu_learn.execute({ id: 'dsh', final: '只有终稿' });
  if (l2.status !== 'skipped_no_draft') throw new Error('no-draft 状态 ' + l2.status);
  const th = await byName.feiyu_think.execute({ id: 'dsh', text: '今天累死了' });
  if (!th.ok || !th.text) throw new Error('think 空');
  const plan = await byName.feiyu_migrate.execute({ id: 'dsh', action: 'plan' });
  if (!Array.isArray(plan.cases) || !plan.cases.length) throw new Error('migrate plan 空');
  const sub = await byName.feiyu_migrate.execute({
    id: 'dsh', action: 'submit', model: 'V5',
    answers: plan.cases.map((c) => ({ id: c.id, answer: c.herMove })),
    verdicts: plan.cases.map((c) => ({ id: c.id, verdict: 'same' })),
  });
  if (!sub.ok || sub.retire < 1) throw new Error('migrate 没退役：' + JSON.stringify(sub).slice(0, 100));
  const st = await byName.feiyu_migrate.execute({ id: 'dsh', action: 'status' });
  if (!st.metrics) throw new Error('migrate status 缺指标');
  const bad = await byName.feiyu_migrate.execute({
    id: 'dsh', action: 'submit', model: 'V5',
    answers: plan.cases.map((c) => ({ id: c.id, answer: '会' })),
    verdicts: plan.cases.map((c) => ({ id: c.id, verdict: 'ok' })),
  });
  if (!/不合法/.test(bad.text)) throw new Error('非法 verdict 没提示：' + bad.text.slice(0, 80));
});

await ta('feiyu_coldstart 出题 + 交答案结构校验', async () => {
  const q = await byName.feiyu_coldstart.execute({ id: 'dsh', action: 'questions' });
  if (!q.ok || !Array.isArray(q.dilemmas) || !q.dilemmas.length) throw new Error('没出题');
  const bad = await byName.feiyu_coldstart.execute({ id: 'dsh', action: 'submit', answers: ['嗯', '哦'] });
  if (bad.ok || !/answers 应为/.test(bad.text)) throw new Error('字符串数组没有报错');
  const good = await byName.feiyu_coldstart.execute({
    id: 'dsh', action: 'submit',
    answers: q.dilemmas.map((d) => ({ scene: d.scene, answer: '我不知道。' })),
  });
  if (!good.ok || good.added < 1) throw new Error('合法答案没吸收');
});

await ta('status 里有思维行（六指标不再被吞）', async () => {
  await byName.feiyu_learn.execute({ id: 'dsh', draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '乙说累' });
  const st = await byName.feiyu_status.execute({ id: 'dsh' });
  if (!/思维\s+经验/.test(st.text)) throw new Error('status 没有思维行：' + st.text.slice(0, 120));
  for (const k of ['原则', '轮次', '改写', '复用', '覆盖率', '退役']) {
    if (!st.text.includes(k)) throw new Error('status 六指标缺 ' + k);
  }
});

await ta('老鱼 think 不会冒充新鱼出冷启动题', async () => {
  await byName.feiyu_learn.execute({ id: 'dsh', draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '丙说累' });
  const th = await byName.feiyu_think.execute({ id: 'dsh', text: '' });
  if (/还没有经验/.test(th.text)) throw new Error('老鱼被当成新鱼：' + th.text.slice(0, 80));
});

await ta('preset 注册休闲软件，念头不再只有抖音', async () => {
  const r = await byName.feiyu_capability.execute({ action: 'preset', apps: 'leisure' });
  if (!r.ok || !/bilibili/.test(r.text)) throw new Error('preset 失败：' + r.text);
  const list = await byName.feiyu_capability.execute({ action: 'list' });
  if (!/bilibili/.test(list.text) || !/zhihu/.test(list.text)) throw new Error('清单没进去');
  // 心跳有时钟间隔，这里只验注册；念头变化由 pulse 的时钟决定
  const caps = byName.feiyu_capability;
  if (!caps) throw new Error('缺 capability');
});

await ta('feiyu_think 传 draft 会审稿', async () => {
  const rv = await byName.feiyu_think.execute({ id: 'dsh', text: '甲说累', draft: '听着累。总之你要早点睡，希望能帮到你。' });
  if (rv.verdict !== 'revise') throw new Error('没判 revise：' + JSON.stringify(rv).slice(0, 100));
  const okv = await byName.feiyu_think.execute({ id: 'dsh', text: '甲说累', draft: '听着累。谁惹的？' });
  if (okv.verdict !== 'pass') throw new Error('没判 pass');
});

await ta('主动发起：没有手也能想，有手才发', async () => {
  const a = await byName.feiyu_pulse.execute({ id: 'dsh', action: 'initiate' });
  if (!a.ok || !a.initiative || !a.initiative.thought) throw new Error('没冒出主动念头：' + JSON.stringify(a).slice(0, 100));
  if (a.initiative.hasHand) throw new Error('没注册发送工具却说有手');
  await byName.feiyu_capability.execute({ action: 'add', name: 'send_message', description: '发消息' });
  const b = await byName.feiyu_pulse.execute({ id: 'dsh', action: 'initiate' });
  if (!b.initiative.hasHand || b.initiative.tool !== 'send_message') throw new Error('有手了还没接上');
});

await ta('feiyu_learn 能教概念（不只草稿/终稿）', async () => {
  const r = await byName.feiyu_learn.execute({ id: 'dsh', term: '光合作用', definition: '植物用光把二氧化碳和水变成养分', why: '解释植物为什么需要光' });
  if (r.status !== 'concept' || !r.ok) throw new Error('没记住概念：' + JSON.stringify(r).slice(0, 100));
});

await ta('情绪词能从工具学 / 归纳 / 内部心情', async () => {
  const w = await byName.feiyu_emotion.execute({ id: 'dsh', action: 'learn', word: '委屈', sources: ['user:a', 'group:b'], pad: [-0.7, 0.3, -0.6], cause: '被误会' });
  if (!w.ok || !w.learned) throw new Error('没学会：' + JSON.stringify(w).slice(0, 100));
  await byName.feiyu_emotion.execute({ id: 'dsh', action: 'learn', word: '委屈', sources: ['user:a', 'group:b'], pad: [-0.7, 0.3, -0.6], cause: '被误会' });
  await byName.feiyu_emotion.execute({ id: 'dsh', action: 'learn', word: '委屈', sources: ['user:a', 'group:b'], pad: [-0.7, 0.3, -0.6], cause: '被误会' });
  const i = await byName.feiyu_emotion.execute({ id: 'dsh', action: 'induce', word: '委屈' });
  if (!i.ok || !i.induced) throw new Error('没归纳：' + JSON.stringify(i).slice(0, 100));
  const n = await byName.feiyu_emotion.execute({ id: 'dsh', action: 'internal' });
  if (!n.text) throw new Error('内部心情空');
  // E1~E4：没有触发事件时不假装成立，要说清楚缺哪条
  const c = await byName.feiyu_emotion.execute({ id: 'dsh', action: 'check' });
  if (typeof c.ok !== 'boolean' || !Array.isArray(c.missing)) throw new Error('check 没给出 E1~E4：' + JSON.stringify(c).slice(0, 120));
  if (!c.text) throw new Error('check 没有说话');
});

await ta('没人设卡也能在对话里出生', async () => {
  const r = await byName.feiyu_init.execute({
    id: 'newfish',
    cardText: '你是阿鱼，一条嘴硬但心软的鲸鱼。\n- 说话短，不客服腔。\n- 被怼会顶回去。',
    cardName: '阿鱼',
    address: '老爹',
  });
  if (!r.ok) throw new Error('出生失败：' + JSON.stringify(r).slice(0, 120));
  const st = await byName.feiyu_status.execute({ id: 'newfish' });
  if (!st.ok || !/阿鱼/.test(st.text)) throw new Error('出生后状态不对：' + JSON.stringify(st).slice(0, 120));
});

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
if (fails.length) {
  console.log(`\n✘ ${fails.length} 项失败：`);
  for (const f of fails) console.log('  · ' + f);
  process.exit(1);
}
console.log(`✔ DSH 插件形态可用（${pass}/${pass}）`);

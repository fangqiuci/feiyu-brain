// 检修：把 23 个工具在"真实鱼的副本"上挨个跑一遍，看有没有炸的。
//
//   node scripts/checkup-tools.mjs --data C:\Users\Admin\qq-bridge\state [--id default]
//
// 只读原数据：先复制 brains/<id> 到临时目录，再在副本上跑。
// 会真的改副本（observe / tick / plan…），这正是目的；原鱼一个字不动。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const dataDir = path.resolve(flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state')));
const id = flag('id', 'default');
const srcBrain = path.join(dataDir, 'brains', id);
if (!fs.existsSync(path.join(srcBrain, 'brain.json'))) {
  console.error('找不到脑：' + srcBrain);
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-checkup-'));
fs.cpSync(srcBrain, path.join(tmp, 'brains', id), { recursive: true });
const rolesSrc = path.join(dataDir, 'roles');
if (fs.existsSync(rolesSrc)) fs.cpSync(rolesSrc, path.join(tmp, 'roles'), { recursive: true });
for (const f of ['current-role.json', 'memory-v2.json']) {
  const p = path.join(dataDir, f);
  if (fs.existsSync(p)) fs.copyFileSync(p, path.join(tmp, f));
}

const mod = await import('../lib/dsh-plugin.mjs');
const tools = [];
mod.apply(
  { tools: { register: (spec) => { tools.push(spec); return spec; } }, logger: { info: () => {}, warn: () => {} } },
  { brainId: id, dataDir: tmp, roleDir: path.join(tmp, 'roles'), autoInject: false, autoObserve: false, mode: 'full' },
);
const by = new Map(tools.map((x) => [x.name, x]));

// 每个工具给一组"不会真的对外动手"的参数
const CASES = {
  feiyu_init: null, // 已有脑，跑了只会返回 existing，价值不大
  feiyu_status: {},
  feiyu_wake: { sender: '检修', text: '你还记得我吗' },
  feiyu_observe: { who: '检修', text: '今天系统做体检，一切正常', app: 'checkup', kind: '测试' },
  feiyu_feel: { valence: 0.2, intensity: 0.4, what: '检修通过' },
  feiyu_calendar: { action: 'today' },
  feiyu_capability: { action: 'list' },
  feiyu_intent: { who: '检修', text: '看看今天有什么安排' },
  feiyu_plan: { action: 'start', goal: '做一次体检', steps: ['open', 'scroll'] },
  feiyu_emotion: { action: 'why' },
  feiyu_act: { action: 'now' },
  feiyu_pulse: { scene: 'idle' },
  feiyu_mind: { action: 'list' },
  feiyu_coldstart: { action: 'questions' },
  feiyu_think: { text: '检修' },
  feiyu_learn: { term: '检修', definition: '检查系统是否正常', why: '别让小毛病拖成大问题' },
  feiyu_migrate: { action: 'status' },
  feiyu_starmap: { action: 'status' },
  feiyu_lint: { text: '你是检修鱼。\n- 我嘴硬。' },
  feiyu_snapshot: { action: 'list' },
  feiyu_diary: { action: 'list' },
  feiyu_tick: {},
  feiyu_app: null, // 只有真动手的动作，检修不碰设备
};

const results = [];
for (const tool of tools) {
  const params = CASES[tool.name];
  if (params === null || params === undefined) {
    results.push({ tool: tool.name, status: 'skip' });
    continue;
  }
  const t0 = Date.now();
  try {
    const out = await tool.execute(params);
    // feiyu_act now 在“此刻没有念头 / 念头不够强”时返回业务 negative —— 这不是工具坏了。
    const expectedNoThought = tool.name === 'feiyu_act' && ['E_NO_THOUGHT', 'E_THOUGHT_WEAK'].includes(out?.code);
    const ok = expectedNoThought || (out?.ok !== false && !out?.code);
    results.push({
      tool: tool.name,
      status: ok ? 'ok' : 'fail',
      ms: Date.now() - t0,
      code: out?.code ?? '',
      text: String(out?.text ?? '').slice(0, 60),
    });
  } catch (e) {
    results.push({ tool: tool.name, status: 'throw', ms: Date.now() - t0, text: String(e?.message ?? e).slice(0, 120) });
  }
}

for (const r of results) {
  const mark = r.status === 'ok' ? '✔' : r.status === 'skip' ? '·' : '✘';
  console.log(`${mark} ${r.tool.padEnd(16)} ${String(r.ms ?? '').padStart(5)}ms  ${r.code ? r.code + ' ' : ''}${r.text ?? ''}`);
}
const bad = results.filter((r) => r.status === 'fail' || r.status === 'throw');
console.log(`\n工具 ${results.length} 个：ok ${results.filter((r) => r.status === 'ok').length} · skip ${results.filter((r) => r.status === 'skip').length} · 失败 ${bad.length}`);
if (bad.length) {
  console.log(JSON.stringify({ failures: bad, copy: tmp }, null, 2));
  process.exitCode = 1;
} else {
  fs.rmSync(tmp, { recursive: true, force: true });
}

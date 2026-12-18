// 一次跑完所有"接线类"检查。
process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
//
//   node scripts/audit.mjs
//
// 查的是小云报过的那几类问题，不是"功能对不对"：
//   ① execute 读了 args.X，但参数里没声明  → 传不进来，白写
//   ② 声明了参数，但 execute 从没读        → 同样是白写
//   ③ id 用 length/seq 拼，没有随机后缀    → 同毫秒撞号，被合并
//   ④ ALL_TOOLS / doctor / README 名单不一致 → 注册了也被挡
//   ⑤ 文档里写死的工具数跟实际对不上
//   ⑥ 每个工具都调一次（最小参数），看有没有运行时炸的

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const src = fs.readFileSync(path.join(ROOT, 'lib/dsh-plugin.mjs'), 'utf8');
const problems = [];
const SKIP = new Set(['parameters', 'properties', 'required', 'type', 'items', 'additionalProperties', 'enum']);

/* ── 解析每个工具 ── */
const tools = [];
for (const raw of src.split('tool({').slice(1)) {
  const nameM = raw.match(/name:\s*'([^']+)'/);
  if (!nameM) continue;
  const name = nameM[1];

  const pStart = raw.indexOf('parameters:');
  const pEnd = raw.indexOf('required:', pStart) > 0 ? raw.indexOf('required:', pStart) : raw.length;
  const region = pStart >= 0 ? raw.slice(pStart, pEnd) : '';
  const props = [...new Set([...region.matchAll(/(?:^|\n)\s{8,}([a-zA-Z][\w]*):\s*\{/g)].map((m) => m[1]))]
    .filter((p) => !SKIP.has(p));

  const body = raw.slice(raw.indexOf('async execute'));
  const used = [...new Set([...body.matchAll(/args\?\.([a-zA-Z][\w]*)/g)].map((m) => m[1]))].filter((u) => u !== 'id');

  tools.push({ name, props, used, body: raw });

  /* ① 用了没声明 */
  for (const u of used) if (!props.includes(u)) problems.push(`${name}: 读 args.${u} 但参数里没有`);
  /* ② 声明了没读 */
  // id 统一走 idOf(args)，不算没读
  for (const p of props) if (!['id', 'brainId'].includes(p) && !used.includes(p)) problems.push(`${name}: 声明了 ${p} 但从没读过`);
  /* ⑥ additionalProperties */
  if (!raw.includes('additionalProperties: false')) problems.push(`${name}: 没有 additionalProperties:false`);
}

/* ── ③ 撞 id ── */
const scanFiles = [
    'core/expectation.js', 'core/threads.js', 'core/heartbeat.js', 'core/memory.js',
    'store.js', 'index.js',
    ...fs.readdirSync(path.join(ROOT, 'lib')).filter((n) => n.endsWith('.mjs')).map((n) => 'lib/' + n),
  ];
  for (const f of scanFiles) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  for (const m of t.matchAll(/id:\s*`([^`]+)`/g)) {
    if (/(length|seq|count)\b/.test(m[1]) && !/(random|pid|uuid)/.test(m[1])) {
      problems.push(`${f}: id 可能撞号 → ${m[1]}`);
    }
  }
}

/* ── ④⑤ 名单与文档 ── */
const mod = await import(pathToFileURL(path.join(ROOT, 'lib/dsh-plugin.mjs')).href);
const doctor = fs.readFileSync(path.join(ROOT, 'lib/doctor.mjs'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
for (const t of mod.ALL_TOOLS) {
  if (!doctor.includes(t)) problems.push(`doctor 缺 ${t}`);
  if (!readme.includes(t)) problems.push(`README 缺 ${t}`);
}
for (const m of readme.matchAll(/(\d+)\s*个\*?\*?工具/g)) {
  if (Number(m[1]) !== mod.ALL_TOOLS.length && Number(m[1]) !== mod.ALL_TOOLS.length - 1) {
    problems.push(`README 写着 ${m[1]} 个工具（实际 ${mod.ALL_TOOLS.length}，kernel 少一个）`);
  }
}

/* ── ⑥ 每个工具真跑一次 ── */
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-audit-'));
  const roles = path.join(tmp, 'roles');
  fs.mkdirSync(roles, { recursive: true });
  fs.writeFileSync(path.join(roles, '鱼.md'), '你是鱼。\n- 我嘴硬。', 'utf8');

  const list = [];
  mod.apply({ tools: { register: (t) => list.push(t) }, logger: { info() {}, warn() {}, error() {} } }, {
    brainId: 'audit', dataDir: tmp, roleDir: roles, mode: 'full',
  });

  const MIN = {
  feiyu_init: { id: 'audit_new', cardText: '你是阿鱼，一条嘴硬但心软的鲸鱼。\n- 说话短，不客服腔。', cardName: '阿鱼' },
  feiyu_starmap: { action: 'status' },
  feiyu_coldstart: { action: 'questions' },
  feiyu_think: { text: '在吗' },
  feiyu_learn: { draft: '听着就累。总之早点睡。', final: '听着就累。谁惹的？', scene: '老爹说累' },
  feiyu_migrate: { action: 'status' },
  feiyu_virtue: { action: 'show' },
  feiyu_fantasy: { action: 'report' },
    feiyu_status: {}, feiyu_wake: {}, feiyu_observe: { text: '今天被夸了' }, feiyu_tick: {},
    feiyu_feel: { text: '被骂了', valence: -0.8 }, feiyu_capability: { action: 'list' },
    feiyu_calendar: { action: 'today' },
    feiyu_intent: { text: '在吗' }, feiyu_plan: { action: 'start', goal: '刷会儿抖音' },
    feiyu_pulse: {}, feiyu_act: { action: 'now' }, feiyu_emotion: { action: 'why' }, feiyu_mind: { action: 'list' }, feiyu_lint: {},
    feiyu_snapshot: { action: 'list' }, feiyu_diary: { action: 'read' }, feiyu_app: { action: 'screenshot' },
  };
  // 这两种 ok=false 是正常业务（没注册能力 / 今天没写日记），不算问题
  // 这些工具在空脑子下会老实返回 ok:false —— 只要不抛错就算通
const EXPECT_MAYFAIL = new Set(['feiyu_act']);
const EXPECTED_FAIL = new Set(['feiyu_plan', 'feiyu_diary', 'feiyu_status']);

  for (const t of list) {
    const args = MIN[t.name];
    if (!args) { problems.push(`${t.name}: 没有最小参数样例`); continue; }
    try {
      const r = await t.execute(args);
      if (!r || typeof r !== 'object') problems.push(`${t.name}: 返回不是对象`);
      else if (r.ok === false && !EXPECTED_FAIL.has(t.name) && !EXPECT_MAYFAIL.has(t.name)
        && !/角色卡|人设/.test(String(r.text ?? ''))) {
        problems.push(`${t.name}: ok=false → ${String(r.text ?? '').slice(0, 40)}`);
      }
    } catch (e) {
      problems.push(`${t.name}: 抛异常 → ${e.message.slice(0, 60)}`);
    }
  }
}

console.log(problems.length ? problems.map((p) => '  ✘ ' + p).join('\n') : '  ✔ 接线都通');
console.log(`\n工具 ${mod.ALL_TOOLS.length} 个；检查了 ${tools.length} 个 schema。`);
process.exit(problems.length ? 1 : 0);

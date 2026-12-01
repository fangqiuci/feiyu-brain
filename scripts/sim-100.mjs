// 100 条鱼，同一个场景，没有外物干扰。
//
// A 只变人设（6 个性格数字）
// B 人设 + 状态
// C 人设 + 状态 + **人格推出的口味**（不写卡，全靠 traits 投影）
//
// 看的是"不同想法的条数"。

import { motivation, DIMS } from '../core/need.js';
import { priorTaste } from '../core/apps.js';

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CAPS = [
  { name: 'douyin' }, { name: 'bilibili' }, { name: 'taobao' }, { name: 'live' },
  { name: 'send_message' }, { name: 'search' }, { name: 'music' }, { name: 'game' }, { name: 'novel' },
];

const TRAITS = ['活泼', '社交', '好奇', '懒', '敏感', '嘴硬'];

function persona(rng, i) {
  const t = {};
  // 给一点人格结构：不完全独立，像真人（活泼和社交正相关）
  t.活泼 = rng();
  t.社交 = Number(Math.min(1, Math.max(0, t.活泼 * 0.5 + rng() * 0.7)).toFixed(2));
  t.好奇 = rng();
  t.懒 = rng();
  t.敏感 = rng();
  t.嘴硬 = rng();
  for (const k of TRAITS) t[k] = Number(Number(t[k]).toFixed(2));
  return { id: i + 1, traits: t };
}

const fixedState = () => ({ boredom: 0.6, fatigue: 0.3, energy: 0.7 });
const randState = (rng) => ({
  boredom: Number(rng().toFixed(2)),
  fatigue: Number(rng().toFixed(2)),
  energy: Number(rng().toFixed(2)),
});

function run(rng, { stateOf, withTaste }) {
  const rows = [];
  for (let i = 0; i < 100; i += 1) {
    const p = persona(rng, i);
    const drive = stateOf(rng);
    const taste = withTaste ? priorTaste(p.traits) : {};
    const local = mulberry32(900000 + p.id);
    const m = motivation({
      traits: p.traits, affect: { p: 0, d: 0.5 }, drive, scene: 'idle',
      memory: { taste }, capabilities: CAPS, rng: local,
    });
    rows.push({
      id: p.id, traits: p.traits, taste, drive,
      tool: m.want?.tool ?? '不动',
      thought: m.want?.thought ?? (m.idle ?? '（只想着，没动）'),
      why: m.want?.why ?? m.note,
      top: m.top,
    });
  }
  return rows;
}

const dist = (rows, key) => {
  const m = new Map();
  for (const r of rows) m.set(r[key], (m.get(r[key]) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

const A = run(mulberry32(20261128), { stateOf: fixedState, withTaste: false });
const B = run(mulberry32(777), { stateOf: randState, withTaste: false });
const C = run(mulberry32(4242), { stateOf: randState, withTaste: true });

for (const [name, rows] of [
  ['A · 只变人设', A],
  ['B · 人设 + 状态', B],
  ['C · 人设 + 状态 + 人格推出的口味', C],
]) {
  const thoughts = new Set(rows.map((r) => r.thought));
  console.log(`\n════ ${name} ════`);
  console.log(`不同想法：${thoughts.size}/100   不同软件：${new Set(rows.map((r) => r.tool)).size} 种`);
  for (const [k, n] of dist(rows, 'tool')) console.log(`  ${String(k).padEnd(12)} ${String(n).padStart(3)}`);
}

console.log('\n════ C 组 20 个样本 ════\n');
for (const r of C.slice(0, 20)) {
  const t = TRAITS.map((k) => `${k}${Math.round(r.traits[k] * 10)}`).join(' ');
  const taste = Object.keys(r.taste).slice(0, 3).join('/') || '（没偏好）';
  console.log(`#${String(r.id).padStart(3)} ${t}  口味[${taste}]`);
  console.log(`     → ${r.thought}`);
}

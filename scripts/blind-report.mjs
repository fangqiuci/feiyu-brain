// 统计盲测导出文件：把 A/B 还原成「带脑子 / 只有人设卡」，算偏好率。
//
//   node scripts/blind-report.mjs feiyu-blind-xxx.json
//
// 输入是盲测 HTML 导出的 JSON（含 map: ab/ba）。
import fs from 'node:fs';

const file = process.argv[2];
if (!file) { console.error('用法：node scripts/blind-report.mjs <盲测导出.json>'); process.exit(2); }
const rows = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const metrics = ['like', 'memory', 'notService'];
const out = {};
for (const m of metrics) out[m] = { brain: 0, card: 0, tie: 0, missing: 0 };

for (const r of rows) {
  // map=ab：A=只有卡，B=带脑子；map=ba：A=带脑子，B=只有卡
  const brainSide = r.map === 'ba' ? 'A' : 'B';
  for (const m of metrics) {
    const v = r[m];
    if (!v) { out[m].missing += 1; continue; }
    if (v === '=') out[m].tie += 1;
    else if (v === brainSide) out[m].brain += 1;
    else out[m].card += 1;
  }
}

const pct = (n, d) => (d ? (n / d * 100).toFixed(1) + '%' : '—');
console.log(`样本 ${rows.length} 轮`);
for (const m of metrics) {
  const o = out[m];
  const judged = o.brain + o.card + o.tie;
  console.log(`${m.padEnd(11)} 带脑子 ${o.brain} (${pct(o.brain, judged)}) · 只有卡 ${o.card} (${pct(o.card, judged)}) · 平 ${o.tie} · 未评 ${o.missing}`);
}

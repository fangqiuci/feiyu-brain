#!/usr/bin/env node
// 人格漂移审计：对比 bornTraits，列出偏离超过阈值的特质。
import * as B from '../index.js';
const data = process.argv.includes('--data') ? process.argv[process.argv.indexOf('--data') + 1] : (process.env.FEIYU_DATA_DIR || '');
const id = process.argv.includes('--id') ? process.argv[process.argv.indexOf('--id') + 1] : 'default';
if (!data) { console.error('要给 --data'); process.exit(2); }
B.configure({ dataDir: data });
const b = B.ensureBrain(id);
const born = b.persona.bornTraits || {};
const now = b.persona.traits || {};
const rows = Object.keys(now).map((k) => ({ k, now: Number(now[k]) || 0, born: Number(born[k] ?? now[k]) || 0 }))
  .map((x) => ({ ...x, delta: x.now - x.born }))
  .sort((a, z) => Math.abs(z.delta) - Math.abs(a.delta));
const th = Number(process.argv.includes('--threshold') ? process.argv[process.argv.indexOf('--threshold') + 1] : 0.25);
console.log(`鱼 ${id} · 特质 ${rows.length} · 阈值 ${th}`);
for (const r of rows) {
  const mark = Math.abs(r.delta) >= th ? '⚠️' : '  ';
  console.log(`${mark} ${r.k.padEnd(8)} born=${r.born.toFixed(3)} now=${r.now.toFixed(3)} Δ=${r.delta >= 0 ? '+' : ''}${r.delta.toFixed(3)}`);
}
const bad = rows.filter((r) => Math.abs(r.delta) >= th);
console.log(`\n超过阈值 ${bad.length} 条${bad.length ? '，建议检查最近的经历/口味' : ''}`);

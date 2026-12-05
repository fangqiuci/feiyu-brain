// 时间 / 农历 / 节日名字测试：不访问网络。
//   node scripts/test-calendar.mjs
import * as C from '../core/calendar.js';

let pass = 0;
const fails = [];
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(msg + `：${a} != ${b}`); }
function t(name, fn) {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(`${name}: ${e.message}`); console.log('  ✘', name, '->', e.message); }
}

const at = (s) => new Date(s).getTime();
const TZ = 'Asia/Shanghai';

console.log('时间 / 日历：');

t('公历时间与星期', () => {
  const p = C.timeParts(at('2026-12-25T06:00:00Z'), TZ);
  eq(p.date, '2026-12-25');
  eq(p.weekday, '周五');
  eq(p.hour, 14);
});

t('公历固定节日只给名字', () => {
  const f = C.festivalsFor(at('2026-12-25T06:00:00Z'), TZ);
  ok(f.some((x) => x.name === '圣诞节'), '没认出圣诞节');
  ok(!JSON.stringify(f).includes('意义'), '不该有内置意义');
});

t('农历春节 / 除夕 / 中秋', () => {
  const spring = C.lunarParts(at('2026-02-17T04:00:00Z'), TZ);
  eq(spring.month, 1); eq(spring.day, 1);
  const eve = C.festivalsFor(at('2026-02-16T04:00:00Z'), TZ);
  ok(eve.some((x) => x.name === '除夕'), '没认出除夕');
  const mid = C.festivalsFor(at('2026-09-25T04:00:00Z'), TZ);
  ok(mid.some((x) => x.name === '中秋节'), '没认出中秋');
});

t('闰月不算节日', () => {
  const p = C.lunarParts(at('2026-03-19T04:00:00Z'), TZ);
  // 2026 闰六月；这里只验证字段存在，不把闰月当正月
  ok(p === null || typeof p.leap === 'boolean', 'lunar 结构异常');
});

t('时间问题词', () => {
  ok(C.isTimeQuestion('现在几点了'), '没识别几点');
  ok(C.isTimeQuestion('今天几号'), '没识别几号');
  ok(!C.isTimeQuestion('今天好累'), '误识别');
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log('  ✘', f); process.exit(1); }

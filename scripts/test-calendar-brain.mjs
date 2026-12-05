// 鱼脑里的时间/节日：注入、问一次、学习、持久化
//   node scripts/test-calendar-brain.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as B from '../index.js';

let pass = 0;
const fails = [];
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }
function t(name, fn) {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(`${name}: ${e.message}`); console.log('  ✘', name, '->', e.message); }
}
function fresh(id) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cal-'));
  B.configure({ dataDir: tmp });
  B.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。', cardName: '阿鱼' });
  B.forgetCache(id);
  return tmp;
}

const now = new Date('2026-12-25T06:00:00Z').getTime(); // 上海 14:00

console.log('鱼脑时间/节日：');

t('第一次唤醒带时间、今天、问意义', () => {
  const tmp = fresh('cal1');
  const w = B.wakeLine('cal1', { who: '爹', text: '在吗' }, { now, budget: 900 });
  ok(w.includes('【时间】2026-12-25 周五 14:00'), '时间不对：' + w.slice(0, 120));
  ok(w.includes('【今天】圣诞节'), '没认出圣诞节');
  ok(w.includes('【想问】圣诞节'), '没问意义');
  ok(w.includes('只知道名字'), '不该内置意义');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('同一天不重复问，也不重复塞时间', () => {
  const tmp = fresh('cal2');
  B.wakeLine('cal2', { who: '爹', text: '在吗' }, { now, budget: 900 });
  const w = B.wakeLine('cal2', { who: '爹', text: '在吗' }, { now: now + 60_000, budget: 900 });
  ok(!w.includes('【想问】'), '重复追问');
  ok(!w.includes('【今天】'), '重复塞今天');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('教了意义后知道这个日子', () => {
  const tmp = fresh('cal3');
  const r = B.teachCalendar('cal3', { name: '圣诞节', meaning: '家里人一起吃饭的日子', now });
  ok(r.ok, '教失败');
  const c = B.calendarToday('cal3', { now });
  const f = c.festivals.find((x) => x.name === '圣诞节');
  eq(f?.meaning, '家里人一起吃饭的日子');
  B.forgetCache('cal3');
  const c2 = B.calendarToday('cal3', { now });
  eq(c2.festivals.find((x) => x.name === '圣诞节')?.meaning, '家里人一起吃饭的日子', '重启后丢了');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('pending 后下一句像回答才学，不像就不收', () => {
  const tmp = fresh('cal4');
  const b = B.ensureBrain('cal4');
  b.calendar.pending = { date: '2026-12-25', name: '圣诞节', askedAt: Date.now() };
  B.observe('cal4', { who: '爹', text: '今天好累' });
  ok(!B.calendarToday('cal4', { now }).festivals.find((x) => x.name === '圣诞节')?.meaning, '把无关话当意义');
  b.calendar.pending = { date: '2026-12-25', name: '圣诞节', askedAt: Date.now() };
  B.observe('cal4', { who: '爹', text: '家里一起吃饭的日子' });
  eq(B.calendarToday('cal4', { now }).festivals.find((x) => x.name === '圣诞节')?.meaning, '家里一起吃饭的日子');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('用户问时间时，不跨天也会给时间', () => {
  const tmp = fresh('cal5');
  B.wakeLine('cal5', { who: '爹', text: '在吗' }, { now, budget: 900 });
  const w = B.wakeLine('cal5', { who: '爹', text: '现在几点了' }, { now: now + 60_000, budget: 900 });
  ok(w.includes('【时间】'), '问时间没给时间');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('用户自定义的日子也会出现在日历里', () => {
  const tmp = fresh('cal6');
  B.teachCalendar('cal6', { date: '2026-12-26', name: '自定义节', meaning: '她自己的日子', now });
  const c = B.calendarToday('cal6', { now: new Date('2026-12-26T06:00:00Z').getTime() });
  eq(c.festivals.find((x) => x.name === '自定义节')?.meaning, '她自己的日子');
  fs.rmSync(tmp, { recursive: true, force: true });
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log('  ✘', f); process.exit(1); }

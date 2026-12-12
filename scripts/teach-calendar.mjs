// B8：教她一个节日的意义（知识只能教，不能编）。
//
//   node scripts/teach-calendar.mjs --data <dir> --id cici --date 2027-01-01 --name 元旦 --meaning "一年第一天，通常休息"
//
// 选项：
//   --once       只认这一年（默认 yearly）
//   --data <dir> 数据目录（默认环境变量 FEIYU_DATA_DIR 或 ~/.feiyu-brain/state）
//   --id <id>    鱼 id（默认 default）

import * as brain from '../index.js';

const args = process.argv.slice(2);
const pick = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? String(args[i + 1] ?? '') : '';
};

if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：node scripts/teach-calendar.mjs --data <dir> --id cici --date 2027-01-01 --name 元旦 --meaning "一年第一天，通常休息" [--once]');
  process.exit(0);
}

const dataDir = pick('--data') || process.env.FEiyu_DATA_DIR || process.env.FEIYU_DATA_DIR || '';
const id = pick('--id') || 'default';
const date = pick('--date');
const name = pick('--name');
const meaning = pick('--meaning');
const recurrence = args.includes('--once') ? 'once' : 'yearly';

if (!date || !name || !meaning) {
  console.error('缺少 --date / --name / --meaning（意义必须由人给，工具不编）');
  process.exit(2);
}

if (dataDir) brain.configure({ dataDir });
const r = brain.teachCalendar(id, { date, name, meaning, recurrence });
console.log(JSON.stringify(r, null, 2));
console.log(r?.ok === false ? '❌ 没教成' : '✔ 教会了：' + name);
process.exit(r?.ok === false ? 1 : 0);

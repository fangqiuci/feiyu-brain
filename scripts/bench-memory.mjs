// 量一遍记忆的底，给「已知限制」一个当期数字，别拿 2.6 的老数据当现在。
//
//   node scripts/bench-memory.mjs [--n 300]
//
// 输出：observe 速度（ms/条）、单条占盘大小、100 年体积投影、默认唤醒长度。
// 只写临时目录，不碰真实鱼。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : fallback;
};
const N = Math.max(20, arg('n', 300));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-bench-'));
process.env.FEIYU_DATA_DIR = tmp;

const brain = await import('../index.js');
brain.configure({ dataDir: tmp });
try {
  brain.createBrain({ id: 'default', dataDir: tmp, cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。', cardName: '阿鱼' });
} catch { /* 已存在 */ }

const dirBytes = (dir) => {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirBytes(abs);
    else total += fs.statSync(abs).size;
  }
  return total;
};

const before = dirBytes(tmp);
const t0 = performance.now();
for (let i = 0; i < N; i += 1) {
  brain.observe('default', {
    who: '阿肥',
    text: `第 ${i + 1} 条：今天在群里聊到猫，有人说想养一只橘猫，我说养猫要铲屎。`,
    app: 'bench',
    kind: '闲聊',
    reaction: i % 2 ? 0.2 : -0.1,
  });
}
const elapsed = performance.now() - t0;
const after = dirBytes(tmp);

const episodes = brain.snapshot('default').memory.episodes;
const bytesPerEpisode = episodes > 0 ? (after - before) / episodes : 0;
// 100 年体积按两个密度算：每天 1 条（安静）和每天 50 条（热闹群）。
const hundredYear = (perDay) => +(bytesPerEpisode * perDay * 365 * 100 / 1024 / 1024).toFixed(1);

const wake = brain.wakeLine('default', { text: '在吗' });
const wakeLen = String(wake?.text ?? wake ?? '').length;

console.log(JSON.stringify({
  episodes,
  observeMsPerItem: +(elapsed / N).toFixed(2),
  bytesPerEpisode: Math.round(bytesPerEpisode),
  hundredYearMB: { perDay1: hundredYear(1), perDay50: hundredYear(50) },
  wakeChars: wakeLen,
  wakeBudgetChars: 700,
  dirKB: Math.round(after / 1024),
}, null, 2));

fs.rmSync(tmp, { recursive: true, force: true });

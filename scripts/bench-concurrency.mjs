// 多进程同时写同一只鱼，看到底丢不丢。旧账里记的是「30 进程并发丢 0.07%」。
//
//   node scripts/bench-concurrency.mjs [--procs 30] [--each 10]
//
// 每个子进程自己 import 一次脑、往同一个 dataDir 写 N 条经历；
// 父进程最后从盘上数真实落库条数（不信内存缓存），跟理论值比。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BRAIN_ENTRY = pathToFileURL(path.join(HERE, '..', 'index.js')).href;
const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : fallback;
};
const PROCS = Math.max(2, arg('procs', 30));
const EACH = Math.max(1, arg('each', 10));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-conc-'));
const brain = await import('../index.js');
brain.configure({ dataDir: tmp });
try {
  brain.createBrain({ id: 'default', dataDir: tmp, cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。', cardName: '阿鱼' });
} catch { /* 已存在 */ }

const worker = `
process.env.FEIYU_DATA_DIR = ${JSON.stringify(tmp)};
const brain = await import(${JSON.stringify(BRAIN_ENTRY)});
brain.configure({ dataDir: ${JSON.stringify(tmp)} });
const tag = process.argv[2];
for (let i = 0; i < ${EACH}; i += 1) {
  brain.observe('default', { who: '并发' + tag, text: '并发测试 ' + tag + '-' + i, app: 'concurrency', kind: '测试' });
}
`;

const runOne = (tag) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', worker, tag], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d) => { err += String(d); });
  child.on('close', (code) => resolve({ code, err }));
});

const results = await Promise.all(Array.from({ length: PROCS }, (_, i) => runOne(String(i))));
const failed = results.filter((r) => r.code !== 0);

// 从盘上数：brain.json 的 episodes + 年档里属于并发测试的行。
const brainDir = path.join(tmp, 'brains', 'default');
const onDisk = (() => {
  let n = 0;
  const doc = JSON.parse(fs.readFileSync(path.join(brainDir, 'brain.json'), 'utf8'));
  n += (doc.memory?.episodes ?? []).filter((e) => e?.app === 'concurrency').length;
  const yearsDir = path.join(brainDir, 'years');
  if (fs.existsSync(yearsDir)) {
    for (const name of fs.readdirSync(yearsDir)) {
      for (const line of fs.readFileSync(path.join(yearsDir, name), 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
          const row = JSON.parse(line);
          if (row?.app === 'concurrency') n += 1;
        } catch { /* 半行：并发写断在中间 */ }
      }
    }
  }
  return n;
})();

const expected = PROCS * EACH;
const loss = expected - onDisk;

console.log(JSON.stringify({
  procs: PROCS,
  each: EACH,
  expected,
  onDisk,
  lost: loss,
  lossPct: +(loss / expected * 100).toFixed(2),
  childFailures: failed.length,
  firstError: failed[0]?.err?.split('\n').slice(0, 2).join(' ') ?? '',
}, null, 2));

fs.rmSync(tmp, { recursive: true, force: true });
process.exitCode = failed.length ? 1 : 0;

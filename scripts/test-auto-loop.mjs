// 8 块里的本地自循环：pulse / settle / 日记素材 / learn-queue
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runAutoTick, consumeLearnQueue } from '../lib/auto-loop.mjs';

let pass = 0;
const fails = [];
function t(name, fn) {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '->', e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autoloop-'));
const counts = { pulse: 0, settle: 0 };
const brainObj = {
  meta: {}, memory: { episodes: [] },
  ensureBrain: () => brainObj,
  pulse: () => { counts.pulse += 1; return { ok: true }; },
  settleBrain: () => { counts.settle += 1; return { ok: true }; },
  diaryDigest: () => ({ text: '今天的素材' }),
  learnTurn: (id, x) => { brainObj.learned = [...(brainObj.learned ?? []), x]; return { saved: true }; },
};
console.log('自动循环：');

t('tick 跑 pulse/settle/日记/能力', () => {
  const out = runAutoTick(brainObj, { dataDir: tmp, id: 'auto', now: new Date('2026-12-07T22:30:00+08:00').getTime() });
  eq(counts.pulse, 1);
  eq(counts.settle, 1);
  ok(out.diary === '2026-12-07', '日记日期不对');
  ok(fs.existsSync(path.join(tmp, 'brains', 'auto', 'days', '2026-12-07.md.digest.md')), '日记素材没落盘');
});

t('learn-queue 被消费，坏行保留', () => {
  const q = path.join(tmp, 'learn-queue.jsonl');
  fs.writeFileSync(q, [
    JSON.stringify({ draft: '总之早点睡', final: '谁惹的？', scene: '累' }),
    '{坏行',
    JSON.stringify({ draft: '一样', final: '一样' }),
  ].join('\n') + '\n', 'utf8');
  const r = consumeLearnQueue(brainObj, { dataDir: tmp, id: 'auto' });
  eq(r.consumed, 1);
  eq(brainObj.learned.length, 1);
  ok(fs.existsSync(q), '坏行/无差分不应删除队列');
  const left = fs.readFileSync(q, 'utf8').trim().split(/\n/);
  eq(left.length, 2);
});

t('空队列不报错', () => {
  fs.rmSync(path.join(tmp, 'learn-queue.jsonl'), { force: true });
  eq(consumeLearnQueue(brainObj, { dataDir: tmp, id: 'auto' }).consumed, 0);
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

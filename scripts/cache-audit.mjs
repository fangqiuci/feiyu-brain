// 3.4.1 成本巡检：从 DSH 会话日志读 cache hit / 低命中请求。
//   node scripts/cache-audit.mjs
//   node scripts/cache-audit.mjs --file <session.v4.jsonl.zstd>
// 只读，不发任何网络请求。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

if (typeof zlib.zstdDecompressSync !== 'function') {
  console.error('cache-audit 需要 Node 22.15+（zlib.zstdDecompressSync）；当前：' + process.version);
  process.exit(1);
}

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : '';
};
const findLatest = () => {
  const root = path.join(os.homedir(), '.dsh', 'sessions');
  const found = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'session.v4.jsonl.zstd') found.push(p);
    }
  };
  try { walk(root); } catch { /* 没有会话 */ }
  return found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || '';
};

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
function* frames(buf) {
  let pos = 0;
  while (pos < buf.length) {
    if (buf.indexOf(MAGIC, pos) !== pos) {
      pos = buf.indexOf(MAGIC, pos + 1);
      if (pos < 0) return;
    }
    let end = buf.indexOf(MAGIC, pos + 4);
    let done = false;
    while (end !== -1) {
      try { yield zlib.zstdDecompressSync(buf.subarray(pos, end)); done = true; pos = end; break; } catch { end = buf.indexOf(MAGIC, end + 4); }
    }
    if (!done) {
      if (end === -1) { try { yield zlib.zstdDecompressSync(buf.subarray(pos)); } catch { /* 截断尾帧 */ } }
      return;
    }
  }
}

const file = arg('--file') || findLatest();
if (!file) { console.error('找不到 DSH session.v4.jsonl.zstd；用 --file 指定'); process.exit(1); }

const usages = [];
let recentCompaction = 0;
let seq = 0;
for (const chunk of frames(fs.readFileSync(file))) {
  for (const line of chunk.toString('utf8').split('\n')) {
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    seq++;
    if (/^compaction\//.test(r.type)) recentCompaction = 8;
    else if (r.type !== 'assistant/message') recentCompaction = Math.max(0, recentCompaction - 1);
    if (r.type !== 'assistant/message' || !r.data?.usage) continue;
    const u = r.data.usage;
    const input = Number(u.inputTokens ?? 0);
    const cache = Number(u.cacheReadTokens ?? 0);
    const total = Number(u.totalTokens ?? 0);
    const ratio = cache / (input + cache + Number(u.cacheWriteTokens ?? 0) || 1) * 100;
    usages.push({ input, cache, total, ratio, afterCompaction: recentCompaction > 0 });
    if (ratio < 70) recentCompaction = 0;
  }
}
const sum = (list) => list.reduce((s, x) => ({ input: s.input + x.input, cache: s.cache + x.cache, total: s.total + x.total }), { input: 0, cache: 0, total: 0 });
const pct = (s) => s.cache / (s.input + s.cache || 1) * 100;
const all = sum(usages);
const low = usages.filter((x) => x.ratio < 70);
console.log(`file: ${file}`);
console.log(`requests: ${usages.length}`);
console.log(`all: cache ${pct(all).toFixed(2)}%  uncached input ${all.input}  total ${all.total}`);
console.log(`last300: cache ${pct(sum(usages.slice(-300))).toFixed(2)}%`);
console.log(`last50: cache ${pct(sum(usages.slice(-50))).toFixed(2)}%`);
console.log(`low<70: ${low.length}  uncached ${low.reduce((s, x) => s + x.input, 0)}  afterCompaction ${low.filter((x) => x.afterCompaction).length}`);
console.log('低命中通常是 DSH compaction/prune 重写前缀，或空闲后 cache TTL 过期；不是鱼脑唤醒本身。');

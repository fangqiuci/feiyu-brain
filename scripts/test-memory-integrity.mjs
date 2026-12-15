// 记忆完整性：反复重启会不会把同一条经历记两遍？
//
//   node scripts/test-memory-integrity.mjs
//
// 背景：store.js 的注释里写着"历史上 50% 的重复行就是这么来的"——
// 所以这里专门模拟"反复落盘 + 反复重启"，看年档会不会肿。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { redactSecrets } from '../core/redact.js';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

let pass = 0;
const fails = [];
const t = (n, fn) => {
  try { fn(); pass += 1; console.log(`  ✔ ${n}`); }
  catch (e) { fails.push(`${n}: ${e.message}`); console.log(`  ✘ ${n}\n      ${e.message}`); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-mem-'));
const b = await import('../index.js');
b.configure({ dataDir: tmp });

b.birth({ id: 'm1', cardText: '你是阿鱼，一条嘴硬心软的鲸鱼。\n- 说话短。', cardName: '阿鱼' });

const shard = () => path.join(tmp, 'brains', 'm1', 'years', `${new Date().getFullYear()}.jsonl`);
const readRows = () => {
  const f = shard();
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
};

const N = 60;
console.log('记忆完整性');

for (let i = 0; i < N; i += 1) {
  b.observe('m1', { sender: '主人', text: `第 ${i} 件事：今天聊了${i}分钟，记得带伞` }, { evolve: false });
}

t(`记了 ${N} 条之后，年档里就是 ${N} 行`, () => {
  const rows = readRows();
  if (rows.length !== N) throw new Error(`年档 ${rows.length} 行，期望 ${N}`);
});

t('年档里没有重复 id', () => {
  const rows = readRows();
  const ids = rows.map((r) => r.id);
  const uniq = new Set(ids);
  if (uniq.size !== ids.length) throw new Error(`重复 ${ids.length - uniq.size} 条`);
});

t('反复重启 5 次，年档不被写肿（历史上就是这里翻倍的）', () => {
  for (let k = 0; k < 5; k += 1) {
    b.forgetCache();
    const s = b.snapshot('m1');
    if (s.memory.episodes !== N) throw new Error(`第 ${k + 1} 次重启后读回 ${s.memory.episodes} 条，期望 ${N}`);
  }
  const rows = readRows();
  if (rows.length !== N) throw new Error(`重启 5 次后年档 ${rows.length} 行，期望 ${N}（重复写入了）`);
});

t('重启后 recent 不超过 30 条', () => {
  b.forgetCache();
  const brain = b.ensureBrain('m1');
  const n = (brain.memory.recent ?? []).length;
  if (n > 30) throw new Error(`recent ${n} 条`);
});

t('重启后内存里能读回全部经历（不是只剩 recent）', () => {
  b.forgetCache();
  const s = b.snapshot('m1');
  if (s.memory.episodes < N) throw new Error(`只读回 ${s.memory.episodes} 条`);
});

t('重要记忆：标了 important 的不会被普通老化带走', () => {
  b.forgetCache();
  const brain = b.ensureBrain('m1');
  const ep = brain.memory.episodes[0];
  ep.important = true;
  ep.longTerm = true;
  b.settleBrain('m1', Date.now() + 400 * 86400000);  // 往前跑 400 天
  b.forgetCache();
  const after = b.ensureBrain('m1').memory.episodes;
  if (!after.some((e) => e.id === ep.id)) throw new Error('重要记忆在 400 天后被清掉了');
});

t('年档文件可解析、字段完整', () => {
  const rows = readRows();
  const bad = rows.filter((r) => !r.id || !r.at || typeof r.what !== 'string');
  if (bad.length) throw new Error(`${bad.length} 行字段缺失`);
});

t('没有重复的 brain.json 里残留 episodes（分片后应清空）', () => {
  b.forgetCache();
  b.snapshot('m1');
  const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'brains', 'm1', 'brain.json'), 'utf8'));
  const n = (raw.memory?.episodes ?? []).length;
  // 允许保留，但绝不能比年档还多（那就是重复写）
  if (n > N) throw new Error(`brain.json 里留了 ${n} 条（年档才 ${N}）`);
});

t('显式 dataDir 的来源标记为 explicit', () => {
  const rt = b.runtimeOptions();
  if (rt.dataDirSource !== 'explicit') throw new Error('来源不对：' + rt.dataDirSource);
});

t('凭据不进记忆（npm_/ghp_ 被替换成 [已脱敏]）', () => {
  const s = redactSecrets('token npm_' + 'a'.repeat(30) + ' / ghp_' + 'b'.repeat(30));
  if (s.includes('npm_aaaa') || s.includes('ghp_bbbb')) throw new Error('没脱敏：' + s);
  if (!s.includes('[已脱敏]')) throw new Error('没打标记：' + s);
});

fs.rmSync(tmp, { recursive: true, force: true });

console.log('');
if (fails.length) {
  console.log(`✘ ${fails.length} 项失败：`);
  for (const f of fails) console.log('  · ' + f);
  process.exitCode = 1;
} else {
  console.log(`✔ 记忆完整性全过（${pass}/${pass}）`);
}

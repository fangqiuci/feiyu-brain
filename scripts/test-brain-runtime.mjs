// 大脑运行时长测：在临时目录跑多日 pulse/settle/observe/wake/plan，
// 不碰真实 default 鱼。目标是抓“单测过、连续运行才炸”的问题。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

import * as B from '../index.js';
import { runAutoTick } from '../lib/auto-loop.mjs';

const DAY = 24 * 60 * 60 * 1000;
const DAYS = Math.max(1, Math.min(2000, Number(process.env.FEIYU_RUNTIME_DAYS) || 45));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-brain-runtime-'));
const id = 'runtime';
B.configure({ dataDir: tmp, roleDir: path.join(tmp, 'roles') });
B.createBrain({
  id,
  dataDir: tmp,
  roleDir: path.join(tmp, 'roles'),
  cardText: '你是阿鱼，一条嘴硬但心软的鲸鱼。\n- 说话短，不客服腔。\n- 被怼会顶回去。\n- 喜欢解压视频。',
  cardName: '阿鱼',
  address: '老爹',
});

const cues = [
  '今天有点累', '你嘴真硬', '刷到一个驴蹄子', '想听歌', '晚安',
  '陪我聊会儿', '工作被骂了', '你记得我喜欢什么吗', '别装傻', '在吗',
];
let bad = 0;
const fail = (msg) => { bad += 1; console.error('✘', msg); };

for (let d = 0; d < 45; d += 1) {
  const now = Date.now() + d * DAY;
  const cue = cues[d % cues.length];
  try {
    const obs = B.observe(id, {
      who: '老爹',
      text: cue,
      feel: d % 3 === 0 ? '有点累' : '',
      via: 'runtime-test',
    });
    if (!obs || obs.rejected) fail(`day ${d} observe rejected: ${JSON.stringify(obs)}`);
  } catch (e) { fail(`day ${d} observe 抛错: ${e.message}`); }

  try { B.feel(id, { text: cue, valence: (d % 5 - 2) / 4, intensity: 0.5 }); }
  catch (e) { fail(`day ${d} feel 抛错: ${e.message}`); }

  try { B.pulse(id, { scene: d % 7 === 0 ? 'late_night' : 'idle', now }); }
  catch (e) { fail(`day ${d} pulse 抛错: ${e.message}`); }

  try { B.settleBrain(id, now); }
  catch (e) { fail(`day ${d} settle 抛错: ${e.message}`); }

  try {
    const w = B.wakeLine(id, { text: cue }, { budget: 700 });
    if (!w || w.length > 1200) fail(`day ${d} wake 长度异常 ${w?.length}`);
    if (B.looksLikePromptNoise(w)) fail(`day ${d} wake 含 prompt 噪音`);
  } catch (e) { fail(`day ${d} wake 抛错: ${e.message}`); }

  try {
    const p = B.startPlan(id, { goal: '刷会儿短视频', maxSteps: 3 });
    if (!p.ok && p.code !== 'E_NO_CAPABILITY') fail(`day ${d} plan 异常 ${JSON.stringify(p).slice(0, 80)}`);
  } catch (e) { fail(`day ${d} plan 抛错: ${e.message}`); }
}

try {
  const r = runAutoTick(B, { id, dataDir: tmp, now: Date.now() + 46 * DAY });
  if (r?.skipped) fail(`autoTick skipped: ${r.skipped}`);
} catch (e) { fail(`runAutoTick 抛错: ${e.message}`); }

const s = B.snapshot(id);
const eps = B.ensureBrain(id).memory.episodes ?? [];
if (s.invariants.length) fail(`不变量违规 ${JSON.stringify(s.invariants)}`);
if (!Number.isFinite(s.weights.totalWeight)) fail('权重不是有限数');
if (s.memory.episodes < 1) fail('多日后没有经历');
if (eps.some((e) => B.looksLikePromptNoise(e.what || ''))) fail('经历里仍有 prompt 噪音');

console.log(JSON.stringify({
  ok: bad === 0,
  failures: bad,
  episodes: s.memory.episodes,
  cards: s.memory.cards,
  formerSelves: s.memory.formerSelves,
  emotionWords: s.emotion.words,
  invariants: s.invariants,
  dataDir: tmp,
}, null, 2));
if (bad) process.exit(1);

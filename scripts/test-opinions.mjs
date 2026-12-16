// 3.1 观点层压力测试：合并、淘汰、压缩、多进程。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import * as brain from '../index.js';
import * as T from '../core/thinking.js';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '\n      ' + e.message); }
};
const ok = (v, msg) => { if (!v) throw new Error(msg || '断言失败'); };

console.log('\n── 观点合并/淘汰/压缩 ──');

t('mergeThinking：stale 不会被 active 复活', () => {
  const base = { thinking: { experiences: [], principles: [], opinions: [{ id: 'op_restraint', axis: 'restraint', rule: 'x', scope: ['猫'], basis: ['p1', 'p2'], count: 2, confidence: 0.6, status: 'active', at: 1 }], metrics: {}, profile: {} } };
  const inc = { thinking: { experiences: [], principles: [], opinions: [{ id: 'op_restraint', axis: 'restraint', rule: 'x', scope: ['猫'], basis: ['p1', 'p2'], count: 2, confidence: 0.6, status: 'stale', at: 2 }], metrics: {}, profile: {} } };
  const m = T.mergeThinking(base.thinking, inc.thinking);
  ok(m.opinions.length === 1, '观点丢了');
  ok(m.opinions[0].status === 'stale', '被复活了：' + m.opinions[0].status);
});

t('原则退役 → 观点降级', () => {
  const b = { thinking: { experiences: [], principles: [
    { id: 'p1', rule: '说完就停，别总结', scope: ['猫'], status: 'active', confidence: 0.7, evidence: [], count: 3 },
    { id: 'p2', rule: '别客服腔', scope: ['猫'], status: 'active', confidence: 0.7, evidence: [], count: 3 },
  ], opinions: [{ id: 'op_restraint', axis: 'restraint', rule: 'x', scope: ['猫'], basis: ['p1', 'p2'], count: 2, confidence: 0.7, status: 'active', at: 1 }], metrics: {}, profile: {} } };
  for (const p of b.thinking.principles) p.status = 'stale';
  T.consolidateOpinions(b);
  ok(b.thinking.opinions[0].status === 'stale', '观点没降级');
});

t('观点上限 30（自动压缩）', () => {
  const b = { thinking: { experiences: [], principles: [], opinions: [], metrics: {}, profile: {} } };
  for (let i = 0; i < 35; i += 1) b.thinking.opinions.push({ id: 'op_' + i, axis: 'x' + i, rule: 'r' + i, scope: [], basis: [], count: 1, confidence: 0.5, status: 'active', at: i });
  T.consolidateOpinions(b);
  ok(b.thinking.opinions.length <= 30, '观点超过 30：' + b.thinking.opinions.length);
});

t('观点按 scope 分组，不再永远 3 句常量', () => {
  const b = { thinking: { experiences: [], principles: [
    { id: 'p1', rule: '说完就停，别总结', scope: ['猫'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
    { id: 'p2', rule: '别客服腔', scope: ['猫'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
    { id: 'p3', rule: '说短一点', scope: ['工作'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
    { id: 'p4', rule: '别列点', scope: ['工作'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
  ], opinions: [], metrics: {}, profile: {} } };
  T.consolidateOpinions(b);
  ok(b.thinking.opinions.length >= 2, '只有 ' + b.thinking.opinions.length + ' 条观点');
  ok(b.thinking.opinions.some((o) => o.rule.includes('猫')), '没有猫情境的观点');
  ok(b.thinking.opinions.some((o) => o.rule.includes('工作')), '没有工作情境的观点');
});

t('重叠 bigram 不会复制成多条同文案观点，id 是 ASCII', () => {
  const b = { thinking: { experiences: [], principles: [
    { id: 'p1', rule: '说完就停，别总结', scope: ['成说', '说流', '流程', '程太', '太线'], status: 'active', confidence: 0.8, evidence: [], count: 2 },
    { id: 'p2', rule: '别列点，用口语', scope: ['成说', '说流', '流程', '程太', '太线'], status: 'active', confidence: 0.8, evidence: [], count: 2 },
  ], opinions: [], metrics: {}, profile: {} } };
  T.consolidateOpinions(b);
  const same = b.thinking.opinions.filter((o) => o.rule.includes('说完就停'));
  ok(same.length <= 1, '同一原则集合生成了 ' + same.length + ' 条同文案观点');
  for (const o of b.thinking.opinions) {
    ok(!/%/.test(o.id), 'id 还有 URL 编码：' + o.id);
    ok(/^[a-z0-9_]+$/i.test(o.id), 'id 不是 ASCII：' + o.id);
  }
});

t('原则/观点会随时间衰减，不是只增不减', () => {
  const b = { thinking: { experiences: [
    { id: 'e1', move: '说完就停，别总结', moves: ['说完就停，别总结'], keys: ['猫'], status: 'active', confidence: 0.5, at: 1 },
    { id: 'e2', move: '别客服腔', moves: ['别客服腔'], keys: ['猫'], status: 'active', confidence: 0.5, at: 1 },
  ], principles: [
    { id: 'p1', rule: '说完就停，别总结', scope: ['猫'], evidence: ['e1', 'e2'], count: 2, confidence: 0.8, status: 'active', at: 1 },
    { id: 'p2', rule: '别客服腔', scope: ['猫'], evidence: ['e1', 'e2'], count: 2, confidence: 0.8, status: 'active', at: 1 },
  ], opinions: [], metrics: {}, profile: {} } };
  T.consolidateOpinions(b);
  for (const o of b.thinking.opinions) o.at = 1;
  T.evolveThinking(b, { now: 400 * 86400000 });
  ok(b.thinking.principles[0].confidence < 0.8, '原则没衰减');
  const active = b.thinking.opinions.filter((o) => o.status === 'active');
  ok(active.length > 0, '没有 active 观点可衰减');
  ok(active.every((o) => Number(o.confidence) < 0.8), '观点没衰减');
});

t('观点命中时不再把构成它的原则重复注回来', () => {
  const b = {
    thinking: {
      experiences: [],
      principles: [
        { id: 'p1', rule: '用口语连起来，别列点', scope: ['成说'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
        { id: 'p2', rule: '说短一点，别铺满', scope: ['成说'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
      ],
      opinions: [{
        id: 'op_restraint', axis: 'restraint', rule: '在「成说」这类情境里，她更愿意用口语连起来、别列点。',
        scope: ['成说'], basis: ['p1', 'p2'], count: 2, confidence: 0.8, status: 'active', at: 1,
      }],
      metrics: {}, profile: {},
    },
  };
  const out = T.retrieveThinking(b, '成说', 2);
  ok(out.some((x) => x.id === 'op_restraint'), '观点没被选出');
  ok(!out.some((x) => x.id === 'p1' || x.id === 'p2'), '观点已经包含的原则被重复注入');
});

t('观点/原则不能把经验预算吃光（至少留一格）', () => {
  const b = {
    thinking: {
      experiences: [{
        id: 'e1', status: 'active', scene: '成说流程太绕', keys: ['成说'], confidence: 0.9,
        at: Date.now(), move: '多说一句',
      }],
      principles: [
        { id: 'p1', rule: '用口语连起来，别列点', scope: ['成说'], status: 'active', confidence: 0.7, evidence: [], count: 2 },
      ],
      opinions: [{
        id: 'op_restraint', axis: 'restraint', rule: '在「成说」这类情境里，她更愿意用口语连起来、别列点。',
        scope: ['成说'], basis: ['p1', 'p2'], count: 2, confidence: 0.8, status: 'active', at: 1,
      }],
      metrics: {}, profile: {},
    },
  };
  const out = T.retrieveThinking(b, '成说', 2);
  ok(out.some((x) => x.id === 'op_restraint'), '观点没被选出');
  ok(out.some((x) => x.id === 'e1'), '经验被观点/原则挤掉了');
});

t('观点命中后，同名经验（含 basis 的证据经验）不能再补上来', () => {
  const b = {
    thinking: {
      experiences: [{
        id: 'e1', status: 'active', scene: '成说流程太绕', keys: ['成说'], confidence: 0.8, at: Date.now(),
        move: '说短一点，别铺满', evidence: [],
      }],
      principles: [{
        id: 'p1', rule: '说短一点，别铺满', scope: ['成说'], status: 'active', confidence: 0.8,
        evidence: ['e1'], count: 2, at: 1,
      }],
      opinions: [{
        id: 'op_short', axis: 'restraint', rule: '在「成说」这类情境里，她更愿意说短一点，别铺满。',
        scope: ['成说'], basis: ['p1'], count: 2, confidence: 0.8, status: 'active', at: 1,
      }],
      metrics: {}, profile: {},
    },
  };
  const out = T.retrieveThinking(b, '成说', 2);
  ok(out.some((x) => x.id === 'op_short'), '观点没选中');
  ok(!out.some((x) => x.id === 'p1' || x.id === 'e1'), '同名经验/原则又补上来了');
});

console.log('\n── 多进程观点不丢 ──');

const cases = [
  ['总之早点睡，希望能帮到你。', '谁惹的？'],
  ['1. 别熬夜\n2. 早点睡', '谁惹的？'],
  ['很高兴为您服务，请问还有什么可以帮您？', '谁惹的？'],
];

const child = `
import fs from 'node:fs';
import path from 'node:path';
import * as B from './index.js';
const [tmp, tag] = process.argv.slice(1);
B.configure({ dataDir: tmp });
const cases = ${JSON.stringify(cases)};
for (let c = 0; c < cases.length; c += 1) {
  for (let i = 0; i < 3; i += 1) {
    B.learnTurn('co', { draft: cases[c][0], final: cases[c][1], scene: '猫猫' + tag + '-' + c + '-' + i, model: 'V4.1' });
  }
}
`;

const run = (tmp, tag) => new Promise((resolve, reject) => {
  const c = spawn(process.execPath, ['--input-type=module', '-e', child, tmp, tag], { stdio: 'pipe' });
  let err = '';
  c.stderr.on('data', (x) => { err += x; });
  c.on('exit', (n) => (n === 0 ? resolve() : reject(new Error(err.slice(0, 200)))));
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opinion-conc-'));
brain.configure({ dataDir: tmp });
brain.createBrain({ id: 'co', dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬', cardName: '阿鱼' });

try {
  await Promise.all(Array.from({ length: 10 }, (_, i) => run(tmp, 'p' + i)));
  brain.forgetCache('co');
  brain.configure({ dataDir: tmp });
  const th = brain.thinkingOf('co');
  ok(th.principles.length >= 1, '原则丢了');
  ok(th.opinions.length >= 1, '观点丢了');
  console.log('  ✔ 10 进程 × 9 轮：原则 ' + th.principles.length + ' · 观点 ' + th.opinions.length);
  pass += 1;
} catch (e) {
  fails.push('多进程观点: ' + e.message);
  console.log('  ✘ 多进程观点:', e.message);
}

console.log('\n' + '─'.repeat(40));
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

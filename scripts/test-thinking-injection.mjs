// DSH 自动注入的入口回归：{text} / {who,text} / 纯字符串 都能命中动态思维。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-inject-'));
const B = await import('../index.js');
B.configure({ dataDir: tmp });
B.createBrain({ id: 'ti', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });

const b = B.ensureBrain('ti');
b.thinking = b.thinking || {};
b.thinking.experiences = [{
  id: 'e1', scene: '成说流程太绕', keys: ['成说'], move: '说短一点，别铺满',
  confidence: 0.8, evidence: [], status: 'active', at: Date.now(),
}];
b.thinking.principles = [{
  id: 'p1', rule: '说短一点，别铺满', scope: ['成说'], confidence: 0.8, evidence: ['e1'], count: 2, status: 'active', at: Date.now(),
}];
b.thinking.opinions = [];
b.thinking.coldStart = { cardHash: '', dilemmas: [], answers: [], at: 0 };

for (const [label, cue] of [
  ['{text}', { text: '成说流程太绕' }],
  ['{who,text}', { who: 'A', text: '成说流程太绕' }],
  ['string', '成说流程太绕'],
]) {
  const line = B.wakeLine('ti', cue);
  assert.ok(line.includes('说短一点'), label + ' 没命中动态思维：' + line);
}
const unrelated = B.wakeLine('ti', '完全无关的一句话，今天天气很好');
assert.ok(!unrelated.includes('说短一点'), 'string cue 仍然退化成空 cue 兜底：' + unrelated);

// 安装提示只有真显示过才算 seen；低预算没塞进去，不能被永久吞掉
B.createBrain({ id: 'in', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
const tiny = B.wakeLine('in', { who: 'A', text: '在吗' }, { budget: 100 });
assert.ok(!tiny.includes('【安装提示】'), '100 预算不该硬塞安装提示');
assert.ok(!B.ensureBrain('in').meta.installNoticeSeen, '没显示却把 installNoticeSeen 写死了');
const full = B.wakeLine('in', { who: 'A', text: '在吗' });
assert.ok(full.includes('【安装提示】'), '低预算后下一次完整唤醒应显示安装提示');
assert.ok(B.ensureBrain('in').meta.installNoticeSeen, '显示后没有记 seen');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 自动注入入口自检通过');

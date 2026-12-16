// 思维反馈：没有 draft 的宿主，也能把“这轮撞没撞规则”写回 confidence。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { retrieveThinking, recordModel, thinkingSection } from '../core/thinking.js';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-think-fb-'));
const B = await import('../index.js');
B.configure({ dataDir: tmp });
B.createBrain({ id: 'fb', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });

const b = B.ensureBrain('fb');
b.thinking = b.thinking || {};
b.thinking.experiences = [{
  id: 'e1', scene: '对方列点', keys: ['列点'], move: '别列点', anti: '列点',
  confidence: 0.6, evidence: [], status: 'active', at: Date.now(),
}];
b.thinking.principles = [{
  id: 'p1', rule: '别列点', scope: ['列点'], confidence: 0.6, evidence: ['e1'], count: 2, status: 'active', at: Date.now(),
}];
b.thinking.opinions = [];
b.thinking.metrics = b.thinking.metrics || {};
b.meta = b.meta || {};
b.meta.lastThinking = { at: Date.now(), cue: '他列了一堆', rules: ['别列点'] };

const bad = B.noteThinkingOutcome('fb', '1. 别熬夜\n2. 早点睡');
assert.equal(bad.ok, true);
assert.equal(bad.hit, false);
const afterBad = B.ensureBrain('fb').thinking;
assert.equal(afterBad.principles[0].losses, 1);
assert.ok(afterBad.principles[0].confidence < 0.6, '撞规则后 confidence 没降');
const badConfidence = afterBad.principles[0].confidence;

b.meta.lastThinking = { at: Date.now(), cue: '他列了一堆', rules: ['别列点'] };
const good = B.noteThinkingOutcome('fb', '谁惹的？');
assert.equal(good.ok, true);
assert.equal(good.hit, true);
const afterGood = B.ensureBrain('fb').thinking;
assert.equal(afterGood.principles[0].wins, 1);
assert.ok(afterGood.principles[0].confidence > badConfidence, '没撞规则后 confidence 没升');
assert.equal(afterGood.metrics.adherenceTurns, 2);

// 反例只降分，不做永久硬屏蔽：同一个 cue 的规则仍可被选中，避免越撞越空
const bfb = B.ensureBrain('fb');
bfb.thinking.principles[0].antiCases = [{ cue: '列点', at: Date.now() }];
bfb.thinking.experiences[0].antiCases = [{ cue: '列点', at: Date.now() }];
const counter = retrieveThinking(bfb, '列点', 2);
assert.ok(counter.some((x) => x.id === 'p1' || x.id === 'e1'), 'antiCases 把规则永久屏蔽了');
// 命中后清掉同 cue 的反例，规则才能真正回来
bfb.meta = bfb.meta || {};
bfb.meta.lastThinking = { at: Date.now(), cue: '列点', rules: ['别列点'] };
const recovered = B.noteThinkingOutcome('fb', '谁惹的？');
assert.equal(recovered.ok, true);
assert.equal(recovered.hit, true);
assert.ok(!(B.ensureBrain('fb').thinking.principles[0].antiCases ?? []).length, 'win 后 antiCases 没清');

// 换模型：自动抽出旧案例 plan（不代替判定）
const b6 = B.ensureBrain('fb');
b6.thinking.experiences[0].evidence = [{ draft: 'x', final: 'y', at: Date.now() }];
const first = recordModel(b6, 'model-a');
assert.equal(first.first, true);
const changed = recordModel(b6, 'model-b');
assert.equal(changed.changed, true);
assert.ok(changed.replay >= 1, '换模型没有自动抽回放案例');
assert.ok(b6.thinking.profile.replay.cases.length >= 1, 'profile.replay 没写');
assert.ok(thinkingSection(b6, '').text.includes('换模型了'), '唤醒没提示换模型');

// 第二次同一份 lastThinking 不应重复记
const again = B.noteThinkingOutcome('fb', '再说一次');
assert.equal(again.ok, false);
assert.equal(again.reason, 'already-recorded');

// 没有注入记录/没有规则：必须明确 ok:false，不能伪装成 hit:true
B.createBrain({ id: 'nf', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
const nf1 = B.noteThinkingOutcome('nf', '没有这一轮');
assert.equal(nf1.ok, false);
assert.equal(nf1.reason, 'no-thinking-or-text');
const nf = B.ensureBrain('nf');
nf.meta.lastThinking = { at: Date.now(), cue: '空规则', rules: [] };
const nf2 = B.noteThinkingOutcome('nf', '没有规则');
assert.equal(nf2.ok, false);
assert.equal(nf2.reason, 'no-rules');

// 冷启动：没答完时提醒，答完就不再提醒
const cs = B.coldStartFor('fb');
assert.ok(cs.dilemmas.length > 0, '没有冷启动题');
assert.ok(B.wakeLine('fb', { text: '' }).includes('【冷启动】'), '唤醒没提醒冷启动');
B.absorbColdStartFor('fb', { answers: cs.dilemmas.map((d) => ({ scene: d.scene, answer: '我会先想一下' })) });
assert.ok(!B.wakeLine('fb', { text: '' }).includes('【冷启动】'), '冷启动答完还在提醒');

// 有 draft/final 的 learnTurn 也走同一套 wins/losses 写回
B.createBrain({ id: 'lt', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
const lt = B.ensureBrain('lt');
lt.thinking.experiences = [{
  id: 'le1', scene: '对方列点', keys: ['列点'], move: '别列点', anti: '列点',
  confidence: 0.6, evidence: [], status: 'active', at: Date.now(),
}];
lt.thinking.principles = [{
  id: 'lp1', rule: '别列点', scope: ['列点'], confidence: 0.6, evidence: ['le1'], count: 2, status: 'active', at: Date.now(),
}];
lt.meta.lastThinking = { at: Date.now(), cue: '他列了一堆', rules: ['别列点'] };
B.learnTurn('lt', { draft: '列点', final: '1. 别熬夜\n2. 早点睡', scene: '他列了一堆', model: 'm1' });
assert.ok(B.ensureBrain('lt').thinking.principles[0].losses >= 1, 'learnTurn 没把结果写回');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 思维反馈自检通过');

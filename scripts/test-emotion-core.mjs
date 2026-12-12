// 情绪自研核心：实例落盘 → 变体累积 → 阶段三归纳 → E1~E4 校验。
//
//   node scripts/test-emotion-core.mjs
//
// 回归的是《规范》§四：4.2 三段式 / 4.4 原型与变体 / 4.5 情绪有效性四条。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

import {
  addInstance, recordVariant, splitCandidates, validity, induce,
  INSTANCE_MAX, RADIUS,
} from '../core/emotion.js';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

let pass = 0;
const ok = (name, fn) => {
  try {
    fn();
    pass += 1;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`  FAIL ${name}\n       ${e.message}`);
    process.exitCode = 1;
  }
};

const word = (pad, extra = {}) => ({ pad, cause: '', body: '', action: '', instances: [], ...extra });

console.log('emotion-core · 实例');

ok('不会的词不记实例', () => {
  const r = addInstance({}, '嫉妒', { pad: [0, 0, 0] });
  assert.equal(r.added, false);
});

ok('记一条；同一次情绪不重复记', () => {
  const v = { 委屈: word([-0.6, 0.3, -0.7]) };
  const a = addInstance(v, '委屈', { pad: [-0.6, 0.3, -0.7], cause: '被冤枉', at: 1_000_000 });
  assert.equal(a.added, true);
  assert.equal(a.count, 1);
  const b = addInstance(a.vocab, '委屈', { pad: [-0.6, 0.3, -0.7], cause: '又被冤枉', at: 1_000_000 + 60_000 });
  assert.equal(b.added, false, '5 分钟内不该重复记');
  const c = addInstance(a.vocab, '委屈', { pad: [-0.6, 0.3, -0.7], cause: '换了个场合', at: 1_000_000 + 6 * 60_000 });
  assert.equal(c.added, true);
  assert.equal(c.count, 2);
});

ok(`实例最多留 ${INSTANCE_MAX} 条`, () => {
  let v = { 委屈: word([-0.6, 0.3, -0.7]) };
  for (let i = 0; i < 30; i += 1) {
    const r = addInstance(v, '委屈', { pad: [-0.6, 0.3, -0.7], cause: `第 ${i} 次`, at: i * 10 * 60_000 });
    v = r.vocab;
  }
  assert.equal(v.委屈.instances.length, INSTANCE_MAX);
  assert.equal(v.委屈.instances.at(-1).cause, '第 29 次');
});

console.log('emotion-core · 阶段三');

ok('三条实例 → 自己归纳出定义', () => {
  const v = {
    委屈: word([-0.6, 0.3, -0.7], {
      instances: [
        { pad: [-0.6, 0.3, -0.7], cause: '我没错却被当成有错', at: 1 },
        { pad: [-0.55, 0.25, -0.65], cause: '我没错却被当成有错', at: 2 },
        { pad: [-0.62, 0.32, -0.72], cause: '被污蔑', at: 3 },
      ],
    }),
  };
  const r = induce(v, '委屈');
  assert.equal(r.induced, true);
  assert.equal(r.definition.cause, '我没错却被当成有错', '取最常见的那个原因');
  assert.equal(r.definition.from, 3);
  assert.ok(Math.abs(r.vocab.委屈.pad[0] - (-0.59)) < 0.02, '原型点应该被实例拉过去');
});

ok('实例不够不归纳', () => {
  const r = induce({ 委屈: word([-0.6, 0.3, -0.7], { instances: [{ pad: [0, 0, 0], cause: 'x', at: 1 }] }) }, '委屈');
  assert.equal(r.induced, false);
});

console.log('emotion-core · 变体');

ok('近的合成一个变体，远的各算一个', () => {
  const v = { 委屈: word([-0.6, 0.3, -0.7]) };
  let out = recordVariant(v, '委屈', { pad: [-0.1, 0.4, -0.3], cause: '被忽视', at: 1 }).vocab;
  out = recordVariant(out, '委屈', { pad: [-0.12, 0.42, -0.28], cause: '被忽视', at: 2 }).vocab;
  out = recordVariant(out, '委屈', { pad: [0.2, 0.2, 0.1], cause: '说不清', at: 3 }).vocab;
  assert.equal(out.委屈.variants.length, 2, '两个近的应该并成一支');
  assert.equal(out.委屈.variants[0].count, 2);
});

ok('变体积够、离原型够远 → 分裂候选', () => {
  const v = {
    委屈: word([-0.6, 0.3, -0.7], {
      variants: [
        { pad: [-0.1, 0.4, -0.3], cause: '被忽视', count: 3, firstAt: 1, lastAt: 3 },
        { pad: [-0.55, 0.3, -0.6], cause: '差不多', count: 5, firstAt: 1, lastAt: 9 },
      ],
    }),
  };
  const cands = splitCandidates(v);
  assert.equal(cands.length, 1, '靠得太近的不该算候选');
  assert.equal(cands[0].cause, '被忽视');
  assert.ok(cands[0].distance >= RADIUS * 0.8);
});

ok('候选只给候选，不自己起名字', () => {
  const v = { 委屈: word([-0.6, 0.3, -0.7], { variants: [{ pad: [-0.1, 0.4, -0.3], cause: '被忽视', count: 3 }] }) };
  const cands = splitCandidates(v);
  assert.equal(cands[0].name, undefined, '没有名字字段；命名要外来');
});

ok('记变体不改传进来的 vocab（纯函数）', () => {
  const v = {
    委屈: word([-0.6, 0.3, -0.7], {
      variants: [{ pad: [-0.1, 0.4, -0.3], cause: '被忽视', count: 1, firstAt: 1, lastAt: 1 }],
    }),
  };
  const before = JSON.stringify(v);
  const r = recordVariant(v, '委屈', { pad: [-0.12, 0.42, -0.28], cause: '被忽视', at: 2 });
  assert.equal(JSON.stringify(v), before, '原对象被就地改了');
  assert.equal(r.vocab.委屈.variants[0].count, 2);
});

console.log('emotion-core · E1~E4');

ok('四条齐 = 成立', () => {
  const r = validity({
    pad: [-0.6, 0.3, -0.7],
    label: { kind: 'word', word: '委屈' },
    event: { what: '被说笨' },
    vocab: { 委屈: word([-0.6, 0.3, -0.7], { instances: [{ cause: 'a' }, { cause: 'b' }] }) },
    instances: [{ cause: 'a' }, { cause: 'b' }],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.missing, []);
});

ok('没有触发 → 缺 E1', () => {
  const r = validity({ pad: [-0.6, 0.3, -0.7], label: { kind: 'word', word: '委屈' }, event: {}, instances: [{ cause: 'a' }, { cause: 'b' }] });
  assert.equal(r.e1, false);
  assert.deepEqual(r.missing, ['E1']);
});

ok('坐标贴地 → 缺 E2', () => {
  const r = validity({ pad: [0, 0, 0], label: { kind: 'word', word: '委屈' }, event: { what: 'x' }, instances: [{ cause: 'a' }, { cause: 'b' }] });
  assert.equal(r.e2, false);
});

ok('同一个原因记两次 → 缺 E4（解释不了差别）', () => {
  const r = validity({ pad: [-0.6, 0.3, -0.7], label: { kind: 'word', word: '委屈' }, event: { what: 'x' }, instances: [{ cause: '同一句' }, { cause: '同一句' }] });
  assert.equal(r.e4, false);
});

ok('没有词就没有行为倾向 → 缺 E3', () => {
  const r = validity({ pad: [-0.6, 0.3, -0.7], label: { kind: 'unnamed' }, event: { what: 'x' }, instances: [{ cause: 'a' }, { cause: 'b' }] });
  assert.equal(r.e3, false);
});

console.log('emotion-core · 接进 feel()');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-emo-'));
const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir: tmp, roleDir: tmp });
B.createBrain({ id: 'e1', dataDir: tmp, roleDir: tmp, cardText: '你是测试鱼。\n- 她嘴硬，但心软。', cardName: '测试鱼' });
// 新鱼本来没有词（阶段一）。先按规矩学一个：两个来源一致才采纳。
const learned = B.learnEmotion('e1', '委屈', { pad: [-0.6, 0.3, -0.7], sources: ['user:老爹', '群聊'], cause: '我没错却被当成有错' });
assert.equal(learned.learned, true, '两个来源还学不会，说明来源规则坏了');

ok('feel() 会把这一轮记成实例', () => {
  const brain = B.ensureBrain('e1');
  brain.state.energy = 0.2;
  brain.state.fatigue = 0.8;
  brain.persona.traits = { ...(brain.persona.traits ?? {}), 嘴硬: 0.2, 自信: 0.2, 敏感: 0.5 };
  const r = B.feel('e1', { what: '被说笨', valence: -0.6, intensity: 0.4, who: '老爹' });
  const name = r.label?.word;
  assert.ok(name, `应该叫得出词，实际 ${r.label?.kind}`);
  const v = B.vocabOf('e1');
  assert.equal(v.detail[name].instances.length, 1, '实例没落盘');
  // 学会一个词就是阶段二：能叫出词了，不要再显示"只会说说不清"
  assert.equal(v.stage, 2);
});

ok('攒到第三条实例会自动归纳（阶段三真的跑得到）', () => {
  const brain = B.ensureBrain('e1');
  const name = Object.keys(brain.vocab).find((w) => brain.vocab[w].instances?.length === 1);
  assert.ok(name, '上一轮没留下实例');
  const first = brain.vocab[name].instances[0];
  // 把这条挪到很久以前，再补一条同样久远的：下一次 feel 就不会被 5 分钟间隔挡掉
  brain.vocab[name].instances = [
    { ...first, at: Date.now() - 3600_000, cause: '被说笨' },
    { ...first, at: Date.now() - 3500_000, cause: '被当成不懂' },
  ];
  const r = B.feel('e1', { what: '又被说笨', valence: -0.6, intensity: 0.4, who: '老爹' });
  const entry = brain.vocab[name];
  assert.ok(entry.instances.length >= 3, `实例只有 ${entry.instances.length}`);
  assert.ok(entry.definition?.cause, '三条了还没归纳出定义');
  assert.equal(r.applied, true);
});

ok('E1~E4 有可查询的结论', () => {
  const r = B.emotionValidityOf('e1');
  assert.equal(typeof r.ok, 'boolean');
  assert.ok(Array.isArray(r.missing));
});

console.log('emotion-core · E4 加强（这次和上次比）');

ok('身体反应差一截 → E4 成立，并说得出差在哪', () => {
  const r = validity({
    pad: [-0.5, 0.3, -0.5],
    label: { kind: 'word', word: '委屈' },
    event: { what: '又被说笨' },
    instances: [
      { pad: [-0.9, 0.7, -0.9], cause: '同一句' },
      { pad: [-0.2, 0.2, -0.1], cause: '同一句' },
    ],
  });
  assert.equal(r.e4, true, '同一句但身体差这么多，应该算说得清');
  assert.ok(r.vsLast, '没算出对比');
  assert.ok(r.vsLast.distance >= 0.1);
  assert.ok(r.note.length > 0);
});

ok('几乎没差 → 不算"解释得清"', () => {
  const r = validity({
    pad: [-0.6, 0.3, -0.7],
    label: { kind: 'word', word: '委屈' },
    event: { what: 'x' },
    instances: [
      { pad: [-0.6, 0.3, -0.7], cause: '同一句' },
      { pad: [-0.61, 0.31, -0.7], cause: '同一句' },
    ],
  });
  assert.equal(r.e4, false);
});

ok('只有一条实例 → 没有"上次"，E4 不成立', () => {
  const r = validity({
    pad: [-0.6, 0.3, -0.7],
    label: { kind: 'word', word: '委屈' },
    event: { what: 'x' },
    instances: [{ pad: [-0.6, 0.3, -0.7], cause: '只此一次' }],
  });
  assert.equal(r.e4, false);
});

ok('comparePads 的符号：涨为正，跌为负', () => {
  const cmp = B.emotionComparePads([-0.6, 0.3, -0.7], [-0.1, 0.2, 0.1]);
  assert.equal(cmp.axes.pleasure > 0, true);
  assert.equal(cmp.axes.dominance > 0, true);
  assert.equal(B.emotionComparePads([0, 0, 0], [1, 1, 1]).distance > 0, true);
});

console.log('emotion-core · 变体命名（分裂成新词）');

ok('母词不存在时不能分', () => {
  const r = B.proposeEmotion('e1', { word: '失落', parent: '不存在', by: '群友A' });
  assert.equal(r.ok, false);
});

ok('群友提议从「委屈」分出「失落」→ 先挂起，不直接学', () => {
  const brain = B.ensureBrain('e1');
  brain.vocab['委屈'].variants = [
    { pad: [-0.1, 0.4, -0.3], cause: '被忽视', count: 3, firstAt: 1, lastAt: 9 },
  ];
  const r = B.proposeEmotion('e1', { word: '失落', parent: '委屈', cause: '被忽视', by: '群友A' });
  assert.equal(r.ok, true);
  assert.equal(r.status, 'pending-owner');
  assert.equal(brain.vocab['失落'], undefined, '提案阶段不能直接进词表');
  assert.match(r.text, /委屈/);
});

ok('主人确认 → 学会新词，坐标取自变体，母词的变体被摘掉', () => {
  const r = B.confirmEmotionProposal('e1', { by: '' });
  assert.equal(r.ok, true);
  const brain = B.ensureBrain('e1');
  assert.ok(brain.vocab['失落'], '确认后应该进词表');
  assert.equal(brain.vocab['失落'].pad[2], -0.3, '坐标应该是那个变体的');
  assert.ok(brain.vocab['失落'].sources.includes('variant:委屈'), '来源应包含变体实证');
  assert.equal((brain.vocab['委屈'].variants ?? []).length, 0, '变成独立词后不该再算变体');
  assert.ok(r.split && r.split.removed === 1);
});

ok('主人自己提 → 直接学，同一个词不重复分裂', () => {
  const brain = B.ensureBrain('e1');
  brain.vocab['委屈'].variants = [{ pad: [0.2, 0.2, 0.1], cause: '另一种', count: 3, firstAt: 1, lastAt: 2 }];
  const r = B.proposeEmotion('e1', { word: '闷', parent: '委屈', pad: [0.2, 0.2, 0.1], cause: '另一种', by: brain.relation.address || '主人' });
  assert.equal(r.ok, true);
  assert.equal(r.confirmed, true);
  assert.ok(brain.vocab['闷']);
  assert.equal((brain.vocab['委屈'].variants ?? []).length, 0);
});

console.log(`\n${pass} passed${process.exitCode ? '，有失败' : ''}`);

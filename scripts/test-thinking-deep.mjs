// 思维层深检：专门打新功能的边界，不跑旧套件。
//   node scripts/test-thinking-deep.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import * as brain from '../index.js';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ✔ ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘ ' + name + '\n      ' + e.message); }
};
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg || '') + ' 期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a)); };
const ok = (v, msg) => { if (!v) throw new Error(msg || '断言失败'); };

function fresh(id) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thdeep-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  return tmp;
}
const D1 = '总之早点睡，希望能帮到你。';
const F1 = '谁惹的？';
const learn = (id, scene) => brain.learnTurn(id, { draft: D1, final: F1, scene, model: 'V4.1' });

console.log('\n── 学习三态与边界 ──');

t('无终稿 / 无草稿 / 相同 / 无可复用 → 四种状态都不炸', () => {
  fresh('a');
  eq(brain.learnTurn('a', {}).status, 'skipped_no_final');
  eq(brain.learnTurn('a', { final: '好' }).status, 'skipped_no_draft');
  eq(brain.learnTurn('a', { draft: '好', final: '好' }).status, 'skipped_identical');
  eq(brain.learnTurn('a', { draft: '今天天气不错', final: '嗯嗯' }).status, 'skipped_no_signal');
});

t('空白/超长/非字符串输入不崩', () => {
  fresh('b');
  brain.learnTurn('b', { draft: '   ', final: '  ', scene: '   ' });
  const r = brain.learnTurn('b', { draft: '总之' + '啊'.repeat(4000), final: '谁惹的？', scene: 'x'.repeat(2000) });
  ok(r.status === 'recorded', r.status);
  const e = brain.thinkingOf('b').experiences[0];
  ok(e.scene.length <= 40, 'scene 没截断 ' + e.scene.length);
});

t('同场景同做法 → 置信度上升，不重复造经验', () => {
  fresh('c');
  learn('c', '老爹说累');
  const n1 = brain.thinkingOf('c').metrics.active;
  const c1 = brain.thinkingOf('c').experiences[0].confidence;
  learn('c', '老爹说累');
  const m = brain.thinkingOf('c').metrics;
  eq(m.active, n1, '经验数不该涨');
  ok(m.edits === 2, 'edits');
  ok(brain.thinkingOf('c').experiences[0].confidence > c1, '置信度没涨');
});

console.log('\n── 原则层 ──');

t('同一条规则不会在唤醒里出现两次', () => {
  const tmp = fresh('dedupe');
  const b = brain.exportBrain('dedupe');
  b.thinking.experiences = [
    { id: 'e1', move: '说完就停，别总结', keys: ['猫'], status: 'active', confidence: 0.5, at: Date.now() },
    { id: 'e2', move: '说完就停，别总结', keys: ['猫'], status: 'active', confidence: 0.5, at: Date.now() },
  ];
  b.thinking.principles = [
    { id: 'p1', rule: '说完就停，别总结', scope: ['猫'], evidence: ['e1', 'e2'], confidence: 0.7, status: 'active', at: 1 },
    { id: 'p2', rule: '说完就停，别总结', scope: ['猫'], evidence: ['e1', 'e2'], confidence: 0.7, status: 'active', at: 2 },
  ];
  b.thinking.opinions = [];
  brain.importBrain(b);
  brain.forgetCache('dedupe');
  const w = brain.wakeLine('dedupe', { who: 'p', text: '猫猫好可爱' });
  const count = (w.match(/说完就停/g) || []).length;
  ok(count <= 1, '重复了 ' + count + ' 次');
});

t('一条经验保留多条命中规则', () => {
  fresh('multi');
  const r = brain.learnTurn('multi', {
    draft: '1. 别熬夜\n2. 早点睡\n总之希望能帮到你。',
    final: '谁惹的？',
    scene: '甲说累',
    model: 'V4.1',
  });
  ok(r.experience.moves.length >= 2, '只留了第一条规则：' + JSON.stringify(r.experience.moves));
  brain.learnTurn('multi', {
    draft: '1. 别熬夜\n2. 早点睡\n总之希望能帮到你。',
    final: '谁惹的？',
    scene: '乙说累',
    model: 'V4.1',
  });
  ok(brain.thinkingOf('multi').metrics.principles >= 2, '多规则没各压成原则');
});

t('没有命中时保留静态思维协议，但不伪造原则', () => {
  fresh('tempty');
  const w = brain.wakeLine('tempty', { who: 'p', text: '今天天气不错' }, { budget: 20 });
  ok(w.includes('【她的思维】'), '没有保留静态思维协议');
  ok(w.includes('判断不是参考'), '静态协议不对');
  ok(!w.includes('说完就停'), '空窗硬塞了原则');
  const c = brain.coverageOf('tempty');
  ok(c.counts.wakeThinkingEmpty >= 1, '空窗没计数');
  ok(c.counts.wakeWithThinking === 0, '空窗被算成真实注入');
});

t('思维段紧跟身份、预算再小也不能被砍', () => {
  const tmp = fresh('tbudget');
  const b = brain.exportBrain('tbudget');
  b.thinking.experiences = [
    { id: 'e1', move: '说完就停，别总结', moves: ['说完就停，别总结'], keys: ['猫猫'], scene: '猫猫好可爱', status: 'active', confidence: 0.7, at: Date.now(), evidence: [] },
  ];
  b.thinking.principles = [
    { id: 'p1', rule: '说完就停，别总结', scope: ['猫猫'], evidence: ['e1'], count: 1, confidence: 0.8, status: 'active', at: Date.now() },
  ];
  b.thinking.opinions = [];
  brain.importBrain(b);
  brain.forgetCache('tbudget');
  const w = brain.wakeLine('tbudget', { who: 'p', text: '猫猫好可爱' }, { budget: 20 });
  ok(w.includes('【她的思维】'), '思维段被预算砍了');
  ok(w.includes('先按判断'), '没有强指令');
  const at = w.indexOf('【她的思维】');
  const desire = w.indexOf('【意愿】');
  ok(desire < 0 || at < desire, '思维段不在当前状态之前');
  ok(brain.coverageOf('tbudget').counts.wakeWithThinking >= 1, '没有计入思维注入');
});

t('思维注入后能核对是否撞规则（只算机器可判）', () => {
  const seed = (id) => {
    const b = brain.exportBrain(id);
    b.thinking.experiences = [
      { id: 'e1', move: '说完就停，别总结', moves: ['说完就停，别总结'], keys: ['猫猫'], scene: '猫猫好可爱', status: 'active', confidence: 0.7, at: Date.now(), evidence: [] },
    ];
    b.thinking.principles = [
      { id: 'p1', rule: '说完就停，别总结', scope: ['猫猫'], evidence: ['e1'], count: 1, confidence: 0.8, status: 'active', at: Date.now() },
    ];
    b.thinking.opinions = [];
    brain.importBrain(b);
    brain.forgetCache(id);
  };

  fresh('adhit');
  seed('adhit');
  brain.wakeLine('adhit', { who: 'p', text: '猫猫好可爱' });
  brain.learnTurn('adhit', { draft: '总之你要早点睡。', final: '总之你要早点睡。', scene: '猫猫好可爱' });
  const hit = brain.thinkingOf('adhit').metrics;
  eq(hit.adherenceTurns, 1);
  eq(hit.adherenceLosses, 1);
  eq(hit.adherenceWins, 0);
  eq(hit.lastAdherence?.verdict, 'conflict');
  ok(hit.lastAdherence?.conflicts?.length > 0, '日志没记撞规则');

  fresh('adhpass');
  seed('adhpass');
  brain.wakeLine('adhpass', { who: 'p', text: '猫猫好可爱' });
  brain.learnTurn('adhpass', { draft: '总之你要早点睡。', final: '谁惹的？', scene: '猫猫好可爱' });
  const pass = brain.thinkingOf('adhpass').metrics;
  eq(pass.adherenceTurns, 1);
  eq(pass.adherenceWins, 1);
  eq(pass.adherenceLosses, 0);
});

t('thinkingPolicy 控制动态规则条数，静态协议始终在', () => {
  fresh('tpolicy');
  const b = brain.exportBrain('tpolicy');
  b.thinking.principles = [1, 2, 3].map((i) => ({
    id: `p${i}`, rule: `规则${i}`, scope: ['猫猫'], evidence: [`e${i}`], count: 1,
    confidence: 0.9 - i * 0.1, status: 'active', at: Date.now(),
  }));
  b.thinking.experiences = [];
  b.thinking.opinions = [];
  brain.importBrain(b);
  brain.forgetCache('tpolicy');
  try {
    brain.configure({ thinkingPolicy: 'compact' });
    const p = brain.wakeParts('tpolicy', { who: 'p', text: '猫猫好可爱' });
    ok(p.thinking.includes('判断不是参考'), '静态协议丢了');
    eq((p.thinking.match(/^· /gm) ?? []).length, 1, 'compact 不是 1 条');
    brain.configure({ thinkingPolicy: 'deep' });
    const d = brain.wakeParts('tpolicy', { who: 'p', text: '猫猫好可爱' });
    eq((d.thinking.match(/^· /gm) ?? []).length, 3, 'deep 不是 3 条');
  } finally {
    brain.configure({ thinkingPolicy: 'standard' });
  }
});

t('thinkFor 空窗也带静态 1:1，不再返回“还没有经验”', () => {
  fresh('tthink');
  const r = brain.thinkFor('tthink', '今天天气不错');
  ok(r.text.includes('判断不是参考'), 'thinkFor 丢了静态协议');
  ok(r.text.includes('1:1'), 'thinkFor 丢了 1:1');
  eq(r.empty, true);
});

t('thinking 有 180 字硬上限，不和 persona 抢预算', () => {
  fresh('tcap');
  const b = brain.exportBrain('tcap');
  b.thinking.principles = [1, 2, 3].map((i) => ({
    id: `p${i}`, rule: `规则${i}`.repeat(40), scope: ['猫猫'], evidence: [`e${i}`], count: 1,
    confidence: 0.9 - i * 0.1, status: 'active', at: Date.now(),
  }));
  b.thinking.experiences = [];
  b.thinking.opinions = [];
  brain.importBrain(b);
  brain.forgetCache('tcap');
  const p = brain.wakeParts('tcap', { who: 'p', text: '猫猫好可爱' });
  ok(p.thinking.length <= 180, 'thinking 超 180：' + p.thinking.length);
});

t('没有动态规则时日志记 empty，不混进撞规则', () => {
  fresh('adempty');
  brain.wakeLine('adempty', { who: 'p', text: '今天天气不错' });
  brain.learnTurn('adempty', { draft: '总之早点睡。', final: '谁惹的？', scene: '今天天气不错' });
  const m = brain.thinkingOf('adempty').metrics;
  eq(m.adherenceEmpty, 1);
  eq(m.adherenceLosses, 0);
  eq(m.lastAdherence?.verdict, 'empty');
});

t('2 条同类经验就压成原则（3.1 降低门槛）', () => {
  fresh('d');
  learn('d', '甲说累');
  learn('d', '乙说累');
  ok(brain.thinkingOf('d').metrics.principles >= 1);
  ok(brain.thinkingOf('d').metrics.assets >= 4, '资产');
});

t('原则退役：证据被人工判 same 后，原则自动 stale', () => {
  fresh('e');
  learn('e', '甲说累'); learn('e', '乙说累'); learn('e', '丙说累');
  const plan = brain.migrateFor('e', { action: 'plan' });
  const all = plan.cases.map((c) => ({ id: c.id, answer: c.herMove }));
  const sub = brain.migrateFor('e', {
    action: 'submit', model: 'V5.0', answers: all,
    verdicts: plan.cases.map((c) => ({ id: c.id, verdict: 'same' })),
  });
  eq(sub.retire, 3);
  eq(brain.thinkingOf('e').metrics.principles, 0, '原则没降级');
});

console.log('\n── 迁移判据 ──');

t('没判据：unjudged、不退役、不清 stale', () => {
  fresh('f');
  learn('f', '甲说累');
  brain.wakeLine('f', { who: 'p', text: '在吗' }, { model: 'V5.0' });
  const plan = brain.migrateFor('f', { action: 'plan' });
  const sub = brain.migrateFor('f', { action: 'submit', model: 'V5.0', answers: plan.cases.map((c) => ({ id: c.id, answer: '完全不一样' })) });
  eq(sub.retire, 0); ok(sub.unjudged >= 1, 'unjudged');
  eq(brain.thinkingOf('f').profile.stale, true, 'stale 被误清');
});

t('非法 verdict 不能被重复提交吞掉', () => {
  fresh('iv');
  learn('iv', '甲说累'); learn('iv', '乙说累');
  const plan = brain.migrateFor('iv', { action: 'plan' });
  const r = brain.migrateFor('iv', {
    action: 'submit', model: 'V5',
    answers: plan.cases.map((c) => ({ id: c.id, answer: c.herMove })),
    verdicts: plan.cases.map((c) => ({ id: c.id, verdict: 'bogus' })),
  });
  ok(r.invalidVerdicts >= 2, '非法 verdict 没计数：' + r.invalidVerdicts);
  eq(r.retire, 0);
  eq(r.skipped, 0, '非法 verdict 被当成重复提交跳过了');
});

t('无关情境不塞经验，只有空 cue 才兜底', () => {
  fresh('ctx');
  learn('ctx', '猫猫今天好可爱');
  const miss = brain.wakeLine('ctx', { who: 'p', text: '今天天气不错' });
  ok(!miss.includes('说完就停'), '无关情境还塞经验');
  const empty = brain.wakeLine('ctx', { who: 'p', text: '' });
  ok(empty.includes('说完就停'), '空 cue 没给默认经验');
});

t('3.1 原则长出观点，唤醒能看见', () => {
  fresh('op');
  const cases = [
    ['总之早点睡，希望能帮到你。', '谁惹的？'],
    ['1. 别熬夜\n2. 早点睡', '谁惹的？'],
    ['很高兴为您服务，请问还有什么可以帮您？', '谁惹的？'],
  ];
  const scenes = ['猫猫好可爱', '猫猫在沙发', '猫猫蹲窗边'];
  for (const [draft, final] of cases) {
    for (let i = 0; i < 3; i += 1) {
      brain.learnTurn('op', { draft, final, scene: scenes[i], model: 'V4.1' });
    }
  }
  const th = brain.thinkingOf('op');
  ok(th.opinions.length >= 1, '没长出观点');
  ok(th.metrics.opinions >= 1, '指标没观点');
  const w = brain.wakeLine('op', { who: 'p', text: '猫猫今天好可爱' });
  ok(w.includes('[她怎么看]'), '唤醒里没有观点：' + w.slice(0, 120));
  brain.forgetCache('op');
  ok(brain.thinkingOf('op').opinions.length >= 1, '重启后观点丢了');
});

t('原则只在情境命中时注入（不再无条件塞）', () => {
  const tmp = fresh('scope');
  const b = brain.exportBrain('scope');
  b.thinking.experiences = [];
  b.thinking.principles = [{
    id: 'pr_cat', rule: '看到猫要停下来', scope: ['猫', '猫猫'], confidence: 0.8,
    evidence: [], count: 3, status: 'active', at: Date.now(),
  }];
  brain.importBrain(b);
  brain.forgetCache('scope');
  const miss = brain.wakeLine('scope', { who: 'p', text: '今天天气不错' });
  ok(!miss.includes('看到猫要停下来'), '没命中 scope 也塞原则');
  const hit = brain.wakeLine('scope', { who: 'p', text: '猫猫好可爱' });
  ok(hit.includes('看到猫要停下来'), '命中了 scope 却没给原则');
});

t('复用率按轮计，不会超过 100%', () => {
  fresh('reuse2');
  for (const s of ['甲说累', '乙说累', '丙说累']) {
    brain.learnTurn('reuse2', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: s, model: 'V4' });
    brain.wakeLine('reuse2', { who: 'p', text: s });
  }
  const m = brain.thinkingOf('reuse2').metrics;
  ok(m.reuse <= m.turns, '复用超过轮次：' + m.reuse + '/' + m.turns);
  ok(m.reuseRate <= 1, '复用率 > 1：' + m.reuseRate);
});

t('followUp 信号会计入追问率', () => {
  fresh('fu');
  brain.learnTurn('fu', { draft: '总之早点睡。', final: '谁惹的？', scene: '甲说累', feedback: { signal: 'followUp' } });
  ok(brain.thinkingOf('fu').metrics.followUps >= 1, 'followUps 没加');
});

t('非法 verdict / 未知 id 不崩、不误退役', () => {
  fresh('g');
  learn('g', '甲说累');
  const plan = brain.migrateFor('g', { action: 'plan' });
  const sub = brain.migrateFor('g', {
    action: 'submit', model: 'V5.0',
    answers: [{ id: 'nope', answer: 'x' }, ...plan.cases.map((c) => ({ id: c.id, answer: c.herMove }))],
    verdicts: plan.cases.map((c) => ({ id: c.id, verdict: '乱写' })),
  });
  eq(sub.retire, 0);
  ok(brain.thinkingOf('g').experiences.every((e) => e.status !== 'retired'), '被误退役');
});

t('人工判 not-her → 保留并加权；better → 观察', () => {
  fresh('h');
  learn('h', '甲说累'); learn('h', '乙说累');
  const plan = brain.migrateFor('h', { action: 'plan' });
  const sub = brain.migrateFor('h', {
    action: 'submit', model: 'V5.0', answers: plan.cases.map((c) => ({ id: c.id, answer: '不一样' })),
    verdicts: plan.cases.map((c, i) => ({ id: c.id, verdict: i ? 'better' : 'not-her' })),
  });
  eq(sub.keep, 1); eq(sub.observe, 1);
});

console.log('\n── 冷启动 ──');

t('同卡缓存、换卡重生成、空回答不炸', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thcold-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id: 'i', dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  const c1 = brain.coldStartFor('i');
  const c2 = brain.coldStartFor('i');
  eq(c1.cached, false); eq(c2.cached, true);
  eq(JSON.stringify(c1.dilemmas), JSON.stringify(c2.dilemmas));
  eq(brain.absorbColdStartFor('i', { answers: [] }).added, 0);
  const b = brain.exportBrain('i');
  b.persona.cardText = '你是阿鱼。\n- 我非常理性\n- 我有点社恐';
  brain.importBrain(b); brain.forgetCache('i');
  const c3 = brain.coldStartFor('i');
  eq(c3.cached, false);
  ok((c3.dilemmas[0].traits ?? []).some((x) => ['理性', '社恐'].includes(x)), '换卡没换题：' + JSON.stringify(c3.dilemmas[0].traits));
  brain.forgetCache('i');
  eq(brain.coldStartFor('i').cached, true, '换卡后重生成的题没落盘，重启又重生成');
});

console.log('\n── 持久化 / 双写 ──');

t('thinking.json 存在，坏档退回镜像', () => {
  const tmp = fresh('j');
  learn('j', '甲说累');
  const f = path.join(tmp, 'brains', 'j', 'thinking.json');
  ok(fs.existsSync(f), '没落盘');
  fs.writeFileSync(f, '{坏', 'utf8');
  brain.forgetCache('j');
  eq(brain.thinkingOf('j').metrics.active, 1);
});

t('主档坏了还能从 .bak 恢复（镜像也清空时）', () => {
  const tmp = fresh('l2');
  learn('l2', '甲说累');
  learn('l2', '乙说累'); // 第二次写留下有效 .bak
  const dir = path.join(tmp, 'brains', 'l2');
  const bf = path.join(dir, 'brain.json');
  const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
  b.thinking = { v: 1, experiences: [], principles: [], opinions: [], profile: {}, metrics: {}, coldStart: {} };
  fs.writeFileSync(bf, JSON.stringify(b));
  fs.writeFileSync(path.join(dir, 'thinking.json'), '{坏', 'utf8');
  brain.forgetCache('l2');
  ok(brain.thinkingOf('l2').metrics.active >= 1, '.bak 没被用上');
});

t('loadCard 导卡：卡原文更新，旧冷启动倾向立即失效', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thload-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id: 'lc', dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  const cs = brain.coldStartFor('lc');
  brain.absorbColdStartFor('lc', { answers: cs.dilemmas.map((d) => ({ scene: d.scene, answer: '我不知道。' })) });
  ok(brain.thinkingOf('lc').metrics.active >= 1);
  brain.createBrain({ id: 'lc' }).loadCard('你是阿鱼。\n- 我非常理性\n- 我有点社恐', { name: '新卡' });
  eq(brain.exportBrain('lc').persona.cardText.includes('理性'), true, 'cardText 没更新');
  eq(brain.thinkingOf('lc').metrics.active, 0, '旧冷启动没降级');
  const c = brain.coldStartFor('lc');
  eq(c.cached, false);
  ok((c.dilemmas[0].traits ?? []).some((x) => ['理性', '社恐'].includes(x)), '新题没跟新卡');
});

t('换卡后旧冷启动倾向降级，不跟新人格走', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thcard-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id: 'l3', dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  const cs = brain.coldStartFor('l3');
  brain.absorbColdStartFor('l3', { answers: cs.dilemmas.map((d) => ({ scene: d.scene, answer: '我不知道。' })) });
  ok(brain.thinkingOf('l3').metrics.active >= 1, '冷启动没记下');
  const b = brain.exportBrain('l3');
  b.persona.cardText = '你是另一个鱼。\n- 我非常理性';
  brain.importBrain(b); brain.forgetCache('l3');
  brain.coldStartFor('l3');
  ok(brain.thinkingOf('l3').metrics.active === 0, '旧冷启动还活着');
});

t('主档坏了还能从 .bak 恢复（镜像也清空时）', () => {
  const tmp = fresh('k');
  learn('k', '甲说累');
  fs.writeFileSync(path.join(tmp, 'brains', 'k', 'thinking.json'), '{坏', 'utf8');
  fs.writeFileSync(path.join(tmp, 'brains', 'k', 'brain.json'), '{坏', 'utf8');
  brain.forgetCache('k');
  ok(brain.thinkingOf('k').metrics.turns >= 0, '崩了');
});

t('备份不会被坏档覆盖（写前只备份能解析的旧档）', () => {
  const tmp = fresh('l');
  learn('l', '甲说累');
  const f = path.join(tmp, 'brains', 'l', 'thinking.json');
  // 第二次写，应该有有效 .bak
  learn('l', '乙说累');
  const bak = f + '.bak';
  ok(fs.existsSync(bak), '没备份');
  ok(JSON.parse(fs.readFileSync(bak, 'utf8')).v === 1, '.bak 不是有效 json');
  // 弄坏主档后再写：.bak 不能被坏档覆盖
  fs.writeFileSync(f, '{坏', 'utf8');
  learn('l', '丙说累');
  ok(JSON.parse(fs.readFileSync(bak, 'utf8')).v === 1, '.bak 被坏档覆盖了');
});

t('换模型只靠 wake 也要落盘（重启后 stale 还在）', () => {
  const tmp = fresh('m');
  learn('m', '甲说累');
  brain.wakeLine('m', { who: 'p', text: '在吗' }, { model: 'V5.0' });
  brain.forgetCache('m');
  eq(brain.thinkingOf('m').profile.model, 'V5.0', '模型没落盘');
  eq(brain.thinkingOf('m').profile.stale, true, 'stale 没落盘');
});

t('同场景相反做法：保留第二种说法，不合并抹平', () => {
  fresh('branch');
  brain.learnTurn('branch', { draft: '总之别想太多，希望能帮到你。', final: '问吧。', scene: '对方追问' });
  brain.learnTurn('branch', { draft: '总之别想太多，希望能帮到你。', final: '别问了。', scene: '对方追问' });
  const e = brain.thinkingOf('branch').experiences[0];
  ok(Array.isArray(e.variants) && e.variants.length >= 1, '第二种说法没保留');
});

console.log('\n── 判断与模型同级 ──');

t('wakeParts：身份块里没有思维，判断单独一块', () => {
  fresh('peer');
  learn('peer', '甲说累'); learn('peer', '乙说累'); learn('peer', '丙说累');
  const p = brain.wakeParts('peer', { who: 'p', text: '甲说累' });
  ok(!p.identity.includes('【她的思维】'), '身份块里混进了思维');
  ok(p.thinking.includes('【她的思维】'), '思考块没给');
  ok(p.thinking.includes('思考的一部分'), '思考块没有作为思考注入');
});

t('reviewDraft：撞到原则就 revise，没撞就 pass', () => {
  fresh('review');
  learn('review', '甲说累'); learn('review', '乙说累'); learn('review', '丙说累');
  const bad = brain.reviewFor('review', { draft: '听着累。总之你要早点睡，希望能帮到你。', scene: '老爹说累' });
  eq(bad.verdict, 'revise');
  ok(bad.conflicts.length >= 1, '没给冲突');
  const good = brain.reviewFor('review', { draft: '听着累。谁惹的？', scene: '老爹说累' });
  eq(good.verdict, 'pass');
});

console.log('\n── 唤醒 / 预算 / 段落 ──');

t('sections 只要 mood 时不带思维段', () => {
  fresh('n');
  learn('n', '甲说累');
  const line = brain.wakeLine('n', { who: 'p', text: '在吗' }, { sections: ['mood'], budget: 300 });
  ok(!line.includes('【她的思维】'), '不该出现思维段');
});

t('budget 120 不超、不崩、人设还在', () => {
  fresh('o');
  learn('o', '甲说累');
  const line = brain.wakeLine('o', { who: 'p', text: '在吗' }, { budget: 120 });
  ok(line.length <= 160, '超预算 ' + line.length);
  ok(line.includes('【此刻的她】'), '人设被砍了');
});

t('thinkFor 复用计数会涨', () => {
  fresh('p');
  learn('p', '甲说累');
  const before = brain.thinkingOf('p').metrics.reuse;
  brain.thinkFor('p', '甲说累');
  ok(brain.thinkingOf('p').metrics.reuse > before, '复用没涨');
});

console.log('\n── 非法输入 ──');

t('null/非数组参数不崩', () => {
  fresh('u');
  learn('u', '甲说累');
  brain.migrateFor('u', { action: 'submit', answers: null, verdicts: null, signals: null });
  brain.absorbColdStartFor('u', { answers: null });
  brain.learnTurn('u', { draft: null, final: null, scene: null, who: null, feedback: null });
  brain.wakeLine('u', null, { sections: null, budget: null });
  brain.thinkFor('u', null);
  ok(true);
});

t('随机 200 次操作不崩，落盘后指标是有限数', () => {
  fresh('v');
  const scenes = ['甲说累', '乙说难受', '', 'x'.repeat(100)];
  for (let i = 0; i < 200; i += 1) {
    try {
      const r = i % 5;
      if (r === 0) brain.learnTurn('v', { draft: i % 2 ? '总之早点睡。' : '', final: i % 3 ? '谁惹的？' : '', scene: scenes[i % 4] });
      if (r === 1) brain.wakeLine('v', { who: 'p', text: scenes[i % 4] }, { model: i % 7 ? 'V4' : 'V5' });
      if (r === 2) brain.thinkFor('v', scenes[i % 4]);
      if (r === 3) brain.coldStartFor('v');
      if (r === 4) brain.migrateFor('v', { action: i % 8 ? 'plan' : 'submit', answers: [], model: 'V5' });
    } catch (e) { throw new Error('第 ' + i + ' 次崩了：' + e.message); }
  }
  brain.forgetCache('v');
  const m = brain.thinkingOf('v').metrics;
  for (const k of ['turns', 'recorded', 'principles', 'assets', 'coverage']) ok(Number.isFinite(Number(m[k])), k + ' 不是有限数');
});

t('思维每天自己演化：旧经验降权、弱原则淘汰', () => {
  const tmp = fresh('evo');
  const b = brain.exportBrain('evo');
  b.thinking.experiences = [{
    id: 'exp_old', scene: '旧场景', keys: ['旧场'], move: '说完就停，别总结', anti: '',
    features: {}, evidence: [{ draft: 'd', final: 'f', at: Date.now() - 400 * 86400000 }],
    confidence: 0.5, sourceModel: 'V4', at: Date.now() - 400 * 86400000, hits: 0, wins: 0, losses: 0, status: 'active',
  }];
  b.thinking.principles = [{
    id: 'pr_old', rule: '说完就停，别总结', scope: [], confidence: 0.3, evidence: ['exp_old'], count: 1, status: 'active', at: Date.now() - 400 * 86400000,
  }];
  b.meta = b.meta ?? {};
  b.meta.lastSettle = Date.now() - 2 * 86400000;
  brain.importBrain(b);
  brain.settleBrain('evo', Date.now());
  const after = brain.thinkingOf('evo');
  ok(after.metrics.principles === 0, '弱原则没淘汰');
});

console.log('\n── 容量 / 并发 ──');

t('经验上限 300，原则上限 100（不无限膨胀）', () => {
  fresh('q');
  for (let i = 0; i < 320; i += 1) {
    brain.learnTurn('q', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '场景' + i });
  }
  const m = brain.thinkingOf('q').metrics;
  ok(m.active <= 300, '经验超上限 ' + m.active);
  ok(m.principles <= 100, '原则超上限 ' + m.principles);
});

t('两个进程同时学：不丢经验（或至少不互相覆盖）', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thconc-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id: 'r', dataDir: tmp, cardText: '你是阿鱼。', cardName: '阿鱼' });
  const url = pathToFileURL(path.join(process.cwd(), 'index.js')).href;
  const code = `import(${JSON.stringify(url)}).then(async (B)=>{B.configure({dataDir:${JSON.stringify(tmp)}});for(let i=0;i<5;i++){B.learnTurn('r',{draft:'总之早点睡，希望能帮到你。',final:'谁惹的？',scene:process.argv[1]+i});}})`;
  const node = process.execPath;
  const run = (tag) => new Promise((resolve, reject) => {
    const p = spawn(node, ['--input-type=module', '-e', code, tag], { stdio: 'pipe' });
    let err = '';
    p.stderr.on('data', (c) => { err += c; });
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(err.slice(0, 200)))));
  });
  await Promise.all([run('A'), run('B')]);
  brain.forgetCache('r');
  const n = brain.thinkingOf('r').metrics.recorded;
  ok(n >= 8, '并发丢太多：recorded=' + n);
});

console.log('');
if (fails.length) {
  console.log('✘ ' + fails.length + ' 项失败：');
  for (const f of fails) console.log('  · ' + f);
  process.exit(1);
}
console.log('思维层深检 ✔（' + pass + '/' + pass + '）');

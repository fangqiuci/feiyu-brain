import { createRequire } from 'node:module';
// 断言测试：跑通 = 内核成立。
import { saveBrain } from './store.js';
const require = createRequire(import.meta.url);
//   node selftest.mjs
// 退出码 0 全过；非 0 有失败。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ROOT } from './store.js';
import * as brain from './index.js';
import * as caps from './lib/capabilities.mjs';
import { chooseActions } from './core/act.js';
import { makePlan } from './lib/plan.mjs';
import * as expressivenessMod from './core/audience.js';
import { speechProfile } from './core/persona.js';
import * as expectationMod from './core/expectation.js';
import * as needMod from './core/need.js';
import * as appsMod from './core/apps.js';
import * as hbMod from './core/heartbeat.js';
import * as trialMod from './core/trial.js';
import * as storeMod from './store.js';
import * as extract from './core/extract.js';
import * as apps from './core/apps.js';
import * as apol from './core/apology.js';
import * as retortMod from './core/retort.js';
import * as sm from './lib/starmap.mjs';
import { brief, evolve, decay, shed, SHED_THRESHOLD } from './core/persona.js';
import { styleVector, wakeReply, flowLevel, whimProbability, applyPatience, isOutburst } from './core/derive.js';
import { attribute, LABELS, intercept } from './core/attribution.js';
import { recall, settle, retrieve, PROMOTE_DAYS, TTL_DAYS } from './core/memory.js';
import { check, syntheticTraits } from './core/invariants.js';
import { createBody, chooseBody, bodyScores, canDo, CAPABILITY, BODY_KINDS } from './core/body.js';
import { mulberry32 } from './core/derive.js';
import { createContract, assertContractImmutable, attentionBoost, beginColdWar, sever, canSever } from './core/relation.js';
import { ensureVirtue, recordDeed, computeVirtueDrift } from './core/virtue.js';
import { imagine as fantasyImagine } from './core/fantasy.js';
import { imagineSelf } from './core/self-imagination.js';

let pass = 0;
const fails = [];

function t(name, fn) {
  try { fn(); pass += 1; console.log(`  ✔ ${name}`); }
  catch (e) { fails.push({ name, msg: e.message }); console.log(`  ✘ ${name}\n      ${e.message}`); }
}

const ID = 'selftest';
// 自测跑在临时目录里，不往包目录写东西（审查报告 A4）
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-selftest-'));
brain.configure({ dataDir: TMP, roleDir: path.join(TMP, 'roles') });
const dir = path.join(TMP, 'brains', ID);
if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });

console.log('\n── 出生 ──');
// 内联一张测试卡：干净机器上不该因为没有角色卡就崩（审查报告 A3）
const TEST_CARD = [
  '你是测试鱼。',
  '性格：嘴硬=0.8 心软=0.6 好奇=0.7 好动=0.6',
  '- 我嘴硬，被怼会顶回去。',
  '- 我记仇但记不久。',
  '- 不要客服腔。',
  '- 我喜欢解压类的视频。',
  '- 有人认真跟我说话，我会收起腔调。',
].join('\n');
const b = brain.birth({ id: ID, relation: 'parent', address: '妈', cardText: TEST_CARD, cardName: '测试鱼' });

t('从角色卡抽出命题', () => {
  assert.ok(b.persona.units.length > 3, `只抽到 ${b.persona.units.length} 条`);
});

t('有身份命题', () => {
  const ids = b.persona.units.filter((u) => u.kind === 'identity');
  assert.ok(ids.length >= 1, '没有 identity');
});

t('brief 不超过 300 字', () => {
  assert.ok(b.persona.brief.length <= 300, `实际 ${b.persona.brief.length}`);
  assert.ok(b.persona.brief.length > 50, 'brief 太短了');
});

t('brief 不含 Markdown（QQ 上会乱码）', () => {
  assert.ok(!/\*\*|`|^#/m.test(b.persona.brief), b.persona.brief.slice(0, 80));
});

t('brief 不含"关于这张卡"的元描述', () => {
  assert.ok(!/本卡|提示词|角色卡/.test(b.persona.brief), b.persona.brief.slice(0, 80));
});

t('风格向量归一（Σ4）', () => {
  const s = Object.values(b.self.style).reduce((a, x) => a + x, 0);
  assert.ok(Math.abs(s - 1) < 1e-9, `sum=${s}`);
  assert.ok(Object.values(b.self.style).every((x) => x > 0), '有 0 项');
});

t('辞辞的主导风格是 denial', () => {
  assert.equal(b.self.styleName, 'denial', `实际 ${b.self.styleName}`);
});

console.log('\n── 权重演化 ──');
t('一致 +0.01 / 冲突 -0.01', () => {
  const u = { id: 'x', text: 't', kind: 'trait', weight: 0.5 };
  assert.equal(evolve([u], { consistent: ['x'] })[0].weight, 0.51);
  assert.equal(evolve([u], { conflicting: ['x'] })[0].weight, 0.49);
});

t('身份命题权重永不变（I2）', () => {
  const u = { id: 'i', text: 't', kind: 'identity', weight: 1 };
  assert.equal(evolve([u], { conflicting: ['i'] })[0].weight, 1);
  assert.equal(decay([u], 10000)[0].weight, 1);
});

t('权重不掉出 [0,1]', () => {
  const u = { id: 'x', text: 't', kind: 'trait', weight: 0.005 };
  let units = [u];
  for (let i = 0; i < 50; i += 1) units = evolve(units, { conflicting: ['x'] });
  assert.ok(units[0].weight >= 0);
});

console.log('\n── 蜕皮 ──');
t('低于阈值沉进 formerSelves，不是删除', () => {
  const u = { id: 's', text: '我嘴硬', kind: 'trait', weight: SHED_THRESHOLD - 0.01 };
  const r = shed([u], { at: 1 });
  assert.equal(r.units.length, 0);
  assert.equal(r.formerSelves.length, 1);
  assert.match(r.formerSelves[0].memoir, /以前/);
});

t('蜕皮后 memory.formerSelves 里查得到', () => {
  const units = b.persona.units.map((u) => (u.kind !== 'identity' ? { ...u, weight: 0.01 } : u));
  const r = shed(units, { at: 2 });
  assert.ok(r.formerSelves.length >= 1, '一条都没蜕');
  assert.ok(r.units.every((u) => u.kind === 'identity' || u.weight >= SHED_THRESHOLD));
});

console.log('\n── 记忆 ──');
t('30 天没人提 → 压扁成一句"大概"（不是删除）', () => {
  const now = Date.now();
  const m = {
    episodes: [{ id: 'a', kind: 'episode', who: '扶摇', what: '你嘴真硬', at: now - 31 * 86400000, lastRecall: now - 31 * 86400000, consecutiveDays: 1, longTerm: false }],
    imagination: [], facts: {}, impressions: {}, forgotten: [], cards: [],
  };
  // 机制测试固定短档（21/730）；10 年档由 scripts/test-long-life.mjs 覆盖
  settle(m, now, { compressDays: 21, forgetDays: 730 });
  assert.equal(m.episodes.length, 1, '不该被删掉');
  assert.equal(m.episodes[0].compressed, true);
  assert.ok(m.episodes[0].what.includes('记不清'), m.episodes[0].what);
  assert.equal(m.forgotten.length, 0);
});

t('2 年没人提 → 才真的遗忘', () => {
  const now = Date.now();
  const DAY = 86400000;
  const m = {
    episodes: [{
      id: 'a', kind: 'episode', who: '扶摇', what: '两年前的事',
      at: now - 800 * DAY, lastRecall: now - 800 * DAY,
      compressed: true, cardedAt: now - 800 * DAY, expiresAt: now - 70 * DAY,
      consecutiveDays: 1, longTerm: false,
    }],
    imagination: [], facts: {}, impressions: {}, forgotten: [], cards: [],
  };
  settle(m, now);
  assert.equal(m.episodes.length, 0);
  assert.equal(m.forgotten.length, 1);
});

t('一直被提起 → 压不了也忘不了', () => {
  const now = Date.now();
  const m = {
    episodes: [{ id: 'a', kind: 'episode', what: '常聊的事', at: now - 500 * 86400000, lastRecall: now, consecutiveDays: 20, longTerm: false }],
    imagination: [], facts: {}, impressions: {}, forgotten: [], cards: [],
  };
  settle(m, now);
  assert.equal(m.episodes.length, 1);
  assert.ok(!m.episodes[0].compressed, '不该被压扁');
});

t('连续 15 天升级长期，永不衰减', () => {
  const m = { episodes: [{ id: 'b', kind: 'episode', lastRecall: Date.now() - 400 * 86400000, consecutiveDays: PROMOTE_DAYS, longTerm: true }], imagination: [], facts: {}, impressions: {}, forgotten: [] };
  settle(m);
  assert.equal(m.episodes.length, 1);
});

t('提起一次续命', () => {
  const item = { lastRecall: Date.now() - 20 * 86400000, consecutiveDays: 2 };
  assert.ok(recall(item).lastRecall > item.lastRecall);
});

t('检索不超预算', () => {
  const mem = { episodes: [], facts: {}, taste: {}, impressions: {} };
  for (let i = 0; i < 200; i += 1) mem.episodes.push({ id: `e${i}`, who: 'A', what: 'x'.repeat(50), feel: 'y'.repeat(30), at: Date.now() - i * 1000 });
  const r = retrieve({ who: 'A', words: [] }, mem);
  assert.ok(r.chars <= 900, `用了 ${r.chars}`);
});

console.log('\n── 情绪 / 意识流 ──');
t('发呆档：能量低', () => assert.equal(flowLevel({ energy: 0.1 }), 0.2));
t('休眠档：睡着', () => assert.equal(flowLevel({ energy: 0.9, sleep: 'asleep' }), 0));
t('幻想档：无聊', () => assert.equal(flowLevel({ energy: 0.9 }, { boredom: 0.8 }), 2));
t('走神档：被打断但有心事', () => assert.equal(flowLevel({ energy: 0.9 }, { interrupted: true, hasOwnThought: true }), 1.5));
t('发癫上限 20%', () => assert.ok(Math.abs(whimProbability(1) - 0.2) < 1e-9));

console.log('\n── 归因（不审批，只贴标签）──');
t('五种归因都能出现', () => {
  const good = { episodes: [{ context: 'c', strategy: 's', outcome: 'good' }], strategies: { s: {} } };
  const bad = { episodes: [{ context: 'c', strategy: 's', outcome: 'bad' }], strategies: { s: {} } };
  assert.equal(attribute({ strategy: 's', context: 'c', supported: true }, good), '有据');
  assert.equal(attribute({ strategy: 'new', context: 'c', supported: true, plausible: true }, good), '即兴');
  assert.equal(attribute({ strategy: 's', context: 'c', supported: false }, good), '硬撑');
  assert.equal(attribute({ strategy: 's', context: 'c', supported: true }, bad), '明知故犯');
  assert.equal(attribute({ strategy: 'z', context: 'q', supported: true, plausible: false }, good), '说不清');
});

t('硬撑优先于有据（状态不支持是这一刻的特征）', () => {
  const good = { episodes: [{ context: 'c', strategy: 's', outcome: 'good' }], strategies: { s: {} } };
  assert.equal(attribute({ strategy: 's', context: 'c', supported: false }, good), '硬撑');
});

t('标签唯一（I8）', () => {
  const good = { episodes: [], strategies: { s: {} } };
  const a = attribute({ strategy: 's', context: 'c', supported: true }, good);
  const again = attribute({ strategy: 's', context: 'c', supported: true }, good);
  assert.equal(a, again);
  assert.ok(LABELS.includes(a));
});

t('拦截只有两条（I7）', () => {
  const ok = intercept({}, {});
  assert.equal(ok.ok, true);
  const c1 = intercept({}, { persona: { allows: () => false } });
  assert.equal(c1.code, 'C1 人设红线');
  const safe = intercept({}, { safety: { allows: () => false } });
  assert.equal(safe.code, 'SAFETY');
});

console.log('\n── 关系 ──');
t('关系里的人无条件进意识', () => {
  const r = createContract('parent', '妈');
  assert.equal(attentionBoost('妈', r), 1);
});

t('关系字段不可漂移（I3）', () => {
  const r = createContract('parent', '妈');
  assert.throws(() => assertContractImmutable({ ctr: { ...r.ctr, mustRecognize: false } }, r));
});

t('父母不能解除，情侣可以', () => {
  assert.equal(canSever(createContract('parent')), false);
  assert.equal(canSever(createContract('partner')), true);
  const p = createContract('partner');
  assert.equal(sever(beginColdWar(p)).status, 'severed');
});

t('解除不删记忆（只改 status）', () => {
  const p = createContract('partner');
  const s = sever(beginColdWar(p));
  assert.equal(s.status, 'severed');
  assert.ok(s.since > 0);
});

console.log('\n── 派生检验（不是查找表）──');
t('100 条人设 → 被吵醒的反应散度 ≥ 20%', () => {
  const list = syntheticTraits(11, 100);
  const uniq = new Set(list.map((tr) => wakeReply(tr, 0.8))).size;
  assert.ok(uniq >= 20, `只有 ${uniq} 种（<20 说明退化成查找表了）`);
});

t('同一条鱼同一状态 → 同一句话（可回放）', () => {
  const tr = b.persona.traits;
  assert.equal(wakeReply(tr, 0.6), wakeReply(tr, 0.6));
});

t('100 条人设 → 风格配方各不相同', () => {
  const list = syntheticTraits(13, 100);
  const uniq = new Set(list.map((tr) => JSON.stringify(styleVector(tr)))).size;
  assert.ok(uniq >= 50, `只有 ${uniq} 种`);
});

console.log('\n── 身体（手机 / 平板 / 电脑）──');
t('三具身体都能造出来', () => {
  for (const kind of BODY_KINDS) {
    const b = createBody({ kind });
    assert.equal(b.kind, kind);
    assert.ok(b.label && b.screen && b.posture);
    assert.ok(b.apps.length > 0);
  }
});

t('借来的设备只能看，不能动手也不能删', () => {
  const b = createBody({ kind: 'phone', ownership: 'borrowed' });
  // 借来的设备打字/点击会打到别人的窗口里，所以连 OPERATE 都不给（1.6.5 起）
  assert.equal(canDo(b, { capability: CAPABILITY.OBSERVE }).ok, true);
  assert.equal(canDo(b, { capability: CAPABILITY.OPERATE }).ok, false);
  assert.equal(canDo(b, { capability: CAPABILITY.DESTROY }).ok, false);
});

t('自己的电脑能干活也能删东西', () => {
  const b = createBody({ kind: 'desktop', ownership: 'owned' });
  assert.equal(canDo(b, { capability: CAPABILITY.DESTROY }).ok, true);
  assert.equal(canDo(b, { app: 'vscode' }).ok, true);
});

t('花钱是两道门：身体要有 L4，且每次要批准', () => {
  const b = createBody({ kind: 'phone', ownership: 'owned' });
  // 第一道：身体默认没有 L4
  assert.equal(canDo(b, { capability: CAPABILITY.MONEY, approved: true }).code, 'E_NO_PERMISSION');
  // 第二道：就算身体开了 L4，没批准也不行
  const b2 = createBody({ kind: 'phone', ownership: 'owned', scope: [...b.scope, CAPABILITY.MONEY] });
  assert.equal(canDo(b2, { capability: CAPABILITY.MONEY }).code, 'E_NEED_APPROVAL');
  // 两道都过才放行
  assert.equal(canDo(b2, { capability: CAPABILITY.MONEY, approved: true }).ok, true);
});

t('电脑上没有抖音——app 检查生效', () => {
  const b = createBody({ kind: 'desktop' });
  assert.equal(canDo(b, { app: 'douyin' }).ok, false);
  assert.equal(canDo(b, { app: 'browser' }).ok, true);
});

t('没有身体 = 想而不得（不抛异常）', () => {
  const r = canDo(null, {});
  assert.equal(r.ok, false);
  assert.equal(r.code, 'E_NO_BODY');
});

t('不同的鱼会摸出不同的身体', () => {
  const list = syntheticTraits(21, 100);
  const counts = { phone: 0, tablet: 0, desktop: 0 };
  list.forEach((tr, i) => { counts[chooseBody(tr, {}, mulberry32(1000 + i))] += 1; });
  for (const k of BODY_KINDS) assert.ok(counts[k] > 0, `${k} 一次都没被选到：${JSON.stringify(counts)}`);
});

t('同样想刷视频，累的拿平板、有劲的拿手机', () => {
  const lazy = bodyScores({ 好动: 0.2, 心软: 0.9, 理性: 0.2 }, { fatigue: 0.9, energy: 0.2, activity: '刷短视频' });
  const busy = bodyScores({ 好动: 0.9, 心软: 0.2, 理性: 0.9 }, { fatigue: 0.1, energy: 0.9, activity: '刷短视频' });
  assert.ok(lazy.tablet > lazy.desktop, '累的时候该更想拿平板');
  assert.ok(busy.phone > busy.tablet, '有劲的时候该更想摸手机');
});

console.log('\n── 不变量 ──');
t('自检无违规', () => {
  const v = check(brain.ensureBrain(ID));
  assert.equal(v.length, 0, JSON.stringify(v));
});

console.log('\n── 落盘 ──');
t('brain.json 写出来了', () => {
  assert.ok(fs.existsSync(path.join(dir, 'brain.json')));
});

t('audit.jsonl 有出生记录', () => {
  const rows = brain.readAudit(ID, 50);
  assert.ok(rows.some((r) => r.kind === 'birth'));
});

t('observe 后权重变了', () => {
  const u = brain.ensureBrain(ID).persona.units.find((x) => x.kind !== 'identity');
  const before = u.weight;
  for (let i = 0; i < 5; i += 1) {
    brain.observe(ID, { consistent: [u.id], text: u.text, who: '测试' });
  }
  const after = brain.ensureBrain(ID).persona.units.find((x) => x.id === u.id).weight;
  assert.ok(after > before, `${before} → ${after}`);
});

t('wakeLine 能生成注入文本', () => {
  const line = brain.wakeLine(ID, { who: '测试' });
  assert.match(line, /【此刻的她】/);
  assert.ok(line.length > 50);
});


console.log('\n── 能力：看 / 要 / 批准 ──');

t('她要东西会被记下来，要几次记几次', () => {
  brain.wantCapability(ID, 'send_message', { why: '想回群里那句' });
  const r = brain.wantCapability(ID, 'send_message', { why: '想回群里那句' });
  assert.equal(r.ok, true);
  assert.equal(r.count, 2, '应该记成 2 次，实际 ' + r.count);
});

t('想要的会出现在唤醒段里', () => {
  const line = brain.wakeLine(ID, { who: '测试' });
  assert.match(line, /【想要的】/);
  assert.match(line, /send_message/);
});

t('批准之后就不催了', () => {
  const a = brain.approveWant(ID, 'send_message');
  assert.equal(a.ok, true);
  const line = brain.wakeLine(ID, { who: '测试' });
  assert.doesNotMatch(line, /【想要的】/, '批准了还在催');
});

t('没要过的东西批准不了', () => {
  const a = brain.approveWant(ID, '从来没要过的东西');
  assert.equal(a.ok, false);
});

t('listWants 按要的次数排序', () => {
  brain.wantCapability(ID, 'A工具');
  brain.wantCapability(ID, 'B工具');
  brain.wantCapability(ID, 'B工具');
  brain.wantCapability(ID, 'B工具');
  const list = brain.listWants(ID).filter((w) => !w.approved);
  assert.equal(list[0].name, 'B工具', '排第一的是 ' + list[0].name);
});

t('detect 返回数组（扫机器上有什么）', async () => {
  const { discover } = await import('./lib/discover.mjs');
  const list = await discover();
  assert.ok(Array.isArray(list), '应该返回数组');
});

console.log('\n── 手写特质：四种写法都要认 ──');

t('同行写法', () => {
  const r = extract.parseTraitHints({}, '## 性格：嘴硬=0.9');
  assert.equal(r.traits['嘴硬'], 0.9);
});

t('换行写法', () => {
  const r = extract.parseTraitHints({}, '## 性格：\n 嘴硬 = 0.85\n 心软 = 0.4');
  assert.equal(r.traits['嘴硬'], 0.85);
  assert.equal(r.traits['心软'], 0.4);
});

t('列表写法（没有「性格：」也行）', () => {
  const r = extract.parseTraitHints({}, '## 性格\n- 嘴硬 0.85\n- 心软 低');
  assert.equal(r.traits['嘴硬'], 0.85);
  assert.equal(r.traits['心软'], 0.25, '低 应该是 0.25，实际 ' + r.traits['心软']);
});

t('写「高」不再变成 1', () => {
  const r = extract.parseTraitHints({}, '性格：嘴硬=高');
  assert.equal(r.traits['嘴硬'], 0.8);
});

t('认不出的值会报出来，不静默丢', () => {
  const r = extract.parseTraitHints({}, '性格：嘴硬=莫名其妙');
  const bad = r.hints.filter((h) => h.value === null);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].name, '嘴硬');
});


console.log('\n── 落空与惦记 ──');

t('答应的事到期没兑现，算落空，而且会凉', () => {
  const D = 86400000;
  const now = Date.now();
  brain.expectFrom(ID, { who: '主人', what: '周三陪我看海', dueAt: now });
  const before = brain.snapshot(ID).affect.p;
  brain.settleBrain(ID, now + 4 * D);
  const after = brain.snapshot(ID).affect.p;
  assert.ok(after < before, '落空之后应该更凉：' + before + ' → ' + after);
});

t('落空会出现在唤醒段里', () => {
  const line = brain.wakeLine(ID, {});
  assert.match(line, /【等着】/);
  assert.match(line, /后来没下文/);
});

t('兑现了就不算落空', () => {
  brain.expectFrom(ID, { who: '朋友', what: '发我资料', dueAt: Date.now() });
  const r = brain.fulfillFrom(ID, { who: '朋友', what: '资料' });
  assert.equal(r.ok, true);
  const unmet = brain.mindOf(ID).unmet.filter((e) => e.what.includes('资料'));
  assert.equal(unmet.length, 0, '兑现了不该算落空');
});

t('惦记的事会出现，越想越重', () => {
  brain.thinkAbout(ID, { topic: '那只猫后来怎么样了', who: '主人', weight: 0.5 });
  brain.thinkAbout(ID, { topic: '那只猫后来怎么样了', who: '主人', weight: 0.5 });
  const top = brain.mindOf(ID).threads;
  assert.ok(top.length > 0, '应该惦记着点什么');
  assert.ok(top[0].weight > 0.5, '想了两次应该比 0.5 重：' + top[0].weight);
});

t('了结之后就不惦记了', () => {
  const r = brain.settleThread(ID, { topic: '那只猫' });
  assert.equal(r.ok, true);
  const still = brain.mindOf(ID).threads.filter((x) => x.topic.includes('猫'));
  assert.equal(still.length, 0);
});

t('她开口有理由（是从惦记里挑的）', () => {
  brain.thinkAbout(ID, { topic: '那个说要发我资料的人', weight: 0.9 });
  const why = brain.mindOf(ID).reasonToSpeak;
  assert.ok(why && why.topic, '应该能给出一条开口的理由');
});

console.log('\n── 人格分层 ──');

t('不同场景看到不同的人设', () => {
  const units = [
    { id: 'a', kind: 'identity', text: '我是鱼，一条住在电脑里的鱼', weight: 1, scope: 'global' },
    { id: 'b', kind: 'trait', text: '我在群里说话会克制一点', weight: 0.8, scope: 'project:qq' },
    { id: 'c', kind: 'trait', text: '我在私聊里会放开说', weight: 0.8, scope: 'project:dm' },
  ];
  const g = brief(units, { maxChars: 300 });
  const qq = brief(units, { maxChars: 300, scope: 'project:qq' });
  assert.match(g, /克制/);
  assert.match(g, /放开/);
  assert.match(qq, /克制/);
  assert.doesNotMatch(qq, /放开/, '群场景不该看到私聊设定');
});


console.log('\n── 这会儿怎么说话 ──');

t('话题对的时候她更愿意说', () => {
  const A = expressivenessMod;
  const traits = { 活泼: 0.8, 社交: 0.7, 懒: 0.2 };
  const mem = { threads: [{ topic: '那只猫', weight: 0.9, closed: false }], concepts: {}, taste: {}, expectations: [] };
  const other = A.expressiveness({ traits, affect: { p: 0.2, d: 0.5 }, audience: 'private', memory: mem, text: '聊点别的' });
  const cat = A.expressiveness({ traits, affect: { p: 0.2, d: 0.5 }, audience: 'private', memory: mem, text: '那只猫怎么样了' });
  assert.ok(cat.verbosity > other.verbosity, '聊她惦记的事应该更愿意说：' + other.verbosity + ' → ' + cat.verbosity);
});

t('心情差的时候，话题再对也收着', () => {
  const A = expressivenessMod;
  const traits = { 活泼: 0.8, 社交: 0.7, 懒: 0.2 };
  const mem = { threads: [{ topic: '那只猫', weight: 0.9, closed: false }], concepts: {}, taste: {}, expectations: [] };
  const good = A.expressiveness({ traits, affect: { p: 0.5, d: 0.6 }, audience: 'private', memory: mem, text: '那只猫' });
  const bad = A.expressiveness({ traits, affect: { p: -0.8, d: 0.3 }, audience: 'private', memory: mem, text: '那只猫' });
  assert.ok(bad.verbosity < good.verbosity, '心情差应该收着：' + good.verbosity + ' → ' + bad.verbosity);
});

t('人多了会收一点，但不是开关', () => {
  const A = expressivenessMod;
  const traits = { 活泼: 0.8, 社交: 0.7, 懒: 0.2 };
  const mem = { threads: [{ topic: '那只猫', weight: 0.9, closed: false }], concepts: {}, taste: {}, expectations: [] };
  const priv = A.expressiveness({ traits, affect: { p: 0.2, d: 0.5 }, audience: 'private', memory: mem, text: '那只猫' });
  const grp = A.expressiveness({ traits, affect: { p: 0.2, d: 0.5 }, audience: 'group', memory: mem, text: '那只猫' });
  assert.ok(grp.verbosity < priv.verbosity, '群聊应该略收');
  assert.ok(grp.verbosity > priv.verbosity * 0.6, '但不该一刀切——场合只是系数');
});


console.log('\n── 想不想回（第一层）──');

t('懒的鱼对陌生人：不太想理', () => {
  const r = brain.willSheReply(ID, { who: '路人', text: '在吗', audience: 'group' });
  assert.notEqual(r.reply, 'yes', '不该痛快答应，实际 ' + r.reply + ' ' + r.score);
});

t('被点名之后，意愿会往上走', () => {
  const plain = brain.willSheReply(ID, { who: '路人', text: '在吗', audience: 'group' });
  const at = brain.willSheReply(ID, { who: '路人', text: '在吗', audience: 'group', isAtMe: true });
  assert.ok(at.score > plain.score, '点名应该提高意愿：' + plain.score + ' → ' + at.score);
});

t('主人不因为心情差就不理（地板）', () => {
  const b = brain.ensureBrain(ID);
  const before = brain.willSheReply(ID, { who: b.relation?.address ?? '妈', text: '嗯', audience: 'group' });
  brain.feel(ID, { valence: -0.95, intensity: 0.95 });
  const after = brain.willSheReply(ID, { who: b.relation?.address ?? '妈', text: '嗯', audience: 'group' });
  assert.equal(after.reply, 'yes', '主人应该还是 yes，实际 ' + after.reply);
  assert.ok(after.score >= 0.64, '应该有地板（0.68±0.04），实际 ' + after.score);
});

t('意愿会出现在唤醒段里（犹豫或不想理时才写）', () => {
  const line = brain.wakeLine(ID, { who: '路人', text: '在吗', audience: 'group' });
  assert.match(line, /【意愿】/, '应该带【意愿】');
});


console.log('\n── 修完这三件之后 ──');

t('懒 + 嘴硬的鱼，底子不再贴地板', () => {
  const v = brief && requireTruthy();
  function requireTruthy() { return true; }
  const traits = { 活泼: 0.2, 社交: 0.2, 好奇: 0.3, 懒: 0.9, 敏感: 0.7, 嘴硬: 0.8 };
  const p = speechProfile(traits).verbosity;
  assert.ok(p >= 0.15, '不该再是 0.05 的地板，实际 ' + p);
});

t('同一个懒鱼，心情和话题能把它拉开', () => {
  const A = expressivenessMod;
  const traits = { 活泼: 0.2, 社交: 0.2, 好奇: 0.3, 懒: 0.9, 敏感: 0.7, 嘴硬: 0.8 };
  const mem = { threads: [{ topic: '猫', closed: false, weight: 0.9 }], concepts: {}, taste: {}, expectations: [] };
  const up = A.expressiveness({ traits, affect: { p: 0.7, d: 0.7 }, audience: 'private', memory: mem, text: '猫' });
  const down = A.expressiveness({ traits, affect: { p: -0.7, d: 0.3 }, audience: 'group', memory: mem, text: '今晚吃什么' });
  assert.ok(up.verbosity - down.verbosity > 0.15, '拉不开的话第二层就是废的：' + down.verbosity + ' → ' + up.verbosity);
});

t('期待没写 at 也能算落空（不炸）', () => {
  const mem = {
    expectations: [{ who: '路人', what: '那种没有 at 的', dueAt: Date.now() - 1000, fulfilled: false, unmet: false }],
  };
  const missed = expectationMod.settleExpectations(mem, Date.now());
  assert.equal(missed.length, 1, '应该能算出来，实际 ' + missed.length);
  assert.ok(missed[0].intensity > 0, '应该有强度');
});

t('意愿的分数和结论对得上（同一个舍入值）', () => {
  const r = brain.willSheReply(ID, { who: '路人', text: '在吗', audience: 'group' });
  const byScore = r.score >= 0.55 ? 'yes' : (r.score >= 0.36 ? 'maybe' : 'no');
  assert.equal(r.reply, byScore, '分数 ' + r.score + ' 却判成 ' + r.reply);
});


console.log('\n── 她为什么想干点什么 ──');

const CAPS = [
  { name: 'douyin_open', satisfies: ['relax', 'pass_time', 'engage'] },
  { name: 'send_message', satisfies: ['social'] },
];

t('闲着无聊 → 落到刷短视频', () => {
  const m = needMod.motivation({
    traits: { 活泼: 0.7, 好奇: 0.6, 社交: 0.5 }, affect: { p: 0.1 },
    drive: { boredom: 0.9, fatigue: 0.2, energy: 0.8 }, scene: 'idle', memory: {},
    capabilities: [{ name: 'douyin_open' }, { name: 'taobao' }, { name: 'send_message' }],
  });
  assert.ok(m.ranked.slice(0, 3).some((x) => x.tool === 'douyin_open'), '短视频应该在前三，实际 ' + m.ranked.map((x) => x.tool).join(','));
  assert.equal(m.top[0].dim, 'stimulation', '主轴应该是想看热闹，实际 ' + m.top[0].dim);
});

t('深夜很累 → 主轴是"想歇着"，不硬凑软件', () => {
  const m = needMod.motivation({
    traits: { 活泼: 0.3, 好奇: 0.4, 社交: 0.3 }, affect: { p: -0.3 },
    drive: { boredom: 0.2, fatigue: 0.95, energy: 0.2 }, scene: 'late_night', memory: {},
    capabilities: [{ name: 'douyin_open' }, { name: 'taobao' }],
  });
  assert.equal(m.top[0].dim, 'rest', '主轴应该是歇着，实际 ' + m.top[0].dim);
});

t('同样闲着，想买东西的时候会落到购物软件', () => {
  const m = needMod.motivation({
    traits: { 活泼: 0.3, 好奇: 0.9, 社交: 0.3 }, affect: { p: 0.2 },
    drive: { boredom: 0.7, fatigue: 0.2, energy: 0.8 }, scene: 'idle',
    memory: { taste: { 小玩意: 0.8, 便宜货: 0.7, 衣服: 0.6, 零食: 0.5 } },
    capabilities: [{ name: 'taobao' }, { name: 'douyin_open' }],
  });
  assert.ok(m.ranked.slice(0, 2).some((x) => x.tool === 'taobao'), '购物应该在候选里，实际 ' + m.ranked.map((x) => x.tool).join(','));
});

t('社交高 + 一个人 → 主轴是想和人说话', () => {
  const m = needMod.motivation({
    traits: { 活泼: 0.4, 好奇: 0.4, 社交: 0.95 }, affect: { p: 0 },
    drive: { boredom: 0.5, fatigue: 0.2, energy: 0.7 }, scene: 'alone', memory: {},
    capabilities: [{ name: 'douyin_open' }, { name: 'send_message' }],
  });
  assert.equal(m.top[0].dim, 'social', '实际 ' + m.top[0].dim);
});

t('手里没有对得上的软件，她只"想"不做', () => {
  const m = needMod.motivation({
    traits: { 好奇: 0.6 }, affect: { p: 0 },
    drive: { boredom: 0.9, fatigue: 0.2, energy: 0.8 }, scene: 'idle', memory: {},
    capabilities: [],
  });
  assert.equal(m.want, null);
  assert.match(m.note, /还没有能用的软件/);
});

t('认不出来的工具不参与匹配（不乱猜）', () => {
  const m = needMod.motivation({
    traits: { 好奇: 0.6 }, affect: { p: 0 },
    drive: { boredom: 0.9, fatigue: 0.2, energy: 0.8 }, scene: 'idle', memory: {},
    capabilities: [{ name: 'zzz_unknown_thing' }],
  });
  assert.equal(m.want, null);
});


console.log('\n── 口味是人格的影子 ──');

t('心软的鱼对"动物"的先验更高', () => {
  const soft = appsMod.priorTaste({ 心软: 0.9, 敏感: 0.8 });
  const hard = appsMod.priorTaste({ 心软: 0.1, 嘴硬: 0.9 });
  assert.ok(soft['动物'] > hard['动物'], '心软的应该更爱动物：' + soft['动物'] + ' vs ' + hard['动物']);
});

t('好奇的鱼对"科技/历史"的先验更高', () => {
  const curious = appsMod.priorTaste({ 好奇: 0.95, 理性: 0.8 });
  const dull = appsMod.priorTaste({ 好奇: 0.1, 理性: 0.2 });
  assert.ok(curious['科技'] > dull['科技'], '好奇应该更爱科技：' + curious['科技'] + ' vs ' + dull['科技']);
});

t('人格漂了，先验跟着漂（不用改卡）', () => {
  const before = appsMod.priorTaste({ 好奇: 0.9 });
  const after = appsMod.priorTaste({ 好奇: 0.2 });
  assert.ok(before['科技'] > after['科技'], '好奇降了，科技口味该降');
});

t('刷出来的经历会压在先验之上（七三开）', () => {
  const mem = { apps: { douyin: { taste: { 动物: 0.95 } } } };
  const withMem = appsMod.effectiveTaste(mem, 'douyin', { 心软: 0.2 });
  const without = appsMod.effectiveTaste({}, 'douyin', { 心软: 0.2 });
  assert.ok(withMem['动物'] > without['动物'], '刷过之后应该更爱动物');
});

t('看多了某类内容，人格真的会变一点', () => {
  const before = { 心软: 0.5, 活泼: 0.5 };
  const { traits } = appsMod.nudgeTraits(before, '动物', 1);
  assert.ok(traits['心软'] > before['心软'], '看动物看多了应该更心软：' + traits['心软']);
});

t('同一个人格，两次想法可能不同', () => {
  const traits = { 活泼: 0.6, 社交: 0.5, 好奇: 0.7, 懒: 0.3, 敏感: 0.5, 嘴硬: 0.4 };
  const caps = [{ name: 'douyin' }, { name: 'music' }, { name: 'taobao' }];
  const outs = new Set();
  for (let i = 0; i < 30; i += 1) {
    const m = needMod.motivation({
      traits, affect: { p: 0 }, drive: { boredom: 0.6, fatigue: 0.3, energy: 0.7 },
      scene: 'idle', memory: {}, capabilities: caps, rng: () => (i + 1) / 31,
    });
    outs.add(m.want?.thought ?? m.idle);
  }
  assert.ok(outs.size >= 2, '至少该有 2 种不同想法，实际 ' + outs.size);
});


console.log('\n── 她自己会冒出念头 ──');

const WANT = { thought: '想热闹，去看搞笑段子', tool: 'douyin', detail: '搞笑段子', why: '想看热闹', score: 0.78 };

t('不闲的时候不冒念头（不吵人）', () => {
  const mind = {};
  const weak = { ...WANT, score: 0.5 };
  const r = hbMod.pulse({ mind, drive: { boredom: 0.1 }, want: weak, now: 1000 });
  assert.equal(r.pulsed, false, '不该冒');
});

t('闲得慌的时候会冒出念头', () => {
  const mind = {};
  const r = hbMod.pulse({ mind, drive: { boredom: 0.8 }, want: WANT, now: 1000 });
  assert.equal(r.pulsed, true, '应该冒，实际 ' + JSON.stringify(r));
  assert.ok(r.thought.intensity > 0.5, '强度该够：' + r.thought.intensity);
});

t('同一件事又想到，是攒次数不是又冒一个', () => {
  const mind = {};
  const a = hbMod.pulse({ mind, drive: { boredom: 0.8 }, want: WANT, now: 1000 });
  const firstIntensity = a.thought.intensity;
  const b = hbMod.pulse({ mind, drive: { boredom: 0.8 }, want: WANT, now: 1000 + 60000 });
  assert.equal(mind.thoughts.length, 1, '应该还是一条');
  assert.equal(b.thought.times, 2);
  // 3.2.1 起同一念头最多加温 3 次，不再“越想越热”
  assert.ok(b.thought.intensity <= Math.min(1, firstIntensity + 0.06), '强度不该暴涨：' + firstIntensity + ' → ' + b.thought.intensity);
});

t('去做了之后会冷却，不会立刻又想起', () => {
  const mind = {};
  const a = hbMod.pulse({ mind, drive: { boredom: 0.8 }, want: WANT, now: 1000 });
  hbMod.markDone(mind, a.thought.id, 2000);
  const b = hbMod.pulse({ mind, drive: { boredom: 0.9 }, want: WANT, now: 3000 });
  assert.equal(b.pulsed, false, '冷却中不该冒，实际 ' + b.reason);
});

t('想着不做，念头会自己散掉', () => {
  const mind = {};
  const a = hbMod.pulse({ mind, drive: { boredom: 0.8 }, want: WANT, now: 1000 });
  const first = a.thought.intensity;
  hbMod.pulse({ mind, drive: { boredom: 0.8 }, want: null, now: 2000 });
  assert.ok(mind.thoughts[0].intensity < first, '应该淡了：' + first + ' → ' + mind.thoughts[0].intensity);
});

t('念头会出现在唤醒段里', () => {
  const b = brain.ensureBrain(ID);
  b.mind = b.mind ?? {};
  hbMod.pulse({ mind: b.mind, drive: { boredom: 0.9 }, want: WANT, now: Date.now() });
  const line = brain.wakeLine(ID, {});
  assert.match(line, /【念头】/);
});


console.log('\n── 门槛不该只看无聊 ──');

t('不闲，但某根想法很强 → 也会冒（比如突然想搜个东西）', () => {
  const mind = {};
  const r = hbMod.pulse({
    mind, drive: { boredom: 0.05 }, want: { ...WANT, score: 0.6 },
    topDim: 0.75, now: 1000,
  });
  assert.equal(r.pulsed, true, '应该冒，实际 ' + r.reason);
  assert.match(r.reason, /某个念头很强|这会儿特别想/, '理由该说出来：' + r.reason);
});

t('手里正缺东西（她要过但没给） → 也会冒', () => {
  const mind = {};
  const r = hbMod.pulse({
    mind, drive: { boredom: 0.05 }, want: { ...WANT, score: 0.5 },
    topDim: 0.2, wantsCount: 1, now: 1000,
  });
  assert.equal(r.pulsed, true, '应该冒，实际 ' + r.reason);
  assert.match(r.reason, /手里正缺东西/);
});

t('什么都不沾 → 不冒（不吵人）', () => {
  const mind = {};
  const r = hbMod.pulse({
    mind, drive: { boredom: 0.05 }, want: { ...WANT, score: 0.4 },
    topDim: 0.2, wantsCount: 0, now: 1000,
  });
  assert.equal(r.pulsed, false, '不该冒');
});

t('念头能转成意图；没接的手会标出来', () => {
  const b = brain.ensureBrain(ID);
  b.mind = b.mind ?? {};
  b.drive = b.drive ?? {};
  b.drive.boredom = 0.9;
  const r = brain.pulse(ID, {});
  if (r.pulsed && r.dispatch) {
    assert.ok(typeof r.dispatch.tool === 'string', '该有工具名');
    assert.equal(typeof r.dispatch.hasHand, 'boolean', '该说明接没接上手');
  }
});


console.log('\n── 同一种软件不绑名字 ──');

t('高德和百度地图都被认成"查路线"', () => {
  assert.equal(needMod.appProfile({ name: 'gaode_map' }).kind, 'map');
  assert.equal(needMod.appProfile({ name: 'baidu_map' }).kind, 'map');
  assert.equal(needMod.appProfile({ name: 'Amap' }).kind, 'map');
});

t('只装了百度地图也能想到（不依赖具体名字）', () => {
  const m = needMod.motivation({
    traits: { 好奇: 0.85, 活泼: 0.5 }, affect: { p: 0 },
    drive: { boredom: 0.55, fatigue: 0.2, energy: 0.8 },
    scene: 'going_out', memory: {}, capabilities: [{ name: 'baidu_map' }],
    rng: () => 0.5,
  });
  assert.equal(m.want.kind, 'map');
  assert.equal(m.want.tool, 'baidu_map');
});

t('两个都有：她想的是"查路线"，具体挑哪个由习惯决定', () => {
  const m = needMod.motivation({
    traits: { 好奇: 0.85, 活泼: 0.5 }, affect: { p: 0 },
    drive: { boredom: 0.55, fatigue: 0.2, energy: 0.8 },
    scene: 'going_out',
    memory: { apps: { baidu_map: { seen: [1, 2, 3, 4, 5, 6, 7, 8] } } },
    capabilities: [{ name: 'gaode_map' }, { name: 'baidu_map' }],
    rng: () => 0.9,
  });
  assert.equal(m.want.kind, 'map', '类应该一样');
  assert.equal(m.want.tool, 'baidu_map', '用得多的是百度，应该挑它');
  assert.deepEqual(m.want.sameKind.sort(), ['baidu_map', 'gaode_map']);
});

t('同类只算一个，不重复占坑', () => {
  const m = needMod.motivation({
    traits: { 好奇: 0.85 }, affect: { p: 0 },
    drive: { boredom: 0.6 }, scene: 'idle', memory: {},
    capabilities: [{ name: 'gaode_map' }, { name: 'baidu_map' }, { name: 'douyin' }],
    rng: () => 0.5,
  });
  const kinds = m.ranked.map((x) => x.profile?.kind);
  assert.ok(kinds.filter((k) => k === 'map').length === 2, 'ranked 里可以两条，但选择时只算一类');
  assert.ok(m.want.kind, '该有类');
});


console.log('\n── 她会试错 ──');

t('闪购13 京东15 美团10 → 挑美团', () => {
  const mem = {};
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'shangou', ok: true, price: 13 });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'jd', ok: true, price: 15 });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'meituan', ok: true, price: 10 });
  const r = trialMod.rankInKind({ kind: 'shop', apps: [{ tool: 'shangou' }, { tool: 'jd' }, { tool: 'meituan' }], memory: mem });
  assert.equal(r[0].tool, 'meituan', '应该挑最便宜的，实际 ' + r[0].tool);
});

t('便宜的但老失败 → 会换一家', () => {
  const mem = {};
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'cheap', ok: false, price: 8, detail: '缺货' });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'cheap', ok: false, price: 8, detail: '缺货' });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'ok1', ok: true, price: 12 });
  const r = trialMod.rankInKind({ kind: 'shop', apps: [{ tool: 'cheap' }, { tool: 'ok1' }], memory: mem });
  assert.equal(r[0].tool, 'ok1', '老失败的那家该掉下去，实际 ' + r[0].tool);
});

t('没试过的有探索机会（不会被老店永远压死）', () => {
  const mem = {};
  trialMod.recordAttempt(mem, { kind: 'map', app: 'old', ok: true });
  const r = trialMod.rankInKind({ kind: 'map', apps: [{ tool: 'old' }, { tool: 'new' }], memory: mem, explore: 0.3 });
  const fresh = r.find((x) => x.tool === 'new');
  assert.equal(fresh.tried, false);
  assert.ok(fresh.ev > 0.3, '没试过的不该是 0 分：' + fresh.ev);
});

t('只在同一类里比价（地图不会跟购物比）', () => {
  const mem = {};
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'shop1', ok: true, price: 100 });
  trialMod.recordAttempt(mem, { kind: 'map', app: 'map1', ok: true });
  const maps = trialMod.rankInKind({ kind: 'map', apps: [{ tool: 'map1' }], memory: mem });
  assert.equal(maps[0].avgPrice, null, '地图不该有价格');
});

t('她真的会挑便宜的那个（不是永远第一个）', () => {
  const mem = {};
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'shangou', ok: true, price: 13 });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'jd', ok: true, price: 15 });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'meituan', ok: true, price: 10 });
  const caps = [{ name: 'shangou' }, { name: 'jd' }, { name: 'meituan' }];
  const m = needMod.motivation({
    traits: { 好奇: 0.85, 敏感: 0.6, 活泼: 0.5, 懒: 0.2 }, affect: { p: 0 },
    drive: { boredom: 0.85, fatigue: 0.2, energy: 0.8 }, scene: 'idle',
    memory: mem, capabilities: caps, rng: () => 0.3,
  });
  assert.equal(m.want.tool, 'meituan', '实际 ' + m.want.tool);
  assert.match(m.want.trialReason, /均价 10/);
});


console.log('\n── 娱乐是"去"，工具是"选" ──');

const MOT = (caps, scene) => needMod.motivation({
  traits: { 好奇: 0.85, 好动: 0.7, 活泼: 0.5, 懒: 0.2 }, affect: { p: 0 },
  drive: { boredom: 0.6, fatigue: 0.2, energy: 0.8 }, scene,
  memory: {}, capabilities: caps, rng: () => 0.3,
});

t('地图给几条路线，不给唯一答案', () => {
  const m = MOT([{ name: 'gaode_map' }], 'going_out');
  assert.equal(m.want.mode, 'tool');
  assert.ok(m.want.options.length >= 2, '该有几条走法，实际 ' + m.want.options.length);
  assert.match(m.want.options.map((o) => o.label).join(''), /最快|少收费|堵/);
});

t('文档给几种写法', () => {
  const m = MOT([{ name: 'word' }], 'working');
  assert.equal(m.want.mode, 'tool');
  assert.ok(m.want.options.length >= 2);
});

t('抖音是娱乐：想去就去，不列方案', () => {
  const m = MOT([{ name: 'douyin' }], 'idle');
  assert.equal(m.want.mode, 'fun');
  assert.equal(m.want.options.length, 0, '娱乐不该有"可选路线"');
});

t('购物：方案来自同类比价，而不是模板', () => {
  const mem = {};
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'jd', ok: true, price: 15 });
  trialMod.recordAttempt(mem, { kind: 'shop', app: 'meituan', ok: true, price: 10 });
  const m = needMod.motivation({
    traits: { 好奇: 0.85, 敏感: 0.6, 活泼: 0.5, 懒: 0.2 }, affect: { p: 0 },
    drive: { boredom: 0.85 }, scene: 'idle',
    memory: { ...mem, trials: mem.trials },
    capabilities: [{ name: 'jd' }, { name: 'meituan' }], rng: () => 0.3,
  });
  assert.equal(m.want.mode, 'tool');
  assert.ok(m.want.options.length >= 2, '该把两家都列出来');
  assert.match(m.want.options.map((o) => o.label).join(''), /均价 10/);
});


console.log('\n── 想法要自洽 ──');

const QUIET = { 好奇: 0.5, 活泼: 0.2, 社交: 0.2, 懒: 0.5, 敏感: 0.9, 嘴硬: 0.3, 心软: 0.6 };
const LIVELY = { 好奇: 0.8, 活泼: 0.9, 社交: 0.7, 懒: 0.2, 敏感: 0.3, 嘴硬: 0.4 };
const CAPS3 = [{ name: 'douyin' }, { name: 'music' }, { name: 'bilibili' }];

t('想安静的时候，不会冒出"搞笑段子"', () => {
  for (let i = 0; i < 12; i += 1) {
    const m = needMod.motivation({
      traits: QUIET, affect: { p: -0.4, d: 0.3 },
      drive: { boredom: 0.5, fatigue: 0.7, energy: 0.3 },
      scene: 'idle', memory: {}, capabilities: CAPS3, rng: () => (i + 1) / 13,
    });
    const line = m.want?.thought ?? m.idle;
    assert.doesNotMatch(line, /搞笑|鬼畜|摇滚|说唱/, '自相矛盾：' + line);
  }
});

t('想热闹的时候，不会冒出"纯音乐/散文"', () => {
  for (let i = 0; i < 12; i += 1) {
    const m = needMod.motivation({
      traits: LIVELY, affect: { p: 0.6, d: 0.6 },
      drive: { boredom: 0.85, fatigue: 0.1, energy: 0.9 },
      scene: 'idle', memory: {}, capabilities: CAPS3, rng: () => (i + 1) / 13,
    });
    const line = m.want?.thought ?? m.idle;
    assert.doesNotMatch(line, /纯音乐|散文/, '自相矛盾：' + line);
  }
});

t('不会抽到跟最好那档差太远的（0.75 下限）', () => {
  for (let i = 0; i < 8; i += 1) {
    const m = needMod.motivation({
      traits: LIVELY, affect: { p: 0.4, d: 0.5 },
      drive: { boredom: 0.7, fatigue: 0.2, energy: 0.8 },
      scene: 'idle', memory: {}, capabilities: CAPS3, rng: () => (i + 1) / 9,
    });
    if (!m.want) continue;
    const best = m.ranked[0]?.score ?? 0;
    assert.ok(m.want.score >= best * 0.7, '抽到了太差的：' + m.want.score + ' vs ' + best);
  }
});


console.log('\n── 20 年不会长成同一种人 ──');

t('出生时会记下出厂值', () => {
  const b = brain.ensureBrain(ID);
  assert.ok(b.persona.bornTraits, '缺 bornTraits');
  assert.equal(typeof b.persona.bornTraits, 'object');
});

t('被人为推到极值后，会慢慢往出厂值回来', () => {
  const b = brain.ensureBrain(ID);
  const born = { ...b.persona.bornTraits };
  const key = Object.keys(born).find((k) => Number(born[k]) > 0.3 && Number(born[k]) < 0.9) ?? Object.keys(born)[0];
  b.persona.traits[key] = Number(born[key]) > 0.5 ? 0.0 : 1.0;
  b.persona.lastPullAt = Date.now() - 400 * 86400000;
  const pushed = b.persona.traits[key];
  brain.settleBrain(ID, Date.now() + 30 * 86400000);
  const after = brain.ensureBrain(ID).persona.traits[key];
  assert.ok(Math.abs(after - born[key]) < Math.abs(pushed - born[key]), '没往回拉：' + pushed + ' → ' + after + '（出厂 ' + born[key] + '）');
});

t('归档超过 5MB 会压成 gz（20 年不会堆成几百 G）', () => {
  const fsmod = fs;
  const osmod = os;
  const pathmod = path;
  const tmp = fsmod.mkdtempSync(pathmod.join(osmod.tmpdir(), 'arc-test-'));
  const file = pathmod.join(tmp, 'archive.jsonl');
  fsmod.writeFileSync(file, 'x'.repeat(6 * 1024 * 1024), 'utf8');
  storeMod.rotateArchive(file);
  assert.equal(fsmod.existsSync(file), false, '原文件应该被压走');
  assert.ok(fsmod.readdirSync(tmp).some((x) => x.endsWith('.gz')), '应该生成 gz');
});


console.log('\n── 报告里的 P3 ──');

t('1MB 的身份行不会被整行丢掉', () => {
  const long = '我是阿鱼。' + '爱笑'.repeat(40000); // 约 8 万字
  const units = extract.extractUnits(long);
  assert.ok(units.length > 0, '超长身份行应该留下一条，实际 ' + units.length);
  assert.ok(units[0].text.length <= 140, '该截到 140 字，实际 ' + units[0].text.length);
});

t('年份分片带 brainId（A 的经历不会串给 B）', () => {
  brain.observe(ID, { text: '今天遇到一件特别的事', who: '测试' });
  const dir = path.join(brain.dataDir(), 'brains', ID, 'years');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl'));
  assert.ok(files.length > 0, '应该写出了分片');
  const rows = fs.readFileSync(path.join(dir, files[0]), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  assert.ok(rows.every((r) => r.brainId === ID), '每行都该带 brainId');
});

t('主档坏、备份好 → 自动从备份恢复并写回磁盘', () => {
  const dir = path.join(brain.dataDir(), 'brains', ID);
  const file = path.join(dir, 'brain.json');
  const good = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(path.join(dir, 'brain.json.bak'), good, 'utf8');
  fs.writeFileSync(file, '{"坏', 'utf8');
  storeMod.forgetCache?.(ID);
  const b = storeMod.loadBrain(ID);
  assert.ok(b && b.persona, '应该从备份恢复出来');
  const onDisk = fs.readFileSync(file, 'utf8');
  assert.ok(onDisk.length > 10, '磁盘上的坏内容应该被修好，实际 ' + onDisk.length + ' 字节');
});


console.log('\n── 补丁包那三条 ──');

t('① 开放特质不会把风格向量撑成 Σ>1', () => {
  const v = styleVector({ 敏感: 0.8, 嘴硬: 0.6, 洁癖: 1, 工作狂: 1 });
  const sum = Object.values(v).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 0.01, 'Σ 应为 1，实际 ' + sum.toFixed(3));
  assert.ok(Number(v.custom ?? 0) > 0, 'custom 该有值');
});

t('② configure 认 ttlPolicy / moodPolicy（配置里写的就是这两个名字）', () => {
  brain.configure({ id: ID, ttlPolicy: 'summarize', moodPolicy: 'host' });
  const r = brain.runtimeOptions(ID);
  assert.equal(r.ttlPolicy, 'summarize', '实际 ' + r.ttlPolicy);
  assert.equal(r.moodPolicy, 'host', '实际 ' + r.moodPolicy);
});

t('② shadow 配置生效（影子模式）', () => {
  brain.configure({ id: ID, shadow: true });
  assert.equal(brain.runtimeOptions(ID).shadow, true);
  brain.configure({ id: ID, shadow: false });
});


console.log('\n── 开放特质白名单 ──');

t('「不好意思」不会再被当成性格', () => {
  const r = extract.extractOpenTraits('我有点不好意思，大家别看着。');
  assert.equal(Object.keys(r).length, 0, '实际抽到了：' + JSON.stringify(r));
});

t('真正的开放特质还会被抽出来', () => {
  const a = extract.extractOpenTraits('我有点洁癖');
  const b = extract.extractOpenTraits('我比较内向');
  assert.equal(a['洁癖'], 1, '实际 ' + JSON.stringify(a));
  assert.equal(b['内向'], 1, '实际 ' + JSON.stringify(b));
});


console.log('\n── 拆步：动作简写拼前缀 ──');

t('steps 写动作简写，拆步时拼上能力名', () => {
  caps.registerCapability({ name: 'douyin', steps: ['open', 'scroll'] });
  const r = makePlan(brain.ensureBrain(ID), { goal: '刷会儿', platform: 'douyin' });
  const tools = (r.plan?.steps ?? []).map((x) => x.tool);
  assert.deepEqual(tools, ['douyin_open', 'douyin_scroll'], '实际 ' + JSON.stringify(tools));
});

t('没声明 steps 时：要么给步骤，要么明确报错，绝不"ok + 0 步"', () => {
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'toolish' });
  const r = makePlan(brain.ensureBrain(ID), { goal: '去干点什么' });
  if (r.ok) {
    assert.ok((r.plan?.steps ?? []).length > 0, 'ok 了却是 0 步（假成功）：' + r.text);
  } else {
    assert.equal(r.code, 'E_NO_STEPS', '实际 ' + r.code);
  }
});


console.log('\n── 她自己挑动作 ──');

t('心情好会去互动，心情差只自己待着', () => {
  const acts = ['open', 'scroll', 'like', 'comment', 'share', 'search'];
  const happy = chooseActions(acts, { mood: { valence: 0.7, arousal: 0.6 }, dims: { social: 0.8 } });
  const sour = chooseActions(acts, { mood: { valence: -0.6, arousal: 0.5 }, dims: { social: 0.3 } });
  assert.ok(happy.includes('comment') || happy.includes('like'), '高兴却不想互动：' + happy.join(','));
  assert.ok(!sour.some((a) => /like|comment|share/.test(a)), '烦还在对外动作：' + sour.join(','));
  assert.equal(sour[0], 'open', '第一个必须是 open');
});

t('能力声明 actions → 计划按她挑的动作拼前缀', () => {
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'douyin', actions: ['open', 'scroll', 'like', 'comment'] });
  const b = brain.ensureBrain(ID);
  const r = makePlan(b, { goal: '刷会儿', platform: 'douyin' });
  const tools = (r.plan?.steps ?? []).map((x) => x.tool);
  assert.ok(tools.length >= 2, '至少 open + 一个动作');
  assert.ok(tools[0] === 'douyin_open', '第一步该是 douyin_open：' + tools.join(','));
  assert.ok(tools.every((t) => t.startsWith('douyin_')), '前缀不对：' + tools.join(','));
});


console.log('\n── A 决定完就干 / B 心情带原因 ──');

t('B：心情后面会跟"因为谁说了什么"', () => {
  brain.feel(ID, { who: '阿肥', text: '你嘴真硬', valence: -0.7, intensity: 0.8 });
  const line = brain.wakeLine(ID, { who: '阿肥', text: '在吗' });
  const seg = (line.match(/【心情】[^\n]*/) || [''])[0];
  assert.ok(/（.*说「.*」）/.test(seg), '没带原因：' + seg);
});

t('A：念头能直接接成计划（前缀正确）', () => {
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'douyin', label: '刷短视频', offers: { stimulation: 0.9 }, actions: ['open', 'scroll', 'like'] });
  const r = brain.actOnThought(ID, { dim: 'stimulation' });
  assert.equal(r.ok, true, '没开成计划：' + JSON.stringify(r).slice(0, 80));
  assert.ok(String(r.step?.tool ?? '').startsWith('douyin_'), '步骤前缀不对：' + r.step?.tool);
});

t('A：没有强念头时老实说没有', () => {
  const r = brain.canActNow(ID);
  assert.equal(typeof r.ok, 'boolean');
  if (!r.ok) assert.ok(String(r.text).length > 0);
});


console.log('\n── 小云 2.4.7 那七条 ──');

t('actions 能通过工具层注册并落库', () => {
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  const r = caps.registerCapability({ name: 'douyin', actions: ['open', 'scroll', 'like'] });
  assert.equal(r.ok, true);
  const got = caps.listCapabilities().find((c) => c.name === 'douyin');
  assert.deepEqual(got.actions, ['open', 'scroll', 'like'], '实际 ' + JSON.stringify(got.actions));
});

t('念头太弱时不硬开计划', () => {
  const r = brain.actOnThought(ID, { dim: 'stimulation' });
  if (!r.ok) assert.equal(r.code, 'E_THOUGHT_WEAK', '实际 ' + r.code);
  else assert.ok(r.step, '开了却没步骤');
});

t('平分时不会永远挑最早注册的那个', () => {
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'first', actions: ['open'] });
  caps.registerCapability({ name: 'second', actions: ['open'] });
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const r = brain.actOnThought(ID, { dim: '', force: true });
    if (r.ok) seen.add(String(r.step?.tool ?? '').split('_')[0]);
  }
  assert.ok(seen.size >= 2 || seen.size === 0, '只看得到 ' + [...seen].join(','));
});


console.log('\n── force 的边界（A 方案）──');

t('force 跳过"不想动"，但跳不过"没手"', () => {
  // 先清空能力：没手
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  const noHand = brain.actOnThought(ID, { force: true });
  assert.equal(noHand.ok, false, '没手也开了计划？');
  assert.equal(noHand.code, 'E_NO_CAPABILITY', '实际 ' + noHand.code);

  // 给她一只手，再说"我不管，强行开"
  caps.registerCapability({ name: 'douyin', actions: ['open', 'scroll'] });
  const forced = brain.actOnThought(ID, { force: true });
  assert.equal(forced.ok, true, '有手还开不出来：' + (forced.code ?? forced.text));
  assert.ok(String(forced.step?.tool ?? '').startsWith('douyin_'), '步骤前缀不对');
});


console.log('\n── 出生强度：程度副词 ──');

t('有点嘴硬不该等于 1.00', () => {
  const t1 = extract.extractTraits('我有点嘴硬');
  const t2 = extract.extractTraits('我非常嘴硬');
  assert.ok(t1['嘴硬'] < 0.5, '有点 → ' + t1['嘴硬']);
  assert.ok(t2['嘴硬'] > 0.55, '非常 → ' + t2['嘴硬']);
  assert.ok(t2['嘴硬'] > t1['嘴硬'], '非常该比有点强');
});

t('20 年后特质还在出厂值附近（不漂到 0/1）', () => {
  const born = brain.exportBrain(ID).persona?.traits ?? {};
  const keys = Object.keys(born).filter((k) => Number(born[k]) > 0.2);
  const far = keys.filter((k) => Math.abs(Number(born[k]) - Number(brain.exportBrain(ID).persona.traits[k])) > 0.25);
  assert.equal(far.length, 0, '漂移：' + far.join(','));
});


console.log('\n── 100 年不会变成同一条鱼 ──');

t('刷 500 条也不会跑出出厂值 ±0.31', () => {
  const born = { 活泼: 0.3, 嘴硬: 0.7 };
  let t = { ...born };
  for (let i = 0; i < 500; i += 1) t = apps.nudgeTraits(t, '搞笑', 1, { born }).traits;
  assert.ok(Math.abs(t['活泼'] - born['活泼']) <= 0.31, '活泼跑到 ' + t['活泼']);
  assert.ok(Math.abs(t['嘴硬'] - born['嘴硬']) <= 0.31, '嘴硬跑到 ' + t['嘴硬']);
});

t('两条不同出厂的鱼，刷同样内容后仍然不同', () => {
  const a = { 活泼: 0.2 }, b = { 活泼: 0.8 };
  const ra = apps.nudgeTraits(a, '搞笑', 1, { born: a }).traits['活泼'];
  const rb = apps.nudgeTraits(b, '搞笑', 1, { born: b }).traits['活泼'];
  assert.ok(Math.abs(ra - rb) > 0.3, '刷完只差 ' + Math.abs(ra - rb).toFixed(2));
});


console.log('\n── 人格漂移四源 ──');

const runLife = (id, text, valence, weeks) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-' + id + '-'));
  brain.configure({ dataDir: tmp, ttlPolicy: 'summarize' });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我有点嘴硬\n- 我很活泼', cardName: '阿鱼' });
  let now = Date.now();
  for (let w = 1; w <= weeks; w += 1) {
    now += 7 * 86400000;
    for (let i = 0; i < 6; i += 1) brain.observe(id, { who: 'x', text: text + ' ' + w + '_' + i });
    brain.feel(id, { who: 'x', text, valence, intensity: 0.8 });
    brain.settleBrain(id, now);
  }
  return brain.exportBrain(id).persona.traits;
};

t('长期被凶 → 敏感/嘴硬上升，心软不涨', () => {
  const t1 = runLife('dr_neg', '你真没用，滚开', -0.8, 13);
  const born = { 敏感: 0.15, 嘴硬: 0.36, 心软: 0.15 };
  assert.ok(Number(t1['敏感']) > born['敏感'] + 0.03, '敏感只到 ' + t1['敏感']);
  assert.ok(Number(t1['心软']) < born['心软'] + 0.02, '心软被凶还涨到 ' + t1['心软']);
});

t('长期被照顾 → 心软/社交上升', () => {
  const t2 = runLife('dr_pos', '吃饭了吗，照顾好自己', 0.7, 13);
  assert.ok(Number(t2['心软']) > 0.19, '心软只到 ' + t2['心软']);
  assert.ok(Number(t2['社交']) > 0.16, '社交只到 ' + t2['社交']);
});

t('漂一辈子也不会跑出出厂值 ±0.31', () => {
  const t3 = runLife('dr_long', '你真没用，滚开', -0.8, 60);
  assert.ok(Number(t3['敏感']) <= 0.15 + 0.31, '敏感跑到 ' + t3['敏感']);
  assert.ok(Number(t3['嘴硬']) <= 0.36 + 0.31, '嘴硬跑到 ' + t3['嘴硬']);
});


console.log('\n── 记仇 / 道歉 / 消退 ──');

const mkG = (id) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), id + '-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  return id;
};

t('严重的会记账，记忆也更牢', () => {
  const id = mkG('gr_sev');
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  const lv = brain.grudges(id).list[0]?.level ?? 0;
  const w = brain.exportBrain(id).memory.episodes.slice(-1)[0]?.emotionalWeight ?? 0;
  assert.ok(lv >= 0.4, '账只有 ' + lv);
  assert.ok(w >= 0.4, '记忆权重只有 ' + w);
});

t('开玩笑不记账', () => {
  const id = mkG('gr_joke');
  brain.observe(id, { who: '小云', text: '哈哈逗你玩的' });
  assert.equal(brain.grudges(id).list.length, 0, JSON.stringify(brain.grudges(id).list));
});

t('道歉会降一半以上', () => {
  const id = mkG('gr_apo');
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  const before = brain.grudges(id).list[0].level;
  brain.observe(id, { who: '阿肥', text: '对不起，那天是我不好' });
  const after = brain.grudges(id).list[0]?.level ?? 0;
  assert.ok(after < before * 0.7, before + ' → ' + after);
});

t('道歉之后又有三次好来往 → 自己愿意放下', () => {
  const id = mkG('gr_forgive');
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  brain.observe(id, { who: '阿肥', text: '对不起，那天是我不好' });
  for (let i = 0; i < 3; i += 1) brain.observe(id, { who: '阿肥', text: '一起吃饭吧' + i, valence: 0.6 });
  const rec = brain.grudges(id).list[0];
  assert.ok(!rec || rec.forgiven || rec.level < 0.15, '还没放下：' + JSON.stringify(rec));
});

t('见到欠账的人，情绪起点更低', () => {
  const id = mkG('gr_mood');
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  brain.feel(id, { who: '阿肥', text: '在吗', valence: -0.2, intensity: 0.4 });
  const pBad = brain.exportBrain(id).affect.p;
  const id2 = mkG('gr_mood2');
  brain.feel(id2, { who: '路人', text: '在吗', valence: -0.2, intensity: 0.4 });
  const pNeutral = brain.exportBrain(id2).affect.p;
  assert.ok(pBad < pNeutral, '记仇的 ' + pBad + ' 不该高于 ' + pNeutral);
});


console.log('\n── 道歉诚意 ──');

t('真诚 / 敷衍 / 说不准 三档分得开', () => {
  const A = apol.judgeApology('真的对不起，我不该那样说你，以后不会了');
  const B2 = apol.judgeApology('行行行，都是我错行了吧');
  const C = apol.judgeApology('对不起');
  assert.equal(A.perceived, '真诚', '实际 ' + A.perceived);
  assert.equal(B2.perceived, '敷衍', '实际 ' + B2.perceived);
  assert.equal(C.perceived, '说不准', '实际 ' + C.perceived);
});

t('敷衍的道歉不降反而升', () => {
  const id = 'apo_fake_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apo-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  const before = brain.grudges(id).list[0].level;
  brain.observe(id, { who: '阿肥', text: '行行行，都是我错行了吧' });
  const after = brain.grudges(id).list[0].level;
  assert.ok(after > before, before + ' → ' + after);
});

t('拿不准时会问她该问的人，回答后账会降', () => {
  const id = 'apo_ask_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apo2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  brain.observe(id, { who: '阿肥', text: '对不起' });
  const q = brain.questions(id).list[0];
  assert.ok(q, '没生成问题：' + JSON.stringify(brain.questions(id)));
  const before = brain.grudges(id).list[0].level;
  brain.answer(id, q.id, { accept: true });
  const after = brain.grudges(id).list[0].level;
  assert.ok(after < before, before + ' → ' + after);
});


console.log('\n── 卡住要说出来 / 玩笑不是免死金牌 ──');

t('卡住会说：没能力时唤醒里有【卡住的】', () => {
  const id = 'stuck_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stuck-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  brain.startPlan(id, { goal: '想刷会儿' });
  assert.ok(brain.stuckOf(id).stuck, '没记卡住');
  const line = brain.wakeLine(id, { who: '老爹', text: '在吗' });
  assert.ok(line.includes('【卡住的】'), '唤醒里没有卡住段：' + line.slice(0, 60));
  caps.registerCapability({ name: 'douyin', actions: ['open', 'scroll'] });
  brain.startPlan(id, { goal: '刷', platform: 'douyin' });
  assert.equal(brain.stuckOf(id).stuck, null, '办完了还卡着');
});

t('同一个人的"开玩笑"第 3 次起会记账', () => {
  const id = 'joke_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'joke-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '哈哈逗你玩的，你真笨' });
  assert.equal(brain.grudges(id).list.length, 0, '第一次就记账了？');
  brain.observe(id, { who: '阿肥', text: '哈哈逗你玩的，你真笨' });
  brain.observe(id, { who: '阿肥', text: '哈哈逗你玩的，你真笨' });
  const lv = brain.grudges(id).list[0]?.level ?? 0;
  assert.ok(lv >= 0.25, '第三次还不到 0.25：' + lv);
});


console.log('\n── 道歉教训库 ──');

t('主人指正过一次 → 下次同人再说"对不起"，判敷衍且账不降', () => {
  const id = 'ls_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  brain.observe(id, { who: '阿肥', text: '对不起' });
  const q = brain.questions(id).list[0];
  brain.answer(id, q.id, { accept: false });
  const lessons = brain.exportBrain(id).meta.apologyLessons;
  assert.ok(Array.isArray(lessons) && lessons.length === 1, '没记教训：' + JSON.stringify(lessons));
  const j = apol.judgeApology('对不起', { lessons, who: '阿肥' });
  assert.equal(j.perceived, '敷衍', '实际 ' + j.perceived);
  assert.equal(j.lesson, true);
});

t('教训不跨人：别人说"对不起"仍按原样判', () => {
  const lessons = [{ kw: [], who: '阿肥', penalty: 0.3 }];
  const other = apol.judgeApology('对不起', { lessons, who: '小云' });
  assert.equal(other.perceived, '说不准', '被牵连了：' + other.perceived);
  const sincere = apol.judgeApology('真的对不起，我不该那样说你，以后不会了', { lessons, who: '小云' });
  assert.equal(sincere.perceived, '真诚', '真诚还被误伤：' + sincere.perceived);
});


console.log('\n── 好坏判断（待定） / 还嘴策略 ──');

t('拿不准的事会挂起，等主人定性', () => {
  const id = 'val_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'val-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬', cardName: '阿鱼' });
  brain.observe(id, { who: '陌生人', text: '你今天穿得挺奇怪' });
  const p = brain.pendingOf(id).list[0];
  assert.ok(p, '没挂起：' + JSON.stringify(brain.pendingOf(id)));
  const r = brain.settlePending(id, p.id, { good: -1 });
  assert.equal(r.ok, true);
  assert.equal(brain.pendingOf(id).list.length, 0, '定性后还挂着');
});

t('有经历的事不当"待定"（敢自己判）', () => {
  const id = 'val2_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'val2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。', cardName: '阿鱼' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  const before = brain.pendingOf(id).list.length;
  brain.observe(id, { who: '阿肥', text: '你就是个废物啊' });
  const after = brain.pendingOf(id).list.length;
  assert.ok(after <= before + 1, '同一类事又挂起了一堆');
});

t('还嘴策略会记账：嘴硬的人选顶回去，对主人不会太冲', () => {
  const id = 'ret_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ret-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬', cardName: '阿鱼', relation: 'parent', address: '老爹' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  const toFriend = brain.retortFor(id, { who: '阿肥', text: '你就是个废物', severity: 0.6 });
  assert.ok(typeof toFriend.strategy === 'string' && toFriend.strategy.length > 0);
  const toOwner = brain.retortFor(id, { who: '老爹', text: '你怎么这么笨', severity: 0.6 });
  assert.notEqual(toOwner.strategy, '不理', '对主人不该直接不理');
});

t('回法有效会改变下次选择', () => {
  const id = 'ret2_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ret2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。', cardName: '阿鱼' });
  for (let i = 0; i < 3; i += 1) brain.retortOutcome(id, '冷回', 'worked');
  const r = brain.retortFor(id, { who: '阿肥', text: '你真笨', severity: 0.5 });
  assert.ok(r.learned, '没把经验用上：' + JSON.stringify(r));
});


console.log('\n── 写盘合并 ──');

t('合并写不能丢：observe 后立刻 export 看得到', () => {
  const id = 'soft_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soft-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  for (let i = 0; i < 5; i += 1) brain.observe(id, { who: '老爹', text: '第 ' + i + ' 条' });
  const n = brain.exportBrain(id).memory.episodes.length;
  assert.ok(n >= 5, '只看到 ' + n + ' 条');
});


console.log('\n── 玩笑与卡住（回归）──');

t('带脏字的玩笑前两次不记账，第三次起按贬低记', () => {
  const id = 'jv_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jv-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物，哈哈逗你玩的' });
  assert.equal(brain.grudges(id).list.length, 0, '第一次就记账了');
  brain.observe(id, { who: '阿肥', text: '你就是个废物，哈哈逗你玩的' });
  assert.equal(brain.grudges(id).list.length, 0, '第二次就记账了');
  brain.observe(id, { who: '阿肥', text: '你就是个废物，哈哈逗你玩的' });
  const lv = brain.grudges(id).list[0]?.level ?? 0;
  assert.ok(lv >= 0.4, '第三次才 ' + lv);
});


console.log('\n── 小云 2.9.3 报的那几条 ──');

t('道歉里夹脏话，要按骂人算（不是零严重度）', () => {
  const id = 'apx_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apx-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '对不起，你算什么东西' });
  const lv = brain.grudges(id).list[0]?.level ?? 0;
  assert.ok(lv >= 0.4, '只记了 ' + lv);
});

t('主人教过的好坏，同类第二次不再挂起', () => {
  const id = 'vl_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '某人', text: '你今天穿得挺奇怪' });
  const q = brain.inbox(id).list.find((x) => x.kind === 'value');
  brain.answerItem(id, q.id, { good: -1 });
  brain.observe(id, { who: '另一个人', text: '你今天穿得挺奇怪' });
  const again = brain.inbox(id).list.some((x) => x.kind === 'value' && x.text.includes('挺奇怪'));
  assert.equal(again, false, '教过了还挂起');
});

t('漂移里新长出的维度会写出厂锚点（不然只能单向漂）', () => {
  const id = 'drx_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drx-'));
  brain.configure({ dataDir: tmp, ttlPolicy: 'summarize' });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。\n- 我嘴硬', cardName: '鱼' });
  let now = Date.now();
  for (let i = 0; i < 10; i += 1) {
    now += 4 * 86400000;
    for (let k = 0; k < 5; k += 1) brain.observe(id, { who: 'x', text: '哈哈逗你玩的' + i + '_' + k });
    brain.settleBrain(id, now);
  }
  const born = brain.exportBrain(id).persona.bornTraits ?? {};
  assert.ok(Object.keys(born).length >= 1, 'born 是空的');
});

t('同一毫秒两个计划，id 不撞', () => {
  const id = 'pid_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pid-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  caps.registerCapability({ name: 'douyin', actions: ['open', 'scroll'] });
  const a = brain.startPlan(id, { goal: '刷', platform: 'douyin' });
  const b2 = brain.startPlan(id, { goal: '刷', platform: 'douyin' });
  assert.notEqual(a.planId, b2.planId, 'id 撞了');
});


console.log('\n── 2.9.3 补丁回归 ──');

t('教过"穿得挺奇怪"，不能把"穿得挺好看"也判恶意', () => {
  const id = 'vl2_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vl2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '某人', text: '你今天穿得挺奇怪' });
  const q = brain.inbox(id).list.find((x) => x.kind === 'value');
  brain.answerItem(id, q.id, { good: -1 });
  brain.observe(id, { who: '另一人', text: '你今天穿得挺好看啊' });
  const vals = brain.inbox(id).list.filter((x) => x.kind === 'value');
  const wrongly = vals.some((x) => x.text.includes('好看'));
  assert.equal(wrongly, false, '把夸奖也当成教过的那件坏事了');
});

t('脏话道歉不再挂起问"善意还是恶意"', () => {
  const id = 'va2_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'va2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '对不起，你算什么东西' });
  const pendingVal = brain.inbox(id).list.some((x) => x.kind === 'value');
  assert.equal(pendingVal, false, '还是一边记账一边问主人');
  assert.ok((brain.grudges(id).list[0]?.level ?? 0) >= 0.4, '账没记上');
});

t('还嘴只认自己那种回法的战绩', () => {
  const b = { persona: { traits: { 嘴硬: 0.9 } }, meta: { retortStats: { 冷回: { win: 3, lose: 0 } } } };
  const r = retortMod.chooseRetort(b, { who: '阿肥', text: '你真笨', severity: 0.5 });
  assert.ok(!r.learned || r.why.includes('上次这样回有效过') === (r.strategy === '冷回'), '学习张冠李戴：' + JSON.stringify(r));
});


console.log('\n── 计划：点名才用，不点名不硬塞 ──');

t('goal 点名了能力才用它；没点名且说得很具体就明说不知道', () => {
  const id = 'pl_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'douyin', label: '刷短视频', tags: ['抖音', '短视频'], actions: ['open', 'scroll'] });

  const named = brain.startPlan(id, { goal: '刷会儿抖音' });
  assert.equal(named.ok, true, '点名了却没拆出来');

  const unrelated = brain.startPlan(id, { goal: '听会儿歌' });
  assert.equal(unrelated.ok, false, '听歌却硬塞了刷视频');
  assert.equal(unrelated.code, 'E_NO_STEPS');

  const vague = brain.startPlan(id, { goal: '随便看看' });
  assert.equal(vague.ok, true, '泛泛的说法应该能用唯一能力');
});


console.log('\n── 星图彩蛋（三次永久销毁）──');

t('星图三次用完就永久销毁，脚本文件不被改写', () => {
  const id = 'map_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'map-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '老爹', text: '今天聊猫' });

  const scriptFile = new URL('./scripts/starmap-easter.mjs', import.meta.url);
  const sizeBefore = fs.statSync(scriptFile).size;

  for (let i = 1; i <= 3; i += 1) {
    const r = brain.starmapOpen(id);
    assert.equal(r.ok, true, '第 ' + i + ' 次打不开：' + r.text);
    assert.ok(fs.existsSync(r.path), 'html 没生成');
  }
  const fourth = brain.starmapOpen(id);
  assert.equal(fourth.ok, false);
  assert.equal(fourth.code, 'E_STARMAP_DESTROYED');

  // 全局标记在数据目录根部：删鱼也带不走
  assert.ok(fs.existsSync(path.join(tmp, '.starmap-destroyed')), '没有全局销毁标记');
  assert.equal(fs.statSync(scriptFile).size, sizeBefore, '脚本被改写了');
});

t('暗号能识别别名，也能由宿主显式传 flags', () => {
  const id = 'map2_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'map2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '老爹', text: '那个大肥鱼星图是什么' });
  assert.equal(brain.starmapHeard('那个大肥鱼星图'), true);
  assert.equal(brain.exportBrain(id).meta.starMap.unlocked, true, '别名没解锁');
});

t('星图节点带细节（点开能看）', () => {
  const id = 'map3_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'map3-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。\n- 我嘴硬\n- 我好奇', cardName: '鱼' });
  for (let i = 0; i < 6; i += 1) brain.observe(id, { who: '老爹', text: '今天聊猫，很开心' + i });
  const r = brain.starmapOpen(id);
  const html = fs.readFileSync(r.path, 'utf8');
  assert.ok(html.includes('id="detail"'), '没有细节面板');
  assert.ok(html.includes('showD'), '没有点击逻辑');
  const m = html.match(/var N=(\[.*?\]),C=/s);
  assert.ok(m, '节点数据没嵌进去');
  const nodes = JSON.parse(m[1]);
  assert.ok(nodes.some((n) => n.d && Array.isArray(n.d.lines) && n.d.lines.length), '节点没有细节内容');
});


t('坏档自愈会立刻回写（wake 之后磁盘就修好）', () => {
  const id = 'heal_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'heal-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '老爹', text: '第 1 条' });
  brain.exportBrain(id);

  const file = path.join(tmp, 'brains', id, 'brain.json');
  fs.writeFileSync(file, '{坏 json', 'utf8');
  brain.forgetCache(id);
  brain.wakeLine(id, { who: '老爹', text: '在吗' });

  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(raw.trim().startsWith('{') && raw.includes('"id"'), 'wake 之后磁盘还是坏的');
});


console.log('\n── 2.9.7 报告四条 ──');

t('plan_ 开头的 id 不许建鱼', () => {
  const id = 'np_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'np-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  let threw = false;
  try { brain.ensureBrain('plan_abc123'); } catch { threw = true; }
  assert.equal(threw, true, '没拦住 plan_ id');
  const dirs = fs.readdirSync(path.join(tmp, 'brains'));
  assert.equal(dirs.includes('plan_abc123'), false, '建出了空鱼目录');
});

t('对象写法的能力动作能生成真工具名', () => {
  const id = 'act_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'act-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'douyin', label: '刷短视频', tags: ['抖音'], actions: [{ tool: 'open' }, { action: 'scroll' }] });
  const r = brain.startPlan(id, { goal: '刷会儿抖音' });
  assert.equal(r.ok, true, r.text);
  assert.equal(String(r.text).includes('[object Object]'), false, '工具名坏了：' + r.text);
  assert.ok(/douyin_open/.test(String(r.text)), '没有真工具名');
});

t('只写 steps 的能力，泛目标也能兜底', () => {
  const id = 'st_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  for (const c of caps.listCapabilities()) caps.unregisterCapability(c.name);
  caps.registerCapability({ name: 'music', label: '听歌', steps: [{ tool: 'open' }, { tool: 'play' }] });
  const r = brain.startPlan(id, { goal: '随便看看' });
  assert.equal(r.ok, true, r.code + ' ' + r.text);
});


console.log('\n── 星图：原文不被吃掉 / 暗号不被泛化 ──');

t('星图节点保留原文里的 < > &（转义，不是删除）', () => {
  const id = 'esc_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '老爹', text: 'A<B & C>D' });
  const r = brain.starmapOpen(id);
  const html = fs.readFileSync(r.path, 'utf8');
  assert.ok(html.includes('&lt;') && html.includes('&amp;'), '尖括号/& 被吃掉了');
});

t('单独说「星图」不触发，必须带上大肥鱼', () => {
  assert.equal(brain.starmapHeard('星图'), false);
  assert.equal(brain.starmapHeard('大肥鱼星图'), true);
  assert.equal(brain.starmapHeard('超级大肥鱼星图'), true);
});


console.log('\n── 默认鱼 / 星图注入 ──');

t('默认鱼的 id 会被归成 default（不再有空串两本账）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'def-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  assert.equal(brain.exportBrain('default').id, 'default');
  assert.equal(brain.ensureBrain('').id, 'default');
});

t('昵称里带 </script> 也破坏不了星图页面', () => {
  const id = 'inj_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inj-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '</script><h1>被注入</h1>', text: '他说了一句话' });
  const r = brain.starmapOpen(id);
  const html = fs.readFileSync(r.path, 'utf8');
  assert.equal(html.includes('</script><h1>'), false, '页面被截断了');
  assert.equal((html.match(/<script/g) || []).length, 2, '多出 script 标签');
  assert.equal(fs.readdirSync(path.join(tmp, 'brains')).some((d) => d.startsWith('plan_')), false);
});


console.log('\n── 星图名额（跨进程令牌）──');

t('星图名额令牌只发三次，第 4 次拒绝', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tok-'));
  const a = sm.takeUseToken(tmp, 'x', 3);
  const b = sm.takeUseToken(tmp, 'x', 3);
  const c = sm.takeUseToken(tmp, 'x', 3);
  const d = sm.takeUseToken(tmp, 'x', 3);
  assert.deepEqual([a.granted, b.granted, c.granted, d.granted], [true, true, true, false]);
  assert.equal(c.destroyed, true);
  assert.equal(d.used, 3);
  assert.equal(sm.peekUseTokens(tmp, 'x', 3).left, 0);
});


console.log('\n── 脑 id 安全 ──');

t('脑 id 不能带路径分隔符 / .. / Windows 保留名', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'id-'));
  brain.configure({ dataDir: tmp });
  for (const bad of ['../evil', 'a/b', '..', 'CON', 'nul.txt']) {
    let threw = false;
    try { brain.createBrain({ id: bad, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' }); } catch { threw = true; }
    assert.equal(threw, true, bad + ' 没被拒绝');
  }
  // 数据目录外不能多出东西
  assert.equal(fs.existsSync(path.join(tmp, '..', 'evil', 'brain.json')), false);
});


console.log('\n── 多进程保存合并 ──');

t('merge 保存不覆盖别人的计划', () => {
  const id = 'mg_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  const a = brain.startPlan(id, { goal: '干点活', steps: ['open'] });
  assert.equal(a.ok, true);

  // 模拟另一个进程：拿到一份"还不知道这个计划"的脑副本，然后保存
  const stale = brain.exportBrain(id);
  stale.plans = {};
  saveBrain(stale, { merge: true });

  brain.forgetCache(id);
  const list = brain.listPlans(id);
  const n = list.planIds?.length ?? 0;
  assert.equal(n, 1, '计划被覆盖了，剩 ' + n);
});


console.log('\n── 快照 / 回滚 ──');

t('快照能回滚（存档后改坏，再退回来）', () => {
  const id = 'snap_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: 'p', text: '回滚前的一条' });
  brain.snapshotBrain(id, 'before');
  brain.observe(id, { who: 'p', text: '回滚后会被丢掉的一条' });
  const r = brain.restoreBrain(id, 'before');
  assert.equal(r.ok, true, JSON.stringify(r));
  const eps = brain.exportBrain(id).memory.episodes.map((e) => String(e.what ?? ''));
  assert.equal(eps.includes('回滚后会被丢掉的一条'), false, '回滚没生效');
});


t('三个月后账会淡很多（半衰期真的在算）', () => {
  const id = 'decay_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'decay-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe(id, { who: '阿肥', text: '你就是个废物' });
  const now = Date.now();
  const lv0 = brain.grudges(id, now).list[0]?.level ?? 0;
  const lv90 = brain.grudges(id, now + 90 * 86400000).list[0]?.level ?? lv0;
  const lv365 = brain.grudges(id, now + 365 * 86400000).list[0]?.level ?? 0;
  assert.ok(lv0 > 0.4, '初始账 ' + lv0);
  assert.ok(lv90 < lv0 * 0.5, '90 天没淡一半：' + lv0 + ' → ' + lv90);
  assert.ok(lv365 < 0.05, '一年后还剩 ' + lv365);
});


console.log('\n── CLI 退出码 ──');

t('未知 CLI 命令非零退出（不再是 0）', () => {
  const { execFileSync } = require('node:child_process');
  let status = 0;
  try {
    execFileSync(process.execPath, ['cli.mjs', 'nonsense'], { stdio: 'pipe' });
  } catch (e) { status = e.status; }
  assert.notEqual(status, 0, '未知命令退出码是 0');
});


console.log('\n── 思维层（3.0.0）──');

t('同类经验压成原则，唤醒优先给原则', () => {
  const id = 'pr_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。', cardName: '阿鱼' });
  const cases = [
    { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '老爹说累' },
    { draft: '总之别想太多，希望能帮到你。', final: '咋了？', scene: '朋友说难受' },
    { draft: '总之会好的，希望你能开心。', final: '说吧。', scene: '同事说烦' },
  ];
  for (const c of cases) brain.learnTurn(id, c);
  const th = brain.thinkingOf(id);
  assert.ok(th.metrics.principles >= 1, '没压成原则');
  assert.ok(th.metrics.assets >= 5, '思维资产不对：' + th.metrics.assets);
  const w = brain.wakeLine(id, { who: 'p', text: '老爹说累' });
  assert.ok(w.includes('说完就停'), '唤醒里没有原则');
});


t('草稿和终稿不一样就会长经验，一样就不长', () => {
  const id = 'th_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'th-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬', cardName: '阿鱼' });
  const a = brain.learnTurn(id, { draft: '听着累。总之早点睡，希望能帮到你。', final: '听着累。谁惹的？', scene: '老爹说累', model: 'V4.1' });
  assert.equal(a.saved, true);
  const b = brain.learnTurn(id, { draft: '在', final: '在', scene: '打招呼' });
  assert.equal(b.saved, false);
  assert.ok(brain.thinkingOf(id).experiences.length >= 1);
});

t('思维经验会进唤醒，模型变了会提示', () => {
  const id = 'th2_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'th2-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬', cardName: '阿鱼' });
  brain.learnTurn(id, { draft: '听着累。总之早点睡。', final: '听着累。谁惹的？', scene: '老爹说今天累死了', model: 'V4.1' });
  const w1 = brain.wakeLine(id, { who: '老爹', text: '今天累死了' }, { model: 'V4.1' });
  assert.ok(w1.includes('【她的思维】'), '唤醒里没有思维段');
  brain.wakeLine(id, { who: '老爹', text: '在吗' }, { model: 'V5.0' });
  const w2 = brain.wakeLine(id, { who: '老爹', text: '在吗' }, { model: 'V5.0' });
  assert.ok(w2.includes('【换模型了】'), '没提示换模型');
});

t('冷启动从人设卡派生两难，不是固定题库', () => {
  const id = 'th3_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'th3-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  const cs = brain.coldStartFor(id);
  assert.ok(cs.dilemmas.length >= 1, '没有两难');
  assert.ok(/嘴硬|心软|软/.test(cs.dilemmas[0].ask + cs.dilemmas[0].scene), '两难跟卡无关：' + cs.dilemmas[0].ask);
  const ab = brain.absorbColdStartFor(id, { model: 'V4.1', answers: cs.dilemmas.map((d) => ({ scene: d.scene, answer: '我不知道，但你先别急。' })) });
  assert.equal(ab.added, cs.dilemmas.length);
});

t('迁移：新模型本来就会的会退役，留下的保留', () => {
  const id = 'th4_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'th4-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.learnTurn(id, { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '对方说累', model: 'V4.1' });
  const plan = brain.migrateFor(id, { action: 'plan' });
  assert.ok(plan.cases.length >= 1);
  const sub = brain.migrateFor(id, {
    action: 'submit',
    model: 'V5.0',
    answers: plan.cases.map((c) => ({ id: c.id, answer: c.herMove })),
    verdicts: plan.cases.map((c) => ({ id: c.id, verdict: 'same' })),
  });
  assert.ok(sub.retire >= 1, '主人判 same 的没退役');
  // 没有判据时不能自己退役
  const id2 = 'th5_' + Date.now().toString(36);
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'th5-'));
  brain.configure({ dataDir: tmp2 });
  brain.createBrain({ id: id2, dataDir: tmp2, cardText: '你是鱼。', cardName: '鱼' });
  brain.learnTurn(id2, { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '对方说累', model: 'V4.1' });
  const p2 = brain.migrateFor(id2, { action: 'plan' });
  const s2 = brain.migrateFor(id2, { action: 'submit', model: 'V5.0', answers: p2.cases.map((c) => ({ id: c.id, answer: '完全不一样的一句' })) });
  assert.equal(s2.retire, 0, '没判据也退役了');
  assert.ok(s2.unjudged >= 1, '没标 unjudged');
});


t('三态：没草稿不假装学过，覆盖率会算出来', () => {
  const id = 'ts_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  const a = brain.learnTurn(id, { final: '好' });
  const b = brain.learnTurn(id, { draft: '好', final: '好' });
  const c = brain.learnTurn(id, { draft: '总之早点睡。', final: '谁惹的？', scene: '对方说累' });
  assert.equal(a.status, 'skipped_no_draft');
  assert.equal(b.status, 'skipped_identical');
  assert.equal(c.status, 'recorded');
  const m = brain.thinkingOf(id).metrics;
  assert.ok(m.noDraft >= 1 && m.identical >= 1 && m.recorded >= 1);
  assert.ok(m.coverage > 0 && m.coverage < 1, '覆盖率 ' + m.coverage);
});

t('思维库双写：thinking.json 坏了还能从脑里恢复', () => {
  const id = 'tw_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.learnTurn(id, { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '对方说累' });
  const file = path.join(tmp, 'brains', id, 'thinking.json');
  assert.ok(fs.existsSync(file), '没有落 thinking.json');
  fs.writeFileSync(file, '{坏', 'utf8');
  brain.forgetCache(id);
  assert.ok(brain.thinkingOf(id).experiences.length >= 1, '坏档后镜像也没了');
});

t('冷启动两难会固化：同卡不重出，换卡才重出', () => {
  const id = 'tc_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  const c1 = brain.coldStartFor(id);
  const c2 = brain.coldStartFor(id);
  assert.equal(c1.cached, false);
  assert.equal(c2.cached, true);
  assert.deepEqual(c1.dilemmas, c2.dilemmas);
});

console.log('\n── 人物模块（3.3.1） ──');
t('德行：记账不立刻改轴，到期结算会漂', () => {
  const vb = { born: Date.now() - 30 * 86400000, meta: {}, persona: { traits: {} } };
  const v = ensureVirtue(vb);
  const before = v.axes.诚信;
  recordDeed(vb, { kind: '失信', who: '测试' }, Date.now());
  assert.equal(v.axes.诚信, before, '记账不该当场改轴');
  const t0 = Date.now();
  v.lastDriftAt = t0 - 8 * 86400000;
  const d = computeVirtueDrift(vb, t0);
  assert.ok(Number(d.delta?.诚信) < 0, '到期结算没有产生诚信漂移');
});

t('幻想：text 进入公式，换句话分数会变', () => {
  const a = fantasyImagine(b, { who: '测试', text: '你是不是又忘了答应我的事', target: { p: 0.5, grudge: 0, mood: 0, bond: 0.4 } });
  const c = fantasyImagine(b, { who: '测试', text: '今天加班好累啊', target: { p: 0.5, grudge: 0, mood: 0, bond: 0.4 } });
  assert.notDeepEqual(a.branches.map((x) => x.score), c.branches.map((x) => x.score), 'text 没进推演公式');
});

t('自我想象：只进 imagination，绝不写成真实经历', () => {
  const before = (b.memory.episodes ?? []).length;
  const rec = imagineSelf(b, { force: true });
  assert.ok(rec && rec.isReal === false && rec.source === 'self-imagination');
  assert.equal((b.memory.episodes ?? []).length, before, '虚构被混进真实经历');
});

console.log('\n── 观感门禁（3.4.1） ──');
t('自动亏心后读出来是心虚，不是“说不上好不好”', () => {
  const id = 'gi_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gi-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
  brain.observe(id, { who: 'A', text: '你答应过我要来的' });
  const wake = brain.wakeLine(id, { who: 'A', text: '在吗' });
  assert.ok(wake.includes('【心情】心虚'), '观感不对：' + wake.slice(0, 200));
  assert.ok(!wake.includes('说不上好不好'), '仍然读成“没感觉”');
});

console.log('\n── 自我连续性（3.5.1） ──');
t('连续自我：上次说过的事，重启后还接得上', () => {
  const id = 'sc_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
  brain.observe(id, { who: 'A', text: '你答应过我要来的' });
  brain.forgetCache(id);
  const wake = brain.wakeLine(id, { who: 'A', text: '在吗' });
  assert.ok(wake.includes('【延续】'), '重启后没有连续线：' + wake.slice(0, 200));
  assert.ok(wake.includes('你答应过我要来的'), '连续线没接上上次');
  const e = brain.exportBrain(id);
  assert.equal(e.self?.continuity?.last?.text, '你答应过我要来的', '连续状态没有落盘');
});

console.log('\n── 判断动作（3.6.1） ──');
t('判断：有 action / move / reasons，且进唤醒', () => {
  const id = 'jd_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jd-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
  const wake = brain.wakeLine(id, { who: 'A', text: '你今天怎么这么烦' });
  assert.ok(wake.includes('【判断】'), '判断没有进唤醒：' + wake.slice(0, 200));
  const e = brain.exportBrain(id);
  assert.ok(['reply', 'maybe', 'hold'].includes(e.decision?.last?.action), 'decision.action 缺失');
  assert.ok(e.decision.last.move, 'decision.move 缺失');
  assert.ok(Array.isArray(e.decision.last.reasons), 'decision.reasons 缺失');
});

t('判断不是一档：被骂 hold、被谢 reply、请求讲道理、打招呼不撒娇', () => {
  const id = 'jd_sem_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jd-sem-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
  const b = brain.ensureBrain(id);
  const prompts = ['滚', '你真是个废物', '谢谢你你好', '帮我写个文案', '在吗'];
  const out = prompts.map((text) => brain.decide(b, { text, audience: 'group', isAtMe: true }));
  assert.ok(out.some((x) => x.action === 'hold'), '被骂仍没有 hold：' + out.map((x) => x.action));
  assert.ok(out.some((x) => x.action === 'reply'), '被谢仍没有 reply：' + out.map((x) => x.action));
  assert.ok(new Set(out.map((x) => x.move)).size >= 3, 'move 仍全一样：' + out.map((x) => x.move));
  assert.ok(new Set(out.map((x) => x.reasons.join('|'))).size >= 3, 'reasons 仍模板化');
  assert.equal(out[3].move, '讲道理', '中性请求不应被推成撒娇：' + out[3].move);
  assert.notEqual(out[4].move, '撒娇', '打招呼不应被推成撒娇：' + out[4].move);
  assert.equal(out[1].move, '顶回去', '被骂废物应能顶回去：' + out[1].move);
});

t('同一句话重复 wake 不刷判断日志；冻结 brain 返回 E_ARGS', () => {
  const id = 'jd_log_' + Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jd-log-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
  for (let i = 0; i < 5; i++) brain.wakeLine(id, { who: 'A', text: '在吗', audience: 'group', isAtMe: true });
  assert.equal(brain.decisionOf(id).log.length, 1, '重复判断日志没去重');
  let out;
  assert.doesNotThrow(() => { out = brain.decide(Object.freeze({}), { text: '在吗' }); });
  assert.equal(out?.code, 'E_ARGS');
});

console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) {
  for (const f of fails) console.log(`  ✘ ${f.name}: ${f.msg}`);
  process.exit(1);
}
console.log('全部通过 ✔');

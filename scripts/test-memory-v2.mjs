// memoryV2 影子层：写入策略 / 人物页 / 分区组装 / 回档开关。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-m2-'));
const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir: tmp, roleDir: tmp });
B.createBrain({ id: 'm2', dataDir: tmp, roleDir: tmp, cardText: '你是测试鱼。\n- 她嘴硬，但记得别人。', cardName: '测试鱼' });
const M = await import(pathToFileURL(path.resolve('core/memory-v2.js')).href);
const brain = B.ensureBrain('m2');
M.setMemoryV2(brain, { enabled: true, mode: 'shadow' });
assert.equal(M.memoryV2Status(brain).enabled, true);

// ADD → 同值 NOOP → 异值 SUPERSEDE，旧事实保留但失效
const add = M.writeClaim(brain, { subject: '扶摇', predicate: '喜欢', value: '喝茶', at: 1000 });
assert.equal(add.action, 'add');
const id1 = add.claim.id;
const noop = M.writeClaim(brain, { subject: '扶摇', predicate: '喜欢', value: '喝茶', at: 2000 });
assert.equal(noop.action, 'noop');
assert.equal(noop.claim.id, id1);
const upd = M.writeClaim(brain, { subject: '扶摇', predicate: '喜欢', value: '喝咖啡', at: 3000 });
assert.equal(upd.action, 'update');
assert.equal(brain.memoryV2.claims[id1].status, 'superseded');
assert.equal(brain.memoryV2.claims[id1].validTo, 3000);
assert.equal(brain.memoryV2.claims[upd.claim.id].status, 'active');
assert.ok(brain.memoryV2.claims[upd.claim.id].supersedes.includes(id1));

// 人物页只显示 active 事实
const alice = M.personPage(brain, '扶摇');
assert.ok(alice, '没有人物页');
assert.equal(alice.facts.length, 1);
assert.equal(alice.facts[0].value, '喝咖啡');
assert.ok(alice.events.length >= 0);

// DELETE 也是失效，不是从历史里消失
const del = M.writeClaim(brain, { subject: '扶摇', predicate: '喜欢', value: '喝咖啡', action: 'delete', at: 4000 });
assert.equal(del.action, 'delete');
assert.equal(brain.memoryV2.claims[upd.claim.id].status, 'deleted');
assert.equal(M.personPage(brain, '扶摇').facts.length, 0);
assert.ok(brain.memoryV2.audit.some((a) => a.op === 'delete'));

// observe 的 facts 走影子层；旧 memory 仍照旧写 episode
const oldEps = brain.memory.episodes.length;
B.observe('m2', {
  who: '访秋辞',
  text: '他说周末来',
  facts: [{ subject: '访秋辞', predicate: '计划', value: '周末来' }],
});
assert.ok(brain.memory.episodes.length >= oldEps + 1, '旧 memory 没写 episode');
assert.ok(M.personPage(brain, '访秋辞').facts.length === 1, 'v2 facts 没进人物页');

// 没有显式 facts 时，高精度第一人称抽取
B.observe('m2', { who: '新朋友', text: '我喜欢喝茶' });
assert.equal(M.personPage(brain, '新朋友').facts.length, 1, '自动事实没进人物页');
const uncertain = await (async () => {
  B.observe('m2', { who: '新朋友', text: '我可能喜欢咖啡' });
  return M.personPage(brain, '新朋友').facts.length;
})();
assert.equal(uncertain, 1, '猜测句被抽成事实');

// 没有 who 的 DSH 观察也要进人物事件，不能丢
B.observe('m2', { text: '今天没署名的一句话' });
const unnamed = M.personPage(brain, '她');
assert.ok(unnamed && unnamed.events.some((e) => e.text.includes('没署名')), '无 who 的观察没进 v2 人物事件');

// 分区组装：每区有独立预算
const ctx = M.assembleMemoryContext(brain, '访秋辞 周末', {
  fixed: '固定人设', core: '当前目标', recent: '最近一句', summary: '旧摘要',
  budgets: { fixed: 8, core: 8, relevant: 80, recent: 8, summary: 8 },
});
assert.ok(ctx.sections.fixed.length <= 8);
assert.ok(ctx.sections.recent.length <= 8);
assert.ok(ctx.text.includes('【relevant】'));

// active 才允许替换唤醒记忆段；默认 shadow 不替换
M.setMemoryV2(brain, { enabled: true, mode: 'active' });
const activeWake = B.wakeLine('m2', { text: '喝茶' }, { budget: 700 });
assert.ok(activeWake.includes('喝茶'), 'active v2 没进唤醒');
M.setMemoryV2(brain, { enabled: true, mode: 'shadow' });
const shadowWake = B.wakeLine('m2', { text: '喝茶' }, { budget: 700 });
assert.ok(!shadowWake.includes('新朋友 · 喜欢：喝茶'), 'shadow 擅自替换了旧唤醒');

// P3 本地索引：能按 token 找 claim/event，并在 store 更新后重建
const I = await import(pathToFileURL(path.resolve('core/memory-v2-index.js')).href);
const idx = I.buildIndex(brain);
I.saveIndex(idx);
assert.ok(idx.docs.length >= 2, '索引没有 docs');
assert.ok(I.searchIndex(idx, '喝茶', { limit: 4 }).length >= 1, '索引搜不到喝茶');
assert.ok(I.searchMemoryV2(brain, '喝茶', { limit: 4 }).length >= 1, 'searchMemoryV2 不可用');

// 可选语义索引：注入 fake embedder，不联网
const fakeEmbed = async (texts) => texts.map((t) => [String(t).includes('茶') ? 1 : 0, String(t).includes('周末') ? 1 : 0, 1]);
const eidx = await I.buildEmbeddingIndex(brain, { embed: fakeEmbed, model: 'fake' });
assert.ok(eidx.docs.every((d) => Array.isArray(d.vector)), 'embedding 没写进 docs');
const ehit = await I.searchEmbeddingIndex(eidx, '茶', { embed: fakeEmbed, limit: 4 });
assert.ok(ehit.length >= 1, '语义索引搜不到茶');

// 关掉 / 丢掉不影响旧 memory
const oldMemory = JSON.stringify(brain.memory);
M.disableMemoryV2(brain);
assert.equal(M.memoryV2Status(brain).enabled, false);
assert.equal(JSON.stringify(brain.memory), oldMemory, 'disable 改到了旧 memory');
M.dropMemoryV2(brain);
assert.equal(brain.memoryV2, undefined);
assert.equal(JSON.stringify(brain.memory), oldMemory, 'drop 改到了旧 memory');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS memory-v2 shadow / claims / people / assembler / rollback');

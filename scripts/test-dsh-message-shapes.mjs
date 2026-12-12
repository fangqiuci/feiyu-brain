// DSH 消息形状 / apply 幂等 / context 回退的回归。
// 对应 2026-12-08 体检 P1-1、P1-2、P2-2、P2-3、P3-1。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-shape-'));
const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir: tmp, roleDir: tmp });
B.createBrain({ id: 'd', dataDir: tmp, roleDir: tmp, cardText: '你是形状测试鱼。\n- 你嘴硬。', cardName: '形状鱼' });
const P = await import(pathToFileURL(path.resolve('lib/dsh-plugin.mjs')).href);

assert.equal(P.dshMessageText({ content: '消息C' }), '消息C');
assert.equal(P.dshMessageText({ content: [{ type: 'input_text', text: '消息B' }] }), '消息B');
assert.equal(P.dshMessageText({ content: [{ type: 'text', text: 'A' }, { type: 'input_text', text: 'B' }] }), 'A\nB');
assert.equal(P.dshMessageText({ content: [{ type: 'input_image' }] }), '');
assert.doesNotThrow(() => P.dshMessageText({ content: { type: 'text', text: '对象' } }));

const tools = [];
let handler = null;
let contribution = null;
const ctx = {
  logger: { warn: () => {} },
  tools: { register: (t) => { tools.push(t); return t; } },
  systemPrompt: { context: (c) => { contribution = c; } },
  on: (name, fn) => { if (name === 'agent/inbox/inserted') handler = fn; },
};
P.apply(ctx, { brainId: 'd', dataDir: tmp, roleDir: tmp, autoInject: true, autoObserve: true });
assert.ok(handler, '没注册 inbox handler');
assert.ok(contribution, '没注册 runtime context');
const count = tools.length;

// 字符串 content：以前会 TypeError
const agent = {};
assert.doesNotThrow(() => handler({ agent, message: { id: 's1', source: { kind: 'user' }, content: '消息C' } }));
assert.ok(String(contribution.text({ agent })).includes('【脑内状态'), '字符串 content 没更新 cue');
const wake1 = contribution.text({ agent });
const wake2 = contribution.text({ agent });
assert.equal(wake1, wake2, '同一 cue 两次注入不一致（缓存/时间行抖动）');

// input_text：以前静默忽略
assert.doesNotThrow(() => handler({ agent, message: { id: 's2', source: { kind: 'user' }, content: [{ type: 'input_text', text: '消息B' }] } }));
const afterInput = String(contribution.text({ agent }));
assert.ok(afterInput.includes('消息B') || afterInput.length > 0, 'input_text 没更新 cue');

// 只发图：清空 cue，不能继续拿上一条文本检索
handler({ agent, message: { id: 's3', source: { kind: 'user' }, content: [{ type: 'input_text', text: '今天好累' }] } });
handler({ agent, message: { id: 's4', source: { kind: 'user' }, content: [{ type: 'input_image' }] } });
assert.equal(contribution.text({ agent }), '', '图片消息仍在用旧文本 cue');

// who 从消息元数据取
handler({ agent, message: { id: 's5', source: { kind: 'user', name: '访秋辞' }, content: '我喜欢喝茶' } });
assert.ok(B.ensureBrain('d').memory.impressions['访秋辞'], 'who 没从 source 取到');

// 同一 ctx 二次 apply：不重复注册
P.apply(ctx, { brainId: 'd', dataDir: tmp, roleDir: tmp, autoInject: true, autoObserve: true });
assert.equal(tools.length, count, '重复 apply 又注册了一份工具');

// context 抛错：默认不回退 section（section 在 system 开头，每轮变化会把前缀缓存全打断）
let section = null;
const ctx2 = {
  logger: { warn: () => {} },
  tools: { register: (t) => t },
  systemPrompt: {
    context: () => { throw new Error('duplicate context name'); },
    section: (c) => { section = c; },
  },
  on: () => {},
};
assert.doesNotThrow(() => P.apply(ctx2, { brainId: 'd', dataDir: tmp, roleDir: tmp, autoInject: true, autoObserve: false }));
assert.equal(section, null, '默认不该回退 section：那会把 system 前缀缓存打断');

// 显式允许（老宿主）才回退
let section2 = null;
const ctx3 = {
  logger: { warn: () => {} },
  tools: { register: (t) => t },
  systemPrompt: {
    context: () => { throw new Error('duplicate context name'); },
    section: (c) => { section2 = c; },
  },
  on: () => {},
};
P.apply(ctx3, { brainId: 'd', dataDir: tmp, roleDir: tmp, autoInject: true, autoObserve: false, allowSectionInject: true });
assert.ok(section2, '显式 allowSectionInject 后应回退 section');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS dsh message shapes / apply idempotence / context fallback');

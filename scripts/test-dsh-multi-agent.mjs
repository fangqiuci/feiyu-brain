// DSH 多 agent 自动注入隔离 + 空脑不出生。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

import * as B from '../index.js';
import * as P from '../lib/dsh-plugin.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-dsh-multi-'));
const roles = path.join(tmp, 'roles');
fs.mkdirSync(roles, { recursive: true });
process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

const handlers = {};
const contexts = [];
const ctx = {
  on(name, fn) { (handlers[name] ??= []).push(fn); },
  systemPrompt: { context(c) { contexts.push(c); }, section(c) { throw new Error('不该注册 section'); } },
  logger: { info() {}, warn() {}, error() {} },
  tools: { register(t) { return t; } },
};
P.apply(ctx, { brainId: 'a', dataDir: tmp, roleDir: roles, mode: 'kernel', autoObserve: false });

const a = { id: 'agent-a' };
const b = { id: 'agent-b' };
const stateText = (agent) => contexts[0]?.text({ agent }) ?? '';

assert.equal(P.hasBrain('a'), false, '空脑不该出生');
assert.equal(stateText(a), '', '空脑不该注入');

const insert = (agent, text, id) => {
  for (const fn of handlers['agent/inbox/inserted'] ?? []) {
    fn({ agent, message: { id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } } });
  }
};
insert(a, '我是 A 的消息', 'ma');
insert(b, '我是 B 的消息', 'mb');
assert.equal(P.hasBrain('a'), false, '只来消息也不该出生');

B.createBrain({ id: 'a', dataDir: tmp, roleDir: roles, cardText: '你是 A 鱼。\n- 说话短。', cardName: 'A鱼' });
B.createBrain({ id: 'b', dataDir: tmp, roleDir: roles, cardText: '你是 B 鱼。\n- 说话短。', cardName: 'B鱼' });

// init 前那条 cue 被安全丢弃；init 后新消息才应进入注入。
insert(a, 'A init 后的消息', 'ma2');
insert(b, 'B init 后的消息', 'mb2');

const ta = stateText(a);
const tb = stateText(b);
assert.ok(ta.includes('【脑内状态'), 'A 没有状态');
assert.ok(!ta.includes('我是 B 的消息') && !ta.includes('B init 后的消息'), 'A 注入了 B 的 cue');
assert.ok(tb.includes('【脑内状态'), 'B 没有状态');
assert.ok(!tb.includes('我是 A 的消息') && !tb.includes('A init 后的消息'), 'B 注入了 A 的 cue');
console.log('PASS DSH multi-agent isolation / no-brain no birth');

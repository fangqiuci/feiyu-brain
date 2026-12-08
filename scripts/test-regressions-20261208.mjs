// 2026-12-08 回归：审查里能直接复现的尾部 bug。
// 不测 UI，只测“会不会崩 / 会不会说谎 / 会不会静默丢”。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check } from '../core/invariants.js';
import { scopePhrase, cleanScopeRule } from '../core/thinking.js';
import { settle } from '../core/memory.js';
import { makePlan } from '../lib/plan.mjs';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-reg-1208-'));
const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir: tmp, roleDir: tmp, ttl: 'hard' });

// 1. invariants: units 不是数组时必须返回违规，而不是 TypeError 崩掉
const bad = check({ persona: { units: {} }, memory: {} });
assert.ok(bad.some((v) => v.id.startsWith('I1')), '坏 units 没有 I1 违规');

// 2. scope: bigram 不能再把「程太」当情境词
assert.equal(scopePhrase(['流程', '程太', '太绕']), '流程太绕');
assert.equal(cleanScopeRule('在「程太」这类情境里，她更愿意别停。', ['流程', '程太', '太绕']), '在「流程太绕」这类情境里，她更愿意别停。');

// 3. memory TTL: fact 永久；impression 两年；卡片按 expiresAt 到期
const now = Date.now();
const D = 86400000;
const mem = {
  episodes: [
    { id: 'card', kind: 'episode', what: '卡片', at: now - 900 * D, lastRecall: now - 900 * D, expiresAt: now - D, compressed: true, longTerm: false },
    { id: 'long', kind: 'episode', what: '长期', at: now - 900 * D, lastRecall: now - 900 * D, expiresAt: now - D, longTerm: true },
  ],
  imagination: [], cards: [], forgotten: [],
  facts: { f: { text: '永久事实', kind: 'fact', at: 0 } },
  impressions: { old: { traits: [], count: 1, lastAt: 0 } },
};
settle(mem, now);
assert.ok(!mem.episodes.some((e) => e.id === 'card'), '卡片到期没遗忘');
assert.ok(mem.episodes.some((e) => e.id === 'long' && e.longTerm === false && e.compressed), '长期记忆没有降回卡片');
assert.ok(mem.facts.f, '永久事实被清了');
assert.ok(!mem.impressions.old, '过期人物印象被当成永久');

// 4. plan: 危险动作要能被标出来；不是永远 false
const plan = makePlan({}, { goal: '发消息', steps: [{ tool: 'send_message' }, { tool: 'open_app' }] });
assert.ok(plan.ok, 'plan 没开起来');
assert.equal(plan.plan.steps[0].danger, true, '发送动作没标危险');
assert.equal(plan.plan.steps[1].danger, false, '只读动作被误标危险');

// 5. init: 一句话人设要能出生；没传卡名不能叫 default
const registered = [];
const P = await import(pathToFileURL(path.resolve('lib/dsh-plugin.mjs')).href);
P.apply({
  tools: { register: (t) => { registered.push(t); return () => {}; } },
}, { brainId: 'x', dataDir: tmp, roleDir: tmp });
const init = registered.find((t) => t.name === 'feiyu_init');
assert.ok(init, '没有 feiyu_init');
const born = await init.execute({ id: 'tiny', cardText: '我是小鲸鱼。' });
assert.ok(born.ok, `一句话人设被拒：${born.text}`);
assert.equal(B.snapshot('tiny').roleCard, '小鲸鱼', '卡名没有从正文取出来');
assert.ok(!B.wakeLine('tiny', { text: '在吗' }).includes('default'), '唤醒里还叫 default');

// 6. observe: 被拒的噪音必须明确说没记，不能回“记下了”
const observe = registered.find((t) => t.name === 'feiyu_observe');
const rejected = await observe.execute({ id: 'tiny', who: 'A', text: '好，你已经了解了。' });
assert.equal(rejected.ok, false, '噪音被拒却返回 ok');
assert.equal(rejected.code, 'E_OBSERVE_REJECTED');
assert.match(rejected.text, /没记下/);

// 7. capability 删除必须落盘
const C = await import(pathToFileURL(path.resolve('lib/capabilities.mjs')).href);
C.useBrain('default');
C.registerCapability({ name: 'demo_tool', description: '测试' });
C.unregisterCapability('demo_tool');
const capFile = path.join(tmp, 'capabilities-default.json');
assert.ok(!JSON.parse(fs.readFileSync(capFile, 'utf8')).demo_tool, 'unregister 只删内存没落盘');
C.registerCapability({ name: 'demo2', description: '测试' });
C.clearCapabilities();
assert.deepEqual(JSON.parse(fs.readFileSync(capFile, 'utf8')), {}, 'clear 只清内存没落盘');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS regressions 20261208');

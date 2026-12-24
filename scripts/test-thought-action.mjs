// 可执行意图接口回归：canActNow 读 intensity，不是已不存在的 weight；
// pulse 的 dispatch 在当前 top thought 存在时始终可查，哪怕这一次没新冒念头。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-thought-action-'));
const B = await import('../index.js');
B.configure({ dataDir: tmp });
const card = '你是阿鱼，一条嘴硬的鲸鱼。';
const make = (id) => B.createBrain({ id, cardText: card, cardName: '阿鱼' });
const pulseOnce = (id) => {
  let r = null;
  for (let i = 0; i < 12; i++) {
    r = B.pulse(id, { scene: 'idle', now: Date.now() + i * 1000 });
    if (r.pulsed && r.thought) return r;
  }
  return r;
};

make('no_thought');
const none = B.canActNow('no_thought');
assert.equal(none.ok, false);
assert.equal(none.code, 'E_NO_THOUGHT');

make('strong');
const p = pulseOnce('strong');
assert.ok(p && p.pulsed && p.thought && Number(p.thought.intensity) >= 0.55, '未生成强念头');
const st = B.canActNow('strong');
assert.equal(st.ok, true);
assert.equal(st.thoughtId, p.thought.id);
assert.ok(Math.abs(st.weight - p.thought.intensity) < 1e-9, 'weight 应当就是 intensity 的数字别名');
assert.equal(st.weight, st.intensity);
assert.equal(st.expiresAt, p.thought.expiresAt);
assert.equal(typeof st.remainingMs, 'number');
assert.equal(st.actionable, true);
assert.equal(st.threshold, 0.55);
assert.equal(typeof st.tool, 'string');
assert.equal(typeof st.hasHand, 'boolean');

// 弱念头必须被 canActNow 和 actOnThought 拦住。
const weak = B.ensureBrain('strong');
B.thoughts('strong').top.intensity = 0.4;
const weakGate = B.canActNow('strong');
assert.equal(weakGate.ok, false);
assert.equal(weakGate.code, 'E_THOUGHT_WEAK');
assert.equal(weakGate.weight, 0.4);
const act = B.actOnThought('strong', {});
assert.equal(act.ok, false);
assert.equal(act.code, 'E_THOUGHT_WEAK');

// 同念头想满 / 冷却中：pulse 这次没有返回新 thought，但当前 top dispatch 仍然要给。
make('live_dispatch');
const first = pulseOnce('live_dispatch');
assert.ok(first && first.dispatch && first.dispatch.thoughtId === first.thought.id);
const b = B.ensureBrain('live_dispatch');
const now = Date.now() + 5000;
b.mind.cooldownUntil = now + 3600000;
const second = B.pulse('live_dispatch', { scene: 'idle', now });
assert.equal(second.pulsed, false);
assert.equal(second.thought, null);
assert.ok(second.dispatch && second.dispatch.thoughtId === first.thought.id, '没有新脉冲时 dispatch 丢了');
assert.ok(Math.abs(second.dispatch.intensity - Number(first.thought.intensity)) < 1e-9);
assert.ok(second.dispatch.expiresAt === first.thought.expiresAt);
assert.equal(second.dispatch.hasHand, false);

// 过期念头不应出现在 thoughts().all。
const bb = B.ensureBrain('live_dispatch');
const t = bb.mind.thoughts.find((x) => x.id === first.thought.id);
t.expiresAt = now - 1;
const ls = B.thoughts('live_dispatch', { now });
assert.equal(ls.top, null);
assert.equal(ls.all.length, 0);
assert.equal(B.canActNow('live_dispatch', { now }).code, 'E_NO_THOUGHT');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 可执行意图：intensity 门槛 / 稳定 dispatch / 过期过滤 通过');

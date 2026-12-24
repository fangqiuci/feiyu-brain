// 情绪脾气（temperament）回归：默认中性、反应增益、回温乘数、慢漂移、边界。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-temperament-'));
const B = await import('../index.js');
const { ensureTemperament, temperamentHalfLife, driftTemperament, TEMPERAMENT_BOUND } = await import('../core/temperament.js');
const { HORMONES } = await import('../core/hormone.js');
B.configure({ dataDir: tmp });
const card = '你是阿鱼，一条嘴硬的鲸鱼。';
const make = (id) => B.createBrain({ id, cardText: card, cardName: '阿鱼' });
const day = 86400000;

// 1) 旧鱼/老数据：默认参数为 0，一次 feel 不改脾气，只积累证据。
make('old');
let st = B.temperamentState('old');
assert.equal(st.reactivity, 0);
assert.equal(st.recovery, 0);
assert.equal(st.samples, 0);
const r0 = B.feel('old', { valence: 0.7, intensity: 0.8, who: 'A' });
assert.ok(r0.ok !== false || Array.isArray(r0.pad));
st = B.temperamentState('old');
assert.equal(st.reactivity, 0, '单次 feel 不能改脾气');
assert.equal(st.recovery, 0, '单次 feel 不能改脾气');
assert.equal(st.samples, 1);
assert.equal(st.pendingSamples, 1);

// 2) reactivity 只放大进入 OCC 的强度，不改模板/词表。
make('hot'); make('cold');
const hot = B.ensureBrain('hot');
ensureTemperament(hot);
hot.temperament.reactivity = 0.2;
hot.temperament.recovery = 0.2;
const same = { valence: -0.8, intensity: 0.9, who: 'A', what: '你什么意思' };
const rh = B.feel('hot', same);
const rc = B.feel('cold', same);
assert.ok(rh.occ.weight > rc.occ.weight, 'reactivity 没放大 OCC 权重');
assert.ok(rh.hormoneDelta.CORT > rc.hormoneDelta.CORT, 'reactivity 没放大激素反应');
assert.equal(typeof rh.label, 'object', '情绪词模板不应被改动');
assert.equal(typeof rc.label, 'object', '情绪词模板不应被改动');

// 3) recovery 只乘半衰期；默认 0 时等于当前默认值。
const hl = temperamentHalfLife(B.ensureBrain('hot'), null);
const hl0 = temperamentHalfLife(B.ensureBrain('cold'), null);
assert.ok(hl.CORT > hl0.CORT, 'recovery +0.2 应让 CORT 半衰期变长');
assert.ok(hl.CORT <= HORMONES.CORT.halfLifeHours * 1.2001);
assert.equal(hl0.CORT, HORMONES.CORT.halfLifeHours);

// 4) 漂移要够 7 天；证据少不漂，攒够后正负方向正确，且能落盘。
const now = Date.now();
make('drift');
const bd = B.ensureBrain('drift');
ensureTemperament(bd);
bd.meta.lastSettle = now - 8 * day;
bd.temperament.lastDriftAt = now - 8 * day;
bd.temperament.evidence = { n: 10, neg: 5, pos: 0, lastAt: now };
B.settleBrain('drift', now);
const sd = B.temperamentState('drift');
assert.ok(sd.reactivity > 0, '负向证据应让 reactivity 上升');
assert.ok(sd.recovery < 0, '负向证据应让 recovery 下降（回温更慢）');
assert.ok(Math.abs(sd.reactivity) <= TEMPERAMENT_BOUND && Math.abs(sd.recovery) <= TEMPERAMENT_BOUND);
assert.equal(B.exportBrain('drift').temperament.reactivity, sd.reactivity, '脾气没有落盘');

// 5) 单次事件/时间不够时禁止漂移。
make('short');
const bs = B.ensureBrain('short');
ensureTemperament(bs);
bs.temperament.lastDriftAt = now - 1 * day;
bs.temperament.evidence = { n: 50, neg: 50, pos: 0, lastAt: now };
const outShort = driftTemperament(bs, now);
assert.deepEqual(outShort.applied, {}, '不到 7 天不应漂移');

// 6) 硬边界：连续很多周期也不会越过 ±0.2。
const bb = B.ensureBrain('bound');
ensureTemperament(bb);
let at = now;
for (let i = 0; i < 80; i++) {
  bb.temperament.lastDriftAt = at - 8 * day;
  bb.temperament.evidence = { n: 50, neg: 50, pos: 0, lastAt: at };
  driftTemperament(bb, at);
  at += 8 * day;
}
assert.ok(bb.temperament.reactivity <= TEMPERAMENT_BOUND && bb.temperament.reactivity >= 0);
assert.ok(bb.temperament.recovery >= -TEMPERAMENT_BOUND && bb.temperament.recovery <= 0);
assert.ok(Math.abs(bb.temperament.reactivity) > 0.05, '长期证据应该留下可观察的变化');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 情绪脾气：中性 / 增益 / 回温 / 慢漂移 / 边界 通过');

// 德行系统自测：不依赖宿主，直接跑 core/virtue.js
import assert from 'node:assert/strict';
import {
  ensureVirtue, recordDeed, computeVirtueDrift, applyVirtueDrift, needVirtueDrift,
  virtueLine, biasOf, detectDeed, AXES, VIRTUE_INTERVAL, VIRTUE_BAND,
} from '../core/virtue.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass += 1; console.log('  ✓ ' + name); };

const mkBrain = () => ({ born: Date.now() - 30 * 86400000, meta: {}, persona: { traits: {} } });

console.log('德行系统');

ok('新建：六轴都在出厂值上', () => {
  const b = mkBrain();
  const de = ensureVirtue(b);
  for (const k of Object.keys(AXES)) {
    assert.equal(de.axes[k], AXES[k].born);
    assert.equal(de.born[k], AXES[k].born);
  }
  assert.equal(de.ledger.length, 0);
});

ok('老 brain 没有 de 字段也能补上（幂等）', () => {
  const b = mkBrain();
  ensureVirtue(b); ensureVirtue(b);
  assert.equal(Object.keys(b.de.axes).length, Object.keys(AXES).length);
});

ok('记一笔失信：进账本，但不直接改轴', () => {
  const b = mkBrain();
  const before = ensureVirtue(b).axes.诚信;
  const rec = recordDeed(b, { kind: '失信', who: '老王', what: '答应带的东西没带' });
  assert.equal(rec.kind, '失信');
  assert.equal(b.de.ledger.length, 1);
  assert.equal(b.de.axes.诚信, before, '记账不该立刻改德性');
});

ok('非法 kind 不记', () => {
  const b = mkBrain();
  assert.equal(recordDeed(b, { kind: '胡说' }), null);
  assert.equal(ensureVirtue(b).ledger.length, 0);
});

ok('刚出生不到 7 天不结算', () => {
  const b = { born: Date.now(), meta: {}, persona: { traits: {} } };
  ensureVirtue(b);
  assert.equal(needVirtueDrift(b, Date.now()), false);
});

ok('7 天后有失信账 → 诚信往下漂，且不超过单次上限', () => {
  const b = mkBrain();
  const de = ensureVirtue(b);
  de.lastDriftAt = Date.now() - VIRTUE_INTERVAL - 1000;
  for (let i = 0; i < 3; i += 1) recordDeed(b, { kind: '失信', who: '老王' }, Date.now() - 1000);
  assert.equal(needVirtueDrift(b), true);
  const { delta } = computeVirtueDrift(b);
  assert.ok(delta.诚信 < 0, '诚信应该往下');
  const total = Object.values(delta).reduce((s, v) => s + Math.abs(v), 0);
  assert.ok(total <= 0.0201, '一次总位移不能超过 0.02，实际 ' + total.toFixed(4));
});

ok('结算晚一天也不能把上一周的账作废', () => {
  const b = mkBrain();
  const de = ensureVirtue(b);
  const t0 = Date.now();
  de.lastDriftAt = t0;
  for (let i = 0; i < 2; i += 1) recordDeed(b, { kind: '失信', who: '老王' }, t0);
  const { delta } = computeVirtueDrift(b, t0 + 8 * 86400000);
  assert.ok(delta.诚信 < 0, '晚一天结算后上一周的账还在，应该产生漂移');
});

ok('橡皮筋：漂到出生值 ±0.25 就停', () => {
  const b = mkBrain();
  const de = ensureVirtue(b);
  de.axes.诚信 = AXES.诚信.born - VIRTUE_BAND + 0.001;
  de.lastDriftAt = Date.now() - VIRTUE_INTERVAL - 1000;
  for (let i = 0; i < 5; i += 1) recordDeed(b, { kind: '失信' }, Date.now());
  const { delta } = computeVirtueDrift(b);
  const applied = applyVirtueDrift(b, delta);
  const floor = de.born.诚信 - VIRTUE_BAND - 1e-9;
  assert.ok(b.de.axes.诚信 >= floor, '不能突破下限');
  assert.ok(Number(applied.诚信 ?? 0) <= 0);
});

ok('一句话能概括她：有长处，也留一个缺口', () => {
  const b = mkBrain();
  const de = ensureVirtue(b);
  de.axes.诚信 = 0.82; de.axes.护短 = 0.75; de.axes.体面 = 0.35; de.axes.记恩 = 0.7;
  const line = virtueLine(b);
  assert.ok(line.includes('一诺千金'), line);
  assert.ok(line.includes('缺口'), line);
});

ok('biasOf 会给出说得出口的理由', () => {
  const b = mkBrain();
  ensureVirtue(b).axes.体面 = 0.85;
  const bias = biasOf(b);
  assert.ok(bias.pride > 0.3);
  assert.ok(bias.note.includes('下不来台'));
});

ok('自动识别：主人抱怨"你答应过" → 记一笔失信', () => {
  const d = detectDeed('你答应过给我带的，说话不算数', { who: '主人' });
  assert.equal(d.kind, '失信');
  assert.equal(d.source, 'auto');
});

ok('自动识别：鱼自己说"你答应过"不算她失信', () => {
  const d = detectDeed('你答应过给我带的，说话不算数', { who: '主人', self: true });
  assert.equal(d, null, '把用户的账记到鱼头上了');
});

ok('自动识别：反问"你是不是根本没做到"也算失信', () => {
  const d = detectDeed('你是不是根本没做到过', { who: '主人' });
  assert.equal(d?.kind, '失信');
});

ok('自动识别：不随便乱记（普通夸奖不算账）', () => {
  assert.equal(detectDeed('今天天气不错，谢谢你'), null);
  assert.equal(detectDeed(''), null);
});

console.log('\n' + pass + ' 项通过');

// 情绪表达层（第③层）回归：投影必须稳定、只读、可换 provider。
//
//   node scripts/test-expression.mjs

import assert from 'node:assert/strict';
import http from 'node:http';
import { expressionOf, providerTable, PROVIDERS, FACES } from '../core/expression.js';
import { createServer } from '../lib/serve.mjs';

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

const affect = (p, a, d, mood = '') => ({ p, a, d, mood });

console.log('expression');

ok('认识的词走名字', () => {
  const r = expressionOf({ affect: affect(-0.6, 0.3, -0.7, '委屈'), provider: 'generic' });
  assert.equal(r.mood, '委屈');
  assert.equal(r.source, 'name');
  assert.equal(r.hint.face, 'sad');
  assert.equal(r.hint.nuance, 'wronged');
});

ok('不认识的词按坐标找最近原型', () => {
  const r = expressionOf({ affect: affect(-0.6, 0.8, 0.6, '说不上来') });
  assert.equal(r.mood, '生气');
  assert.equal(r.source, 'nearest');
  assert.equal(r.moodKnown, false);
});

ok('坐标也贴不上就是 neutral，不硬编', () => {
  const r = expressionOf({ affect: affect(0, 0, 0, '说不上来') });
  assert.equal(r.source, 'neutral');
  assert.equal(r.hint.face, 'neutral');
  assert.equal(r.intensity, 0);
});

ok('变体后缀剥掉，仍按词演', () => {
  const r = expressionOf({ affect: affect(-0.2, 0.1, -0.5, '失落（变体）') });
  assert.equal(r.mood, '失落');
  assert.equal(r.variant, true);
});

ok('强度有界，且越远越强', () => {
  const weak = expressionOf({ affect: affect(0.1, 0.05, 0.05) });
  const strong = expressionOf({ affect: affect(-0.9, 0.9, 0.9) });
  assert.ok(weak.intensity >= 0 && weak.intensity <= 1);
  assert.ok(strong.intensity >= 0 && strong.intensity <= 1);
  assert.ok(strong.intensity > weak.intensity);
});

ok('同一输入两次结果一样（前端不会闪）', () => {
  const a = expressionOf({ affect: affect(-0.3, 0.5, 0.2, '烦'), now: 1 });
  const b = expressionOf({ affect: affect(-0.3, 0.5, 0.2, '烦'), now: 1 });
  assert.deepEqual(a, b);
});

ok('只读：不改传入的 affect / vocab', () => {
  const a = affect(-0.6, 0.3, -0.7, '委屈');
  const v = { 委屈: { pad: [-0.6, 0.3, -0.7] } };
  const before = JSON.stringify({ a, v });
  expressionOf({ affect: a, vocab: v, provider: 'vrm' });
  assert.equal(JSON.stringify({ a, v }), before);
});

ok('每个 provider 都出结构，且不认识的 provider 退回 generic', () => {
  for (const p of PROVIDERS) {
    const r = expressionOf({ affect: affect(0.7, 0.6, 0.5, '高兴'), provider: p });
    assert.equal(r.ok, true, p);
    assert.equal(r.provider, p);
    assert.ok(r.output && typeof r.output === 'object', p);
  }
  const odd = expressionOf({ affect: affect(0.7, 0.6, 0.5, '高兴'), provider: 'what-is-this' });
  assert.deepEqual(odd.output, { face: 'happy', nuance: 'pleased' });
});

ok('各家映射不同：VRM 有 relaxed，Live2D 落 neutral', () => {
  const vrm = expressionOf({ affect: affect(0.5, 0.2, 0.1, '暖'), provider: 'vrm' });
  const l2d = expressionOf({ affect: affect(0.5, 0.2, 0.1, '暖'), provider: 'live2d' });
  assert.equal(vrm.output.expression, 'relaxed');
  assert.equal(l2d.output.expression, 'neutral');
});

ok('ElevenLabs 标签是方言，generic 不带', () => {
  const el = expressionOf({ affect: affect(-0.6, 0.8, 0.6, '生气'), provider: 'elevenlabs' });
  const gen = expressionOf({ affect: affect(-0.6, 0.8, 0.6, '生气'), provider: 'generic' });
  assert.equal(el.output.tag, '[angry]');
  assert.equal(gen.output.tag, undefined);
});

ok('GPT-SoVITS 不假装能控制标签', () => {
  const r = expressionOf({ affect: affect(-0.6, 0.3, -0.7, '委屈'), provider: 'gpt-sovits' });
  assert.equal(r.output.refEmotion, 'sad');
  assert.equal(r.output.tag, undefined);
});

ok('自定义 map 覆盖优先', () => {
  const r = expressionOf({
    affect: affect(-0.6, 0.8, 0.6, '生气'),
    provider: 'live2d',
    map: { live2d: { angry: 'f04' }, semantic: { 生气: { gesture: 'slam' } } },
  });
  assert.equal(r.output.expression, 'f04');
  assert.equal(r.hint.gesture, 'slam');
});

ok('providerTable 自洽', () => {
  const t = providerTable();
  assert.equal(t.version, 1);
  assert.deepEqual(t.faces, FACES);
  assert.deepEqual(t.providers.map((x) => x.provider), PROVIDERS);
  for (const p of t.providers) if (p.table) for (const v of Object.values(p.table)) assert.equal(typeof v, 'string');
});

// —— HTTP 面：/expression 与 /expression/providers 必须真的能取到 ——
const stub = {
  hasBrain: () => true,
  expressionOf: (id, opts) => expressionOf({ affect: affect(-0.6, 0.3, -0.7, '委屈'), ...opts }),
  expressionProviders: () => providerTable(),
};
const server = createServer(stub);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const get = (p) => new Promise((resolve, reject) => {
  http.get(base + p, (res) => {
    let s = '';
    res.on('data', (c) => { s += c; });
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(s) }));
  }).on('error', reject);
});

try {
  const a = await get('/expression?provider=live2d');
  ok('GET /expression 200 且是投影', () => {
    assert.equal(a.status, 200);
    assert.equal(a.body.ok, true);
    assert.equal(a.body.output.expression, 'sad');
  });
  const b = await get('/expression/providers');
  ok('GET /expression/providers 200', () => {
    assert.equal(b.status, 200);
    assert.equal(b.body.version, 1);
  });
  const c = await get('/expression?map=%7Bbad');
  ok('坏 map 给 E_MAP，不 500', () => {
    assert.equal(c.body.code, 'E_MAP');
  });
  const d = await get('/nope');
  ok('404 的 routes 里带 /expression（文档自洽）', () => {
    assert.ok(d.body.routes.includes('GET /expression'));
  });
} finally {
  await new Promise((r) => server.close(r));
}

console.log(`\n${pass} passed${process.exitCode ? '，有失败' : ''}`);

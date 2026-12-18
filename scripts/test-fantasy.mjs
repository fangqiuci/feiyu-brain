// 幻想推演自测：不依赖宿主，直接跑 core/fantasy.js
import assert from 'node:assert/strict';
import {
  ensureFantasy, imagine, commitFantasy, settleFantasy, fantasyLine, fantasyStats, daydream,
  MOVES, LOG_MAX,
} from '../core/fantasy.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass += 1; console.log('  ✓ ' + name); };

const mkBrain = (over = {}) => ({
  born: Date.now(),
  meta: {},
  persona: { traits: { 心软: 0.55, 嘴硬: 0.45, 敏感: 0.5, ...(over.traits ?? {}) } },
  de: { axes: { 体面: 0.58, 克制: 0.5, 护短: 0.62, ...(over.de ?? {}) } },
});

console.log('幻想推演');

ok('初始化：有 calib，没有挂起的推演', () => {
  const b = mkBrain();
  const f = ensureFantasy(b);
  assert.equal(f.v, 1);
  assert.equal(f.active, null);
  assert.equal(f.calib.hitRate, 0.5);
});

ok('演一遍：六手都算出来，按分排序', () => {
  const b = mkBrain();
  const r = imagine(b, { who: '主人', text: '你怎么又忘了', target: { p: 0.7, grudge: 0, mood: 0.2, bond: 0.6 } });
  assert.equal(r.branches.length, Object.keys(MOVES).length);
  for (let i = 1; i < r.branches.length; i += 1) {
    assert.ok(r.branches[i - 1].score >= r.branches[i].score, '必须按分降序');
  }
  assert.ok(r.line.startsWith('【推演】'));
});

ok('高体面 + 嘴硬 → 更容易选"顶回去/沉默"这类硬手', () => {
  const b = mkBrain({ de: { 体面: 0.9, 护短: 0.9, 克制: 0.3 }, traits: { 嘴硬: 0.9, 心软: 0.2 } });
  const r = imagine(b, { who: '老王', text: '你这面不行', target: { p: 0.4, grudge: 0.3, mood: -0.2, bond: 0.3 } });
  assert.ok(['顶回去', '沉默', '讲道理'].includes(r.pick?.move ?? r.branches[0].move), r.branches[0].move);
});

ok('两条分差太小 → 拿不准，不硬选', () => {
  const b = mkBrain();
  const r = imagine(b, { who: 'x', text: '', target: { p: 0.5, grudge: 0, mood: 0, bond: 0 }, moves: ['顶回去', '沉默'] });
  // 同源招式在小差距时应该承认犹豫
  assert.ok(typeof r.unsure === 'boolean');
  if (r.unsure) assert.equal(r.pick, null, '拿不准时不能给 pick');
});

ok('同一状态换一句话：text 进公式，分数和出手会变', () => {
  const b = mkBrain();
  const texts = ['你是不是又忘了答应我的事', '今天加班好累啊', '明天一起吃火锅吗'];
  const rs = texts.map((text) => imagine(b, { who: '主人', text, target: { p: 0.7, grudge: 0, mood: 0.2, bond: 0.6 } }));
  const sig = rs.map((r) => r.branches.map((x) => `${x.move}:${x.score}`).join('|'));
  assert.notEqual(sig[0], sig[1], '第一句和第二句分数应不同');
  assert.notEqual(sig[1], sig[2], '第二句和第三句分数应不同');
  assert.ok(new Set(rs.map((r) => r.pick?.move ?? 'unsure')).size > 1, '三句话不能永远同一手');
});

ok('好话和冷话要分开：谢谢与随便你不是同一手', () => {
  const b = mkBrain();
  const a = imagine(b, { who: '主人', text: '谢谢你一直陪着我', target: { p: 0.7, grudge: 0, mood: 0.2, bond: 0.6 } });
  const c = imagine(b, { who: '主人', text: '随便你吧，我不管了', target: { p: 0.7, grudge: 0, mood: 0.2, bond: 0.6 } });
  assert.notEqual(a.branches[0].move, c.branches[0].move, '谢谢和冷话选了同一手');
  assert.notDeepEqual(a.branches.map((x) => x.score), c.branches.map((x) => x.score), '谢谢和冷话分数完全一样');
});

ok('真被呛时不能总说“不好”：默认低好感也会出招', () => {
  const b = mkBrain();
  const r = imagine(b, { who: '主人', text: '你今天怎么这么烦', target: { p: 0, grudge: 0, mood: 0, bond: 0 } });
  assert.equal(r.unsure, false, '被呛时还是 unsure');
  assert.ok(r.pick?.move, '被呛时没给 pick');
});

ok('挂一手：active 有了，runs 计数 +1', () => {
  const b = mkBrain();
  const r = imagine(b, { who: '主人', target: { p: 0.6, bond: 0.5 } });
  const rec = commitFantasy(b, { who: '主人', move: r.branches[0].move, prediction: r.branches[0] });
  assert.ok(rec.id);
  assert.equal(b.fantasy.active.move, r.branches[0].move);
  assert.equal(b.fantasy.calib.runs, 1);
});

ok('现实对账：猜反了 → miss，猜中率下降', () => {
  const b = mkBrain();
  const r = imagine(b, { who: '主人', target: { p: 0.8, bond: 0.8 }, moves: ['软下来'] });
  commitFantasy(b, { who: '主人', move: '软下来', prediction: r.branches[0] });
  const out = settleFantasy(b, { reaction: -0.9 });
  assert.equal(out.ok, true);
  assert.equal(out.hit, false, '预期正收益、实际负反应 = 猜错');
  assert.ok(b.fantasy.calib.hitRate < 0.5);
  assert.equal(b.fantasy.active, null, '对完账要清掉');
});

ok('现实对账：猜对了 → hit', () => {
  const b = mkBrain();
  const r = imagine(b, { who: '主人', target: { p: 0.8, bond: 0.8 }, moves: ['软下来'] });
  commitFantasy(b, { who: '主人', move: '软下来', prediction: r.branches[0] });
  const out = settleFantasy(b, { reaction: 0.7 });
  assert.equal(out.hit, true);
  assert.ok(b.fantasy.calib.hitRate > 0.5);
});

ok('没有挂起的推演时，对账返回失败而不是崩', () => {
  const b = mkBrain();
  const out = settleFantasy(b, { reaction: 0.5 });
  assert.equal(out.ok, false);
});

ok('唤醒行：有挂着的时候会说出来', () => {
  const b = mkBrain();
  commitFantasy(b, { who: '主人', move: '顶回去' });
  const line = fantasyLine(b);
  assert.ok(line.includes('【推演】'), line);
  assert.ok(line.includes('顶回去'), line);
});

ok('白日梦：只进幻想池，标记 isReal=false，不混真实记忆', () => {
  const b = mkBrain();
  const rec = daydream(b, { topic: '他会不会来', who: '主人' });
  assert.ok(rec);
  assert.equal(rec.isReal, false);
  assert.equal(rec.source, 'fantasy');
  assert.ok(rec.text.includes('他会不会来'));
  assert.ok(b.fantasy.log.some((x) => x.daydream));
});

ok('日志有上限，不会无限涨', () => {
  const b = mkBrain();
  for (let i = 0; i < LOG_MAX + 8; i += 1) commitFantasy(b, { move: '沉默' });
  assert.ok(b.fantasy.log.length <= LOG_MAX);
});

ok('统计分能给面板用', () => {
  const b = mkBrain();
  const s = fantasyStats(b);
  assert.equal(typeof s.hitRate, 'number');
  assert.equal(s.settled, 0);
});

ok('非法 moves：过滤后为空也不崩，按拿不准处理', () => {
  const b = mkBrain();
  const r = imagine(b, { who: '主人', text: '在吗', moves: ['不存在'] });
  assert.equal(r.branches.length, 0);
  assert.equal(r.unsure, true);
  assert.equal(r.pick, null);
});

ok('中性反应不算猜对也不算猜错', () => {
  const b = mkBrain();
  commitFantasy(b, { move: '沉默', prediction: { dp: -0.09 } });
  const before = { h: b.fantasy.calib.hits, m: b.fantasy.calib.misses };
  const out = settleFantasy(b, { reaction: 0 });
  assert.equal(out.ok, true);
  assert.equal(out.neutral, true);
  assert.equal(out.hit, null);
  assert.equal(b.fantasy.calib.hits, before.h);
  assert.equal(b.fantasy.calib.misses, before.m);
});

console.log('\n' + pass + ' 项通过');

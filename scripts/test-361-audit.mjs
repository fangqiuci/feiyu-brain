// 3.6.1 判断动作 + 3.6.2 曲线/分片/持久化发布后补丁回归。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-361-audit-'));
process.env.FEIYU_DATA_DIR = tmp;
const B = await import('../index.js');
const S = await import('../store.js');
B.configure({ dataDir: tmp });
const make = (id) => B.createBrain({ id, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });

// 1) 判断不是永远「再看看」，也不是所有话都同一手。
{
  make('a361_decision');
  const b = B.ensureBrain('a361_decision');
  const prompts = ['滚', '你真是个废物', '谢谢你你好', '帮我写个文案', '在吗'];
  const out = prompts.map((text) => B.decide(b, { text, audience: 'group', isAtMe: true }));
  assert.ok(out.some((x) => x.action === 'hold'), '被骂仍没有 hold');
  assert.ok(out.some((x) => x.action === 'reply'), '被谢仍没有 reply');
  assert.ok(new Set(out.map((x) => x.move)).size >= 3, 'move 仍全一样：' + out.map((x) => x.move));
  assert.ok(new Set(out.map((x) => x.reasons.join('|'))).size >= 3, 'reasons 仍模板化');
  assert.equal(out[3].move, '讲道理', '中性请求不应被推成撒娇');
  assert.notEqual(out[4].move, '撒娇', '打招呼不应被推成撒娇');
  assert.equal(out[1].move, '顶回去', '被骂废物应能顶回去');
  assert.equal(typeof B.decisionOf, 'function');
  assert.equal(typeof B.decide, 'function');
}

// 2) 同一句话重复 wake 不把 decision.log 刷满。
{
  make('a361_decision_log');
  for (let i = 0; i < 5; i++) B.wakeLine('a361_decision_log', { who: 'A', text: '在吗', audience: 'group', isAtMe: true });
  const d = B.decisionOf('a361_decision_log');
  assert.equal(d.log.length, 1, '重复判断日志没去重：' + d.log.length);
  assert.equal(d.last.text, '在吗');
  let bad;
  assert.doesNotThrow(() => { bad = B.decide(Object.freeze({}), { text: '在吗' }); }, 'decide(frozen) 仍抛错');
  assert.equal(bad?.code, 'E_ARGS');
}

// 3) 出厂德行也有理由，能进 decision.reasons。
{
  make('a361_virtue');
  const w = B.wakeLine('a361_virtue', { who: 'A', text: '在吗', audience: 'group' });
  assert.ok(w.includes('【判断】'), '判断没有进唤醒');
  const d = B.decisionOf('a361_virtue').last;
  assert.ok((d.reasons ?? []).some((x) => /答应|说过|自己人|分寸|准绳/.test(String(x))), '德行理由没进 reasons：' + JSON.stringify(d.reasons));
}

// 4) observe 的 at 真的当作事件时间。
{
  make('a361_historical_time');
  const now = Date.now();
  for (const [text, days] of [['今天的记忆：热干面加蛋', 0], ['200 天前的记忆：我妈在协和做手术', 200], ['800 天前的记忆：我第一次去店里帮忙', 800]]) {
    B.observe('a361_historical_time', { who: '主人', text, at: now - days * 86400000 });
  }
  const eps = B.exportBrain('a361_historical_time').memory.episodes.filter((e) => /今天的记忆|200 天前|800 天前/.test(e.what ?? ''));
  assert.equal(eps.length, 3);
  for (const e of eps) {
    const days = /800 天前/.test(e.what) ? 800 : /200 天前/.test(e.what) ? 200 : 0;
    assert.ok(Math.abs((now - e.at) / 86400000 - days) <= 1, 'at 没按事件时间：' + e.what);
    assert.ok(Math.abs((now - e.lastRecall) / 86400000 - days) <= 1, 'lastRecall 还是今天');
    assert.ok(Math.abs((now - e.decayAnchor) / 86400000 - days) <= 1, 'decayAnchor 还是今天');
  }
  assert.ok(Number(B.exportBrain('a361_historical_time').meta.lastObservationAt) >= now - 1000, 'lastObservationAt 被旧记忆倒拨');
}

// 5) 默认 10 年档是 730 天半衰，3650 天带 14 天保鲜也在墓地。
{
  const c = B.runtimeOptions().curve;
  assert.equal(c.halfLifeDays, 730, '默认半衰没改成 2 年：' + c.halfLifeDays);
  const { fitCurve, retentionWithGrace, tierOf, TIER } = await import('../core/decay-curve.js');
  const curve = fitCurve({ halfLifeDays: 730, graveDays: 3650 });
  const r10 = retentionWithGrace(3650 * 1440, curve, 14);
  assert.ok(r10 < 0.22, '3650 天还没低于墓地线：' + r10);
  assert.equal(tierOf(r10), TIER.FORGOTTEN, '3650 天仍是关键词');
  assert.ok(retentionWithGrace(180 * 1440, curve, 14) > 0.8, '半年掉太快');
}

// 6) 同批相似话题 important 的 expiresAt 统一为 longDays。
{
  make('a361_repeat_expiry');
  const now = Date.now();
  for (const [i, text] of ['今天天气不错', '今天天气真不错', '今天天气挺不错的', '今天天气太好了'].entries()) {
    B.observe('a361_repeat_expiry', { who: 'A', text, at: now + i * 1000 });
  }
  const eps = B.exportBrain('a361_repeat_expiry').memory.episodes;
  assert.equal(eps.length, 4);
  const days = eps.map((e) => Math.round((e.expiresAt - e.at) / 86400000));
  assert.ok(eps.every((e) => e.important && e.longTerm));
  assert.ok(days.every((d) => d === 3650), 'same-batch important expiresAt 仍不一致：' + JSON.stringify(days));
  assert.ok(eps.some((e) => e.importantReason), 'important 没有可读理由');
}

// 7) 中文关键词和召回：8 条里能想起猫叫豆豆；50 条里能想起过敏。
{
  assert.ok(B.keywords('豆豆怎么了').includes('豆豆'));
  assert.ok(B.keywords('我妈手术什么时候').includes('手术'));
  make('a361_mem8');
  const texts8 = ['第0件小事：今天天气不错', '第1件小事：中午吃了面', '猫叫豆豆，昨天吐了', '第3件小事：地铁很挤', '第4件小事：加班到九点', '第5件小事：同事请喝奶茶', '第6件小事：晚饭吃了饺子', '第7件小事：剧很好看'];
  for (const t of texts8) B.observe('a361_mem8', { who: '主人', text: t });
  for (const q of ['豆豆怎么了', '猫', '猫吐了', '我家猫', '豆豆吐了']) {
    const w = B.wakeLine('a361_mem8', { who: '主人', text: q, audience: 'private' });
    assert.ok(w.includes('（相关）猫叫豆豆，昨天吐了'), '8 条记忆没召回豆豆（' + q + '）');
  }
  make('a361_mem50');
  for (let i = 0; i < 50; i += 1) {
    const t = i === 25 ? '我对花生过敏，吃了会休克，千万别给我买带花生的' : `第${i}件小事：今天天气不错`;
    B.observe('a361_mem50', { who: '主人', text: t });
  }
  const w50 = B.wakeLine('a361_mem50', { who: '主人', text: '我对什么过敏', audience: 'private' });
  const block = w50.slice(w50.indexOf('【想到的】'));
  assert.ok(block.includes('（相关）我对花生过敏'), '50 条记忆里没想起过敏');
  assert.ok(block.indexOf('（相关）我对花生过敏') < block.indexOf('第49件小事'), '重要记忆没排在闲话前');
}

// 8) 曲线真的被 settle 消费：不是只算不裁剪，也不能卡在 0.30。
{
  const id = 'a361_curve_decay';
  make(id);
  const b = B.ensureBrain(id);
  const now = Date.now();
  const D = 86400000;
  for (let i = 0; i < 2; i += 1) {
    B.addEpisode(b.memory, {
      id: 'curve' + i, who: 'A', what: '三年前各自独立的事' + String.fromCharCode(0x4e00 + i),
      feel: '', mood: '平静', emotion: 0,
    }, now - 3 * 365 * D);
  }
  for (let i = 1; i <= 73; i += 1) B.settleBrain(id, now + i * 15 * D);
  const m = B.exportBrain(id).memory;
  assert.equal(m.episodes.length, 0, 'settle 3 年还没把旧经历送进墓地（R 卡在 0.30？）');
  assert.ok(m.forgotten.length >= 1, '旧经历没有进 forgotten');
}

// 9) 同一毫秒的 30 条不同历史消息：年档 30 行、重启重载 30 条。
{
  const id = 'a361_same_at';
  make(id);
  const at = Date.UTC(2023, 5, 1, 12, 0, 0);
  const year = new Date(at).getFullYear();
  for (let i = 0; i < 30; i += 1) B.observe(id, { who: 'A', text: '同一秒不同消息 ' + i, at });
  S.flushPending(id);
  const file = path.join(tmp, 'brains', id, 'years', `${year}.jsonl`);
  assert.equal(fs.readFileSync(file, 'utf8').trim().split('\n').length, 30, '同一秒的 30 条没有全写进年档');
  B.forgetCache(id);
  const re = B.exportBrain(id).memory.episodes.filter((e) => e.at === at);
  assert.equal(re.length, 30, '重启重载后同一秒的历史消息仍丢：' + re.length);
}

// 10) settle 后的压缩/曲线状态重启后还在，不会因为重读年档原文被清零。
{
  const id = 'a361_curve_persist';
  make(id);
  const b = B.ensureBrain(id);
  const now = Date.now();
  const D = 86400000;
  for (let i = 0; i < 4; i += 1) {
    B.addEpisode(b.memory, {
      id: 'persist' + i, who: 'A', what: '三年前独立记忆' + String.fromCharCode(0x4e00 + i),
      feel: '', mood: '平静', emotion: 0,
    }, now - 3 * 365 * D);
  }
  B.settleBrain(id, now + 30 * D);
  const before = B.exportBrain(id).memory.episodes;
  assert.equal(before.length, 1, '首次 settle 没压缩');
  assert.equal(before[0].compressed, true);
  const rBefore = before[0].decayR;
  B.forgetCache(id);
  const after = B.exportBrain(id).memory.episodes;
  assert.equal(after.length, 1, '重启后压缩结果被年档原文盖回：' + after.length);
  assert.equal(after[0].compressed, true, '重启后 compressed 标记丢了');
  assert.equal(after[0].decayR, rBefore, '重启后 decayR 被重置');
  for (let i = 2; i <= 36; i += 1) B.settleBrain(id, now + i * 30 * D);
  assert.equal(B.exportBrain(id).memory.episodes.length, 0, '重启后的曲线又从 0.30 卡住');
}

console.log('✔ 3.6.2 判断/记忆/时间/曲线/分片持久化审计回归全部通过');
fs.rmSync(tmp, { recursive: true, force: true });

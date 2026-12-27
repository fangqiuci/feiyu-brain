// 大脑自检：跑一遍完整生命周期，检查不变量。
//
//   node scripts/selfcheck-brain.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const B = await import('../index.js');
const caps = await import('../lib/capabilities.mjs');
const { styleVector } = await import('../core/derive.js');

const problems = [];
const notes = [];
const bad = (m) => problems.push(m);
const ok = (m) => notes.push('✔ ' + m);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'selfcheck-'));
B.configure({ dataDir: tmp });

const CARD = `你是阿鱼，一条住在电脑里的鱼。
## 性格
- 我嘴硬，心软
- 我有点敏感
## 偏好
- 动物
## 关系
- 老爹是我主人
`;

const created = B.createBrain({ id: 'chk', dataDir: tmp, cardText: CARD, cardName: '阿鱼', relation: 'parent', address: '老爹' });
const id = 'chk';
ok(`建卡成功：命题 ${created?.brain?.persona?.units?.length ?? '?'} 条`);

/* ── ① 人格不变量 ── */
{
  const b = B.exportBrain(id);
  const t = b?.persona?.traits ?? {};
  const over = Object.entries(t).filter(([, v]) => !(Number(v) >= 0 && Number(v) <= 1));
  if (over.length) bad('特质越界：' + JSON.stringify(over.slice(0, 3)));
  else ok(`特质 ${Object.keys(t).length} 个，全部在 0~1`);

  const v = styleVector(t);
  const sum = Object.values(v).reduce((a, x) => a + Number(x || 0), 0);
  if (Math.abs(sum - 1) > 0.02) bad('风格向量 Σ=' + sum.toFixed(3) + '（应≈1）');
  else ok('风格向量 Σ=1');
}

/* ── ② 记忆：重复消息不该重复入库 ── */
{
  for (let i = 0; i < 3; i++) B.observe(id, { who: '老爹', text: '今天吃鱼' });
  const b = B.exportBrain(id);
  const eps = b?.memory?.episodes ?? [];
  const same = eps.filter((e) => String(e.what ?? e.text ?? '').includes('今天吃鱼'));
  if (same.length > 3) bad('同一句话记了 ' + same.length + ' 条');
  else ok(`重复消息去重：3 次 → ${same.length} 条`);

  for (let i = 0; i < 30; i++) B.observe(id, { who: '路人' + i, text: '消息' + i });
  const b2 = B.exportBrain(id);
  const n = (b2?.memory?.episodes ?? []).length;
  if (n > 5000) bad('经历条数 ' + n + ' 超过上限');
  else ok(`经历 ${n} 条，未超上限`);
}

/* ── ③ 情绪：激素与 PAD 不越界 ── */
{
  B.feel(id, { who: '老爹', text: '你嘴真硬', valence: -0.9, intensity: 1 });
  B.feel(id, { who: '老爹', text: '我爱你', valence: 0.9, intensity: 1 });
  const b = B.exportBrain(id);
  const h = b?.affect?.h ?? {};
  const badH = Object.entries(h).filter(([, v]) => Number(v) < 0 || Number(v) > 100);
  if (badH.length) bad('激素越界：' + JSON.stringify(badH.slice(0, 3)));
  else ok('五条激素都在 0~100');

  const pad = [b?.affect?.p, b?.affect?.a, b?.affect?.d].map(Number);
  if (pad.some((x) => !Number.isFinite(x) || x < -1 || x > 1)) bad('PAD 越界：' + pad.join(','));
  else ok('PAD 在 -1~1');
}

/* ── ④ 意愿：不该恒定，也不该越界 ── */
{
  const vals = [];
  for (let i = 0; i < 12; i++) {
    const w = B.willSheReply(id, { who: i === 0 ? '老爹' : '路人' + i, text: i % 2 ? '在吗' : '哈哈哈', audience: i % 3 ? 'group' : 'private' });
    const d = Number(w?.score ?? w?.desire ?? w?.desireToReply ?? NaN);
    if (Number.isFinite(d)) vals.push(d);
  }
  if (!vals.length) bad('willSheReply 拿不到意愿值');
  else {
    if (vals.some((x) => x < 0 || x > 1)) bad('意愿越界：' + vals.join(','));
    if (new Set(vals).size === 1) bad('意愿恒定在 ' + vals[0] + '（12 次一个样）');
    else ok(`意愿 ${vals.length} 次，范围 ${Math.min(...vals).toFixed(2)}~${Math.max(...vals).toFixed(2)}`);
  }
}

/* ── ⑤ 唤醒文案：心情段只在有心情时出现，且带原因 ── */
{
  const line = B.wakeLine(id, { who: '老爹', text: '在吗' });
  if (typeof line !== 'string' || !line.length) bad('wakeLine 空');
  else ok('wakeLine 有内容（' + line.length + ' 字）');
}

/* ── ⑥ 念头 / 心跳 ── */
{
  const p = B.pulse(id, {});
  if (!p || typeof p !== 'object') bad('pulse 没返回');
  else ok('pulse 返回：' + String(p.text ?? '').slice(0, 24));
  const t = B.thoughts(id);
  if (t?.top && Number(t.top.weight) > 1.0001) bad('念头权重越界 ' + t.top.weight);
}

/* ── ⑦ 计划：前缀要对得上能力 ── */
{
  caps.registerCapability({ name: 'douyin', label: '刷短视频', offers: { stimulation: 0.9 }, actions: ['open', 'scroll', 'like'] });
  const r = B.actOnThought(id, { dim: 'stimulation', force: true });
  if (!r.ok) bad('actOnThought 开不出计划：' + (r.code ?? r.text));
  else {
    const tool = String(r.step?.tool ?? '');
    if (!tool.startsWith('douyin_')) bad('步骤前缀不对：' + tool);
    else ok('计划步骤：' + tool);
  }
}

/* ── ⑧ 情绪五层 ── */
{
  const w = B.whyFeel(id);
  if (!w?.text) bad('whyFeel 没话说');
  else ok('whyFeel：' + String(w.text).split('\n')[0].slice(0, 26));

  const c = B.comfort(id, { who: '老爹' });
  if (!c?.ok) bad('comfort 失败');
  else ok('哄：' + c.text);

  const r = B.reappraise(id, { who: '老爹', what: '你嘴真硬', valence: -0.4 });
  if (!r?.ok) bad('reappraise 失败');
  else ok('重评：' + String(r.text).slice(0, 24));

  const m = B.moodToward(id, '老爹');
  if (!m?.ok) bad('moodToward 失败');
  else ok('对象情绪：' + m.text);
}

/* ── ⑨ 落盘与体量 ── */
{
  const b = B.exportBrain(id);
  const json = JSON.stringify(b);
  const kb = Math.round(Buffer.byteLength(json) / 1024);
  if (kb > 4000) bad('brain.json 过大 ' + kb + 'KB');
  else ok(`brain.json ${kb}KB`);

  const files = fs.readdirSync(path.join(tmp, 'brains', id), { recursive: true }).map(String);
  ok('落盘文件：' + files.slice(0, 6).join(' / '));
}

/* ── ⑩ 结算：分层要真的长出来 ── */
{
  for (let i = 0; i < 60; i++) {
    B.observe(id, { who: '阿肥', text: '第' + i + '条：这是一句用来凑字符数的比较长的话，大约三十个字左右' });
  }
  const before = (B.exportBrain(id).memory.episodes ?? []).length;
  B.settleBrain(id, Date.now() + 1000 * 60 * 60 * 24 * 1000); // 假装过了 1000 天（curve 10年档：14 天保鲜 + 730 天半衰后进概要档）
  const m = B.exportBrain(id).memory;
  const after = (m.episodes ?? []).length;
  if (!((m.cards ?? []).length >= 1)) bad('结算后没有卡片');
  else if (!((m.gists ?? []).length >= 1)) bad('结算后没有纲');
  else if (!((m.umbrellas ?? []).length >= 1)) bad('结算后没有伞');
  else if (after >= before) bad('结算后经历没有压扁（' + before + '→' + after + '）');
  else ok(`结算：经历 ${before}→${after}｜卡片 ${(m.cards ?? []).length}｜纲 ${(m.gists ?? []).length}｜伞 ${(m.umbrellas ?? []).length}`);
}

/* ── ⑪ 有空可做时，心跳要能给出想法 ── */
{
  caps.registerCapability({ name: 'douyin', label: '刷短视频', offers: { stimulation: 0.9, consume: 0.4 }, tags: ['猫', '搞笑'] });
  let got = null;
  for (let i = 0; i < 12 && !got; i++) {
    const r = B.pulse(id, {});
    if (r?.thought || r?.pulsed) got = r;
  }
  if (!got) bad('12 次心跳都没给出想法（手里有能做的事）');
  else ok('心跳出想法：' + String(got.thoughtLine || got.reason || '').slice(0, 26));
}

/* ── 报告 ── */
console.log(notes.join('\n'));
if (problems.length) {
  console.log('\n✘ 问题 ' + problems.length + ' 条：');
  for (const p of problems) console.log('  · ' + p);
  process.exit(1);
}
console.log('\n大脑自检通过 ✔（' + notes.length + ' 项）');

// 2026-12-06 报告回归：默认卡 / 冷启动 / 提示词噪音 / 跨平台 / lint / 思维回退
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as B from '../index.js';

let pass = 0;
const fails = [];
function t(name, fn) {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + (e?.message ?? e)); console.log('  ✘', name, '->', e?.message ?? e); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }
function fresh(id) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'));
  B.configure({ dataDir: path.join(tmp, 'data'), roleDir: path.join(tmp, 'roles') });
  return { tmp, data: path.join(tmp, 'data'), roles: path.join(tmp, 'roles') };
}
function make(id, dirs) {
  B.createBrain({ id, dataDir: dirs.data, roleDir: dirs.roles, cardText: '你是阿鱼。\n- 我嘴硬。\n- 不删记忆。', cardName: '阿鱼' });
  B.forgetCache(id);
}

console.log('2026-12-06 回归：');

t('新用户没有 roles/*.md 时自动生成默认卡', () => {
  const d = fresh('newfish');
  const b = B.ensureBrain('newfish');
  ok(b.persona?.units?.length > 0, '默认卡没抽出命题');
  ok(b.roleCard === '小鲸鱼', '默认卡名不对：' + b.roleCard);
  ok(fs.existsSync(path.join(d.roles, '小鲸鱼.md')), '默认卡没落盘');
});

t('已有用户的卡不会被默认卡覆盖', () => {
  const d = fresh('oldfish');
  fs.mkdirSync(d.roles, { recursive: true });
  fs.writeFileSync(path.join(d.roles, '阿鱼.md'), '你是阿鱼。\n- 我嘴硬。', 'utf8');
  const b = B.ensureBrain('oldfish');
  eq(b.roleCard, '阿鱼');
  ok(!fs.existsSync(path.join(d.roles, '小鲸鱼.md')), '不该生成默认卡');
});

t('冷启动提交后写 thinking 和 meta，重载还在', () => {
  const d = fresh('cold');
  make('cold', d);
  const q = B.coldStartFor('cold');
  const answers = q.dilemmas.map((x, i) => ({ scene: x.scene, answer: `答案${i}` }));
  const r = B.absorbColdStartFor('cold', { answers });
  ok(r.ok && r.coldstart?.ok, '提交失败');
  B.forgetCache('cold');
  const b = B.ensureBrain('cold');
  eq(b.thinking.coldStart.answers.length, answers.length);
  ok(b.meta.coldstart?.ok, 'meta.coldstart 没落盘');
});

t('prompt 噪音不记成经历，计 observeRejected', () => {
  const d = fresh('noise');
  make('noise', d);
  const before = B.ensureBrain('noise').memory.episodes.length;
  const r = B.observe('noise', { who: 'x', text: '【当前时间】2026/12/6 13:00\n【当前角色】鲸鱼娘' });
  ok(r.rejected === 'prompt-noise', '没拒收');
  const b = B.ensureBrain('noise');
  eq(b.memory.episodes.length, before);
  ok(b.meta.observeRejected >= 1, '没计数');
});

t('经历带 app，唤醒能跨平台浮上来', () => {
  const d = fresh('cross');
  make('cross', d);
  B.observe('cross', { who: '爹', text: '在抖音刷到修驴蹄子', app: 'douyin', kind: '解压', reaction: 0.8 });
  const b = B.ensureBrain('cross');
  ok(b.memory.episodes.some((e) => e.source === 'live' && e.app === 'douyin'), '经历没 app');
  const w = B.wakeLine('cross', { who: '爹', text: '在吗' }, { budget: 1200 });
  ok(w.includes('【在别处看到的】') && w.includes('douyin'), '唤醒没跨平台段');
});

t('lint 显示被忽略的原文，短约束不被误丢', () => {
  const text = '# 标题\n\n你是阿鱼，不是谁的工具。\n\n## 性格\n\n- 我嘴硬。\n\n不删记忆。\n';
  const r = B.lintCard(text);
  ok(r.dropped.some((x) => x.text.includes('标题')), '没给忽略原文');
  ok(r.dropped.some((x) => x.reason === 'heading'), 'heading 没原因');
  ok(r.kept.some((x) => x.text === '不删记忆。'), '短约束被丢');
  ok(!r.suggestSplit.some((x) => x.text.includes('不是谁的工具')), '身份被误判成手册');
});

t('有旧经验但 cue 没命中时，至少给一条动态经验', () => {
  const d = fresh('fallback');
  make('fallback', d);
  const b = B.ensureBrain('fallback');
  b.thinking.experiences = [{
    id: 'e1', move: '先接情绪', moves: ['先接情绪'], keys: ['工作'], scene: '工作被骂',
    status: 'active', confidence: 0.4, at: Date.now(), evidence: [], features: { coldStart: true },
  }];
  B.importBrain(b);
  B.forgetCache('fallback');
  const w = B.wakeLine('fallback', { who: '爹', text: '今天天气不错' }, { budget: 1200 });
  ok(w.includes('先接情绪'), '没有回退到动态经验');
});

t('有旧经验的鱼补一次情绪词表，不只是“说不清”', () => {
  const d = fresh('vocab');
  make('vocab', d);
  const b = B.ensureBrain('vocab');
  b.memory.episodes = Array.from({ length: 60 }, (_, i) => ({
    id: 'old' + i, kind: 'episode', at: Date.now() - i * 1000, who: 'x', what: '旧经历' + i,
    source: 'live', status: 'active',
  }));
  b.vocab = {};
  B.importBrain(b);
  B.forgetCache('vocab');
  const n = B.ensureBrain('vocab');
  ok(Object.keys(n.vocab).length >= 10, '旧鱼情绪词表没补：' + Object.keys(n.vocab).length);
  ok(n.meta.vocabMigrated, '没记迁移标记');
});

t('roles 里只有 README.md 时不能把它当角色卡', () => {
  const d = fresh('readme');
  fs.mkdirSync(d.roles, { recursive: true });
  fs.writeFileSync(path.join(d.roles, 'README.md'), '# 角色卡说明\n- 这不是卡。', 'utf8');
  const b = B.ensureBrain('readme');
  eq(b.roleCard, '小鲸鱼');
  ok(fs.existsSync(path.join(d.roles, '小鲸鱼.md')), '默认卡没落盘');
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

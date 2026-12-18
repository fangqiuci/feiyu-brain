// 德行 + 幻想推演：端到端（真 brain、真唤醒、真落盘）
//
//   node scripts/test-virtue-fantasy-wake.mjs
//
// 只看一件事：这两套系统是不是真的接进了她的"此刻"，而不是两个孤立模块。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

let pass = 0;
const fails = [];
const t = (n, fn) => {
  try { fn(); pass += 1; console.log(`  ✔ ${n}`); }
  catch (e) { fails.push(`${n}: ${e.message}`); console.log(`  ✘ ${n}\n      ${e.message}`); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-de-'));
const brain = await import('../index.js');
brain.configure({ dataDir: tmp });

const CARD = [
  '你是深海里的一条小鲸鱼，嘴硬心软。',
  '',
  '## 说话',
  '- 我嘴硬，被怼会顶回去，但不会真的伤人。',
  '- 不要客服腔。',
].join('\n');

brain.birth({ id: 'de1', cardText: CARD, cardName: '测试鲸' });

console.log('德行 × 幻想推演（端到端）');

t('新鱼出生：德行六轴自动补齐', () => {
  const st = brain.virtueState('de1');
  for (const k of ['诚信', '护短', '体面', '记恩', '克制', '底线']) {
    if (typeof st.axes[k] !== 'number') throw new Error('缺轴 ' + k);
  }
});

t('唤醒里出现【德行】，而且是短句不是表格', () => {
  const w = brain.wakeLine('de1');
  if (!w.includes('【德行】')) throw new Error('唤醒里没有德行段：' + w.slice(0, 160));
  const seg = w.split('\n').find((l) => l.startsWith('【德行】'));
  if (seg.length > 60) throw new Error('德行段太长，会吃 token：' + seg);
});

t('记一笔德行账：进账本，六轴当场不动', () => {
  const before = brain.virtueState('de1').axes.诚信;
  const r = brain.virtueDeed('de1', { kind: '失信', who: '主人', what: '答应带的没带' });
  if (!r.ok) throw new Error('没记上');
  const after = brain.virtueState('de1').axes.诚信;
  if (before !== after) throw new Error('记账不该当场改德性');
  if (!brain.virtueState('de1').recent.length) throw new Error('最近账本为空');
});

t('自动识别：主人说"你答应过" → 账本自己多一笔', () => {
  const n0 = brain.virtueState('de1').deeds;
  brain.observe('de1', { sender: '主人', text: '你答应过我的，说话不算数' }, { evolve: false });
  const n1 = brain.virtueState('de1').deeds;
  if (n1 <= n0) throw new Error('没自动记账');
});

t('推演：给出分支和把握', () => {
  const r = brain.fantasyRun('de1', { who: '主人', text: '你怎么又忘了' });
  if (!r.branches?.length) throw new Error('没有分支');
  if (!r.line.includes('【推演】')) throw new Error('没有推演句：' + r.line);
  if (!(r.confidence >= 0.15 && r.confidence <= 0.9)) throw new Error('把握不在合理区间：' + r.confidence);
});

t('挂一手 → 唤醒里出现【推演】', () => {
  const r = brain.fantasyRun('de1', { who: '主人', text: '你怎么又忘了' });
  const move = r.pick?.move ?? r.branches[0].move;
  const c = brain.fantasyCommit('de1', { who: '主人', move });
  if (!c.ok) throw new Error('没挂上');
  const w = brain.wakeLine('de1');
  if (!w.includes('【推演】')) throw new Error('唤醒里没有推演段');
});

t('现实对账：猜反 → 记一笔错，校准率下降', () => {
  const before = brain.fantasyReport('de1').hitRate;
  const out = brain.fantasySettle('de1', { reaction: -0.95 });
  if (!out.ok) throw new Error('对账失败：' + out.reason);
  const after = brain.fantasyReport('de1');
  if (after.settled < 1) throw new Error('没记进对账次数');
  if (!out.hit && after.hitRate > before) throw new Error('猜错反而涨了校准');
});

t('白日梦：只进幻想池，不进真实经历', () => {
  const b = brain.ensureBrain('de1');
  const ep0 = (b.memory.episodes ?? []).length;
  const r = brain.fantasyDream('de1', { topic: '他明天会不会来', who: '主人' });
  if (!r.ok) throw new Error(r.reason ?? '没做上梦');
  const ep1 = (brain.ensureBrain('de1').memory.episodes ?? []).length;
  if (ep1 !== ep0) throw new Error('白日梦混进了真实经历');
  if (r.dream.isReal !== false) throw new Error('幻想被标成了真实');
});

t('落盘再读：德行和推演记录都进了 brain.json', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'brains', 'de1', 'brain.json'), 'utf8'));
  if (!raw.de || typeof raw.de.axes.诚信 !== 'number') throw new Error('brain.json 里没有 de');
  if (!raw.fantasy || !Array.isArray(raw.fantasy.log)) throw new Error('brain.json 里没有 fantasy');
});

t('老鱼兼容：把 de/fantasy 删掉，唤醒时能自己补回来', () => {
  const b = brain.ensureBrain('de1');
  delete b.de; delete b.fantasy;
  const w = brain.wakeLine('de1');
  if (!w.includes('【德行】')) throw new Error('老 brain 没补上德行');
  if (!b.fantasy) throw new Error('没补上 fantasy 状态');
});

t('参数边界：瞎传 kind/move 不崩、不乱记', () => {
  const n0 = brain.virtueState('de1').deeds;
  const r1 = brain.virtueDeed('de1', { kind: '胡说八道' });
  if (r1.ok) throw new Error('非法 kind 居然记上了');
  if (brain.virtueState('de1').deeds !== n0) throw new Error('非法 kind 改了账本');
  const r2 = brain.fantasyCommit('de1', { move: '量子波动' });
  if (r2.ok) throw new Error('非法 move 居然挂上了');
});

fs.rmSync(tmp, { recursive: true, force: true });

console.log('');
if (fails.length) {
  console.log(`✘ ${fails.length} 项失败：`);
  for (const f of fails) console.log('  · ' + f);
  process.exitCode = 1;
} else {
  console.log(`✔ 德行 × 幻想推演端到端全过（${pass}/${pass}）`);
}

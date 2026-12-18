// 自我想象：自己虚构/走神/胡思乱想；只进 imagination，不混真实经历。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ✔ ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘ ' + name + '\n      ' + e.message); }
};
const ok = (v, msg) => { if (!v) throw new Error(msg || '断言失败'); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-imagine-'));
const B = await import('../index.js');
B.configure({ dataDir: tmp });
B.createBrain({
  id: 'im',
  cardText: '你是阿鱼，一条住在电脑里的鲸鱼。\n## 性格\n- 我嘴硬，心软。\n## 喜好\n- 喜欢猫。',
  cardName: '阿鱼',
  address: '老爹',
});

B.observe('im', { who: '老爹', text: '今天在屋顶看到一只橘猫。' });
const realBefore = (B.exportBrain('im').memory.episodes ?? []).length;
const imagBefore = (B.exportBrain('im').memory.imagination ?? []).length;
const at = Date.now() + 60_000;
const rec = B.selfImagine('im', { now: at, force: true, random: () => 0.3 });
const snap = B.exportBrain('im');

t('会自己产出一段虚构', () => {
  ok(rec, '没有产出');
  ok(rec.isReal === false, '虚构被标成真实');
  ok(rec.source === 'self-imagination', 'source 不对：' + rec.source);
  ok(rec.text.includes('胡思乱想'), '没有胡思乱想的标记');
  ok(rec.text.includes('如果') || rec.text.includes('要是') || rec.text.includes('走神') || rec.text.includes('想成') || rec.text.includes('把'), '不像虚构：' + rec.text);
});

t('只进 imagination，不进真实经历', () => {
  ok((snap.memory.episodes ?? []).length === realBefore, '真实经历变多了');
  ok((snap.memory.imagination ?? []).length === imagBefore + 1, 'imagination 没进');
});

t('唤醒段有【胡思乱想】，但会过期', () => {
  const line = B.selfImagineLine('im', at + 1000);
  ok(line.includes('【胡思乱想】'), '唤醒行不对：' + line);
  ok(!line.includes('我胡思乱想'), '前缀重复了：' + line);
  const stale = B.selfImagineLine('im', at + 8 * 60 * 60 * 1000);
  ok(stale === '', '超过 6 小时还在念');
    const wake = B.wakeLine('im', { text: '' }, { sections: ['imagine'], budget: 700 });
  ok(wake.includes('【胡思乱想】'), 'wakeLine 没带想象段');
});

t('有冷却：2 小时内不会一直刷', () => {
  const again = B.selfImagine('im', { now: at + 1000 });
  ok(again === null, '冷却内又生成了');
  const after = B.selfImagine('im', { now: at + 2 * 60 * 60 * 1000 + 1 });
  ok(after, '冷却后没有生成');
});

t('心跳也会自己走神', () => {
  const id = 'im2';
  B.createBrain({ id, cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
  const before = (B.exportBrain(id).memory.imagination ?? []).length;
  B.pulse(id, { now: Date.now() + 3 * 60 * 60 * 1000 });
  const after = (B.exportBrain(id).memory.imagination ?? []).length;
  ok(after === before + 1, '心跳没有产生自我想象');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) process.exit(1);
console.log('自我想象自检通过 ✔');

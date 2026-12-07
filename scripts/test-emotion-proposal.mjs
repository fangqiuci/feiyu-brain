// 情绪词提案：别人教 → 只挂 pending → 主人确认才学
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as B from '../index.js';

let pass = 0;
const fails = [];
function t(name, fn) {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '->', e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }
function fresh(id) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emo-'));
  B.configure({ dataDir: tmp, roleDir: path.join(tmp, 'roles') });
  B.createBrain({ id, dataDir: tmp, roleDir: path.join(tmp, 'roles'), cardText: '你是阿鱼。\n- 我嘴硬。', cardName: '阿鱼', address: '老爹' });
  B.forgetCache(id);
  return tmp;
}

console.log('情绪词提案：');

t('别人提出只挂 pending，不写词表', () => {
  const d = fresh('ep1');
  const r = B.proposeEmotion('ep1', { word: '委屈', pad: [-0.6, 0.3, -0.7], cause: '被冤枉', by: '阿肥' });
  eq(r.status, 'pending-owner');
  const b = B.ensureBrain('ep1');
  ok(!b.vocab['委屈'], '不该直接学会');
  ok(b.meta.emotionProposal?.word === '委屈', 'pending 没存');
  fs.rmSync(d, { recursive: true, force: true });
});

t('唤醒里问主人，只问一次', () => {
  const d = fresh('ep2');
  B.proposeEmotion('ep2', { word: '委屈', pad: [-0.6, 0.3, -0.7], cause: '被冤枉', by: '阿肥' });
  const w = B.wakeLine('ep2', { who: '老爹', text: '在吗' }, { budget: 1200 });
  ok(w.includes('【想问】') && w.includes('委屈'), '没问主人');
  const w2 = B.wakeLine('ep2', { who: '老爹', text: '在吗' }, { budget: 1200 });
  ok(!w2.includes('【想问】'), '重复问');
  fs.rmSync(d, { recursive: true, force: true });
});

t('主人确认后才学会，来源有两个', () => {
  const d = fresh('ep3');
  B.proposeEmotion('ep3', { word: '委屈', pad: [-0.6, 0.3, -0.7], cause: '被冤枉', by: '阿肥' });
  B.wakeLine('ep3', { who: '老爹', text: '在吗' }, { budget: 1200 });
  B.observe('ep3', { who: '老爹', text: '可以，记住' });
  const b = B.ensureBrain('ep3');
  ok(b.vocab['委屈'], '确认后没学');
  eq(b.vocab['委屈'].sources.length, 2);
  ok(!b.meta.emotionProposal, 'pending 没清');
  fs.rmSync(d, { recursive: true, force: true });
});

t('非主人不能确认；主人拒绝就不学', () => {
  const d = fresh('ep4');
  B.proposeEmotion('ep4', { word: '委屈', pad: [-0.6, 0.3, -0.7], cause: '被冤枉', by: '阿肥' });
  const bad = B.confirmEmotionProposal('ep4', { by: '阿肥' });
  eq(bad.ok, false);
  B.wakeLine('ep4', { who: '老爹', text: '在吗' }, { budget: 1200 });
  B.observe('ep4', { who: '老爹', text: '不用' });
  const b = B.ensureBrain('ep4');
  ok(!b.vocab['委屈'], '拒绝后还学');
  ok(!b.meta.emotionProposal, 'pending 没清');
  fs.rmSync(d, { recursive: true, force: true });
});

t('主人自己提出直接学', () => {
  const d = fresh('ep5');
  const r = B.proposeEmotion('ep5', { word: '委屈', pad: [-0.6, 0.3, -0.7], cause: '被冤枉', by: '老爹' });
  eq(r.confirmed, true);
  ok(B.ensureBrain('ep5').vocab['委屈'], '主人直接教没学');
  fs.rmSync(d, { recursive: true, force: true });
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

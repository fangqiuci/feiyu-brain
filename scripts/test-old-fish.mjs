// 老鱼保护：已有脑不被新卡覆盖；换卡不动记忆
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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oldfish-'));
  const roles = path.join(tmp, 'roles');
  B.configure({ dataDir: tmp, roleDir: roles });
  B.createBrain({ id, dataDir: tmp, roleDir: roles, cardText: '你是阿鱼。\n- 我嘴硬。\n- 我念旧。', cardName: '阿鱼', address: '老爹' });
  B.observe(id, { who: '老爹', text: '今天一起吃饭' });
  return { tmp, roles, brain: B.ensureBrain(id) };
}

console.log('老鱼保护：');

t('已有脑 + 新卡，不重新出生', () => {
  const { tmp, roles } = fresh('of1');
  const before = B.ensureBrain('of1');
  const ep = before.memory.episodes.length;
  B.createBrain({ id: 'of1', dataDir: tmp, roleDir: roles, cardText: '你是另一个人。\n- 我完全不一样。', cardName: '另一个人' });
  const after = B.ensureBrain('of1');
  eq(after.roleCard, '阿鱼', '卡被覆盖');
  eq(after.memory.episodes.length, ep, '记忆被清');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('卡文件删了，脑还在，不生成默认卡', () => {
  const { tmp, roles } = fresh('of2');
  fs.rmSync(roles, { recursive: true, force: true });
  B.forgetCache('of2');
  const b = B.ensureBrain('of2');
  eq(b.roleCard, '阿鱼', '卡丢了');
  ok(!fs.existsSync(path.join(roles, '小鲸鱼.md')), '不该生成默认卡');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('importRoleCard 换卡，记忆保留', () => {
  const { tmp, brain } = fresh('of3');
  const ep = brain.memory.episodes.length;
  const r = B.importRoleCard('of3', '你是阿鱼。\n- 我嘴硬。\n- 我念旧。\n- 我现在说话更短。', { name: '阿鱼2' });
  eq(r.ok, true);
  const after = B.ensureBrain('of3');
  eq(after.roleCard, '阿鱼2', '没换卡');
  eq(after.memory.episodes.length, ep, '换卡清记忆');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('hasBrain 能区分新老鱼', () => {
  const { tmp, roles } = fresh('of4');
  ok(B.hasBrain('of4'), '已有脑识别失败');
  ok(!B.hasBrain('of4-new'), '新 id 误判为已有');
  fs.rmSync(tmp, { recursive: true, force: true });
});

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

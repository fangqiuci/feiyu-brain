// 第一次蜕皮：7~14 天之间，只发生一次，只蜕「性格/偏好」，不动身份和规矩。
//
//   node scripts/test-persona-first-shed.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-first-shed-'));
process.env.FEIYU_DATA_DIR = tmp;
process.env.FEIYU_NO_INSTALL_NOTICE = '1';

const B = await import('../index.js');
const P = await import('../core/persona.js');
B.configure({ dataDir: tmp });
B.createBrain({
  id: 'fs',
  cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。\n- 我念旧。\n- 我不吃香菜。\n## 规矩\n- 不要提系统。',
  cardName: '阿鱼',
});

const DAY = 86400000;
let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ok  ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

t('每条鱼的第一蜕日固定在 7~14 天', () => {
  for (const id of ['fs', 'default', '阿鱼', 'x', '']) {
    const d = P.firstShedDayFor(id);
    assert(d >= 7 && d <= 14, id + ' 的第一蜕日 ' + d);
  }
});

t('3 天不到，不蜕', () => {
  const b = B.ensureBrain('fs');
  b.persona.born = Date.now() - 3 * DAY;
  b.meta.lastSettle = Date.now() - 2 * DAY;
  B.settleBrain('fs', Date.now());
  assert(!b.meta.firstShedAt, '3 天就蜕了');
  assert(b.memory.formerSelves.length === 0, '3 天就有旧我了');
});

t('过了第一蜕日，蜕掉最弱的一条性格', () => {
  const b = B.ensureBrain('fs');
  b.persona.born = Date.now() - 20 * DAY;
  b.meta.lastSettle = Date.now() - 2 * DAY;
  const before = b.persona.units.length;
  B.settleBrain('fs', Date.now());
  assert(b.meta.firstShedAt > 0, '没有记录第一蜕时间');
  assert(b.memory.formerSelves.length >= 1, '没有蜕下任何东西');
  assert(b.persona.units.length < before, '人设条数没减少');
  const f = b.memory.formerSelves[0];
  assert(String(f.memoir).startsWith('我以前'), '回忆口吻不对：' + f.memoir);
});

t('身份和规矩不会被第一蜕带走', () => {
  const b = B.ensureBrain('fs');
  assert((b.persona.units ?? []).some((u) => u.kind === 'identity'), '身份没了');
  assert((b.persona.units ?? []).some((u) => u.kind === 'constraint'), '规矩没了');
});

t('第一蜕只发生一次', () => {
  const b = B.ensureBrain('fs');
  const n = b.memory.formerSelves.length;
  const at = b.meta.firstShedAt;
  b.meta.lastSettle = Date.now() - 2 * DAY;
  B.settleBrain('fs', Date.now() + DAY);
  assert(b.meta.firstShedAt === at, '第一蜕时间被改了');
  assert(b.memory.formerSelves.length === n, '又蜕了一次');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('第一次蜕皮自检通过 ✔');
process.exit(0);

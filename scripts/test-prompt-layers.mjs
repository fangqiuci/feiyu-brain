// 唤醒分层（稳定前缀 / 易变尾部）与滞回窗口。
//
//   node scripts/test-prompt-layers.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-layers-'));
process.env.FEIYU_DATA_DIR = tmp;
process.env.FEIYU_NO_INSTALL_NOTICE = '1';

const B = await import('../index.js');
B.configure({ dataDir: tmp });
B.createBrain({
  id: 'ly',
  cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。\n- 我念旧。',
  cardName: '阿鱼',
});
// 先放两条经历，否则"易变层跟着线索变"无从谈起（新鱼没有记忆可勾）
B.observe('ly', { who: '阿肥', text: '今天见到橘猫了，很胖' });
B.observe('ly', { who: '阿肥', text: '今天见到小狗了，很闹' });

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ok  ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

t('稳定层 = 人设 + 思维协议', () => {
  const { stable } = B.wakeLayers('ly', { text: '在吗' });
  assert(stable.includes('【此刻的她】'), '稳定层没人设：' + stable.slice(0, 80));
  assert(stable.includes('【她的思维】'), '稳定层没思维');
});

t('易变层装心情/身体/记忆，不重复人设', () => {
  const { volatile } = B.wakeLayers('ly', { who: '阿肥', text: '今天见到猫了' });
  assert(!volatile.includes('【此刻的她】'), '易变层混进了人设');
  assert(volatile.length > 0, '易变层是空的');
});

t('换一个人说话，稳定层不变、易变层可以变', () => {
  const a = B.wakeLayers('ly', { who: '阿肥', text: '还记得橘猫吗' });
  const b = B.wakeLayers('ly', { who: '路人', text: '还记得橘猫吗' });
  assert(a.stable === b.stable, '稳定层不该随人变');
  assert(a.volatile !== b.volatile, '易变层应该跟着人变');
});

t('稳定层 + 易变层 ≈ 整段唤醒（不漏段）', () => {
  const all = String(B.wakeLine('ly', { who: '阿肥', text: '在吗' }, { budget: 700 }) ?? '');
  const { stable, volatile } = B.wakeLayers('ly', { who: '阿肥', text: '在吗' }, { budget: 700 });
  const strip = (s) => String(s).replace(/\s+/g, '');
  // 两层拼起来应覆盖整段里的所有段（预算裁剪可能略有差异，只比长度）
  assert(strip(stable).length + strip(volatile).length >= strip(all).length - 4, '漏段了');
});

t('滞回窗口：没到上限不动，超了才裁到 keep', () => {
  const mk = (rounds) => {
    const out = [];
    for (let i = 0; i < rounds; i += 1) {
      out.push({ role: 'user', text: 'u' + i });
      out.push({ role: 'assistant', text: 'a' + i });
    }
    return out;
  };
  const small = mk(10);
  assert(B.hysteresisWindow(small, { keep: 8, max: 16 }).length === small.length, '没超上限就裁了');
  const big = mk(30);
  const cut = B.hysteresisWindow(big, { keep: 8, max: 16 });
  const users = cut.filter((m) => m.role === 'user').length;
  assert(users === 8, '裁完应剩 8 轮，实际 ' + users);
  assert(cut[cut.length - 1].text === 'a29', '尾部丢了');
  // 再跑一次，不能再裁（滞回：裁一次就稳定）
  assert(B.hysteresisWindow(cut, { keep: 8, max: 16 }).length === cut.length, '第二次又裁了');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('唤醒分层自检通过 ✔');
process.exit(0);

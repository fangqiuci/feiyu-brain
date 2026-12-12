// 长寿命回归：造一只"活了很多年"的鱼，验证 10 年窗口、年档不丢、重要记忆跨窗口。
//
//   node scripts/test-long-life.mjs
//
// 之前所有记忆测试都用"假时间"改 expiresAt，从没造过多年份的真实年档。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { queryArchive } from '../core/archive-index.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-longlife-'));
process.env.FEIYU_DATA_DIR = tmp;
process.env.FEIYU_NO_INSTALL_NOTICE = '1';

const B = await import('../index.js');
B.configure({ dataDir: tmp });
B.createBrain({ id: 'old', cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。', cardName: '阿鱼' });

const dir = path.join(tmp, 'brains', 'old');
const ydir = path.join(dir, 'years');
fs.mkdirSync(ydir, { recursive: true });

const row = (id, at, what, extra = {}) => JSON.stringify({
  id, kind: 'episode', at, lastRecall: at, expiresAt: at + 3650 * 86400000,
  who: '阿肥', what, source: 'live', evidence: 'test', ...extra,
});

// 造 2006–2026 二十一年年档：每年 2 条；2006 里放一条 important
const shards = {};
for (let y = 2006; y <= 2026; y += 1) {
  const at = Date.UTC(y, 5, 1);
  const lines = [row(`e${y}a`, at, `${y} 年的一件事`)];
  if (y === 2006) {
    lines.push(row('e2006imp', at + 1000, '2006 年最重要的一件事', { important: true, longTerm: true }));
    lines.push(row('e2006cat', at + 2000, '橘猫在窗台上晒太阳'));
  }
  else lines.push(row(`e${y}b`, at + 1000, `${y} 年的另一件事`));
  fs.writeFileSync(path.join(ydir, `${y}.jsonl`), lines.join('\n') + '\n');
  shards[y] = {
    count: lines.length,
    from: at,
    to: at + 1000,
    ...(y === 2006 ? { important: 1 } : {}),
  };
}
const bj = JSON.parse(fs.readFileSync(path.join(dir, 'brain.json'), 'utf8'));
bj.memory.shards = shards;
bj.meta = { ...(bj.meta ?? {}), _shardAt: Date.UTC(2026, 5, 1) };
fs.writeFileSync(path.join(dir, 'brain.json'), JSON.stringify(bj, null, 2));

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ok  ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

B.forgetCache('old');
const loaded = B.ensureBrain('old');

t('默认窗口是 10 年（3650 天）', () => {
  assert(B.episodeWindow() === 3650, '窗口是 ' + B.episodeWindow());
});

t('窗口内（2017–2026）的年档都加载了', () => {
  const years = new Set(loaded.memory.episodes.map((e) => new Date(e.at).getUTCFullYear()));
  for (const y of [2017, 2020, 2024, 2026]) assert(years.has(y), y + ' 年没加载');
  assert(loaded.memory.episodes.length >= 20, '加载条数太少：' + loaded.memory.episodes.length);
});

t('窗口外的普通年份（2016）不加载', () => {
  const years = new Set(loaded.memory.episodes.map((e) => new Date(e.at).getUTCFullYear()));
  assert(!years.has(2016), '2016 也被加载了');
});

t('窗口外的重要记忆会破例加载（important 不被窗口作废）', () => {
  const has = loaded.memory.episodes.some((e) => e.id === 'e2006imp');
  assert(has, '2006 的重要记忆没加载');
});

t('readYear 仍然能翻到 2006 年（档案没丢）', () => {
  const rows = B.readYear('old', 2006);
  assert(rows.length === 3, '2006 年档条数不对：' + rows.length);
});

t('档案层：10 年外的普通旧事，cue 命中才读进来', () => {
  const b = B.ensureBrain('old');
  const before = b.memory.episodes.length;
  console.log('[debug] archive=', JSON.stringify(queryArchive('old', { text: '还记得橘猫吗' }, { now: Date.now() })).slice(0, 200));
  const wake = String(B.wakeLine('old', { text: '还记得橘猫吗' }, { sections: ['memory'], budget: 700 }) ?? '');
  assert(wake.includes('橘猫'), '没召回 2006 的橘猫：' + wake.slice(0, 120));
  assert(B.ensureBrain('old').memory.episodes.length === before, '旧年档被塞进常驻内存了');
  assert(fs.existsSync(path.join(ydir, '2006.idx.json')), '没生成 2006.idx.json');
});

t('触发一次保存（新经历写入）', () => {
  B.observe('old', { who: '阿肥', text: '今天的新事' });
});

setTimeout(() => {
  const files = fs.readdirSync(ydir).filter((f) => f.endsWith('.jsonl')).sort();
  t('保存后 21 个年档仍在', () => {
    assert(files.length === 21, '年档数量 ' + files.length + '：' + files.join(','));
  });
  t('2026 新经历已落盘', () => {
    const rows = B.readYear('old', 2026).map((r) => r.what);
    assert(rows.some((w) => String(w).includes('今天的新事')), '新经历没落盘');
  });
  t('shards 里记下了 important 数量', () => {
    const s = B.ensureBrain('old').memory.shards;
    assert(Number(s['2006']?.important) >= 1, '2006 缺 important 标记：' + JSON.stringify(s['2006']));
    assert(Number(s['2026']?.count) >= 3, '2026 计数不对');
  });

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${'─'.repeat(40)}`);
  console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
  if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
  console.log('长寿命回归通过 ✔（10 年窗口 + 重要记忆跨窗口）');
  process.exit(0);
}, 800);

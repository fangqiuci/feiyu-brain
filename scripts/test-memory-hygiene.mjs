// 记忆卫生：重复、超长、无意义主题纲。这几条以前没有回归，坏了也看不出来。
//
//   node scripts/test-memory-hygiene.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emptyMemory, addEpisode, retrieve, distillGists, settle, recall } from '../core/memory.js';
const B = await import('../index.js');
const Store = await import('../store.js');

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ok  ' + name); } catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

t('同一个 id 只记一条（多进程合并/重放）', () => {
  const m = emptyMemory();
  addEpisode(m, { id: 'ep_x', who: '阿肥', what: '今天下雨' }, 1000);
  addEpisode(m, { id: 'ep_x', who: '阿肥', what: '今天下雨' }, 2000);
  assert(m.episodes.length === 1, '实际 ' + m.episodes.length);
});

t('同人同话 10 秒内只记一条（同一条消息 observe 两次）', () => {
  const m = emptyMemory();
  addEpisode(m, { who: '阿肥', what: '在吗' }, 1000);
  addEpisode(m, { who: '阿肥', what: '在吗' }, 6000);
  assert(m.episodes.length === 1, '实际 ' + m.episodes.length);
});

t('隔了一会儿的同一句话要保留（她可能真听过两遍）', () => {
  const m = emptyMemory();
  addEpisode(m, { who: '阿肥', what: '在吗' }, 1000);
  addEpisode(m, { who: '阿肥', what: '在吗' }, 1000 + 11_000);
  assert(m.episodes.length === 2, '实际 ' + m.episodes.length);
});

t('长经历念出来会被截短，不挤占预算', () => {
  const m = emptyMemory();
  const long = '今天老爹让我检查各个端口的适配情况，然后还说要看看已经下载了的用户会不会出现这个问题，我说查过了，接着又把群里的消息翻了一遍，发现好几个插件都在抢同一个端口，最后决定先停掉其中一个再观察一整天';
  addEpisode(m, { who: '老爹', what: long }, 1000);
  const r = retrieve('老爹 端口', m, { budget: 900, now: 2000 });
  const line = r.items.find((x) => x.text.includes('老爹'));
  assert(line, '没召回：' + JSON.stringify(r.items));
  assert(line.text.length < long.length, '没截短：' + line.text.length);
  assert(line.text.endsWith('…'), '没有省略号：' + line.text.slice(-10));
});

t('只差标点的两条不要念两遍', () => {
  const m = emptyMemory();
  addEpisode(m, { id: 'a1', who: '阿肥', what: '今天有点累。' }, 1000);
  addEpisode(m, { id: 'a2', who: '阿肥', what: '今天有点累' }, 2000);
  const r = retrieve('阿肥 累', m, { budget: 900, now: 3000 });
  const hits = r.items.filter((x) => x.text.includes('有点累'));
  assert(hits.length === 1, '重复了：' + JSON.stringify(hits));
});

t('英文碎片不再变成主题纲（「ke」那类）', () => {
  const m = emptyMemory();
  const at = Date.UTC(2026, 11, 1);
  for (let i = 0; i < 4; i += 1) {
    addEpisode(m, { what: `make ke 测试 ${i}`, at }, at + i * 86400000);
  }
  distillGists(m, at + 10 * 86400000);
  assert(!(m.gists ?? []).some((g) => g.id === 'g_topic_ke'), 'ke 还是进了主题纲：' + JSON.stringify(m.gists));
});

t('中文实词跨天反复出现，仍然会成纲', () => {
  const m = emptyMemory();
  const day = 86400000;
  const base = Date.UTC(2026, 11, 1);
  addEpisode(m, { what: '又聊到橘猫了，很胖', at: base }, base);
  addEpisode(m, { what: '群里还在说橘猫，想养', at: base + day }, base + day);
  addEpisode(m, { what: '橘猫的猫粮涨价了', at: base + 2 * day }, base + 2 * day);
  distillGists(m, base + 3 * day);
  assert((m.gists ?? []).some((g) => g.id === 'g_topic_橘猫'), '橘猫没成纲：' + JSON.stringify(m.gists));
});

t('脑 id 首尾空格不会生成第二条鱼', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-idtrim-'));
  B.configure({ dataDir: tmp });
  B.createBrain({ id: ' 阿鱼 ', cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。' });
  const dirs = fs.readdirSync(path.join(tmp, 'brains'));
  assert(dirs.includes('阿鱼'), '没建到 阿鱼：' + JSON.stringify(dirs));
  assert(!dirs.some((d) => d !== d.trim()), '出现了带空格的目录：' + JSON.stringify(dirs));
  const b = B.ensureBrain(' 阿鱼 ');
  assert(b.id === '阿鱼', 'ensureBrain 没归一：' + JSON.stringify(b.id));
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('快照保留策略：自动的同家族只留 2 个，手动命名永不删', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-snap-'));
  B.configure({ dataDir: tmp });
  B.createBrain({ id: 'snap', cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。' });
  B.snapshotBrain('snap', '出差前-2026-11-23');
  B.snapshotBrain('snap', 'base');
  for (let i = 1; i <= 5; i += 1) B.snapshotBrain('snap', `before-migrate-2026-12-0${i}T00-00-0${i}`);
  const names = fs.readdirSync(path.join(tmp, 'brains', 'snap', 'snapshots')).map((f) => f.replace(/\.json$/, ''));
  const auto = names.filter((n) => n.startsWith('before-'));
  assert(auto.length === 2, '自动快照没收敛到 2 个：' + JSON.stringify(names));
  assert(names.includes('出差前-2026-11-23'), '手动快照被删了：' + JSON.stringify(names));
  assert(names.includes('base'), 'base 被删了：' + JSON.stringify(names));
  const dry = B.pruneSnapshots('snap', { keepPerFamily: 1, dry: true });
  assert(dry.deleted.length === 1, 'keepPerFamily=1 应该再删 1 个：' + JSON.stringify(dry));
  // 不传名字的默认快照（纯时间戳）也算自动快照，不能当"手动命名"永远留着
  for (const n of ['2026-12-09T10-00-00', '2026-12-09T10-00-01', '2026-12-09T10-00-02']) B.snapshotBrain('snap', n);
  const tsNames = fs.readdirSync(path.join(tmp, 'brains', 'snap', 'snapshots'))
    .map((f) => f.replace(/\.json$/, '')).filter((n) => /^\d{4}-\d{2}-\d{2}T/.test(n));
  assert(tsNames.length === 2, '默认命名的快照没收敛到 2 个：' + JSON.stringify(tsNames));
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('印象次数跟年档对不上时，加载会按年档对账（只增不减）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-rec-'));
  B.configure({ dataDir: tmp });
  B.createBrain({ id: 'rec', cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。' });
  const S = Store;
  const brain = B.ensureBrain('rec');
  brain.memory.episodes = [
    { id: 'e1', who: '阿肥', what: 'a', at: 3 },
    { id: 'e2', who: '阿肥', what: 'b', at: 2 },
    { id: 'e3', who: '阿肥', what: 'c', at: 1 },
  ];
  brain.memory.impressions = { 阿肥: { count: 1, lastAt: 0, traits: ['嘴硬'] } };
  S.saveBrain(brain);
  B.forgetCache('rec');
  const again = B.ensureBrain('rec');
  assert(again.memory.impressions['阿肥'].count === 3, '没对账：' + again.memory.impressions['阿肥'].count);
  assert(again.memory.impressions['阿肥'].lastAt === 3, 'lastAt 不对：' + again.memory.impressions['阿肥'].lastAt);
  assert(again.memory.impressions['阿肥'].traits.includes('嘴硬'), 'traits 被吞了');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('检索条数有硬上限：三条长经历不能吃光名额', () => {
  const m = emptyMemory();
  // 20 条带"猫"的长经历，分属不同车道都可能被勾出来
  for (let i = 0; i < 20; i += 1) {
    addEpisode(m, { id: `e${i}`, who: `人${i}`, what: `猫 ${'很长的一段话'.repeat(6)} ${i}`, mood: '暖' }, 1000 + i);
  }
  const r = retrieve({ words: ['猫'], who: '人1', mood: '暖' }, m, { budget: 900, now: 5000 });
  assert(r.items.length <= 10, '超过 10 条：' + r.items.length);
  assert(r.text.length <= 900, '超出预算：' + r.text.length);
  const r2 = retrieve({ words: ['猫'] }, m, { budget: 900, maxItems: 3, now: 5000 });
  assert(r2.items.length <= 3, 'maxItems 没生效：' + r2.items.length);
});

t('10 年档：人物印象 3 年没提还在，11 年才清', () => {
  const now = Date.now();
  const day = 86400000;
  const mk = (lastAt) => ({
    episodes: [], imagination: [], facts: {}, cards: [], forgotten: [],
    impressions: { 阿肥: { traits: ['嘴硬'], count: 3, lastAt } },
  });
  const m3 = mk(now - 3 * 365 * day);
  settle(m3, now, { compressDays: 90, forgetDays: 3650 });
  assert(m3.impressions['阿肥'], '3 年就没印象了：' + JSON.stringify(m3.impressions));
  assert(m3.impressions['阿肥'].traits[0] === '嘴硬', 'traits 丢了');
  const m11 = mk(now - 11 * 365 * day);
  settle(m11, now, { compressDays: 90, forgetDays: 3650 });
  assert(!m11.impressions['阿肥'], '11 年还留着，10 年档没生效');
});

t('曲线模式：3 个月原文、1 年概要、3 年关键词、11 年墓地', () => {
  const now = Date.now();
  const day = 86400000;
  const mk = (days) => ({
    episodes: [{
      id: 'c', kind: 'episode', who: '阿肥', what: '很长的一段话'.repeat(50),
      at: now - days * day, lastRecall: now - days * day, consecutiveDays: 1, longTerm: false,
      decayR: 1, decayAnchor: now - days * day,
    }],
    imagination: [], facts: {}, impressions: {}, forgotten: [], cards: [],
  });
  const opts = { curve: true, halfLifeDays: 730, graveDays: 3650, curveGraceDays: 14 };

  const m3 = settle(mk(90), now, opts);
  assert(m3.episodes.length === 1, '3 个月就被清了');
  assert(!m3.episodes[0].compressed, '3 个月就压成概要了');
  assert(m3.episodes[0].what.length > 200, '3 个月原文被截短了');

  const y1 = settle(mk(900), now, opts);
  assert(y1.episodes[0].compressed === true, '900 天没压成概要');

  const y3 = settle(mk(2555), now, opts);
  assert(y3.episodes[0].keywords === true, '7 年没降到关键词');
  assert(y3.episodes[0].what.length <= 30, '关键词没截短：' + y3.episodes[0].what.length);

  const y11 = settle(mk(3650), now, opts);
  assert(y11.episodes.length === 0, '10 年还留着');
  assert(y11.forgotten.length === 1, '没进墓地');
});

t('曲线模式：被想起一次就重置衰减', () => {
  const now = Date.now();
  const day = 86400000;
  const item = {
    id: 'c', kind: 'episode', who: '阿肥', what: '旧事', at: now - 2000 * day,
    lastRecall: now - 2000 * day, consecutiveDays: 1, compressed: true, decayR: 0.35, decayAnchor: now - 2000 * day,
  };
  const r = recall(item, now);
  assert(r.decayR === 1, 'decayR 没重置：' + r.decayR);
  assert(Math.abs(r.decayAnchor - now) < 1000, 'decayAnchor 没更新');
});

t('高频泛词「问题」不算主题（停用词）', () => {
  const m = emptyMemory();
  const day = 86400000;
  const base = Date.UTC(2026, 11, 1);
  for (let d = 0; d < 3; d += 1) {
    for (let i = 0; i < 3; i += 1) {
      addEpisode(m, { who: '主人', what: `这个问题又出现了 ${i}`, at: base + d * day }, base + d * day);
    }
  }
  distillGists(m, base + 3 * day);
  assert(!(m.gists ?? []).some((g) => g.id === 'g_topic_问题'), '「问题」还是成纲了');
});

t('同一个人只跨 2 天、次数再多也不算主题（防刷屏）', () => {
  const m = emptyMemory();
  const day = 86400000;
  const base = Date.UTC(2026, 11, 1);
  for (let i = 0; i < 5; i += 1) addEpisode(m, { who: '主人', what: '橘猫又来了', at: base }, base);
  for (let i = 0; i < 5; i += 1) addEpisode(m, { who: '主人', what: '橘猫又来了', at: base + day }, base + day);
  distillGists(m, base + 2 * day);
  assert(!(m.gists ?? []).some((g) => g.id === 'g_topic_橘猫'), '单人在两天里刷屏也成纲了');
});

t('两个人跨 2 天提到，算主题', () => {
  const m = emptyMemory();
  const day = 86400000;
  const base = Date.UTC(2026, 11, 1);
  addEpisode(m, { who: '主人', what: '橘猫今天很胖', at: base }, base);
  addEpisode(m, { who: '阿肥', what: '橘猫又睡了', at: base }, base);
  addEpisode(m, { who: '主人', what: '橘猫不吃东西', at: base + day }, base + day);
  distillGists(m, base + 2 * day);
  const g = (m.gists ?? []).find((x) => x.id === 'g_topic_橘猫');
  assert(g, '两个人提过也没成纲');
  assert(g.text.includes('跨 2 天'), '纲文本没写跨几天：' + g.text);
  assert(g.text.includes('2 个人提过'), '纲文本没写几个人：' + g.text);
});

t('同一个人跨 3 天，仍算主题（长期相处的人也要有纲）', () => {
  const m = emptyMemory();
  const day = 86400000;
  const base = Date.UTC(2026, 11, 1);
  for (let d = 0; d < 3; d += 1) addEpisode(m, { who: '主人', what: '橘猫今天很乖', at: base + d * day }, base + d * day);
  distillGists(m, base + 3 * day);
  assert((m.gists ?? []).some((g) => g.id === 'g_topic_橘猫'), '同一人跨 3 天没成纲');
});

t('不再成立的主题纲会被清掉（旧废纲自愈）', () => {
  const m = emptyMemory();
  const day = 86400000;
  const base = Date.UTC(2026, 11, 1);
  m.gists = [{ id: 'g_topic_问题', kind: 'gist', topic: 'theme', keyword: '问题', text: '「问题」这件事，前后出现过 50 次', count: 50, at: base }];
  addEpisode(m, { who: '主人', what: '今天吃了饭', at: base }, base);
  distillGists(m, base + day);
  assert(!(m.gists ?? []).some((g) => g.id === 'g_topic_问题'), '废纲没被清掉');
});

console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('记忆卫生自检通过 ✔');
process.exit(0);

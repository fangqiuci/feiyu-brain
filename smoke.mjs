// 集成冒烟：完全按 bridge.js 的调用方式跑一遍。
//   node smoke.mjs
// 验证：插件能被桥接 import、wakeLine 能生成、不抛异常、长度可控。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as brain from './index.js';

const ID = 'smoke';

// 不要依赖 roles/ —— npm 包里没有这个目录，
// 新装的人跑 npm run smoke，会卡在"找不到角色卡"。
// 这里现场造一张卡，冒烟就该在任何地方都能跑。
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-smoke-'));
const roles = path.join(dir, 'roles');
fs.mkdirSync(roles, { recursive: true });
brain.createBrain({
  id: ID,
  dataDir: dir,
  roleDir: roles,
  cardName: '冒烟鱼',
  cardText: [
    '你是大肥鱼，一条住在电脑里的鱼。',
    '',
    '## 说话',
    '- 我嘴硬，被怼会顶回去。',
    '- 不要客服腔。',
    '',
    '## 喜好',
    '- 喜欢解压类的视频。',
  ].join('\n'),
});

// 第一次（等同桥接首启）
const first = brain.wakeLine(ID, { who: '扶摇', words: ['嘴硬', '推荐'] });
console.log('── 第一次唤醒注入 ──');
console.log(first);
console.log(`\n长度：${first.length} 字符`);

// 模拟桥接连续几条消息
for (const [who, text] of [
  ['扶摇', '你真是又嘴硬又爱怼人'],
  ['访秋辞', '给我推荐点东西呗'],
  ['许璐', '这鱼今天怎么这么收敛'],
]) {
  brain.observe(ID, { text, who, what: text, via: 'chat' });
}

const snap = brain.snapshot(ID);
console.log('\n── 快照 ──');
console.log(JSON.stringify({
  styleName: snap.styleName,
  style: snap.style,
  briefChars: snap.briefChars,
  flow: snap.flow,
  weights: { count: snap.weights.count, identity: snap.weights.identity },
  memory: snap.memory,
  observations: snap.observations,
  invariants: snap.invariants,
}, null, 2));

if (snap.invariants.length) {
  console.error('\n✘ 不变量违规');
  process.exit(1);
}
console.log('\n✔ 冒烟通过');

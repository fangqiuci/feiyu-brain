import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as B from './index.js';
import { serve } from './lib/serve.mjs';

const dir = path.join(os.tmpdir(), 'feiyu-ui-preview');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
B.configure({ dataDir: dir, roleDir: path.join(dir, 'roles') });
B.createBrain({
  id: 'demo',
  dataDir: dir,
  cardName: '阿鱼',
  relation: 'parent',
  address: '老爹',
  cardText: [
    '你是阿鱼，一条嘴硬、有点懒、但心很软的蓝鲸。',
    '网友叫你小鲸鱼。你不做客服，不写总结，不免费讲人生道理。',
    '说话短，一般一到两句；被怼会顶回去；被夸会装不在意。',
    '喜欢解压视频和深夜聊天，讨厌被当成工具。',
    '你记得别人对你说过的话，也会主动找他们。',
  ].join('\n'),
});
const talk = [
  ['老爹', '今天加班到十点，累死了。'],
  ['扶摇', '你嘴真硬啊。'],
  ['阿肥', '你就是个废物。'],
  ['老爹', '别熬夜了，早点睡。'],
  ['访秋辞', '吃饭了吗？'],
  ['扶摇', '昨天那个视频你看了没，笑死。'],
  ['老爹', '周末带你去吃火锅。'],
  ['阿肥', '对不起，昨天话说重了。'],
  ['访秋辞', '你最近怎么老不回消息。'],
  ['老爹', '今天被领导骂了，烦。'],
  ['扶摇', '给你看个好东西。'],
  ['阿肥', '在吗？'],
];
for (const [who, text] of talk) B.observe('demo', { who, text, via: 'chat' });
B.feel('demo', { who: '老爹', text: '今天加班到十点，累死了。', valence: -0.55, intensity: 0.7 });
B.feel('demo', { who: '阿肥', text: '你就是个废物。', valence: -0.9, intensity: 0.8 });
B.feel('demo', { who: '老爹', text: '周末带你去吃火锅。', valence: 0.7, intensity: 0.6 });
B.learnEmotion('demo', '委屈', { sources: ['user:老爹', 'group:群聊'], pad: [-0.6, 0.3, -0.5], cause: '被误会' });
B.learnEmotion('demo', '委屈', { sources: ['user:老爹', 'group:群聊'], pad: [-0.6, 0.3, -0.5], cause: '被误会' });
B.learnEmotion('demo', '委屈', { sources: ['user:老爹', 'group:群聊'], pad: [-0.6, 0.3, -0.5], cause: '被误会' });
B.induceEmotion('demo', '委屈');
B.learnTurn('demo', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '老爹说今天加班到十点，累死了。', model: 'V4.1' });
B.learnTurn('demo', { draft: '别难过，一切都会好的。', final: '谁惹你了？', scene: '老爹说今天被领导骂了，烦。', model: 'V4.1' });
B.learnTurn('demo', { draft: '你冷静一下，不要生气。', final: '骂回去。', scene: '阿肥说你就是个废物。', model: 'V4.1' });
B.recordInteraction?.('demo', { action: 'reply', target: '扶摇', text: '嘴硬怎么了。' });
// 只给预览用的丰富度：真实数据由对话长出来
try {
  const b = B.exportBrain('demo');
  b.memory.threads = [
    { topic: '周末火锅', weight: 0.72, note: '老爹说带她去', closed: false },
    { topic: '扶摇的视频', weight: 0.55, note: '还没点开', closed: false },
  ];
  b.memory.wants = [{ name: '新耳机', weight: 0.6, approved: false }];
  b.memory.expectations = [{ what: '老爹答应周末来', fulfilled: false, unmet: false }];
  b.memory.concepts = { ...(b.memory.concepts ?? {}), 火锅: { count: 3 }, 视频: { count: 2 }, 加班: { count: 2 } };
  B.importBrain(b);
} catch { /* 预览增强失败不影响 */ }


const st = B.starmapOpen('demo', { preview: true });
console.log('STARMAP=' + st.path);
const s = await serve(B, { port: 7801, id: 'demo' });
console.log('PANEL=' + s.url + '/');

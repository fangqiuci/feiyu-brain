// DSH 自动注入的宿主模拟：
//   agent/created → 注册 system prompt section
//   agent/inbox/inserted → 记 cue + observe
//   section.text() → wake 注入 system prompt，不污染用户消息历史
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as brain from '../index.js';
import { apply } from '../lib/dsh-plugin.mjs';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ✔ ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘ ' + name + '\n      ' + e.message); }
};
const ok = (v, msg) => { if (!v) throw new Error(msg || '断言失败'); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-auto-'));
brain.configure({ dataDir: tmp });
brain.createBrain({ id: 'auto', dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });

const handlers = {};
const sections = [];
const contexts = [];
const ctx = {
  on(name, fn) { (handlers[name] ??= []).push(fn); },
  systemPrompt: {
    section(s) { sections.push(s); },
    context(c) { contexts.push(c); },
  },
};
apply(ctx, { brainId: 'auto', dataDir: tmp, autoInject: true, autoObserve: true });

const agent = { id: 'agent-1' };

t('注册 runtime context（尾部），不注册 system section', () => {
  ok(contexts.length === 1 && contexts[0].name === 'feiyu-brain:state');
  ok(sections.length === 0, '不该再注册 system section');
});
t('注册 inbox listener', () => ok((handlers['agent/inbox/inserted'] ?? []).length === 1));

const msg = (id, text) => ({ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } });
const section = () => contexts[0].text({ agent });
const insert = (m) => handlers['agent/inbox/inserted'][0]({ agent, message: m });

insert(msg('m1', '今天被领导骂了'));
const text = section();
t('注入了脑内状态', () => ok(text.includes('【脑内状态'), '没有前缀'));
t('注入了 persona', () => ok(text.includes('【此刻的她】'), '没有 persona'));
t('system 段不是 user 历史格式', () => ok(!text.includes('【用户说】'), '不要拼成用户消息'));
t('用户消息本身不被改写', () => {
  const m = msg('m2', '原话');
  insert(m);
  ok(m.content[0].text === '原话', '用户消息被污染');
});

const before = section();
insert(msg('m3', '你还记得吗'));
const after = section();
t('下一轮 cue 会重新生成', () => ok(after !== before && after.includes('【脑内状态')));

const cov = brain.coverageOf('auto');
t('wake 计数', () => ok(cov.counts.wake >= 2, 'wake=' + cov.counts.wake));
t('observe 计数', () => ok(cov.counts.observe >= 2, 'observe=' + cov.counts.observe));

console.log('\n' + '─'.repeat(40));
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

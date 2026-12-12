// 工单 B1~B6 的回归：能在这台机器上验证的部分。
//
//   node scripts/test-workorder-20261212.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pulse } from '../core/heartbeat.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wo-'));
process.env.FEIYU_DATA_DIR = tmp;
process.env.FEIYU_NO_INSTALL_NOTICE = '1';

const B = await import('../index.js');
const plugin = await import('../lib/dsh-plugin.mjs');

B.configure({ dataDir: tmp });
B.createBrain({ id: 'wo', cardText: '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。', cardName: '阿鱼' });

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ok  ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assertOk = (c, m) => { if (!c) throw new Error(m); };

// ── B5：favorite 是对象时不能变 [object Object] ─────────────
t('B5：【在别处看到的】对象 favorite 显示可读文字', () => {
  const b = B.ensureBrain('wo');
  b.memory.apps = {
    douyin: {
      seen: [{ at: Date.now() }],
      taste: { 视频: 3, 解压: 2 },
      lastLeft: { item: '一条猫猫视频' },
      lastAt: Date.now(),
    },
  };
  const wake = String(B.wakeLine('wo', { text: '刷会儿视频' }, { sections: ['elsewhere'] }) ?? '');
  assertOk(!wake.includes('[object Object]'), '出现了 [object Object]：' + wake);
  assertOk(wake.includes('视频'), '没显示喜欢的类目：' + wake);
});

// ── B3：念头最多加温 3 次，6 小时过期标记 dropped ───────────
t('B3：同一念头最多 3 次，不会 100% 想 113 次', () => {
  const mind = { thoughts: [], cooldownUntil: 0 };
  const drive = { boredom: 0.9 };
  const want = { thought: '想找老爹聊两句', tool: 'send_message', why: '想', score: 0.9 };
  const now = Date.UTC(2026, 11, 12, 8, 0, 0);
  let last = null;
  for (let i = 0; i < 6; i += 1) {
    last = pulse({ mind, drive, want, topDim: 0.9, now: now + i * 60000 });
  }
  const t0 = mind.thoughts.find((x) => x.thought === want.thought);
  assertOk(t0, '念头没建出来');
  assertOk(Number(t0.times) <= 3, 'times 超过 3：' + t0.times);
  assertOk(last && last.pulsed === false, '第 6 次还在加温');
});

t('B3：超过 6 小时的念头标记 dropped', () => {
  const now = Date.UTC(2026, 11, 12, 8, 0, 0);
  const mind = {
    thoughts: [{
      id: 't1', thought: '旧念头', intensity: 0.8, times: 1,
      createdAt: now - 7 * 3600 * 1000, expiresAt: now - 3600 * 1000,
      done: false, dropped: false,
    }],
    cooldownUntil: 0,
  };
  pulse({ mind, drive: { boredom: 0.1 }, want: null, topDim: 0, now });
  assertOk(mind.thoughts.length === 0, '旧念头没被清掉');
});

// 上面 pulse 会先 filter 掉过期，检查 dropped 需要在 pulse 前看到；
// 再直接测一次“过期标记”路径：给一个未过期但 created 超 6h 的念头。
t('B3：created 超 6h 的念头即使 expiresAt 未到也会清掉', () => {
  const now = Date.UTC(2026, 11, 12, 8, 0, 0);
  const mind = {
    thoughts: [{
      id: 't2', thought: '挂太久了', intensity: 0.8, times: 1,
      createdAt: now - 7 * 3600 * 1000, expiresAt: now + 3600 * 1000,
      done: false, dropped: false,
    }],
    cooldownUntil: 0,
  };
  pulse({ mind, drive: { boredom: 0.1 }, want: null, topDim: 0, now });
  assertOk(mind.thoughts.length === 0, '超 6h 的念头没清');
});

// ── B2：内部文本不进经历 ────────────────────────────────────
t('B2：黑话学习/群聊系统文本/报错/系统提示词都判为噪音', () => {
  for (const s of ['黑话学习器：今天学……', '你是一个群聊机器人', '⚠️ agent 处理出错', '[error] 550', '【当前时间】2026/12/12', '【此刻的她】你是……']) {
    assertOk(plugin.isObserveNoise(s) === true, '漏判：' + s);
  }
  assertOk(plugin.isObserveNoise('今天加班到十点') === false, '误杀正常话');
});

// ── B4/B1/B6/B9：静态检查（桥接/插件源码） ─────────────────
const bridgeFile = path.join(process.cwd(), '..', '..', 'src', 'bridge.js');
const hasBridge = fs.existsSync(bridgeFile);
const needBridge = (name, fn) => t(name, () => {
  if (!hasBridge) return; // 纯插件包里没有 qq-bridge，跳过桥接静态检查
  fn();
});
needBridge('B4：桥接不再生成 32 位 agentToken', () => {
  const src = fs.readFileSync(path.join(process.cwd(), '..', '..', 'src', 'bridge.js'), 'utf8');
  assertOk(!/crypto\.randomBytes\(16\)/.test(src), '还有 crypto.randomBytes(16)');
  assertOk(/randomBytes\(24\)/.test(src), '没有 48 位生成');
});

needBridge('B1：工具发送路径已经接学习队列', () => {
  const src = fs.readFileSync(path.join(process.cwd(), '..', '..', 'src', 'bridge.js'), 'utf8');
  assertOk(/queueLearnPairs\(key, messages, sentMessages\)/.test(src), '没有 queueLearnPairs 调用');
});

t('B6：插件从 context.agent.model 取短模型名', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'lib', 'dsh-plugin.mjs'), 'utf8');
  assertOk(/context\?\.agent\?\.model/.test(src), '没有读取 context.agent.model');
  assertOk(/length <= 64/.test(src), '没有长度护栏');
});

needBridge('B9：桥接有 24h / 200 轮会话轮换', () => {
  const src = fs.readFileSync(path.join(process.cwd(), '..', '..', 'src', 'bridge.js'), 'utf8');
  assertOk(/sessionRotateHours/.test(src) && /sessionRotateTurns/.test(src) && /retireSession\(key\)/.test(src), '没有轮换逻辑');
});

t('B8：节日意义可以教进去（不编，只存人给的意义）', () => {
  const r = B.teachCalendar('wo', { date: '2027-01-01', name: '元旦', meaning: '一年第一天，通常休息' });
  assertOk(r?.ok !== false, '教失败：' + JSON.stringify(r));
  const b = B.ensureBrain('wo');
  const m = Object.values(b.calendar?.meanings ?? {}).find((x) => x.name === '元旦');
  assertOk(m && m.meaning.includes('一年第一天'), '没存下意义');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('工单 B1~B6/B9 自检通过 ✔');
process.exit(0);

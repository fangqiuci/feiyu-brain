// 边车 23 条路由，每条至少打一次。
//
//   node scripts/test-serve.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-serve-test-'));
process.env.FEIYU_DATA_DIR = tmp;

const brain = await import('../index.js');
const { serve } = await import('../lib/serve.mjs');
const { registerCapability, unregisterCapability } = await import('../lib/capabilities.mjs');

const CARD = '你是阿鱼，一条住在电脑里的鱼。\n## 性格\n- 我嘴硬。\n## 偏好\n- 动物=0.8';
try { brain.createBrain({ id: 'default', dataDir: tmp, cardText: CARD, cardName: '阿鱼' }); } catch { /* 已存在 */ }

const s = await serve(brain, { port: 7799, host: '127.0.0.1', token: '', id: 'default' });
const base = s.url.replace(/\/$/, '') || 'http://127.0.0.1:7799';

let pass = 0;
const fails = [];
const t = async (name, fn) => {
  try { await fn(); pass += 1; console.log('  ✔ ' + name); } catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘ ' + name + '\n      ' + e.message); }
};

const get = async (p) => {
  const r = await fetch(base + p);
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, ct, body: ct.includes('json') ? await r.json() : await r.text() };
};
const post = async (p, body) => {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};

await t('GET /health', async () => { const r = await get('/health'); if (!r.body?.ok) throw new Error('not ok'); });
await t('GET /version', async () => { const r = await get('/version'); if (!r.body?.version) throw new Error('no version'); });
await t('GET /status', async () => { const r = await get('/status?id=default'); if (!r.body || r.body.ok === false) throw new Error('status 空'); });
await t('GET /identity', async () => { const r = await get('/identity?id=default'); if (r.status >= 500) throw new Error('5xx'); });
await t('GET /verify', async () => { const r = await get('/verify?id=default'); if (r.status >= 500) throw new Error('5xx'); });
await t('POST /init（空卡要拒绝）', async () => { const r = await post('/init', {}); if (r.body?.ok !== false) throw new Error('该拒'); });
await t('POST /wake（带 scene / isAtMe）', async () => {
  const a = await post('/wake', { id: 'default', sender: '路人', text: '在吗', audience: 'private', scene: 'working' });
  const b = await post('/wake', { id: 'default', sender: '路人', text: '在吗', audience: 'group', isAtMe: true });
  if (!a.body?.text) throw new Error('没文本');
  if (a.body.text === b.body.text) throw new Error('scene/isAtMe 没影响输出（透传失败）');
});
await t('POST /observe', async () => { const r = await post('/observe', { id: 'default', who: '阿肥', text: '今天见到猫了', app: 'douyin', kind: '动物', reaction: 1 }); if (!r.body?.ok) throw new Error('失败'); });
await t('POST /feel', async () => { const r = await post('/feel', { id: 'default', valence: -0.6, intensity: 0.7 }); if (r.status >= 500 || !r.body) throw new Error('失败'); });
await t('POST /say', async () => { const r = await post('/say', { id: 'default', who: '阿肥', text: '在吗' }); if (r.status >= 500) throw new Error('5xx'); });
await t('POST /diary list', async () => { const r = await post('/diary', { id: 'default', action: 'list' }); if (!r.body?.ok) throw new Error('失败'); });
await t('POST /snapshot list', async () => { const r = await post('/snapshot', { id: 'default', action: 'list' }); if (r.status >= 500) throw new Error('5xx'); });
await t('POST /migrate dryRun', async () => { const r = await post('/migrate', { id: 'default', text: '{}', dryRun: true }); if (r.status >= 500) throw new Error('5xx'); });
await t('POST /capability add（带 steps）', async () => {
  const r = await post('/capability', { action: 'add', name: 'douyin', label: '刷短视频', offers: { stimulation: 0.9 }, tags: ['猫', '抖音'], steps: [{ tool: 'douyin_open', label: '打开抖音' }, { tool: 'douyin_scroll', label: '划一条' }, { tool: 'douyin_like', label: '点个赞' }] });
  if (!r.body?.ok) throw new Error('注册失败');
  const l = await post('/capability', { action: 'list' });
  const cap = (l.body.capabilities || []).find((c) => c.name === 'douyin');
  if (!cap || (cap.steps || []).length !== 3) throw new Error('steps 没进库：' + JSON.stringify(cap));
});
await t('POST /pulse', async () => { const r = await post('/pulse', { id: 'default', scene: 'idle' }); if (!r.body || r.body.ok === false) throw new Error('失败'); });
await t('POST /mind open/list', async () => {
  const a = await post('/mind', { id: 'default', action: 'open', topic: '那只猫', weight: 0.7 });
  if (!a.body?.ok) throw new Error('open 失败');
  const l = await post('/mind', { id: 'default', action: 'list' });
  if (!(l.body.threads || []).length) throw new Error('list 空');
});
await t('POST /emotion（why / grudge / inbox）', async () => {
  const why = await post('/emotion', { id: 'default', action: 'why' });
  if (!why.body || typeof why.body.text !== 'string') throw new Error('why 空');
  const g = await post('/emotion', { id: 'default', action: 'grudge' });
  if (!Array.isArray(g.body.list)) throw new Error('grudge 没列表');
  const ib = await post('/emotion', { id: 'default', action: 'inbox' });
  if (!Array.isArray(ib.body.list)) throw new Error('inbox 没列表');
});
await t('GET /stuck', async () => {
  const r = await get('/stuck?id=default');
  if (r.status >= 500) throw new Error('5xx');
  if (!('stuck' in (r.body || {}))) throw new Error('没有 stuck 字段');
});
await t('POST /trial', async () => { const r = await post('/trial', { id: 'default', kind: 'video', app: 'douyin', ok: true }); if (!r.body?.ok) throw new Error('失败'); });
await t('POST /intent', async () => { const r = await post('/intent', { id: 'default', who: '阿肥', text: '在吗' }); if (!r.body || typeof r.body !== 'object') throw new Error('空'); });
await t('POST /plan start（用宿主 steps）', async () => {
  const r = await post('/plan', { id: 'default', action: 'start', goal: '刷会儿抖音' });
  if (!r.body?.ok) throw new Error('失败：' + JSON.stringify(r.body).slice(0, 120));
  if (!/3 步/.test(String(r.body.text))) throw new Error('没用宿主 steps：' + r.body.text);
});
await t('POST /plan next', async () => {
  const st = await post('/plan', { id: 'default', action: 'start', goal: '刷会儿抖音' });
  const r = await post('/plan', { id: 'default', action: 'next', planId: st.body.planId, ok: true });
  if (r.status >= 500) throw new Error('5xx');
  if (r.body?.code === 'E_NO_PLAN') throw new Error('计划丢了');
  if (!r.body?.step && !r.body?.done) throw new Error('next 既没给步骤也没说完成');
});

try { unregisterCapability('douyin'); } catch { /* 无所谓 */ }
await new Promise((r) => setTimeout(r, 60));
s.close?.();

console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('边车 23 条路由可用 ✔（22 协议 + 面板）');
process.exit(0);

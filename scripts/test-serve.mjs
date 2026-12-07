// 边车 31 条路由，每条至少打一次。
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
await t('POST /init（空卡生成默认卡）', async () => {
  const r = await post('/init', { id: 'new_default' });
  if (r.body?.ok !== true || !r.body?.default) throw new Error('该生成默认卡');
  if (!(r.body.units > 0)) throw new Error('默认卡没单位');
});
await t('POST /wake（带 scene / isAtMe）', async () => {
  const a = await post('/wake', { id: 'default', sender: '路人', text: '在吗', audience: 'private', scene: 'working' });
  const b = await post('/wake', { id: 'default', sender: '路人', text: '在吗', audience: 'group', isAtMe: true });
  if (!a.body?.text) throw new Error('没文本');
  if (a.body.text === b.body.text) throw new Error('scene/isAtMe 没影响输出（透传失败）');
});
await t('POST /observe', async () => { const r = await post('/observe', { id: 'default', who: '阿肥', text: '今天见到猫了', app: 'douyin', kind: '动物', reaction: 1 }); if (!r.body?.ok) throw new Error('失败'); });
await t('POST /feel', async () => { const r = await post('/feel', { id: 'default', valence: -0.6, intensity: 0.7 }); if (r.status >= 500 || !r.body) throw new Error('失败'); });
await t('POST /calendar today/teach', async () => {
  const a = await post('/calendar', { id: 'default', action: 'today' });
  if (!a.body?.ok || !a.body?.date) throw new Error('today 失败');
  const b = await post('/calendar', { id: 'default', action: 'teach', name: '测试节', meaning: '测试意义' });
  if (!b.body?.ok) throw new Error('teach 失败');
  const c = await post('/calendar', { id: 'default', action: 'today' });
  if (!(c.body?.meanings || []).some((x) => x.name === '测试节' && x.meaning === '测试意义')) throw new Error('教了没记住');
});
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
await t('POST /coldstart（出题 / 交答案）', async () => {
  const q = await post('/coldstart', { id: 'default', action: 'questions' });
  if (!Array.isArray(q.body?.dilemmas) || !q.body.dilemmas.length) throw new Error('没出题');
  const bad = await post('/coldstart', { id: 'default', action: 'submit', answers: ['嗯'] });
  if (bad.body?.ok !== false) throw new Error('字符串数组没被拒');
  const good = await post('/coldstart', { id: 'default', action: 'submit', answers: q.body.dilemmas.map((d) => ({ scene: d.scene, answer: '不知道。' })) });
  if (!good.body?.ok) throw new Error('合法答案没吸收');
});

await t('POST /think /learn /migrate（思维层）', async () => {
  const th = await post('/think', { id: 'default', text: '今天累死了' });
  if (!th.body?.ok) throw new Error('think 失败');
  const l = await post('/learn', { id: 'default', draft: '听着就累。总之早点睡，希望能帮到你。', final: '听着就累。谁惹的？', scene: '老爹说累', model: 'V4.1' });
  if (!l.body?.ok || l.body.saved !== true) throw new Error('learn 没记下经验：' + JSON.stringify(l.body).slice(0, 100));
  const c = await post('/learn', { id: 'default', term: '光合作用', definition: '植物用光把二氧化碳和水变成养分', why: '解释植物为什么需要光' });
  if (!c.body?.ok || c.body?.concept?.term !== '光合作用') throw new Error('概念没记住：' + JSON.stringify(c.body).slice(0, 100));
  const w = await post('/wake', { id: 'default', who: '老爹', text: '老爹说累', model: 'V4.1' });
  if (!String(w.body?.text ?? '').includes('【她的思维】')) throw new Error('唤醒里没有思维段');
  const plan = await post('/think/migrate', { id: 'default', action: 'plan' });
  if (!Array.isArray(plan.body?.cases)) throw new Error('迁移 plan 失败');
  const sub = await post('/think/migrate', { id: 'default', action: 'submit', model: 'V5.0', answers: plan.body.cases.map((c) => ({ id: c.id, answer: c.herMove })) });
  if (!sub.body?.ok) throw new Error('迁移 submit 失败');
});
await t('POST /starmap（status / open）', async () => {
  const st = await post('/starmap', { id: 'default', action: 'status' });
  if (!st.body || st.body.ok !== true) throw new Error('status 失败');
  const op = await post('/starmap', { id: 'default', action: 'open', preview: true });
  if (!op.body || op.body.ok !== true || !op.body.path) throw new Error('open 失败：' + JSON.stringify(op.body).slice(0, 80));
});
await t('GET / 是面板 HTML（不是一串 JSON）', async () => {
  const r = await get('/');
  if (r.status !== 200) throw new Error('状态 ' + r.status);
  if (!/text\/html/.test(String(r.ct ?? ''))) throw new Error('content-type: ' + r.ct);
  if (!String(r.body ?? '').startsWith('<!doctype html')) throw new Error('不是 HTML：' + String(r.body).slice(0, 30));
});
await t('GET /starmap 是同一套 UI（面板/星图可切换）', async () => {
  const r = await get('/starmap');
  if (r.status !== 200) throw new Error('状态 ' + r.status);
  const s = String(r.body ?? '');
  if (!/text\/html/.test(String(r.ct ?? ''))) throw new Error('content-type: ' + r.ct);
  if (!s.includes('id="home"') || !s.includes('id="map"')) throw new Error('不是同一套 UI');
});
await t('边车带 token 时：无 token 401', async () => {
  const s2 = await serve(brain, { port: 0, host: '127.0.0.1', token: 'secret', id: 'default' });
  const no = await fetch(s2.url + '/status');
  const bad2 = await fetch(s2.url + '/status', { headers: { 'x-feiyu-token': 'wrong' } });
  const good = await fetch(s2.url + '/status', { headers: { 'x-feiyu-token': 'secret' } });
  await s2.close();
  if (no.status !== 401) throw new Error('无 token 放行：' + no.status);
  if (bad2.status !== 401) throw new Error('错 token 放行：' + bad2.status);
  if (good.status !== 200) throw new Error('对 token 也不放行：' + good.status);
});
await t('超大请求体返回 413，且服务还活着', async () => {
  const r = await fetch(base + '/observe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(2 * 1024 * 1024) }) });
  if (r.status !== 413) throw new Error('状态 ' + r.status);
  const h = await fetch(base + '/health');
  if (!h.ok) throw new Error('413 之后服务死了');
});
await t('GET /adapters（模型清单）', async () => {
  const r = await get('/adapters');
  if (!Array.isArray(r.body?.providers) || r.body.providers.length < 6) throw new Error('适配器清单不对');
});
await t('POST /trial', async () => { const r = await post('/trial', { id: 'default', kind: 'video', app: 'douyin', ok: true }); if (!r.body?.ok) throw new Error('失败'); });
await t('POST /intent', async () => { const r = await post('/intent', { id: 'default', who: '阿肥', text: '在吗' }); if (!r.body || typeof r.body !== 'object') throw new Error('空'); });
await t('POST /plan start（用宿主 steps）', async () => {
  const r = await post('/plan', { id: 'default', action: 'start', goal: '刷会儿抖音' });
  if (!r.body?.ok) throw new Error('失败：' + JSON.stringify(r.body).slice(0, 120));
  if (!/3 步/.test(String(r.body.text))) throw new Error('没用宿主 steps：' + r.body.text);
});
await t('边车直接给 steps（不依赖能力表）', async () => {
  const r = await post('/plan', { id: 'default', action: 'start', goal: '干点活', steps: ['open', 'scroll'] });
  if (!r.body?.ok) throw new Error('失败：' + JSON.stringify(r.body).slice(0, 90));
  if (!/2 步/.test(String(r.body.text))) throw new Error('没按 steps 拆：' + r.body.text);
  const j = await post('/plan', { id: 'default', action: 'start', goal: '再来一次', steps: '["open"]' });
  if (!j.body?.ok) throw new Error('JSON 字符串 steps 不认');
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
console.log('边车 31 条路由可用 ✔（30 协议 + 面板）');
process.exit(0);

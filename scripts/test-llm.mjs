// 模型适配层测试：本地起一个假端点，模拟 OpenAI / Claude / Gemini / 通用 JSON。
//   node scripts/test-llm.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as brain from '../index.js';
import { chat, providers } from '../lib/chat.mjs';
import { serve } from '../lib/serve.mjs';

let pass = 0;
const fails = [];
const t = async (name, fn) => {
  try { await fn(); pass += 1; console.log('  ✔ ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘ ' + name + '\n      ' + e.message); }
};

/* ── 假模型服务 ── */
const lastBody = {};
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    let body = {};
    try { body = JSON.parse(raw); } catch { /* ignore */ }
    lastBody[req.url.split('?')[0]] = body;
    const send = (obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.url.startsWith('/openai/v1/chat/completions')) return send({ choices: [{ message: { content: '听着累。总之早点睡，希望能帮到你。' } }] });
    if (req.url.startsWith('/qwen/v1/chat/completions')) return send({ choices: [{ message: { content: '千问回了一句。' } }] });
    if (req.url.startsWith('/anshun/v1/chat/completions')) return send({ choices: [{ message: { content: '安顺的模型回了一句。' } }] });
    if (req.url.startsWith('/claude/v1/messages')) return send({ content: [{ type: 'text', text: '克劳德回了一句。' }] });
    if (req.url.startsWith('/gemini/v1beta/models/')) return send({ candidates: [{ content: { parts: [{ text: '双子回了一句。' }] } }] });
    if (req.url.startsWith('/generic')) return send({ data: { reply: '自定义端点回了一句。' } });
    res.writeHead(404); res.end('{}');
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-'));
brain.configure({ dataDir: tmp });
brain.createBrain({ id: 'x', dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬', cardName: '阿鱼' });
// 先长一条经验，验证它会进 system
brain.learnTurn('x', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '今天累死了', model: 'V4.1' });

console.log('\n── 适配器 ──');

await t('openai（ChatGPT 兼容）', async () => {
  const r = await chat('x', { who: '老爹', text: '今天累死了', provider: 'openai', model: 'gpt-4o', baseUrl: base + '/openai/v1', apiKey: 'k' });
  if (!r.text.includes('听着累')) throw new Error(r.text);
});

await t('qwen', async () => {
  const r = await chat('x', { who: '老爹', text: '在吗', provider: 'qwen', model: 'qwen-plus', baseUrl: base + '/qwen/v1' });
  if (!r.text.includes('千问')) throw new Error(r.text);
});

await t('anshun（OpenAI 兼容预设）', async () => {
  const r = await chat('x', { who: '老爹', text: '在吗', provider: 'anshun', model: 'anshun-chat', baseUrl: base + '/anshun/v1' });
  if (!r.text.includes('安顺')) throw new Error(r.text);
});

await t('claude', async () => {
  const r = await chat('x', { who: '老爹', text: '在吗', provider: 'claude', model: 'claude-sonnet-4-5', baseUrl: base + '/claude' });
  if (!r.text.includes('克劳德')) throw new Error(r.text);
});

await t('gemini', async () => {
  const r = await chat('x', { who: '老爹', text: '在吗', provider: 'gemini', model: 'gemini-2.0-flash', baseUrl: base + '/gemini' });
  if (!r.text.includes('双子')) throw new Error(r.text);
});

await t('generic（模板 + 响应路径）', async () => {
  const r = await chat('x', {
    who: '老爹', text: '在吗', provider: 'generic', model: 'custom',
    url: base + '/generic',
    template: { model: '{{model}}', prompt: '{{system}}\n用户：{{user}}' },
    responsePath: 'data.reply',
  });
  if (!r.text.includes('自定义')) throw new Error(r.text);
});

await t('system 里带上了她的思维', async () => {
  const b = lastBody['/openai/v1/chat/completions'];
  const sys = b?.messages?.[0]?.content ?? '';
  if (!sys.includes('【她的思维】')) throw new Error('system 里没有思维段：' + sys.slice(0, 80));
  if (!sys.includes('思考的一部分')) throw new Error('思维没有作为思考注入');
  if (!sys.includes('同级')) throw new Error('没标明同级');
});

await t('final 不同会触发学习', async () => {
  const before = brain.thinkingOf('x').metrics.recorded;
  const r = await chat('x', {
    who: '老爹', text: '今天累死了', provider: 'openai', model: 'gpt-4o', baseUrl: base + '/openai/v1',
    final: '谁惹的？',
  });
  if (r.learned !== 'recorded') throw new Error('状态 ' + r.learned);
  if (brain.thinkingOf('x').metrics.recorded <= before) throw new Error('指标没涨');
});

await t('宿主只给原文不建议学时，不假装学习', async () => {
  const r = await chat('x', { who: '老爹', text: '在吗', provider: 'openai', model: 'gpt-4o', baseUrl: base + '/openai/v1' });
  if (r.learned !== 'skipped_no_final') throw new Error('应明确说没终稿：' + r.learned);
});

await t('anshun 默认指向本地 8200/v1', async () => {
  const a = providers().providers.find((x) => x.name === 'anshun');
  if (!a || !String(a.base).includes('8200/v1')) throw new Error('默认地址 ' + (a && a.base));
});

await t('providers() 列出六个适配器', async () => {
  const p = providers().providers.map((x) => x.name);
  for (const n of ['openai', 'claude', 'gemini', 'qwen', 'anshun', 'generic']) if (!p.includes(n)) throw new Error('缺 ' + n);
});

await t('坏 provider 返回错误但不拖垮边车', async () => {
  const srv = await serve(brain, { id: 'x', port: 0 });
  const r = await fetch(srv.url + '/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'x', text: '在吗', provider: 'nope' }),
  });
  const j = await r.json();
  if (j.ok !== false || !/不认识的 provider/.test(String(j.text ?? j.error ?? ''))) throw new Error(JSON.stringify(j).slice(0, 120));
  const still = await (await fetch(srv.url + '/adapters')).json();
  if (!Array.isArray(still.providers)) throw new Error('边车被拖垮');
  await srv.close();
});

await t('边车 /adapters + /chat（任何语言都能接）', async () => {
  const srv = await serve(brain, { id: 'x', port: 0 });
  const adapters = await (await fetch(srv.url + '/adapters')).json();
  if (!Array.isArray(adapters.providers) || adapters.providers.length < 6) throw new Error('适配器列表不对');
  const r = await fetch(srv.url + '/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'x', who: '老爹', text: '今天累死了', provider: 'openai', model: 'gpt-4o', baseUrl: base + '/openai/v1' }),
  });
  const j = await r.json();
  if (!j.ok || !String(j.text).includes('听着累')) throw new Error('/chat 失败：' + JSON.stringify(j).slice(0, 100));
  await srv.close();
});

await new Promise((r) => server.close(r));
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }

console.log('');
if (fails.length) {
  console.log(`✘ ${fails.length} 项失败`);
  process.exit(1);
}
console.log(`✔ 模型适配层全过（${pass}/${pass}）`);

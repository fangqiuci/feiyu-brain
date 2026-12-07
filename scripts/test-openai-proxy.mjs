import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as B from '../index.js';
import { startOpenAIProxy } from '../lib/openai-proxy.mjs';

let pass = 0;
const fails = [];
async function t(name, fn) {
  try { await fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '->', e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }

function post(port, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const r = http.request({
      host: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers },
    }, (res) => {
      let out = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { out += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: out, headers: res.headers }));
    });
    r.on('error', reject);
    r.write(data);
    r.end();
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oai-'));
B.configure({ dataDir: tmp, roleDir: path.join(tmp, 'roles') });
B.createBrain({ id: 'p1', dataDir: tmp, roleDir: path.join(tmp, 'roles'), cardText: '你是阿鱼。\n- 我嘴硬。\n- 我念旧。', cardName: '阿鱼', address: '老爹' });

let seenSystem = '';
let seenReasoning = '';
let streamMode = false;
const upstream = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    seenSystem = body.messages?.find((m) => m.role === 'system')?.content || '';
    const assistant = [...(body.messages || [])].reverse().find((m) => m.role === 'assistant');
    if (assistant) seenReasoning = String(assistant.reasoning_content || '');
    if (streamMode) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"reasoning_content":"内部","content":"你"}}]}\n\n');
      res.write('data: {"choices":[{"delta":{"content":"好"}}]}\n\n');
      res.end('data: [DONE]\n\n');
    } else {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '你好呀', reasoning_content: '我想了一下' } }] }));
    }
  });
});
await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
const upPort = upstream.address().port;
const proxy = await startOpenAIProxy(B, {
  id: 'p1', port: 0, upstream: `http://127.0.0.1:${upPort}`, upstreamKey: 'sk-up', token: 'local-token', defaultModel: 'm1', who: '老爹',
});

console.log('OpenAI 兼容层：');

await t('鉴权 + 非流式 + 注入 + 回写脑', async () => {
  const bad = await post(proxy.port, { messages: [{ role: 'user', content: '在吗' }] });
  eq(bad.status, 401);
  const r = await post(proxy.port, { model: 'feiyu-brain', messages: [{ role: 'user', content: '今天有点累' }] }, { authorization: 'Bearer local-token' });
  eq(r.status, 200);
  const j = JSON.parse(r.body);
  eq(j.choices[0].message.content, '你好呀');
  ok(seenSystem.includes('阿鱼') || seenSystem.includes('嘴硬'), 'system 没注入鱼脑');
  const b = B.ensureBrain('p1');
  ok(b.memory.episodes.some((e) => e.what.includes('今天有点累')), '用户话没记进脑');
  ok(b.memory.episodes.some((e) => e.what.includes('你好呀')), '回复没记进脑');

  // 第二次：宿主持久化时只留正文，reasoning_content 被丢掉；代理要按正文回放。
  const r2 = await post(proxy.port, {
    messages: [
      { role: 'user', content: '今天有点累' },
      { role: 'assistant', content: '你好呀' },
      { role: 'user', content: '继续' },
    ],
  }, { authorization: 'Bearer local-token' });
  eq(r2.status, 200);
  eq(seenReasoning, '我想了一下', 'reasoning_content 没回放');
  fs.rmSync(tmp, { recursive: true, force: true });
});

await t('SSE stream 原样转发并累计回复', async () => {
  streamMode = true;
  const r = await post(proxy.port, { stream: true, messages: [{ role: 'user', content: '讲个短句' }] }, { authorization: 'Bearer local-token' });
  eq(r.status, 200);
  ok(r.body.includes('data:'), '不是 SSE');
  ok(r.body.includes('"content":"你"'), '缺第一个 delta');
  ok(r.body.includes('"content":"好"'), '缺第二个 delta');
  fs.rmSync(tmp, { recursive: true, force: true });
});

await proxy.close();
upstream.close();
console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) process.exit(1);

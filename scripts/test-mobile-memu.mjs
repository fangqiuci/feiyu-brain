// 手机同源 + token + memU HTTP 迁移
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as B from '../index.js';
import { serve } from '../lib/serve.mjs';

let pass = 0;
const fails = [];
async function t(name, fn) {
  try { await fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '->', e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (String(a) !== String(b)) throw new Error(`${msg}：${a} != ${b}`); }

function req(port, { method = 'GET', path: p = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    r.on('error', reject);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-'));
B.configure({ dataDir: tmp, roleDir: path.join(tmp, 'roles') });
B.createBrain({ id: 'mob', dataDir: tmp, roleDir: path.join(tmp, 'roles'), cardText: '你是阿鱼。\n- 我嘴硬。\n- 我念旧。', cardName: '阿鱼', address: '老爹' });
const token = 'phone-token';
const s = await serve(B, { port: 0, host: '127.0.0.1', token, id: 'mob' });
const lanHost = `192.168.1.20:${s.port}`;
const lanOrigin = `http://${lanHost}`;

console.log('手机端口 + memU 迁移：');

await t('手机同源面板可打开，带 viewport 和窄屏 CSS', async () => {
  const r = await req(s.port, { path: `/?token=${token}`, headers: { host: lanHost, origin: lanOrigin } });
  eq(r.status, 200);
  ok(r.body.includes('name="viewport"'), '缺 viewport');
  ok(r.body.includes('@media (max-width:480px)'), '缺窄屏 CSS');
});

await t('跨站 Origin 仍拒绝', async () => {
  const r = await req(s.port, { path: '/', headers: { host: lanHost, origin: 'http://evil.example' } });
  eq(r.status, 403);
});

await t('API 缺 token 拒绝，带 token 通过', async () => {
  const bad = await req(s.port, { method: 'POST', path: '/wake', headers: { host: lanHost, origin: lanOrigin, 'content-type': 'application/json' }, body: { id: 'mob', text: '在吗' } });
  eq(bad.status, 401);
  const good = await req(s.port, { method: 'POST', path: '/wake', headers: { host: lanHost, origin: lanOrigin, 'content-type': 'application/json', 'x-feiyu-token': token }, body: { id: 'mob', text: '在吗' } });
  eq(good.status, 200);
});

await t('HTTP /migrate 接 memU JSON，默认 dry-run', async () => {
  const r = await req(s.port, {
    method: 'POST', path: '/migrate',
    headers: { host: lanHost, origin: lanOrigin, 'content-type': 'application/json', 'x-feiyu-token': token },
    body: { id: 'mob', memu: [{ id: 'm-1', text: '老爹周五一起吃饭', who: '老爹', created_at: '2026-11-01T12:00:00Z', weight: 0.82 }] },
  });
  eq(r.status, 200);
  const out = JSON.parse(r.body);
  eq(out.episodes, 1);
  eq(B.ensureBrain('mob').memory.episodes.length, 0);
});

await t('HTTP /migrate apply 写入并保留 weight', async () => {
  const r = await req(s.port, {
    method: 'POST', path: '/migrate',
    headers: { host: lanHost, origin: lanOrigin, 'content-type': 'application/json', 'x-feiyu-token': token },
    body: { id: 'mob', dryRun: false, memu: [{ id: 'm-2', text: '阿肥在群里讲了游戏', who: '阿肥', created_at: '2026-11-02T08:00:00Z', weight: 0.9 }] },
  });
  eq(r.status, 200);
  const out = JSON.parse(r.body);
  eq(out.imported, 1);
  const ep = B.ensureBrain('mob').memory.episodes.find((e) => e.sourceKey === 'memu-json:m-2');
  ok(ep, '没落库');
  eq(ep.weight, 0.9);
  eq(ep.who, '阿肥');
});

await s.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }

// OpenAI 兼容层：给 Coopanion / pet / 其他桌宠用。
//
// 宿主把 base_url 指到这里，鱼脑负责：
//   1. 把最新一条 user 文本 observe 进脑
//   2. 把 wakeParts（身份 + 思维）注入 system
//   3. 转发给真正的上游
//   4. 把 assistant 回复也记回脑
//
// 支持普通 JSON 和 SSE stream。不依赖 DSH。
import http from 'node:http';
import crypto from 'node:crypto';

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((p) => {
      if (typeof p === 'string') return p;
      if (p?.type === 'text') return String(p.text ?? '');
      return '';
    }).filter(Boolean).join('\n');
  }
  return '';
}

function upstreamChatUrl(base) {
  const b = String(base || 'https://api.deepseek.com').replace(/\/+$/, '');
  if (/\/chat\/completions$/.test(b)) return b;
  if (/\/v1$/.test(b)) return `${b}/chat/completions`;
  return `${b}/v1/chat/completions`;
}

function readJson(req, limit = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) return reject(Object.assign(new Error('body too large'), { code: 'E_TOO_LARGE' }));
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

export function createOpenAIProxy(brain, {
  id = 'default',
  upstream = 'https://api.deepseek.com',
  upstreamKey = '',
  token = '',
  defaultModel = '',
  who = '桌宠用户',
} = {}) {
  const url = upstreamChatUrl(upstream);
  const seen = new Map(); // who:text -> last time；避免宿主重发同一句就重复记
  // DeepSeek thinking 模式要求 assistant 的 reasoning_content 原样回传。
  // 桌宠只保存正文、不保存 reasoning；这里按“assistant 正文 -> reasoning”回放。
  const reasoningByContent = new Map();

  function shouldObserve(key, text) {
    const now = Date.now();
    const prev = seen.get(key) || 0;
    if (prev && now - prev < 90_000) return false;
    seen.set(key, now);
    if (seen.size > 200) seen.delete(seen.keys().next().value);
    return true;
  }

  function observeUser(text) {
    const t = String(text ?? '').trim();
    if (!t) return;
    if (!shouldObserve(`u:${who}:${t}`, t)) return;
    try { brain.observe(id, { who, text: t, via: 'openai-proxy' }); } catch { /* 记账失败不挡对话 */ }
  }

  function observeAssistant(text) {
    const t = String(text ?? '').trim();
    if (!t) return;
    if (!shouldObserve(`a:${t}`, t)) return;
    try { brain.observe(id, { who: '我', text: t, via: 'openai-proxy' }); } catch { /* 同上 */ }
  }

  function rememberReasoning(content, reasoning) {
    const c = String(content ?? '').trim();
    const r = String(reasoning ?? '').trim();
    if (!c || !r) return;
    reasoningByContent.set(c, r);
    if (reasoningByContent.size > 100) reasoningByContent.delete(reasoningByContent.keys().next().value);
  }

  function replayReasoning(messages) {
    return messages.map((m) => {
      if (!m || m.role !== 'assistant' || m.reasoning_content) return m;
      const content = textOf(m.content).trim();
      if (!content) return m;
      const reasoning = reasoningByContent.get(content);
      return reasoning ? { ...m, reasoning_content: reasoning } : m;
    });
  }

  return http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? '/', 'http://localhost');

      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': req.headers.origin || '*',
          'access-control-allow-headers': 'authorization,content-type,x-feiyu-token,x-feiyu-who',
          'access-control-allow-methods': 'GET,POST,OPTIONS',
        });
        return res.end();
      }

      if (token) {
        const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        const head = String(req.headers['x-feiyu-token'] || '').trim();
        if (auth !== token && head !== token) return sendJson(res, 401, { error: { message: 'invalid token', type: 'auth_error' } });
      }

      if (req.method === 'GET' && reqUrl.pathname === '/v1/models') {
        return sendJson(res, 200, {
          object: 'list',
          data: [{ id: defaultModel || 'feiyu-brain', object: 'model', created: Math.floor(Date.now() / 1000), owned_by: 'feiyu-brain' }],
        });
      }
      if (req.method === 'GET' && (reqUrl.pathname === '/health' || reqUrl.pathname === '/')) {
        return sendJson(res, 200, { ok: true, name: 'feiyu-openai-proxy', id, upstream: url });
      }
      if (req.method !== 'POST' || reqUrl.pathname !== '/v1/chat/completions') {
        return sendJson(res, 404, { error: { message: 'not found', type: 'not_found' } });
      }

      const body = await readJson(req);
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const lastUser = [...messages].reverse().find((m) => m && m.role === 'user');
      const userText = textOf(lastUser?.content);
      const callWho = String(body.user || req.headers['x-feiyu-who'] || who || '桌宠用户').slice(0, 40);
      if (userText) observeUser(userText);

      let systemText = '';
      try {
        const parts = brain.wakeParts(id, { who: callWho, text: userText });
        systemText = [parts.identity, parts.thinking].filter(Boolean).join('\n\n');
      } catch { /* 脑不可用时退化为不注入，不能把宿主卡死 */ }

      const existingSystem = messages.filter((m) => m && m.role === 'system').map((m) => textOf(m.content)).filter(Boolean).join('\n\n');
      const mergedSystem = [systemText, existingSystem].filter(Boolean).join('\n\n');
      const cleaned = messages.filter((m) => m && m.role !== 'system');
      const forwardedMessages = mergedSystem
        ? [{ role: 'system', content: mergedSystem }, ...replayReasoning(cleaned)]
        : replayReasoning(cleaned);
      const outBody = {
        ...body,
        messages: forwardedMessages,
        model: (!body.model || body.model === 'feiyu-brain') && defaultModel ? defaultModel : body.model,
      };
      delete outBody.user;

      const headers = {
        'content-type': 'application/json',
        ...(req.headers.accept ? { accept: String(req.headers.accept) } : {}),
        ...(upstreamKey ? { authorization: `Bearer ${upstreamKey}` } : {}),
      };
      const upstreamRes = await fetch(url, { method: 'POST', headers, body: JSON.stringify(outBody) });

      if (!upstreamRes.ok) {
        const txt = await upstreamRes.text().catch(() => '');
        return sendJson(res, upstreamRes.status, {
          error: { message: txt.slice(0, 800) || `upstream ${upstreamRes.status}`, type: 'upstream_error' },
        });
      }

      const ctype = upstreamRes.headers.get('content-type') || '';
      if (body.stream === true || /text\/event-stream/i.test(ctype)) {
        res.writeHead(upstreamRes.status, {
          'content-type': ctype || 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-store',
          connection: 'keep-alive',
          'access-control-allow-origin': req.headers.origin || '*',
        });
        const reader = upstreamRes.body?.getReader();
        if (!reader) { res.end(); return; }
        const dec = new TextDecoder();
        let buf = '';
        let answer = '';
        let reasoning = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = dec.decode(value, { stream: true });
          res.write(chunk);
          buf += chunk;
          let idx;
          while ((idx = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            try {
              const j = JSON.parse(data);
              const delta = j.choices?.[0]?.delta?.content;
              if (typeof delta === 'string') answer += delta;
              const rc = j.choices?.[0]?.delta?.reasoning_content;
              if (typeof rc === 'string') reasoning += rc;
            } catch { /* 非 JSON 行忽略 */ }
          }
        }
        rememberReasoning(answer, reasoning);
        observeAssistant(answer);
        res.end();
        return;
      }

      const json = await upstreamRes.json();
      const msg = json.choices?.[0]?.message;
      const answer = msg?.content;
      rememberReasoning(textOf(answer), msg?.reasoning_content);
      observeAssistant(typeof answer === 'string' ? answer : textOf(answer));
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'access-control-allow-origin': req.headers.origin || '*',
      });
      res.end(JSON.stringify(json));
    } catch (e) {
      const code = e?.code === 'E_TOO_LARGE' ? 413 : 500;
      sendJson(res, code, { error: { message: String(e?.message ?? e).slice(0, 800), type: 'proxy_error' } });
    }
  });
}

export async function startOpenAIProxy(brain, opts = {}) {
  const port = Number(opts.port ?? 7790);
  const host = String(opts.host ?? '127.0.0.1');
  const server = createOpenAIProxy(brain, opts);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const addr = server.address();
  return {
    server,
    port: addr.port,
    url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${addr.port}`,
    close: () => new Promise((r) => server.close(r)),
  };
}

// 模型适配层：把"她"接到不同模型上。零依赖，只用 fetch。
//
//   openai   ChatGPT / 任意 OpenAI 兼容端点（vLLM、Ollama、LocalAI、安顺…）
//   claude   Anthropic Messages
//   gemini   Google generateContent
//   qwen     通义千问（DashScope 兼容模式）
//   anshun   安顺自研（默认按 OpenAI 兼容，baseUrl 可配）
//   generic  完全自定义：URL + 请求模板 + 响应路径
//
// 约定：适配器只负责"发出去、把文字拿回来"，不碰脑。脑的注入和回写由 lib/chat.mjs 做。

const DEFAULT_BASE = {
  openai: 'https://api.openai.com/v1',
  claude: 'https://api.anthropic.com',
  gemini: 'https://generativelanguage.googleapis.com',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  // 安顺桌面版里 lib/replier/config.js 的默认：http://127.0.0.1:8200/v1（本地 medium-engine）
  anshun: process.env.FEIYU_ANSHUN_BASE_URL || 'http://127.0.0.1:8200/v1',
  generic: '',
};

export const PROVIDERS = {
  openai: { base: DEFAULT_BASE.openai, keyEnv: ['OPENAI_API_KEY'], note: 'ChatGPT 及一切 OpenAI 兼容端点' },
  claude: { base: DEFAULT_BASE.claude, keyEnv: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'], note: 'Claude Messages' },
  gemini: { base: DEFAULT_BASE.gemini, keyEnv: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], note: 'Gemini generateContent' },
  qwen: { base: DEFAULT_BASE.qwen, keyEnv: ['DASHSCOPE_API_KEY', 'QWEN_API_KEY'], note: '通义千问（兼容模式）' },
  anshun: { base: DEFAULT_BASE.anshun, keyEnv: ['FEIYU_ANSHUN_API_KEY', 'DASHSCOPE_API_KEY'], note: '安顺自研：OpenAI 兼容预设，baseUrl 必填（他们给什么填什么）' },
  generic: { base: '', keyEnv: [], note: '自定义 JSON 模板 + 响应路径' },
};

function pickKey(provider, apiKey) {
  if (apiKey) return apiKey;
  for (const k of PROVIDERS[provider]?.keyEnv ?? []) if (process.env[k]) return process.env[k];
  return '';
}

async function postJson(url, body, headers = {}, { timeoutMs = 60000, fetchImpl = fetch } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* 非 JSON */ }
    if (!r.ok) {
      const msg = json?.error?.message ?? json?.message ?? text.slice(0, 200);
      throw new Error(`${r.status} ${msg}`);
    }
    return json ?? { raw: text };
  } finally { clearTimeout(timer); }
}

function toMessages(messages) {
  return (messages ?? []).map((m) => ({ role: m.role === 'brain' ? 'assistant' : (m.role || 'user'), content: String(m.content ?? m.text ?? '') }));
}

/* ── OpenAI 兼容（ChatGPT / Qwen / 安顺 / 本地）──────── */
async function callOpenAI({ baseUrl, model, system, messages, apiKey, headers = {}, fetchImpl, timeoutMs }) {
  const base = (baseUrl || DEFAULT_BASE.openai).replace(/\/$/, '');
  const key = apiKey;
  const json = await postJson(`${base}/chat/completions`, {
    model,
    messages: [{ role: 'system', content: system }, ...toMessages(messages)],
    temperature: 0.8,
  }, { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers }, { fetchImpl, timeoutMs });
  const text = json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.text ?? json?.output?.text;
  if (!text) throw new Error('OpenAI 兼容端点没返回文字');
  return String(text);
}

/* ── Claude ──────────────────────────────────────────── */
async function callClaude({ baseUrl, model, system, messages, apiKey, headers = {}, fetchImpl, timeoutMs }) {
  const base = (baseUrl || DEFAULT_BASE.claude).replace(/\/$/, '');
  const json = await postJson(`${base}/v1/messages`, {
    model,
    max_tokens: 1024,
    system,
    messages: toMessages(messages),
  }, {
    'anthropic-version': '2023-06-01',
    ...(apiKey ? { 'x-api-key': apiKey } : {}),
    ...headers,
  }, { fetchImpl, timeoutMs });
  const text = Array.isArray(json?.content)
    ? json.content.filter((c) => c?.type === 'text').map((c) => c.text).join('')
    : json?.completion;
  if (!text) throw new Error('Claude 没返回文字');
  return String(text);
}

/* ── Gemini ──────────────────────────────────────────── */
async function callGemini({ baseUrl, model, system, messages, apiKey, headers = {}, fetchImpl, timeoutMs }) {
  const base = (baseUrl || DEFAULT_BASE.gemini).replace(/\/$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}`;
  const contents = toMessages(messages).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const json = await postJson(url, {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: 0.8, maxOutputTokens: 1024 },
  }, headers, { fetchImpl, timeoutMs });
  const text = (json?.candidates?.[0]?.content?.parts ?? []).map((p) => p?.text ?? '').join('');
  if (!text) throw new Error('Gemini 没返回文字');
  return String(text);
}

/* ── 自定义模板 ──────────────────────────────────────── */
function deepGet(obj, pathStr) {
  return String(pathStr ?? '').split('.').filter(Boolean).reduce((o, k) => (o == null ? o : o[k]), obj);
}
function fill(tpl, vars) {
  if (typeof tpl === 'string') return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k])));
  if (Array.isArray(tpl)) return tpl.map((x) => fill(x, vars));
  if (tpl && typeof tpl === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(tpl)) out[k] = fill(v, vars);
    return out;
  }
  return tpl;
}
async function callGeneric({ url, model, system, messages, apiKey, headers = {}, template, responsePath = 'choices.0.message.content', fetchImpl, timeoutMs }) {
  if (!url) throw new Error('generic 适配器需要 url');
  const body = fill(template ?? {
    model: '{{model}}',
    messages: [{ role: 'system', content: '{{system}}' }, { role: 'user', content: '{{user}}' }],
  }, {
    model,
    system,
    user: String(messages?.[messages.length - 1]?.content ?? ''),
    messages: toMessages(messages),
  });
  const json = await postJson(url, body, { ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}), ...headers }, { fetchImpl, timeoutMs });
  const text = deepGet(json, responsePath) ?? json?.raw;
  if (!text) throw new Error('自定义端点没返回文字（responsePath=' + responsePath + '）');
  return String(text);
}

/* ── 统一入口 ────────────────────────────────────────── */
export async function callProvider(provider = 'openai', opts = {}) {
  const name = String(provider || 'openai').toLowerCase();
  const baseUrl = opts.baseUrl || DEFAULT_BASE[name] || '';
  const apiKey = pickKey(name, opts.apiKey);
  const common = { baseUrl, model: opts.model, system: opts.system ?? '', messages: opts.messages ?? [], apiKey, headers: opts.headers ?? {}, fetchImpl: opts.fetchImpl, timeoutMs: opts.timeoutMs };

  if (name === 'openai') return callOpenAI(common);
  if (name === 'qwen') return callOpenAI(common);          // DashScope 兼容模式就是 OpenAI 形状
  if (name === 'anshun') {
    if (!baseUrl) throw new Error('安顺适配器需要 baseUrl（填 FEIYU_ANSHUN_BASE_URL，或请求里带 baseUrl）');
    return callOpenAI(common);
  }
  if (name === 'claude') return callClaude(common);
  if (name === 'gemini') return callGemini(common);
  if (name === 'generic') return callGeneric({ ...common, url: opts.url ?? baseUrl, template: opts.template, responsePath: opts.responsePath });
  throw new Error('不认识的 provider：' + provider + '（可用：' + Object.keys(PROVIDERS).join(' / ') + '）');
}

/** 给宿主/CLI 看的适配器清单（不含密钥） */
export function listProviders() {
  return Object.entries(PROVIDERS).map(([name, p]) => ({
    name,
    base: p.base,
    keyEnv: p.keyEnv,
    note: p.note,
    defaultModel: { openai: 'gpt-4o', claude: 'claude-sonnet-4-5', gemini: 'gemini-2.0-flash', qwen: 'qwen-plus', anshun: 'mai_replier_9b_v3', generic: 'custom' }[name] ?? '',
  }));
}

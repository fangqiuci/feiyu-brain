import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
/**
 * feiyu-brain —— DSH 插件入口
 * ============================================================================
 * 同一个包有两种用法：
 *   ① 库：`import { createBrain } from 'feiyu-brain'`（下面 re-export 了全部）
 *   ② 插件：`dsh plugin add feiyu-brain` → 注册 22 个工具（kernel 模式 21 个），模型可以直接读写这条鱼
 *
 * 工具是**读写大脑**，不是"生成对话"——对话仍然由宿主自己的模型完成。
 *
 *   feiyu_init     第一次用：拿一段人设卡让她出生
   feiyu_status   她现在什么状态（人设/自知/意识流/身体/记忆/不变量）
 *   feiyu_wake     取"此刻的她"，宿主把它拼进 system prompt
 *   feiyu_observe  记一次经历（权重会动、记忆会进）
 *   feiyu_tick     每日结算（衰减 / 遗忘 / 蜕皮）
 *   feiyu_feel     对一件事产生感受（PAD → 找词）
 *   feiyu_app      真的开 App / 截屏 / 卸载（adb 或 PowerShell，留证据）
 *
 * 设计约束：
 *   - `@deepseek-ai/dsh-tools` 是 optional peer，桌面版可能没有 ⇒ 取不到就降级，
 *     用 identity 透传，**不能让整条插件不激活**。
 *   - 工具返回值必须是无损 JSON（宿主会对函数/循环引用报错）。
 *   - 找不到角色卡时不是抛异常，而是返回一句话说明怎么配。
 * ============================================================================
 */
import { loadHostPackage } from './hostdeps.mjs';
import { startAutoLoop } from './auto-loop.mjs';
import { takeUpdateNotice } from './update-notice.mjs';
import * as brain from '../index.js';
import { BODY_KINDS } from '../core/body.js';
import { registerCapability, listCapabilities, unregisterCapability, registerPreset, useBrain as useCapabilityBrain } from './capabilities.mjs';
import { buildIntent } from './intent.mjs';
import { discover, describeDiscovery } from './discover.mjs';
import { makePlan, stepPlan, finishPlan } from './plan.mjs';

export * from '../index.js';

export const name = 'feiyu-brain';

/**
 * B2：内部学习会话 / 报错文本 / 系统提示词，都不是“经历”。
 * 注意只拦明确的系统形态，别把用户正常引用误杀。
 */
const OBSERVE_NOISE = /黑话学习器|黑话研究员|你是一个群聊|^⚠️|^\[error\]|^Error|^【(?:当前时间|当前角色|她的思维|此刻的她)/;

/* ── 注入分档 ─────────────────────────────────────────────────
 * 群里没点名时，全量注入（371 token）大部分是白花的——她多半不回。
 * smart 只给「此刻的她 + 想到的 + 心情」（约 200 字），
 * 但**点到她名字/@她/私聊**一律全量，宁可不省也不答非所问。
 * 计数只给 status 看，不落盘（重启清零），内测期够用。
 */
export const INJECT_STATS = { full: 0, short: 0, fullChars: 0, shortChars: 0 };
export const SHORT_SECTIONS = ['persona', 'memory', 'mood'];
export const SHORT_BUDGET = 220;

/** B2：给测试用——这段文本像不像“不是经历”的系统文本 */
export function isObserveNoise(text = '') {
  return OBSERVE_NOISE.test(String(text).trim());
}

/**
 * 全部可能的工具名。
 *
 * doctor 用它来写 DSH 的工具白名单——**不能再手抄一份**，
 * 抄了就会漂：1.7 加了 capability / intent / plan，白名单还停在 9 个，
 * 结果工具注册了却被 DSH 挡掉，看起来像"没装上"。
 */
export const ALL_TOOLS = [
  'feiyu_init', 'feiyu_status', 'feiyu_wake', 'feiyu_observe', 'feiyu_tick', 'feiyu_feel', 'feiyu_calendar',
  'feiyu_capability', 'feiyu_intent', 'feiyu_plan', 'feiyu_pulse', 'feiyu_act', 'feiyu_emotion', 'feiyu_mind',
  'feiyu_lint', 'feiyu_snapshot', 'feiyu_diary', 'feiyu_starmap', 'feiyu_coldstart', 'feiyu_think', 'feiyu_learn', 'feiyu_migrate', 'feiyu_app',
  'feiyu_virtue', 'feiyu_fantasy',
];

/** 正在跑的计划（内存里，进程内有效） */

// 只声明 tools：没有 webServer 也要能装
export const inject = ['tools', 'systemPrompt'];

let hostDefineTool = null;
try {
  const dshTools = await loadHostPackage('dsh-tools');
  if (typeof dshTools?.defineTool === 'function') hostDefineTool = dshTools.defineTool;
} catch { /* 降级 */ }
const defineTool = hostDefineTool ?? ((options) => options);

/**
 * rc.5 的 defineTool 只收「参数名 → 值 schema」的平铺表；
 * 旧宿主收根对象 { type:'object', properties }。这里用宿主自己探一次，
 * 不靠猜版本，也不把旧宿主搞坏。
 */
function canDefine(parameters) {
  if (!hostDefineTool) return false;
  try {
    hostDefineTool({
      name: '__feiyu_schema_probe__',
      description: 'probe',
      parameters,
      output: { schema: { type: 'object', additionalProperties: true }, render: () => [] },
      execute: () => ({}),
    });
    return true;
  } catch { return false; }
}
const HOST_FLAT = Boolean(hostDefineTool) && canDefine({ x: { type: 'string' } }) && !canDefine({
  type: 'object',
  properties: { x: { type: 'string' } },
  additionalProperties: false,
});

/** 把 JSON Schema 的联合类型改成 rc.5 认的 oneOf */
function normalizeValueSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema.type)) {
    const next = { ...schema };
    const types = next.type;
    delete next.type;
    next.oneOf = types.map((t) => ({ type: t }));
    return next;
  }
  if (schema.properties && typeof schema.properties === 'object') {
    const properties = {};
    for (const [k, v] of Object.entries(schema.properties)) properties[k] = normalizeValueSchema(v);
    return { ...schema, properties };
  }
  if (schema.items) return { ...schema, items: normalizeValueSchema(schema.items) };
  if (Array.isArray(schema.oneOf)) return { ...schema, oneOf: schema.oneOf.map(normalizeValueSchema) };
  return schema;
}

/** 整包参数 → 平铺参数；required 变成每个参数上的 required:true */
function flattenParameters(params) {
  if (!params || typeof params !== 'object') return params;
  const looksRoot = params.type === 'object' && params.properties && typeof params.properties === 'object';
  if (!looksRoot) {
    const flat = {};
    for (const [k, v] of Object.entries(params)) flat[k] = normalizeValueSchema(v);
    return flat;
  }
  const required = new Set(Array.isArray(params.required) ? params.required : []);
  const flat = {};
  for (const [k, v] of Object.entries(params.properties)) {
    const prop = normalizeValueSchema(v);
    if (required.has(k) && prop && typeof prop === 'object') prop.required = true;
    flat[k] = prop;
  }
  return flat;
}

function parametersForHost(params) {
  if (!HOST_FLAT) return params;
  if (!params || typeof params !== 'object') return { x: { type: 'json' } };
  return flattenParameters(params);
}

/** 宿主只吃无损 JSON */
const safe = (v) => {
  if (v === undefined || v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  try { return JSON.parse(JSON.stringify(v)); } catch { return String(v); }
};

const textOutput = {
  schema: { type: 'object', properties: {}, additionalProperties: true },
  render: (_args, value) => {
    const text = value && typeof value === 'object' && typeof value.text === 'string'
      ? value.text
      : JSON.stringify(value, null, 2);
    return [{ type: 'text', text }];
  },
};

function parseSteps(raw) {
  // 宿主按直觉传数组也要认（以前数组会被 String() 成 "a,b" 然后解析失败 → 空）
  const t = Array.isArray(raw) ? JSON.stringify(raw) : String(raw ?? '').trim();
  if (!t) return [];
  try {
    const arr = JSON.parse(t);
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 8).map((x) => (typeof x === 'string' ? { tool: x } : x)).filter((x) => x && x.tool);
  } catch { return []; }
}

function parseActions(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x)).slice(0, 12);
  const t = String(raw ?? '').trim();
  if (!t) return [];
  // JSON 数组或逗号分隔都收
  if (t.startsWith('[')) {
    try {
      const arr = JSON.parse(t);
      return Array.isArray(arr) ? arr.map((x) => String(x)).slice(0, 12) : [];
    } catch { /* 退化成逗号分隔 */ }
  }
  return t.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
}

function parseOffers(raw) {
  const out = {};
  for (const part of String(raw ?? '').split(/[,，\s]+/).filter(Boolean)) {
    const [k, v] = part.split(/[=:：]/);
    const key = String(k ?? '').trim();
    const num = Number(v);
    if (!key || !Number.isFinite(num)) continue;
    out[key] = Math.max(0, Math.min(1, num));
  }
  return out;
}

const pickStr = (v, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim() : fallback);

function fail(text, code = 'E_BRAIN') {
  return { ok: false, code, text: `❌ ${text}` };
}

/** 大脑抛错时，翻成人能照着做的话 */
function explain(error) {
  const msg = String(error?.message ?? error);
  if (/找不到角色卡/.test(msg)) {
    return `${msg}

怎么配（二选一）：
  · 把角色卡放到 <dataDir>/../roles/<名字>.md，并在插件设置里填 roleDir
  · 或者把 current-role.json 放进 dataDir：{"role":"辞辞"}

这块的规则见 docs/MIGRATION.md。`;
  }
  return msg;
}

const fmtPct = (n) => `${(Number(n) * 100).toFixed(1)}%`;

/** 暗号触发后，用本机默认浏览器打开同一张 UI（面板/星图可切换） */
function openInBrowser(file) {
  if (!file || process.env.FEIYU_NO_BROWSER === '1') return false;
  try {
    const child = process.platform === 'win32'
      ? spawn('cmd.exe', ['/c', 'start', '', file], { detached: true, stdio: 'ignore', windowsHide: true })
      : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [file], { detached: true, stdio: 'ignore' });
    // spawn 的失败是异步 'error' 事件；没有监听器会变成未捕获异常，把整个 DSH 带崩。
    child.on('error', () => {});
    child.unref();
    return true;
  } catch { return false; }
}

const DSH_WAKE_PREFIX = '【脑内状态｜以下不是用户发言，是她此刻的脑内信息。回答时带着它想，不要复述标签；本轮已自动注入，不需要再调用 feiyu_wake。】\n';

function dshBlockText(b) {
  if (typeof b === 'string') return b;
  if (!b || typeof b !== 'object') return '';
  if (b.type === 'text' || b.type === 'input_text') return String(b.text ?? '');
  return '';
}

/** 归一 DSH 消息：字符串 content / 数组 text / input_text / input_image 都不能让监听器炸。 */
export function dshMessageInfo(message) {
  const m = message ?? {};
  const content = m.content;
  let text = '';
  let hasImage = Boolean(m.hasMedia) || Boolean(m.image) || Boolean(m.images?.length);
  if (typeof content === 'string') {
    text = content;
  } else if (Array.isArray(content)) {
    text = content.map(dshBlockText).filter(Boolean).join('\n');
    hasImage = hasImage || content.some((b) => b && (b.type === 'input_image' || b.type === 'image' || b.type === 'image_url'));
  } else if (content && typeof content === 'object') {
    text = dshBlockText(content);
    hasImage = hasImage || content.type === 'input_image' || content.type === 'image' || content.type === 'image_url';
  }
  if (!text && typeof m.text === 'string') text = m.text;
  return { text: String(text ?? '').trim(), hasImage };
}

export function dshMessageText(message) {
  return dshMessageInfo(message).text;
}

function dshSender(message) {
  const m = message ?? {};
  const s = m.source && typeof m.source === 'object' ? m.source : {};
  return pickStr(m.who)
    || pickStr(m.sender)
    || pickStr(m.author?.name)
    || pickStr(s.name)
    || pickStr(s.userId)
    || pickStr(s.user_id)
    || '';
}

/** 同一 ctx 二次 apply（HMR / 重复 patch）不重复注册工具和 context。 */
const APPLIED = new WeakSet();
function installDshAutoInject(ctx, conf) {
  if (typeof ctx?.on !== 'function' || !conf.autoInject) return false;
  // agent 在 DSH 里是对象，用 WeakMap 不会留垃圾；但有的宿主/版本会传字符串 id，
  // 直接 WeakMap.set 会抛 "Invalid value used as weak map key"，把整条监听打断。
  // 所以对象走 WeakMap、原始值走 Map，两边都认。
  const weakCues = new WeakMap();
  const strongCues = new Map();
  const weakWake = new WeakMap();
  const strongWake = new Map();
  const isObj = (v) => v !== null && (typeof v === 'object' || typeof v === 'function');
  const cueOf = (a) => (a ? (isObj(a) ? weakCues.get(a) : strongCues.get(String(a))) : null);
  const setCue = (a, v) => { if (!a) return; if (isObj(a)) weakCues.set(a, v); else strongCues.set(String(a), v); };
  const wakeOf = (a) => (a ? (isObj(a) ? weakWake.get(a) : strongWake.get(String(a))) : null);
  const setWake = (a, v) => { if (!a) return; if (isObj(a)) weakWake.set(a, v); else strongWake.set(String(a), v); };
  const delWake = (a) => { if (!a) return; if (isObj(a)) weakWake.delete(a); else strongWake.delete(String(a)); };
  const seenMessages = new Set();
  const diagnostic = new Set();
  const note = (reason, text) => {
    const key = `${reason}:${String(text ?? '').slice(0, 80)}`;
    if (diagnostic.has(key)) return;
    diagnostic.add(key);
    try {
      const fn = ctx.logger?.warn ?? ctx.logger?.info ?? console.warn;
      fn.call(ctx.logger ?? console, `[feiyu] ${reason}${text ? '：' + text : ''}`);
    } catch { /* 诊断失败不能影响插件 */ }
  };

  const namesOf = (b) => [b?.roleCard, b?.relation?.address]
    .filter((x) => typeof x === 'string' && x.trim())
    .map((x) => x.trim());
  /**
   * 这一轮给全量还是精简。
   * 拿不准就给全量：@ 没识别出来、宿主没说清场合，都按全量处理。
   */
  const tierOf = (cue, b) => {
    if (conf.injectTier !== 'smart') return 'full';
    const aud = String(cue?.audience ?? conf.defaultAudience ?? 'private');
    if (aud === 'private') return 'full';
    if (cue?.isAtMe) return 'full';
    const t = String(cue?.text ?? '');
    for (const n of namesOf(b)) if (t.includes(n)) return 'full';
    if (/@/.test(t)) return 'full';
    return 'short';
  };

  // 全局贡献：按当前 assembly 的 agent 取 cue。
  // 优先用 runtime context（DSH 会作为 user-role 快照放到历史尾部），
  // 不要放 system section：system 一改，缓存从第一个字就断。
  const wakeContribution = {
    name: 'feiyu-brain:state',
    order: 10000,
    interpolate: false,
    text: (context) => {
      const agent = context?.agent;
      const cue = cueOf(agent);
      if (!cue?.text) return '';
      const cached = wakeOf(agent);
      if (cached && cue.at && cached.at === cue.at) return cached.text;
      try {
        // 没有脑时：autoBirth 打开就出生默认卡（新装用户装完即用）；
        // 关掉才保持老规矩——提示先 feiyu_init，不替用户出生。
        if (!brain.hasBrain(conf.brainId) && !conf.autoBirth) {
          note('未初始化', '当前 dataDir 没有脑；先 feiyu_init，或把 autoBirth 打开');
          return '';
        }
        const b = brain.ensureBrain(conf.brainId);
        if (!b?.persona?.brief && !(b?.persona?.units ?? []).length) {
          note('人设为空', `dataDir=${conf.dataDir || '(默认)'}`);
          return '';
        }
        // B6：从宿主 runtime context 取“短模型名”，别把对象写进 brain.json。
        const _m = context?.agent?.model;
        const _model = typeof _m === 'string' && _m.length <= 64 ? _m
          : typeof _m?.id === 'string' && _m.id.length <= 64 ? _m.id
            : typeof _m?.model === 'string' && _m.model.length <= 64 ? _m.model : '';
        const tier = conf.injectTier === 'smart' ? tierOf(cue, b) : 'full';
        const tierOpts = tier === 'short' ? { sections: SHORT_SECTIONS, budget: SHORT_BUDGET } : {};
        // 自动走神：2h 冷却在 core 里；没有到点返回 null，不重复写。
        if (conf.autoImagine) {
          try { brain.imagineSelf(conf.brainId); } catch { /* 想象失败不挡注入 */ }
        }
        const wake = String(brain.wakeLine(
          conf.brainId,
          { who: cue.who, text: cue.text, ...(cue.audience ? { audience: cue.audience } : {}), ...(cue.isAtMe ? { isAtMe: true } : {}) },
          { ...tierOpts, autoFantasy: conf.autoFantasy === true, ...(_model ? { model: _model } : {}) },
        ) ?? '').trim();
        try {
          INJECT_STATS[tier] = Number(INJECT_STATS[tier] ?? 0) + 1;
          const k = tier === 'short' ? 'shortChars' : 'fullChars';
          INJECT_STATS[k] = Number(INJECT_STATS[k] ?? 0) + wake.length;
        } catch { /* 计数失败不影响注入 */ }
        if (!wake) {
          note('唤醒为空', `dataDir=${conf.dataDir || '(默认)'}`);
          return '';
        }
        const out = DSH_WAKE_PREFIX + wake;
        if (agent) setWake(agent, { at: cue.at, text: out });
        return out;
      } catch (e) {
        note('注入失败', String(e?.message ?? e));
        return '';
      }
    },
  };
  try {
    if (ctx.systemPrompt?.context) {
      // DSH >= 当前版本：动态上下文走历史尾部，不污染 system 前缀。
      ctx.systemPrompt.context(wakeContribution);
    } else if (ctx.systemPrompt?.section && conf.allowSectionInject) {
      // 老宿主没有 context API：只有用户显式允许时才退回 section。
      // 默认不退回——section 在 system 开头，每轮变化会让整段前缀缓存失效。
      ctx.systemPrompt.section(wakeContribution);
      note('注入走 system section', '宿主没有 runtime context API；system 前缀每轮变化会让缓存全断，建议升级 DSH 或把 allowSectionInject 关掉');
    } else {
      note('跳过注入', '宿主没有 systemPrompt.context；为避免每轮改写 system 前缀（缓存全断），默认不注入。老宿主可设 allowSectionInject: true');
      return true;
    }
  } catch (e) {
    // context 可能 duplicate/被宿主拒绝；不能把整个插件带进半加载。
    note('context 注册失败', String(e?.message ?? e));
    if (conf.allowSectionInject) {
      try {
        if (ctx.systemPrompt?.section) ctx.systemPrompt.section(wakeContribution);
      } catch (e2) {
        note('section 注册也失败', String(e2?.message ?? e2));
      }
    }
  }

  ctx.on('agent/inbox/inserted', ({ agent, message } = {}) => {
    if (!agent || message?.source?.kind !== 'user') return;
    const info = dshMessageInfo(message);
    // 只发图/无文本：清掉上一条文本 cue，别拿旧文本继续检索。
    if (!info.text) {
      if (info.hasImage) {
        setCue(agent, { text: '', at: Date.now(), image: true });
        delWake(agent);
      }
      return;
    }
    const text = info.text;
    // 没卡：autoBirth 打开就让她出生（新装用户第一条消息就能用）；
    // 关掉才保持"不替用户出生"。
    try {
      if (!brain.hasBrain(conf.brainId)) {
        if (!conf.autoBirth) return;
        brain.ensureBrain(conf.brainId);
      }
    } catch { return; }
    setCue(agent, (() => {
      const src = message?.source ?? {};
      const chat = String(src.chatType ?? src.chat_type ?? src.chatKind ?? '').toLowerCase();
      const gid = src.groupId ?? src.group_id ?? src.chatId ?? src.chat_id;
      const inferred = (chat.includes('group') || gid) ? 'group'
        : (chat.includes('private') || chat.includes('friend') || chat.includes('direct')) ? 'private'
          : '';
      let at = false;
      try {
        const b0 = brain.ensureBrain(conf.brainId);
        at = namesOf(b0).some((n) => text.includes(n));
      } catch { /* 取不到名字不算点名 */ }
      return {
        text,
        who: dshSender(message) || (message?.source?.kind === 'user' ? (conf.ownerName || '主人') : ''),
        at: Date.now(),
        ...(inferred ? { audience: inferred } : {}),
        ...(at ? { isAtMe: true } : {}),
      };
    })());
    delWake(agent);
    if (!conf.autoObserve) return;
    if (message?.id && seenMessages.has(message.id)) return;
    if (message?.id) {
      seenMessages.add(message.id);
      if (seenMessages.size > 2000) seenMessages.clear();
    }
    const who = dshSender(message) || (message?.source?.kind === 'user' ? (conf.ownerName || '主人') : '');
    // B2：内部学习会话 / 报错文本 / 系统提示词，都不是“经历”
    const sessionId = String(agent?.sessionId ?? agent?.id ?? '');
    if (sessionId && conf.observeSkipSessions.some((p) => sessionId.startsWith(p))) return;
    if (OBSERVE_NOISE.test(String(text).trim())) return;
    try { brain.observe(conf.brainId, { text, ...(who ? { who } : {}), via: 'dsh' }); } catch { /* 观察失败不能挡回复 */ }
  });

  // 结果反馈（不伪造草稿）：累积本次 assistant 文本，在 turn 收尾时只做
  // “上一轮注入的规则有没有被撞”的核对——这样 DSH 没给 draft 也能让
  // wins/losses 真正写回思维置信度。
  const assistantText = new Map();
  ctx.on('agent/assistant-stream', ({ agent, frame } = {}) => {
    if (!agent || !frame) return;
    const key = String(agent.sessionId ?? agent.session?.id ?? agent.id ?? 'default');
    if (frame.type === 'start') {
      assistantText.set(key, '');
      return;
    }
    if (frame.type === 'chunk' && frame.chunk?.type === 'text-delta') {
      assistantText.set(key, String(assistantText.get(key) ?? '') + String(frame.chunk.text ?? ''));
    }
  });
  ctx.on('agent/turn-stopping', ({ agent } = {}) => {
    if (!agent) return;
    const key = String(agent.sessionId ?? agent.session?.id ?? agent.id ?? 'default');
    const text = String(assistantText.get(key) ?? '').trim();
    assistantText.delete(key);
    if (!text) return;
    try { brain.noteThinkingOutcome(conf.brainId, text); } catch { /* 反馈失败不能挡回复 */ }
  });
  return true;
}

export function apply(ctx, entryConfig = {}) {
  if (ctx && APPLIED.has(ctx)) return { ok: true, already: true };
  if (ctx) APPLIED.add(ctx);
  const conf = {
    brainId: pickStr(entryConfig?.brainId, 'default'),
    dataDir: pickStr(entryConfig?.dataDir, process.env.FEIYU_DATA_DIR || ''),
    roleDir: pickStr(entryConfig?.roleDir, process.env.FEIYU_ROLE_DIR || ''),
    // 只注册哪几个工具。数组或逗号字符串都认；不填=全注册。
    tools: entryConfig?.tools,
    autoInject: entryConfig?.autoInject !== false,
    // 宿主没有 runtime context API 时，要不要退回 system section。
    // 默认 false：section 写在 system 开头，每轮换一次就把整个前缀缓存打断，
    // 代价是 5~10 倍 token（未命中按原价）。老宿主真想注入再显式打开。
    allowSectionInject: entryConfig?.allowSectionInject === true,
    autoObserve: entryConfig?.autoObserve !== false,
    // 3.4.1：DSH 自动路径也能看到推演/走神，不再只靠工具或定时器。
    autoFantasy: entryConfig?.autoFantasy !== false,
    autoImagine: entryConfig?.autoImagine !== false,
    // 插件 API 默认不替用户出生；DSH bundle 的 cordis.patch 明确设 autoBirth:true，
    // 所以新装用户第一次唤醒/status 仍会自动出生默认卡。
    // 这样直接调用 apply 的宿主不会因为一次 observe / 消息就多一条鱼（保护旧行为）。
    autoBirth: entryConfig?.autoBirth === true,
    // 注入分档：full（默认，和以前一样全量）| smart（群里没点名时只注入精简版）
    // 只影响"注入多少"，不影响记忆写入和工具。
    injectTier: entryConfig?.injectTier === 'smart' ? 'smart' : 'full',
    // 宿主不说场合时按什么算。桌面/私聊用 'private'（默认，等于不分档）；
    // QQ 群桥接配 'group'，smart 才会在"没点名"的消息上生效。
    defaultAudience: entryConfig?.defaultAudience === 'group' ? 'group' : 'private',
    // 桌面宿主里说话的人没有名字（source 只有 kind），记忆会变成"无主"。
    // 用这个称呼兜底；不想要就配空串。
    ownerName: typeof entryConfig?.ownerName === 'string' ? entryConfig.ownerName : '主人',
    thinkingPolicy: entryConfig?.thinkingPolicy,
    // 内部会话（黑话学习/评测）不写经历：默认跳过 internal: 前缀
    observeSkipSessions: (() => {
      const v = entryConfig?.observeSkipSessions;
      if (Array.isArray(v)) return v.map(String).filter(Boolean);
      if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
      return ['internal:'];
    })(),
  };

  if (conf.dataDir || conf.roleDir) {
    brain.configure({
      dataDir: conf.dataDir || undefined,
      roleDir: conf.roleDir || undefined,
    });
  }

  // 影子模式 / 策略 / 容量这些：读的是 entryConfig（配置原对象），
  // 以前读的是 conf —— 那里面只有 brainId/dataDir/roleDir/tools，所以永远是空的。
  {
    const src = entryConfig ?? {};
    const cfg = { id: conf.brainId };
    if (typeof src.shadow === 'boolean') cfg.shadow = src.shadow;
    if (typeof src.ttlPolicy === 'string') cfg.ttlPolicy = src.ttlPolicy;
    if (typeof src.moodPolicy === 'string') cfg.moodPolicy = src.moodPolicy;
    if (Number.isFinite(src.compressDays)) cfg.compressDays = src.compressDays;
    if (Number.isFinite(src.forgetDays)) cfg.forgetDays = src.forgetDays;
    if (Number.isFinite(src.briefChars)) cfg.briefChars = src.briefChars;
    if (Number.isFinite(src.maxEpisodes)) cfg.maxEpisodes = src.maxEpisodes;
    if (typeof src.thinkingPolicy === 'string') cfg.thinkingPolicy = src.thinkingPolicy;
    if (Object.keys(cfg).length > 1) brain.configure(cfg);
  }

  installDshAutoInject(ctx, conf);

  // 8 块补丁的自循环：pulse / settle / 日记素材 / learn-queue / 能力预设。
  // 单进程只启动一次；测试可用 autoLoop:false 或 FEIYU_DISABLE_AUTO_LOOP 关掉。
  try {
    if (entryConfig?.autoLoop !== false && !process.env.FEIYU_DISABLE_AUTO_LOOP) {
      startAutoLoop(brain, {
        id: conf.brainId,
        dataDir: conf.dataDir || brain.dataDir(),
        log: (m) => { try { ctx?.logger?.info?.(m); } catch { /* 忽略 */ } },
      });
    }
  } catch { /* 自循环失败不影响工具注册 */ }

  if (!ctx?.tools?.register) {
    return;
  }

  // 只注册你要的工具。
  //   插件设置里写 tools: [status, wake, observe, tick]  →  不会多出一只"能开 App 的手"
  //   不写 = 全注册（6 个）
  const rawTools = conf.tools;
  const toolList = Array.isArray(rawTools)
    ? rawTools
    : (typeof rawTools === 'string' ? rawTools.split(/[,，\s]+/) : []);
  // 1.7 起默认 kernel：只当脑子，不当机器人。
  // full 模式才注册 feiyu_app（开程序、截屏那只手）。
  const MODE_KERNEL = (entryConfig?.mode ?? 'kernel') === 'kernel';
  const KERNEL_HIDDEN = new Set(['app']);
  const enabled = toolList.length

    ? new Set(toolList.map((t) => String(t).trim().replace(/^feiyu_/, '')).filter(Boolean))
    : null;

  let registeredCount = 0;
  const tool = (spec) => {
    const short = String(spec.name).replace(/^feiyu_/, '');
    if (enabled && !enabled.has(short)) return null;
      if (MODE_KERNEL && KERNEL_HIDDEN.has(short)) return null;
    registeredCount += 1;
    return ctx.tools.register(defineTool({
      ...spec,
      parameters: parametersForHost(spec.parameters),
      output: spec.output || textOutput,
      async execute(args = {}) {
        try {
          const requestedId = idOf(args);
          // plan_ 开头是计划 id，不是脑 id；放它进入工具自己的校验，
          // 否则这里会先报“没有角色卡”，把真正的“计划 id 传错字段”提示盖掉。
          // autoBirth 打开时不再拦：新鱼第一次调工具就出生默认卡（和唤醒一致）。
          if (!conf.autoBirth && !NO_BRAIN_ALLOWED.has(spec.name) && !String(requestedId).startsWith('plan_') && !hasBrain(requestedId)) {
            let where = conf.dataDir || process.env.FEIYU_DATA_DIR || '';
            try { where = brain.dataDir?.() || where; } catch { /* 用配置值兜底 */ }
            return safe(fail(
              '这条鱼还没有角色卡/人设。先用 feiyu_init 让她出生；'
              + 'status 不会替她出生，其它工具也不会。'
              + (where ? `\n当前 dataDir：${where}。如果这里没有 brains/${requestedId}/brain.json，改 dataDir 或 FEIYU_DATA_DIR。` : ''),
              'E_NO_CARD',
            ));
          }
          return safe(await spec.execute(args));
        } catch (e) {
          // 边界兜底：不把堆栈丢给模型，给一句能照做的话
          const msg = String(e?.message ?? e);
          if (e && e.code === 'E_BRAIN_CORRUPT') return safe(fail(msg, 'E_BRAIN_CORRUPT'));
          if (/找不到角色卡|Cannot convert undefined|undefined or null/.test(msg)) {
            return safe(fail(
              '找不到角色卡：她还没有人设，所以现在只是个空壳。\\n'
              + '  1. 写一张卡：~/.feiyu-brain/roles/<名字>.md（第一行写你是谁，后面一行一条：性格、说话方式、不能做什么）\\n'
              + '  2. npx feiyu lint    —— 检查卡有没有写歪\\n'
              + '  3. npx feiyu status  —— 再来看她',
              'E_NO_CARD',
            ));
          }
          return safe(fail(`工具执行出错：${explain(e)}`, 'E_THROWN'));
        }
      },
    }));
  };

  // pickStr 只接受两个参数；以前把 conf.brainId 当第三参传，实际被丢掉 → 工具全都落到 default
  const idOf = (args) => pickStr(args?.brainId) || pickStr(args?.id) || conf.brainId || 'default';
  // 只有这两个工具允许在“还没有脑”时运行：
  //   init 负责出生；status 负责引导。
  // capability / lint 内部会 listWants / resolveRoleCard，间接 ensureBrain；
  // 不能在空脑放行，否则新用户点一下能力表或 lint 就又生出默认卡。
  const NO_BRAIN_ALLOWED = new Set(['feiyu_init', 'feiyu_status']);
  const hasBrain = (id) => {
    try { return brain.hasBrain(id); } catch { return false; }
  };
  // 注意：不再把 plan_ 开头的 id 偷偷换成默认鱼 —— 那会让"传错字段"变成
  // "换了一条鱼还不知道"。错的就让它错，ensureBrain 会给出明确提示。

  /* ── 0. 出生：没有卡也能在对话里建 ─────────────────── */
  tool({
    name: 'feiyu_init',
    description:
      '第一次用、还没有人设卡时：用一段 cardText 让她出生。已有脑/卡不会覆盖；'
      + '换卡用 POST /role 或 importRoleCard；老鱼导入记忆用 POST /migrate / importEpisodes。'
      + '默认卡只给没有脑、也没有卡的新鱼。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        cardText: { type: 'string', description: '人设卡正文；不传则自动生成一张默认卡' },
        cardName: { type: 'string', description: '卡名；不填就从正文里猜，再不行才用 id' },
        relation: { type: 'string', description: '对主人是什么关系：parent / friend / lover / pet / custom' },
        address: { type: 'string', description: '她怎么称呼主人，例如 老爹' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const cardText = pickStr(args?.cardText);
      let exists = false;
      try { exists = (brain.listBrains?.() ?? []).includes(id); } catch { /* 读不到目录就按新建处理 */ }
      if (exists && !cardText) {
        const b = brain.ensureBrain(id);
        return { ok: true, text: '这条鱼已经有卡了：' + b.roleCard + '。默认卡不会覆盖她；换卡用 POST /role 或 importRoleCard。', id: b.id, existing: true, hint: '老鱼迁移：docs/OLD-FISH-MIGRATION.md' };
      }
      if (exists && cardText) {
        // autoBirth 会先把默认卡生出来；如果这条鱼还是"零经历"的新生儿，
        // 用户第一次 init 带卡就应当**直接换成他的卡**——默认卡只是占位，不算她活过。
        // 一旦有过经历/观察，就不许覆盖，走 POST /role。
        const fresh = (() => {
          try {
            const s = brain.snapshot(id);
            return (s.memory?.episodes ?? 0) === 0 && (s.observations ?? 0) === 0;
          } catch { return false; }
        })();
        if (fresh) {
          const name = pickStr(args?.cardName) || brain.guessCardName(cardText) || id;
          const r = brain.importRoleCard(id, cardText, { name, source: 'init' });
          if (!r?.ok) return fail('换卡失败：' + (r?.reason ?? '未知原因'));
          return {
            ok: true,
            replaced: true,
            text: '这条鱼还是零经历的新生儿，已把默认卡换成你的卡：' + name + '（' + cardText.length + ' 字）',
            id,
          };
        }
        return fail('这条鱼已经有经历/人设了；要换卡用 POST /role 或 importRoleCard，别把她的身份覆盖掉');
      }
      if (!cardText) {
        const b = brain.ensureBrain(id);
        return { ok: true, text: '没有传卡，已生成默认角色卡：' + b.roleCard, id: b.id, default: true };
      }
      if (cardText.length < 4) return fail('init 的 cardText 太短了，至少 4 字；不传则自动生成默认卡');
      const cardName = pickStr(args?.cardName) || brain.guessCardName(cardText) || id;
      const b = brain.createBrain({
        id,
        dataDir: conf.dataDir || undefined,
        roleDir: conf.roleDir || undefined,
        cardText,
        cardName,
        relation: pickStr(args?.relation) || 'parent',
        address: pickStr(args?.address) || '',
      });
      return {
        ok: true,
        text: '出生了：' + id + '（人设卡 ' + (b.roleCard || cardName) + '，' + cardText.length + ' 字）',
        id: b.id,
      };
    },
  });

  /* ── 1. 状态 ─────────────────────────────────────────── */
  tool({
    name: 'feiyu_status',
    description: '看鱼的状态（人设/意识流/身体/记忆/不变量）；只读，诊断时调，不每轮调。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const existedBefore = (() => { try { return brain.hasBrain(id); } catch { return false; } })();
      let exists = existedBefore;
      // 新装用户：autoBirth 打开时，第一次看状态就给她出生默认卡（小鲸鱼）。
      // 老鱼不受影响——有脑就不会走这里。
      if (!exists && conf.autoBirth) {
        try { brain.ensureBrain(id); exists = true; } catch { /* 出生失败就给引导 */ }
      }
      if (!exists) {
        return fail(
          '这条鱼还没有角色卡/人设。先决定她是谁：\n'
          + '  1. 用 feiyu_init 传一段卡（cardText）让她出生；不传卡会生成默认卡。\n'
          + '  2. 或把卡放到 roles/<名字>.md，再 npx feiyu lint 检查。\n'
          + 'status 不会替她出生（autoBirth 关掉了），避免默认卡覆盖你的设定。',
          'E_NO_CARD',
        );
      }
      const oldFish = existedBefore;
      const s = brain.snapshot(id);
      let updateNotice = '';
      try { updateNotice = takeUpdateNotice(brain.dataDir()); } catch { /* 提醒失败不影响状态 */ }
      const style = Object.entries(s.style)
        .map(([k, v]) => `${k} ${fmtPct(v)}`)
        .join(' / ');

      const st = (() => { try { return brain.stuckOf(id); } catch { return null; } })();
      const cov = (() => { try { return brain.coverageOf(id); } catch { return null; } })();
      const lines = [
        `🐟 ${s.id} · 人设卡 ${s.roleCard}`,
        `版本   ${brain.VERSION ?? 'unknown'}`,
        ...(updateNotice ? [updateNotice] : []),
        `鱼种   ${oldFish ? '老鱼（已有脑；默认卡不会覆盖）' : '新鱼（本次出生）'}`,
        `迁移   ${oldFish ? '换卡 POST /role；记忆 POST /migrate；详见 docs/OLD-FISH-MIGRATION.md' : '无（新鱼）'}`,
        `自知   ${s.styleName}（${style}）`,
        `意识流 ${s.flow.name}（${s.flow.level}）`,
        `身体   ${s.body ? `${s.body.label}（${s.body.screen}，${s.body.posture}，${s.body.ownership}）` : '无'}`,
        `命题   ${s.weights.count} 条（身份 ${s.weights.identity} 条，总权重 ${s.weights.totalWeight}）`,
        `记忆   经历 ${s.memory.episodes} / 印象 ${s.memory.impressions} / 卡片 ${s.memory.cards} / 蜕皮 ${s.memory.formerSelves} / 遗忘 ${s.memory.forgotten}`,
        `平台   ${Object.keys(s.apps ?? {}).length ? Object.entries(s.apps).map(([k, v]) => `${k} ${v.seen}条`).join(' · ') : '还没在任何平台上有记录'}`,
        `情绪   ${s.emotion.stage === 1 ? '只会说"说不清"' : `会 ${s.emotion.words.length} 个词`}`
        + `${s.emotion.induced?.length ? `（自己归纳 ${s.emotion.induced.length} 个：${s.emotion.induced.join('、')}）` : ''}`
        + `${s.emotion.candidates ? ` · 待命名变体 ${s.emotion.candidates}` : ''}`,
        `运行   ${s.runtime?.shadow ? '影子模式（只审计，不动人设）' : '正常'} · TTL ${s.runtime?.ttlPolicy ?? 'hard'} · 情绪源 ${s.runtime?.moodPolicy ?? 'brain'}`,
        `数据   ${s.runtime?.dataDir ?? '?'}${s.runtime?.dataDirInsidePackage ? '  ⚠️ 写进包里了' : ''}`,
        `注入   ${INJECT_STATS.full} 次全量 / ${INJECT_STATS.short} 次精简`
        + `${INJECT_STATS.short ? `（已省 ${Math.max(0, Math.round((INJECT_STATS.fullChars / Math.max(1, INJECT_STATS.full) - INJECT_STATS.shortChars / Math.max(1, INJECT_STATS.short)) * INJECT_STATS.short))} 字）` : ''}`,
        ...(() => {
          try {
            const others = brain.otherBrainRoots?.() ?? [];
            if (!others.length) return [];
            return [`⚠️ 另有鱼躺在 ${others.map((o) => `${o.root}（${o.brains.join(',')}）`).join('；')} —— 换启动目录/符号链接就会换一条鱼`];
          } catch { return []; }
        })(),
        `观察   ${s.observations} 次`,
        ...(st && st.stuck ? [`卡住   ${st.text.replace(/^卡着：/, '')}`] : []),
        ...(cov ? [`宿主   ${cov.text.split('\n')[0].replace(/^宿主覆盖：/, '')}`] : []),
        ...(() => { try { const t = brain.thinkingOf(id); const m = t.metrics; const pct = (x) => (Number(x ?? 0) * 100).toFixed(0) + '%'; return [`思维   经验 ${m.active} 条 · 原则 ${m.principles ?? 0} 条 · 观点 ${m.opinions ?? 0} 条 · 资产 ${m.assets ?? m.active}`, `       轮次 ${m.turns} · 改写 ${pct(m.editRate)} · 复用 ${pct(m.reuseRate)} · 覆盖率 ${pct(m.coverage)} · 采纳 ${pct(m.adherenceRate)} · 退役 ${m.retired}${m.degraded ? '  ⚠️ 宿主没在传草稿' : ''}`]; } catch { return []; } })(),
        '',
        '权重最高的五条：',
        ...s.weights.top.map((u) => `  ${u.id}  ${u.weight}  ${u.text}`),
        '',
        s.invariants.length ? `不变量违规 ${s.invariants.length} 条：\n${s.invariants.map((v) => `  ✘ ${v.id}: ${v.msg}`).join('\n')}` : '不变量：全部通过 ✔',
      ];
      return { ok: true, text: lines.join('\n'), snapshot: s, coverage: cov };
    },
  });

  /* ── 2. 唤醒段 ───────────────────────────────────────── */
  tool({
    name: 'feiyu_wake',
    description:
      '取"此刻的她"——一段可直接拼进 system prompt 的定长文本（人设 brief + 手上的东西 + 想到的事）。'
      + '不记录经历。触发者为谁、说了什么，传 sender / text 能让检索更准。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        sender: { type: 'string', description: '当前说话的人，用于检索对他的记忆' },
        text: { type: 'string', description: '他说的话，用于关键词检索' },
        audience: { type: 'string', description: '场合：private 私聊 / group 群聊 / stranger 生人 / broadcast 很多人。影响"想不想回"' },
        isAtMe: { type: 'boolean', description: '有没有被点名（@ 或引用她）。影响"想不想回"' },
        scene: { type: 'string', description: '场景：idle 闲着 / working 上班上课 / late_night 深夜 / alone 一个人 / upset 刚闹过 / happy 心情好' },
        sections: {
          type: 'string',
          description: '只要哪几段，逗号分隔：persona / flow / body / mood / memory / search。'
            + '不填=全给。叠加到别人已有的系统里时，填 mood 就只占二十来字，不会让 token 翻倍。',
        },
        budget: { type: 'number', description: '总字数上限，超了从低优先级段开始砍（人设保底不砍）' },
        model: { type: 'string', description: '这一轮用的模型名（思维层靠它识别换模型）' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const raw = pickStr(args?.sections);
      const sections = raw ? raw.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean) : undefined;
      const budget = Number.isFinite(Number(args?.budget)) ? Number(args.budget) : undefined;
      const audience = pickStr(args?.audience) || 'group';
      const isAtMe = args?.isAtMe === true;
      const text = brain.wakeLine(id, {
        who: pickStr(args?.sender),
        sender: pickStr(args?.sender),
        text: pickStr(args?.text),
        audience,
        isAtMe,
        scene: pickStr(args?.scene) || undefined,
      }, { ...(sections ? { sections } : {}), ...(budget ? { budget } : {}), ...(pickStr(args?.model) ? { model: pickStr(args?.model) } : {}) });
      if (!text.trim()) return fail('大脑没有产出内容，先跑 feiyu_status 看看');
      return { ok: true, text, chars: text.length, sections: sections ?? 'all' };
    },
  });

  /* ── 3. 记一次经历 ───────────────────────────────────── */
  tool({
    name: 'feiyu_observe',
    description:
      '让她"经历"一件事：相关的命题权重 ±0.01，记忆里进一条 episode，印象里的互动次数 +1。'
      + '这是她长大的唯一途径——不调用，人设就永远不变。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        who: { type: 'string', description: '和谁发生了这件事' },
        text: { type: 'string', description: '发生了什么（她听到/看到的那句话）' },
        feel: { type: 'string', description: '她当时的感受，可留空' },
        app: { type: 'string', description: '如果是某个平台上的事：douyin / bilibili / wechat / qq' },
        kind: { type: 'string', description: '内容类型，例如 解压 / 搞笑 / 做饭，用来累计口味' },
        reaction: { type: 'number', description: '她的反应，-1 到 1，正数表示喜欢' },
        ok: { type: 'boolean', description: '试错用：这次成没成（比如买到没有、打开有没有用）' },
        price: { type: 'number', description: '试错用：花了多少钱。同类软件会比价，便宜的更容易被选' },
        facts: {
          type: 'string',
          description: '可选：显式记忆声明的 JSON 字符串，例如 [{"subject":"扶摇","predicate":"喜欢","value":"茶"}]。不传就只记经历，不猜事实。',
        },
        evolve: {
          type: 'boolean',
          description: '是否同时改人设权重，默认 true。填 false = 只记经历、不碰人设——'
            + '叠加到别人已经有人格系统的地方时用这个，免得两套口径打架。',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const who = pickStr(args?.who);
      const text = pickStr(args?.text);
      if (!text) return fail('text 不能为空');

      const app = pickStr(args?.app);
      let rawFacts = args?.facts;
      if (typeof rawFacts === 'string') {
        try { rawFacts = JSON.parse(rawFacts); } catch { rawFacts = []; }
      }
      const facts = Array.isArray(rawFacts)
        ? rawFacts.map((f) => ({
          subject: pickStr(f?.subject),
          predicate: pickStr(f?.predicate),
          value: pickStr(f?.value),
          confidence: Number.isFinite(Number(f?.confidence)) ? Number(f.confidence) : undefined,
        })).filter((f) => f.subject && f.predicate && f.value).slice(0, 20)
        : undefined;
      const r = brain.observe(id, {
        who,
        text,
        what: text.slice(0, 80),
        feel: pickStr(args?.feel),
        via: app ? `app:${app}` : 'dsh',
        ...(app ? { app, kind: pickStr(args?.kind), reaction: Number(args?.reaction ?? 0) } : {}),
        ...(facts ? { facts } : {}),
      }, { evolve: args?.evolve !== false });

      // 被过滤掉就明确告诉宿主，不能回一句“记下了”骗人。
      if (r.rejected) {
        return {
          ok: false,
          code: 'E_OBSERVE_REJECTED',
          rejected: r.rejected,
          text: `没记下：这条像宿主包装文本/任务指令（${r.rejected}），不是她的经历。`,
        };
      }

      // 带了 ok / price 就顺带记一条试错结果（经验归 observe，不塞给 mind）
      if (args?.ok !== undefined || Number(args?.price) > 0) {
        try {
          brain.trialResult(id, {
            kind: pickStr(args?.kind) || 'general',
            app,
            ok: args?.ok !== false,
            price: Number(args?.price) || 0,
            detail: text.slice(0, 30),
          });
        } catch { /* 记不下就算了 */ }
      }

      const changed = r.consistent.length + r.conflicting.length;
      // 暗号：第一次听见时直接把统一 UI 打开（面板默认，点一下切星图）
      let starmap = null;
      try {
        if (brain.starmapHeard?.(text)) {
          const st = brain.starmapStatus(id);
          // 三次名额内都应能再次用暗号打开；只认 used===0 会让第二次说暗号的人以为彩蛋坏了。
          if (!st.destroyed && Number(st.left ?? 0) > 0) {
            const sm = brain.starmapOpen(id);
            if (sm.ok) {
              const opened = openInBrowser(sm.path);
              starmap = { ok: true, path: sm.path, opened, used: sm.used, left: sm.left };
            }
          }
        }
      } catch { /* 彩蛋失败不挡 observe */ }
      return {
        ok: true,
        text: [
          `记下了：${who ? `${who}「${text}」` : `「${text}」`}`,
          app ? `平台   ${app}${pickStr(args?.kind) ? ` / ${pickStr(args?.kind)}` : ''}` : '',
          r.evolved === false
            ? '权重   没动（evolve:false，只当记忆库用）'
            : `权重   一致 ${r.consistent.length} 条 / 冲突 ${r.conflicting.length} 条${changed ? '' : '（没匹配到命题，人设不动）'}`,
          r.label ? `归因   ${r.label}` : '',
          starmap ? `星图   已打开（${starmap.opened ? '浏览器' : '文件'}：${starmap.path}）` : '',
        ].filter(Boolean).join('\n'),
        matched: changed,
        starmap,
      };
    },
  });

  /* ── 4. 每日结算 ─────────────────────────────────────── */
  tool({
    name: 'feiyu_tick',
    description:
      '跑一次每日结算：命题衰减、记忆 TTL 到期遗忘、权重到底的蜕皮成"我以前……"。幂等，一天跑多次也只结算一次。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const before = brain.snapshot(id);
      const b = brain.settleBrain(id);
      const after = brain.snapshot(id);
      const shed = after.memory.formerSelves - before.memory.formerSelves;
      const forgot = after.memory.forgotten - before.memory.forgotten;
      return {
        ok: true,
        text: [
          '结算完成。',
          `蜕皮   ${shed > 0 ? `+${shed} 条沉进"我以前……"` : '0'}`,
          `遗忘   ${forgot > 0 ? `+${forgot} 条（真的没有了）` : '0'}`,
          `命题   ${after.weights.count} 条，总权重 ${after.weights.totalWeight}`,
        ].join('\n'),
        shed,
        forgot,
      };
    },
  });

  /* ── 5. 情绪 ─────────────────────────────────────────── */
  tool({
    name: 'feiyu_feel',
    description:
      '让她对一件事产生感受：先算 PAD 三维（愉悦/唤醒/掌控），再找词。'
      + '同一件事，有劲的鱼偏向生气，累了的鱼偏向委屈——由人设和当前状态算出来，不查表。'
      + '词表空的时候只会说「我不知道，就是很不舒服」，这是正常的。'
      + '不知道 valence 时，可给 kind（praised/insulted/apology/ignored/reunion/comforted/blamed），由事件类型映射；这是宿主显式语义，不做文本情感猜。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        valence: { type: 'number', description: '这件事对她好不好，-1 到 1' },
        intensity: { type: 'number', description: '强度，0 到 1' },
        kind: { type: 'string', description: '事件类型：praised / insulted / apology / ignored / reunion / comforted / blamed' },
        what: { type: 'string', description: '发生了什么' },
      },
      required: [],
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const i = Math.max(0, Math.min(1, Number(args?.intensity ?? 0.5)));
      const r = brain.feel(id, { valence: args?.valence, kind: pickStr(args?.kind), intensity: i, what: pickStr(args?.what) });
      return {
        ok: true,
        text: `${r.text}\n（PAD ${r.pad.map((x) => x.toFixed(2)).join(' / ')}，阶段 ${r.stage}，会 ${r.knownWords} 个词）`,
        pad: r.pad,
        stage: r.stage,
        label: r.label,
      };
    },
  });

  /* ── 德行：她是什么人，不只是怎么反应 ─────────────────────────── */
  tool({
    name: 'feiyu_virtue',
    description:
      '她的德性：六轴（诚信/护短/体面/记恩/克制/底线）。'
      + 'action=show 看现值与最近德行账；action=deed 记一笔（守信/失信/护短/记恩/认错/越界/冷落）；'
      + 'action=drift 立刻结算一次（平时 7 天一次，一次最多动 0.02）。'
      + '德性不是标签：低的那些是她的缺口，会说出来。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        action: { type: 'string', enum: ['show', 'deed', 'drift'], description: 'show 看 / deed 记账 / drift 结算' },
        kind: { type: 'string', enum: ['守信', '失信', '护短', '记恩', '认错', '越界', '冷落'], description: 'deed 时：哪一笔' },
        who: { type: 'string', description: 'deed 时：跟谁有关' },
        what: { type: 'string', description: 'deed 时：发生了什么' },
        weight: { type: 'number', description: 'deed 时：分量 0.2~2，默认 1' },
      },
      required: [], additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const action = String(args?.action ?? 'show');
      if (action === 'deed') {
        const r = brain.virtueDeed(id, {
          kind: pickStr(args?.kind), who: pickStr(args?.who), what: pickStr(args?.what),
          weight: Number(args?.weight ?? 1), source: 'tool',
        });
        if (!r.ok) return { ok: false, text: '这笔没记上：kind 得是 守信/失信/护短/记恩/认错/越界/冷落 之一。' };
        return {
          ok: true,
          text: '记下了：' + r.deed.kind + (r.deed.who ? '(' + r.deed.who + ')' : '') + '。\n'
            + Object.entries(r.axes).map(([k, v]) => k + ' ' + Number(v).toFixed(2)).join('  '),
          axes: r.axes,
        };
      }
      if (action === 'drift') {
        const r = brain.virtueDrift(id);
        const moved = Object.entries(r.applied).filter(([, v]) => Math.abs(v) > 0.0001);
        return {
          ok: true,
          text: moved.length
            ? '德行动了：' + moved.map(([k, v]) => k + (v > 0 ? '+' : '') + v).join('、')
            : '这次没有该动的。',
          applied: r.applied,
          why: r.why,
        };
      }
      const st = brain.virtueState(id);
      return {
        ok: true,
        text: [
          '德性：' + (st.line || '还没长出来'),
          Object.entries(st.axes).map(([k, v]) => k + ' ' + Number(v).toFixed(2)).join('  '),
          st.bias.note ? '此刻会这样：' + st.bias.note : '',
          st.recent.length ? '最近：' + st.recent.map((d) => d.kind + (d.who ? '(' + d.who + ')' : '')).join('、') : '',
        ].filter(Boolean).join('\n'),
        state: st,
      };
    },
  });

  /* ── 幻想推演：动手之前先在脑子里演一遍 ───────────────────────── */
  tool({
    name: 'feiyu_fantasy',
    description:
      '她的幻想推演系统。action=imagine 演一遍（说这句会怎样，选一手，给把握）；'
      + 'action=commit 把真选的那手挂起来等现实对账；action=settle 现实回来了对账（猜错会记住）；'
      + 'action=dream 没事时做个白日梦（只进幻想池，不留成真实记忆）；action=report 看校准分。'
      + '推演只产出想怎么做，不产出台词。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        action: { type: 'string', enum: ['imagine', 'commit', 'settle', 'dream', 'report'], description: '做什么' },
        who: { type: 'string', description: '对谁' },
        text: { type: 'string', description: 'imagine 时：对方说了什么；settle 时：他实际怎么回的' },
        move: { type: 'string', description: 'commit 时：她真选了哪一手' },
        reaction: { type: 'number', description: 'settle 时：对方实际反应 -1~1' },
        topic: { type: 'string', description: 'dream 时：演什么' },
      },
      required: [], additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const action = String(args?.action ?? 'imagine');
      if (action === 'commit') {
        const r = brain.fantasyCommit(id, { who: pickStr(args?.who), move: pickStr(args?.move) });
        return r.ok
          ? { ok: true, text: '挂起来了：' + r.rec.move + '。等他的反应回来对账。' }
          : { ok: false, text: '没挂上：move 得是 顶回去/软下来/装傻/讲道理/撒娇/沉默 之一。' };
      }
      if (action === 'settle') {
        const r = brain.fantasySettle(id, { reaction: Number(args?.reaction ?? 0), text: pickStr(args?.text) });
        return r.ok
          ? { ok: true, text: r.line + '\n（对账：' + (r.hit ? '猜中' : '猜错') + '）', hit: r.hit }
          : { ok: false, text: r.reason ?? '没有待对账的推演。' };
      }
      if (action === 'dream') {
        const r = brain.fantasyDream(id, { topic: pickStr(args?.topic), who: pickStr(args?.who) });
        return r.ok
          ? { ok: true, text: '想了一下：' + r.dream.text + '\n（只是想想，没发生）', dream: r.dream }
          : { ok: false, text: r.reason ?? '没什么可想的。' };
      }
      if (action === 'report') {
        const r = brain.fantasyReport(id);
        return {
          ok: true,
          text: [
            '推演 ' + r.runs + ' 次，对账 ' + r.settled + ' 次',
            '猜中率 ' + Math.round(r.hitRate * 100) + '%',
            r.active ? '还挂着：' + r.active.move : '现在没有挂起的推演',
          ].join('\n'),
          stats: r,
        };
      }
      const r = brain.fantasyRun(id, { who: pickStr(args?.who), text: pickStr(args?.text) });
      return {
        ok: true,
        text: [
          r.line,
          r.branches.slice(0, 3).map((b) => '  ' + b.move + '  收益' + b.dp + ' 风险' + b.risk + ' 分' + b.score).join('\n'),
          r.unsure ? '（两条分差太小，她拿不准）' : '（选定：' + (r.pick?.move ?? '') + '）',
        ].join('\n'),
        branches: r.branches,
        pick: r.pick,
        confidence: r.confidence,
      };
    },
  });

  /* ── 6. 时间 / 节日 ─────────────────────────────────── */
  tool({
    name: 'feiyu_calendar',
    description:
      '看鱼脑里的时间与节日：今天几号/周几/几点、今天是什么节日（只知道名字）。'
      + '用户教了意义后，用 teach 记住；她会在当天知道这个日子，但不会编造没学过的意义。'
      + '不访问外部日历服务。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        action: { type: 'string', description: 'today / teach / forget' },
        date: { type: 'string', description: 'YYYY-MM-DD；不填用今天' },
        name: { type: 'string', description: '节日名；不填用今天的节日' },
        meaning: { type: 'string', description: '用户告诉她的意义；teach 必填' },
        recurrence: { type: 'string', description: 'yearly（默认）或 once' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const action = pickStr(args?.action).toLowerCase();
      if (action === 'today') {
        const c = brain.calendarToday(id);
        const f = c.festivals.length
          ? c.festivals.map((x) => `${x.name}${x.meaning ? `：${x.meaning}` : '（只知道名字）'}`).join('；')
          : '今天没有我知道名字的节日';
        return {
          ok: true,
          text: `【时间】${c.timeText}（${c.tz}）\n【今天】${f}`,
          ...c,
        };
      }
      if (action === 'teach') {
        const r = brain.teachCalendar(id, {
          date: pickStr(args?.date),
          name: pickStr(args?.name),
          meaning: pickStr(args?.meaning),
          recurrence: pickStr(args?.recurrence) || 'yearly',
        });
        if (r.ok === false) return { ok: false, code: 'E_ARGS', text: r.error };
        return { ok: true, text: `记住了：${r.name} = ${r.meaning}（${r.recurrence}）`, ...r };
      }
      if (action === 'forget') {
        const r = brain.forgetCalendar(id, { name: pickStr(args?.name) });
        if (r.ok === false) return { ok: false, code: 'E_ARGS', text: r.error };
        return { ok: true, text: `忘了：${r.name}`, ...r };
      }
      return { ok: false, code: 'E_ARGS', text: '❌ action 只能是 today / teach / forget' };
    },
  });

  /* ── 7. 身体动作 ─────────────────────────────────────── */
  tool({
    name: 'feiyu_app',
    description:
      '让她真的动起来：开 App/网页、聚焦窗口、点击、打字、按键、滚动、截屏。'
      + '走真实设备——手机/平板用 adb，电脑用 PowerShell。没有设备返回 E_NO_DEVICE。'
      + '每个动作都留证据；没有证据的动作不算发生。卸载要过临界点+三问；shell 不在工具层开放（太危险）。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        action: { type: 'string', description: 'open_app / open_url / focus / click / type / key / scroll / screenshot（uninstall 桌面端拒绝；shell 需 force）' },
        package: { type: 'string', description: 'Android 包名，例如 com.ss.android.ugc.aweme' },
        target: { type: 'string', description: '电脑上要启动的程序' },
        why: { type: 'string', description: '卸载 Q1：为什么想删' },
        consequence: { type: 'string', description: '卸载 Q3：删了会怎样' },
        x: { type: 'number', description: 'click 时：横坐标' },
        y: { type: 'number', description: 'click 时：纵坐标' },
        delta: { type: 'number', description: 'scroll 时：滚多少（正数向下）' },
        approved: { type: 'boolean', description: '宿主批准了这一下（真人点过同意）' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const action = pickStr(args?.action).toLowerCase();

      if (action === 'uninstall') {
        const r = await brain.requestUninstall(id, pickStr(args?.package), {
          why: pickStr(args?.why),
          fits: true,
          consequence: pickStr(args?.consequence),
        });
        if (r.ok === false) return { ok: false, code: r.code, text: `❌ ${r.reason ?? r.code}` };
        return { ok: true, text: `已卸载 ${args.package}\n证据：${r.evidence}` };
      }

      const map = {
        open: { type: 'open_app', package: pickStr(args?.package), target: pickStr(args?.target), capability: 2 },
        open_app: { type: 'open_app', package: pickStr(args?.package), target: pickStr(args?.target), capability: 2 },
        open_url: { type: 'open_url', url: pickStr(args?.target) || pickStr(args?.package), capability: 2 },
        focus: { type: 'focus', title: pickStr(args?.target), capability: 2 },
        // 点一下、打一段字、按个键、滚一下——这些会真的作用到**当前焦点窗口**，
        // 不是"看一眼"。所以统统一律 OPERATE，而且没 approved 就先干跑。
        click: { type: 'click', x: Number(args?.x), y: Number(args?.y), capability: 2 },
        type: { type: 'type', text: pickStr(args?.target), capability: 2 },
        key: { type: 'key', key: pickStr(args?.target), capability: 2 },
        scroll: { type: 'scroll', delta: Number(args?.delta ?? -3), capability: 2 },
        screenshot: { type: 'screenshot', capability: 1 },
      };
      const act = map[action];
      if (!act) return { ok: false, code: 'E_ARGS', text: '❌ action 只能是 open / open_url / focus / click / type / key / scroll / screenshot / uninstall' };

      // 会真的作用到桌面上的动作，第一次先干跑。
      // 想真的做，再调一次并传 approved: true。
      const approved = args?.approved === true;
      if (act.capability >= 2 && !approved && action !== 'open' && action !== 'open_app') {
        return {
          ok: false,
          code: 'E_NEED_APPROVAL',
          text: `⚠️ 这是干跑：${action} ${JSON.stringify(act).slice(0, 80)}\n`
            + '它会真的作用到你现在的焦点窗口。确认要做，就再调一次并传 approved: true。',
          dryRun: true,
          would: act,
        };
      }

      const r = await brain.execAction(id, act);
      if (r.ok === false) return { ok: false, code: r.code, text: `❌ ${r.reason ?? r.code}` };
      return { ok: true, text: `✔ 做完了（${action}）\n证据：${r.evidence ?? '（无）'}` };
    },
  });

  /* ── 7. 卡片体检 ─────────────────────────────────────── */
tool({
      name: 'feiyu_capability',
      description:
        '告诉脑子"你能用哪些工具"。add 注册一个；detect 扫机器上有什么；want 是她开口要（会记着，要不到会一直要）；approve 是你同意。没注册的能力她不会去试。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'add 注册 / remove 注销 / list 看清单 / detect 看机器上有什么 / want 她开口要 / approve 宿主批准' },
          name: { type: 'string', description: '工具名，例如 send_message / open_url / search' },
          description: { type: 'string', description: '这个工具干什么（一句话）' },
          why: { type: 'string', description: 'want 时：她为什么想要' },
          offers: { type: 'string', description: '这个软件能满足哪些倾向，逗号分隔：stimulation:0.9,consume:0.5（六轴：stimulation/quiet/social/consume/learn/rest）' },
          tags: { type: 'string', description: '这个软件里有什么，逗号分隔：猫,搞笑,美食' },
          label: { type: 'string', description: '人话名字，例如「刷短视频」' },
          steps: { type: ['string', 'array'], description: '做这件事分几步，JSON 数组：["douyin_open","douyin_scroll"] 或 [{tool,label}]' },
          actions: { type: ['string', 'array'], description: '这个软件会哪几手：逗号分隔 open,scroll,like,comment；写了它就会按心情自己挑动作' },
          apps: { type: 'string', description: 'preset 时：leisure / all / 逗号分隔的 bilibili,xiaohongshu,zhihu,weibo,music,book,game' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args) {
        const action = pickStr(args?.action).toLowerCase();
        // 能力表按脑隔离；必须先切到目标脑，否则 add 写到 default，
        // 后面 startPlan 一切到 brainId 就“注册成功但查不到”。
        try { useCapabilityBrain(idOf(args)); } catch { /* 切表失败仍允许 list 走默认表 */ }

        // 看看这台机器上有什么（看，不是动）
        if (action === 'detect') {
          const list = await discover({ already: listCapabilities().map((c) => c.name) });
          return { ok: true, text: describeDiscovery(list) + (list.length ? '\n\n想用哪个就说要（action: want）' : ''), found: list };
        }

        // 她开口要
        if (action === 'want') {
          const r = brain.wantCapability(idOf(args), pickStr(args?.name), { why: pickStr(args?.why) || pickStr(args?.description) });
          if (!r.ok) return fail(r.reason ?? '要说明想要什么');
          return { ok: true, text: `她记下了：想要「${r.name}」（第 ${r.count} 次）` };
        }

        // 宿主批准
        if (action === 'approve') {
          const r = brain.approveWant(idOf(args), pickStr(args?.name));
          if (!r.ok) return fail(r.reason ?? '批准失败');
          return { ok: true, text: `✔ 批准了「${r.name}」——接下来怎么接上，是你代码的事` };
        }

        if (action === 'preset') {
          const r = registerPreset(pickStr(args?.apps) || 'leisure');
          if (!r.ok) return fail('没有可注册的预设' + (r.skipped.length ? '（跳过：' + r.skipped.join(',') + '）' : ''));
          return { ok: true, text: '✔ 注册了 ' + r.added.join('、') + '，现在共 ' + r.total + ' 个' + (r.skipped.length ? '；跳过 ' + r.skipped.join('、') : '') };
        }
        if (action === 'add') {
          const offers = parseOffers(pickStr(args?.offers));
          const tags = pickStr(args?.tags).split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
          const r = registerCapability({
            name: pickStr(args?.name),
            description: pickStr(args?.description),
            label: pickStr(args?.label),
            offers,
            tags,
            steps: parseSteps(args?.steps),
            actions: parseActions(args?.actions),
          });
          if (!r.ok) return fail(r.reason ?? '注册失败');
          return { ok: true, text: '✔ 记住她会用「' + r.name + '」，现在共 ' + r.total + ' 个' };
        }
        if (action === 'remove') {
          const okC = unregisterCapability(pickStr(args?.name));
          return { ok: okC, text: okC ? '✔ 忘了这个能力' : '没这个能力' };
        }
        const list = listCapabilities();
        const wants = brain.listWants(idOf(args)).filter((w) => !w.approved);
        const head = list.length
          ? list.map((c) => `- ${c.name}${c.description ? '：' + c.description : ''}`).join('\n')
          : '还没有注册任何能力。用 action:add 告诉她能用什么，或用 action:detect 看看机器上有什么。';
        if (!wants.length) return { ok: true, text: head };
        return {
          ok: true,
          text: head + '\n\n她想要但还没有的：\n' + wants.map((w) => `- ${w.name}（要了 ${w.count} 次${w.why ? '：' + w.why : ''}）`).join('\n'),
          wants,
        };
      },
    });

    tool({
      name: 'feiyu_intent',
      description:
        '她想做什么。脑子只输出意图（调哪个工具、带什么参数、为什么），不发消息、不点屏幕——'
        + '由你拿到以后去调宿主自己的工具。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '鱼的 id，默认 default' },
          who: { type: 'string', description: '谁说的话' },
          text: { type: 'string', description: '对方说了什么' },
          platform: { type: 'string', description: '哪个平台' },
        },
        additionalProperties: false,
      },
      async execute(args) {
        const b = brain.ensureBrain(idOf(args));
        const it = buildIntent(b, {
          who: pickStr(args?.who),
          text: pickStr(args?.text),
          platform: pickStr(args?.platform),
        });
        return {
          ok: true,
          text: it.intent
            ? '她想调 ' + it.intent.action + '：' + it.intent.why + '\n参数：' + JSON.stringify(it.intent.args) + '\n' + it.note
            : it.note,
          intent: it.intent,
          state: it.state,
          alternatives: it.alternatives,
          capabilities: it.capabilities,
        };
      },
    });

tool({
      name: 'feiyu_plan',
      description:
        '把"想做的事"拆成几步，并且每步做完再想下一步。刷抖音/浏览/多步操作靠这个，'
        + '一次 feiyu_intent 只能表达一步。对外说话的动作由她自己决定（宿主若要拦，在自己的工具里拦）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'start / next / approve / finish / list' },
          goal: { type: 'string', description: 'start 时：她想干什么，例如"刷一会儿抖音"' },
          id: { type: 'string', description: '脑 id（不是计划 id）；计划 id 一律用 planId' },
          brainId: { type: 'string', description: '脑 id（明确写法，和 id 二选一）' },
          planId: { type: 'string', description: '计划 id（start 返回的那个）' },
          result: { type: 'string', description: 'next 时：上一步发生了什么（工具返回的内容）' },
          ok: { type: 'boolean', description: 'next 时：上一步成功没有' },
          outcome: { type: 'string', description: 'finish 时：这一轮的结果' },
          maxSteps: { type: 'number', description: 'start 时：最多拆几步（默认 8）' },
          steps: { type: ['string', 'array'], description: 'start 时：临时给步骤（不给就用能力里声明的）' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args) {
        const action = pickStr(args?.action).toLowerCase();
        const b = brain.ensureBrain(idOf(args));

        if (action === 'start') {
          const r = brain.startPlan(b.id, {
            goal: pickStr(args?.goal),
            maxSteps: Number.isFinite(Number(args?.maxSteps)) ? Number(args.maxSteps) : 8,
            steps: parseSteps(args?.steps),
          });
          if (!r.ok) return fail(r.text ?? r.code, r.code);
          // startPlan 返回的是 { ok, planId, step }，没有 r.plan —— 以前这里读 r.plan.id 直接崩
          return {
            ok: true,
            text: r.text,
            planId: r.planId,
            id: r.planId,
            step: r.step ?? null,
          };
        }

        if (action === 'next') {
          const planId = pickStr(args?.planId);
          const r = brain.nextPlan(b.id, planId, { ok: args?.ok !== false, result: pickStr(args?.result) });
          if (!r.ok) return fail(r.text ?? '没有这个计划 id', r.code);
          return {
            ok: true,
            text: r.text + (r.done ? '' : ''),
            done: Boolean(r.done),
            step: r.step ?? null,
          };
        }

        if (action === 'approve') {
          return fail('审批已取消：这些动作都由她自己决定。要拦请在宿主工具里拦。', 'E_NO_APPROVAL');
        }

        if (action === 'finish') {
          const planId = pickStr(args?.planId) || (String(args?.id ?? '').startsWith('plan_') ? String(args.id) : '');
          return brain.finishPlanFor(b.id, planId, { outcome: pickStr(args?.outcome) });
        }

        const lp = brain.listPlans(b.id);
        return { ok: true, text: '进行中 ' + lp.planIds.length + ' 个计划：' + (lp.planIds.join(', ') || '（无）') };
      },
    });

  tool({
    name: 'feiyu_emotion',
    description: '情绪细节：前因/对象/重评/关系/基线；诊断时调。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '鱼的 id，默认 default' },
          action: { type: 'string', description: 'why 为什么 / toward 对某人 / reappraise 重评 / comfort 哄 / baseline 性情 / temperament 长期脾气 / internal 自己待着时的心情 / propose 别人教情绪词（先问主人）/ confirm 主人确认 / reject 主人拒绝 / proposal 查看待确认 / learn 直接学 / induce 从实例归纳词义 / check 这轮情绪成不成立（E1~E4）/ grudge 记着谁的账 / forgive 放下 / ask 她拿不准的事 / answer 回答她 / inbox 要问你的所有事 / pending 拿不准好坏的事 / settle 给待定的事定性 / retort 怎么回 / outcome 记回法结果' },
          who: { type: 'string', description: 'toward / comfort / reappraise 时：谁' },
          what: { type: 'string', description: 'reappraise 时：想起的哪件事；answer 时：问题的 id' },
          accept: { type: 'boolean', description: 'answer 时：真心的吗（默认 true）' },
          good: { type: 'number', description: 'settle 时：-1 恶意 / 0 中性 / 1 好意' },
          strategy: { type: 'string', description: 'outcome 时：哪种回法（顶回去/冷回/装傻/不理/委屈/记账后再算）' },
          outcome: { type: 'string', description: 'outcome 时：worked 有效 / backfired 翻车' },
          severity: { type: 'number', description: 'retort 时：有多严重（0~1）' },
          audience: { type: 'string', description: 'retort 时：private / group' },
          word: { type: 'string', description: 'learn / induce 时：情绪词，例如 委屈' },
          parent: { type: 'string', description: 'propose 时：从哪个词里分出来的变体（可选，例如 委屈）' },
          sources: { type: ['string', 'array'], description: 'learn 时：这个词从哪学来的，至少两个来源' },
          pad: { type: ['string', 'array'], description: 'learn 时：[-0.7,0.3,-0.6]（愉悦/唤醒/掌控）' },
          cause: { type: 'string', description: 'learn 时：什么引起的' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args) {
        const id = idOf(args);
        const action = pickStr(args?.action).toLowerCase();
        const who = pickStr(args?.who);
        if (action === 'propose') {
          const word = pickStr(args?.word);
          if (!word) return fail('propose 要给 word（例如 委屈）');
          let pad = args?.pad;
          if (typeof pad === 'string') {
            try { pad = JSON.parse(pad); } catch { pad = pad.split(/[,，\s]+/).map(Number); }
          }
          const r = brain.proposeEmotion(id, { word, pad, cause: pickStr(args?.cause), by: who, parent: pickStr(args?.parent) });
          return { ok: r.ok !== false, ...r, text: r.text ?? (r.ok === false ? r.error : '已记下，等主人确认') };
        }
        if (action === 'confirm') {
          const r = brain.confirmEmotionProposal(id, { by: who });
          return { ok: r.ok !== false, ...r, text: r.ok ? `主人确认了，学会「${r.word ?? ''}」` : (r.error ?? '确认失败') };
        }
        if (action === 'reject') {
          const r = brain.rejectEmotionProposal(id, { by: who });
          return { ok: r.ok !== false, ...r, text: r.rejected ? '不记了' : (r.error ?? '没有待确认的词') };
        }
        if (action === 'proposal') {
          const r = brain.emotionProposalOf(id);
          return { ok: true, text: r.pending ? `${r.pending.by} 说「${r.pending.word}」，等 ${r.pending.owner} 确认` : '没有待确认的情绪词', ...r };
        }
        if (action === 'learn') {
          const word = pickStr(args?.word);
          if (!word) return fail('learn 要给 word（例如 委屈）');
          const rawSrc = args?.sources;
          const sources = Array.isArray(rawSrc) ? rawSrc.map(String) : String(rawSrc ?? '').split(/[,，\s]+/).filter(Boolean);
          let pad = args?.pad;
          if (typeof pad === 'string') {
            try { pad = JSON.parse(pad); } catch { pad = pad.split(/[,，\s]+/).map(Number); }
          }
          if (!Array.isArray(pad) || pad.length < 3 || pad.some((x) => !Number.isFinite(Number(x)))) pad = undefined;
          const r = brain.learnEmotion(id, word, {
            pad: pad ? pad.map(Number) : undefined,
            sources,
            cause: pickStr(args?.cause),
          });
          return {
            ok: r.learned !== false,
            learned: r.learned !== false,
            text: r.learned === false ? '没学：' + (r.reason ?? '来源不够') : '学会了情绪词：' + word + '（来源 ' + (r.sources ?? []).join('、') + '）',
            stage: r.stage,
            knownWords: r.knownWords,
          };
        }
        if (action === 'induce') {
          const word = pickStr(args?.word);
          if (!word) return fail('induce 要给 word');
          const r = brain.induceEmotion(id, word);
          return {
            ok: r.induced !== false,
            induced: r.induced !== false,
            text: r.induced === false ? '还没法归纳：' + (r.reason ?? '实例不够') : '她自己归纳出了「' + word + '」：' + (r.definition?.cause ?? ''),
            definition: r.definition ?? null,
          };
        }
        if (action === 'check') {
          const r = brain.emotionValidityOf(id);
          const head = r.ok === true ? '这一轮情绪成立（E1~E4 都齐）' : `这一轮情绪缺 ${r.missing.join('、')}`;
          return {
            ok: r.ok === true,
            text: r.note ? `${head}。${r.note}` : head,
            ...r,
          };
        }
        if (action === 'internal') {
          const r = brain.internalFeel(id);
          return { ok: r.ok !== false, text: r.text, valence: r.valence, causes: r.why ?? [] };
        }
        if (action === 'why') {
          const r = brain.whyFeel(id);
          return { ok: true, text: r.text, causes: r.causes ?? [] };
        }
        if (action === 'toward') {
          const r = brain.moodToward(id, who);
          return { ok: true, text: r.text, p: r.p, hits: r.hits };
        }
        if (action === 'reappraise') {
          const r = brain.reappraise(id, { who, what: pickStr(args?.what) });
          return { ok: r.ok !== false, text: r.text };
        }
        if (action === 'comfort') {
          const r = brain.comfort(id, { who });
          return { ok: true, text: r.text + `（CORT ${r.before} → ${r.after}）`, factor: r.factor };
        }
        if (action === 'grudge') {
          const r = brain.grudges(id);
          return { ok: true, text: r.text + (r.list?.length ? '' : '（先用 observe 记一次冒犯；不是所有得罪都会记账）'), list: r.list };
        }
        if (action === 'forgive') {
          const r = brain.forgivePersonById(id, who, { reason: pickStr(args?.what) });
          return { ok: r.ok, text: r.text };
        }
        if (action === 'pending') {
          const r = brain.pendingOf(id);
          return { ok: true, text: r.text, list: r.list };
        }
        if (action === 'settle') {
          const r = brain.settlePending(id, pickStr(args?.what) || pickStr(args?.who), { good: Number(args?.good ?? 0) });
          return { ok: r.ok, text: r.ok ? r.text : r.text + '（settle 是给 pending 里的事定性，不是消化情绪）' };
        }
        if (action === 'retort') {
          const sev = Number.isFinite(Number(args?.severity)) ? Number(args.severity) : 0.3;
          const r = brain.retortFor(id, { who, text: pickStr(args?.what), severity: sev, audience: pickStr(args?.audience) || 'group' });
          return { ok: true, text: r.text, strategy: r.strategy, tone: r.tone, length: r.length };
        }
        if (action === 'outcome') {
          const r = brain.retortOutcome(id, pickStr(args?.strategy), pickStr(args?.outcome));
          return { ok: r.ok, text: r.text };
        }
        if (action === 'inbox') {
          const r = brain.inbox(id);
          return { ok: true, text: r.text, list: r.list };
        }
        if (action === 'ask') {
          const r = brain.questions(id);
          return { ok: true, text: r.text, list: r.list };
        }
        if (action === 'answer') {
          const qid = pickStr(args?.what) || pickStr(args?.who);
          const r = brain.answerItem(id, qid, {
            accept: args?.accept !== false,
            good: Number(args?.good ?? 0),
          });
          return { ok: r.ok, text: r.text };
        }
        if (action === 'baseline') {
          const r = brain.moodBaseline(id);
          return { ok: true, text: r.text, baseline: r.baseline };
        }
        if (action === 'temperament') {
          const r = brain.temperamentState(id);
          return { ok: true, text: r.text, reactivity: r.reactivity, recovery: r.recovery, samples: r.samples, pendingSamples: r.pendingSamples, nextDriftAt: r.nextDriftAt, lastWhy: r.lastWhy };
        }
        return fail('action 只有 why / toward / reappraise / comfort / baseline / temperament / grudge / forgive / inbox / answer / ask / pending / settle / retort / outcome');
      },
    });

tool({
      name: 'feiyu_act',
      description:
        '她现在想不想动手（now），以及"决定完就干"——把心跳冒出的念头直接开成计划（do）。'
        + 'force 只跳过"她不想动"（念头不够强），跳不过"她没手"（没注册能做的事）——'
        + '没手时强行开，只会得到一堆执行不了的步骤。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '鱼的 id，默认 default' },
          action: { type: 'string', description: 'now 有没有强念头 / do 开计划' },
          dim: { type: 'string', description: 'do 时：六轴之一（stimulation/social/learn/consume/quiet/rest）' },
          maxSteps: { type: 'number', description: 'do 时：最多拆几步（默认 6）' },
          force: { type: 'boolean', description: 'do 时：念头不够强也强行开' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args) {
        const id = idOf(args);
        const action = pickStr(args?.action).toLowerCase();
        if (action === 'now') {
          const r = brain.canActNow(id);
          return { ok: r.ok, text: r.text, dim: r.dim, weight: r.weight, intensity: r.intensity, actionable: r.actionable, code: r.code, thoughtId: r.thoughtId, tool: r.tool, why: r.why, expiresAt: r.expiresAt, remainingMs: r.remainingMs, hasHand: r.hasHand };
        }
        if (action === 'do') {
          const r = brain.actOnThought(id, {
            dim: pickStr(args?.dim),
            maxSteps: Number.isFinite(Number(args?.maxSteps)) ? Number(args.maxSteps) : 6,
            force: args?.force === true,
          });
          if (!r.ok) return fail(r.text ?? r.code, r.code);
          return { ok: true, text: r.text + '\n下一步：' + (r.step?.tool ?? ''), planId: r.planId, step: r.step };
        }
        return fail('action 只有 now / do');
      },
    });

tool({
      name: 'feiyu_pulse',
      description:
        '心跳：每隔一阵问一次"你现在想干什么"。'
        + '冒出的念头会记下来（带强度、会散、会攒），并出现在唤醒段的【念头】里。'
        + '宿主只要每 10 分钟调一次 pulse，她自己就会有想法。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '鱼的 id，默认 default' },
          action: { type: 'string', description: 'pulse 心跳一次（默认）/ initiate 主动发起（想找谁说话）/ list 看她现在想什么 / done 去做（清掉并冷却）/ drop 不想了' },
          scene: { type: 'string', description: '场景：idle / working / late_night / alone / upset / happy' },
          thoughtId: { type: 'string', description: 'done / drop 时：哪个念头' },
        },
        required: [],
        additionalProperties: false,
      },
      async execute(args) {
        const id = idOf(args);
        const action = pickStr(args?.action).toLowerCase() || 'pulse';
        if (action === 'list') {
          const t = brain.thoughts(id);
          return { ok: true, text: t.line ? '她这会儿在想：' + t.line : '心里没什么念头。', thought: t.top };
        }
        if (action === 'initiate') {
          const i = brain.initiativeFor(id);
          if (!i) return { ok: true, initiative: null, text: '这会儿没有想找的人。' };
          return {
            ok: true, initiative: i, hasHand: i.hasHand,
            text: `想找 ${i.who}：${i.why}（${i.hasHand ? '有手，可以发' : '没有手，只能想'}）`,
          };
        }
        if (action === 'done') {
          const r = brain.thoughtDone(id, pickStr(args?.thoughtId));
          return { ok: r.ok, text: r.ok ? '✔ 去做了——接下来 40 分钟不会又想起这件事' : '没这条念头' };
        }
        if (action === 'drop') {
          const r = brain.thoughtDropped(id, pickStr(args?.thoughtId));
          return { ok: r.ok, text: r.ok ? '✔ 想了一下，算了' : '没这条念头' };
        }
        const r = brain.pulse(id, { scene: pickStr(args?.scene) });
        const opts = Array.isArray(r.want?.options) ? r.want.options : [];
        const optText = opts.length > 1
          ? '\n可选：' + opts.map((o, i) => (i + 1) + '. ' + o.label).join('  ')
          : '';
        return {
          ok: true,
          pulsed: r.pulsed,
          text: r.pulsed
            ? '💭 ' + r.thoughtLine + '（' + r.reason + '）' + optText
            : '（没冒出念头）' + r.reason,
          boredom: r.boredom,
          thought: r.thought ?? null,
          dispatch: r.dispatch ?? null,
          mode: r.want?.mode ?? null,
          options: opts,
        };
      },
    });

  tool({
    name: 'feiyu_mind',
    description: '心里挂着的事（期待/惦记）；诊断时调。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'expect 记期待 / fulfill 兑现 / open 挂一件事 / close 了结 / list 看心里有什么' },
          who: { type: 'string', description: '谁答应的 / 跟谁有关' },
          what: { type: 'string', description: '答应了什么 / 惦记什么' },
          topic: { type: 'string', description: 'close 时：了结哪件' },
          dueAt: { type: 'number', description: 'expect 时：什么时候该兑现（毫秒时间戳）' },
          waitDays: { type: 'number', description: 'expect 时：没给 dueAt 就等几天（默认 3）' },
          weight: { type: 'number', description: 'open 时：有多惦记（0~1）' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args) {
        const action = pickStr(args?.action).toLowerCase();
        const id = idOf(args);
        if (action === 'expect') {
          const r = brain.expectFrom(id, {
            who: pickStr(args?.who),
            what: pickStr(args?.what),
            dueAt: Number(args?.dueAt) || 0,
            waitDays: Number(args?.waitDays) || 3,
          });
          if (!r.ok) return fail(r.reason ?? '记不下');
          return { ok: true, text: '✔ 记住了：' + (r.who || '有人') + ' 答应了「' + r.what + '」' };
        }
        if (action === 'fulfill') {
          const r = brain.fulfillFrom(id, { who: pickStr(args?.who), what: pickStr(args?.what) });
          if (!r.ok) return fail(r.reason ?? '没有对应的期待');
          return { ok: true, text: '✔ 兑现了：「' + r.what + '」' };
        }
        if (action === 'open') {
          const r = brain.thinkAbout(id, { topic: pickStr(args?.what), who: pickStr(args?.who), weight: Number(args?.weight) || 0.5 });
          if (!r.ok) return fail(r.reason ?? '记不下');
          return { ok: true, text: '✔ 惦记上了：「' + r.topic + '」（第 ' + r.thinkCount + ' 次想到）' };
        }
        if (action === 'close') {
          const r = brain.settleThread(id, { topic: pickStr(args?.topic) || pickStr(args?.what) });
          if (!r.ok) return fail(r.reason ?? '没在惦记');
          return { ok: true, text: '✔ 放下了：「' + r.topic + '」' };
        }
        const m = brain.mindOf(id);
        const parts = [];
        if (m.expecting.length) parts.push('还在等：' + m.expecting.map((e) => (e.who || '有人') + '答应「' + e.what + '」还有 ' + e.leftDays + ' 天').join('；'));
        if (m.unmet.length) parts.push('落空了：' + m.unmet.map((e) => '「' + e.what + '」等了 ' + (e.waitedDays ?? '?') + ' 天').join('；'));
        if (m.threads.length) parts.push('惦记着：' + m.threads.map((t) => '「' + t.topic + '」' + Math.round(t.weight * 100) + '%').join('；'));
        return { ok: true, text: parts.length ? parts.join('\n') : '心里没挂着什么。', mind: m };
      },
    });

              tool({
    name: 'feiyu_coldstart',
    description:
      '冷启动：从她的人设卡矛盾里出两难题（questions），主人答完交回来（submit）。'
      + '同一张卡只会出一组题；换卡才重出。这是新鱼长出"初始倾向"的唯一入口。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        action: { type: 'string', enum: ['questions', 'submit'], description: 'questions 出题 / submit 交答案' },
        answers: {
          type: ['string', 'array'],
          description: 'submit 时：[{"scene":"题面","answer":"她的回答"}]，不是字符串数组',
        },
        model: { type: 'string', description: '这一轮用的模型名（可选）' },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      const action = pickStr(args?.action) || 'questions';
      if (action === 'questions') {
        const r = brain.coldStartFor(idOf(args));
        const lines = r.dilemmas.map((d, i) => `${i + 1}. ${d.ask}`);
        return {
          ok: true, action, cached: r.cached, dilemmas: r.dilemmas,
          text: r.dilemmas.length ? '冷启动题（同一张卡只出一次）：\n' + lines.join('\n') : '这张卡没有可用的矛盾点。',
        };
      }
      const asArr = (v) => {
        if (Array.isArray(v)) return v;
        if (typeof v === 'string') {
          try { const p = JSON.parse(v); return Array.isArray(p) ? p : null; } catch { return null; }
        }
        return null;
      };
      const answers = asArr(args?.answers);
      if (!answers) {
        return fail('answers 应为 [{"scene":"题面","answer":"她的回答"}]（数组或 JSON 字符串），不是普通字符串数组。', 'E_ARGS');
      }
      const r = brain.absorbColdStartFor(idOf(args), { answers, model: pickStr(args?.model) });
      if (!r.ok) return fail(r.text, 'E_ARGS');
      return { ok: true, action, added: r.added, invalid: r.invalid ?? 0, total: r.total, text: r.text };
    },
  });

  tool({
    name: 'feiyu_think',
    description: '这一轮她该带着哪几条思维经验（宿主没把唤醒整段拼进 prompt 时单独取）。只读，不改脑。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        text: { type: 'string', description: '对方这句话 / 当前场景' },
        draft: { type: 'string', description: '可选自检：传草稿才审（返回 pass/revise）；不传就正常给这一轮的思考' },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      const draft = pickStr(args?.draft);
      if (draft) {
        const rv = brain.reviewFor(idOf(args), { draft, scene: pickStr(args?.text) });
        return { ok: rv.ok, verdict: rv.verdict, conflicts: rv.conflicts, text: rv.text };
      }
      const r = brain.thinkFor(idOf(args), pickStr(args?.text));
      if (!r.hits) {
        try {
          // 只有"真的一条经验都没有"才回冷启动题；老鱼只是这轮没匹配上，别乱出题
          const m = brain.thinkingOf(idOf(args)).metrics;
          if (m.active > 0) return { ok: true, text: r.text, hits: 0 };
          const c = brain.coldStartFor(idOf(args));
          if (c.dilemmas.length) {
            const lines = c.dilemmas.map((d, i) => `${i + 1}. ${d.ask}`);
            return {
              ok: true, hits: 0, coldStart: true, dilemmas: c.dilemmas,
              text: '还没有经验。先用冷启动问她这几题（答完用 feiyu_coldstart submit 交回）：\n' + lines.join('\n'),
            };
          }
        } catch { /* 出不了题就回原样 */ }
      }
      return { ok: true, text: r.text, hits: r.hits };
    },
  });

  tool({
    name: 'feiyu_learn',
    description:
      '学一轮：把"她原本会说的（草稿）"和"最后真说出去的（终稿）"一起交回来，她从中抽一条经验。'
      + '草稿和终稿一样就不产生经验。这是她长脑子的入口。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        draft: { type: 'string', description: '模型按人设先写的草稿' },
        final: { type: 'string', description: '真正发出去的终稿（可能被主人改过）' },
        scene: { type: 'string', description: '当时的场景 / 对方说了什么' },
        who: { type: 'string', description: '对方是谁' },
        model: { type: 'string', description: '这一轮用的模型名' },
        signal: { type: 'string', description: 'edited / followUp / ok' },
        term: { type: 'string', description: '教一个概念：词（和 draft/final 二选一）' },
        definition: { type: 'string', description: '概念的定义' },
        why: { type: 'string', description: '为什么重要 / 什么时候用' },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      const term = pickStr(args?.term);
      if (term) {
        const r = brain.learnNewConcept(idOf(args), term, {
          definition: pickStr(args?.definition),
          why: pickStr(args?.why),
          source: 'taught',
          who: pickStr(args?.who),
        });
        return { ok: r.ok !== false, status: 'concept', text: r.ok === false ? (r.reason ?? '没记住') : '记住了：' + term, concept: r.concept };
      }
      const sig = pickStr(args?.signal);
      const fb = sig ? { signal: sig } : {};
      const r = brain.learnTurn(idOf(args), {
        draft: pickStr(args?.draft),
        final: pickStr(args?.final),
        scene: pickStr(args?.scene),
        who: pickStr(args?.who),
        model: pickStr(args?.model),
        feedback: fb,
      });
      return { ok: true, status: r.status, text: r.text, saved: r.saved, metrics: r.metrics };
    },
  });

  tool({
    name: 'feiyu_migrate',
    description:
      '换模型前后用：action=plan 拿她自己的旧案例去回放；action=submit 交回新模型回答，'
      + '由主人抽检或弱信号判定（same / not-her / better）；没有判据只标 unjudged，不自判；action=status 看迁移结果。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        action: { type: 'string', enum: ['plan', 'submit', 'status'], description: 'plan / submit / status' },
        model: { type: 'string', description: '新模型名' },
        answers: { type: ['string', 'array'], description: 'submit 时：[{id, answer}] 或 JSON 字符串' },
        verdicts: { type: ['string', 'array'], description: 'submit 时：[{id, verdict: same|not-her|better}]' },
        signals: { type: ['string', 'array'], description: 'submit 时：[{id, continued, askedAgain, ownerRewrote}]' },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      const action = pickStr(args?.action, 'plan') || 'plan';
      if (action === 'status') {
        const r = brain.thinkingOf(idOf(args));
        return { ok: true, text: r.text, metrics: r.metrics, profile: r.profile };
      }
      const asArr = (v) => {
        if (Array.isArray(v)) return v;
        if (typeof v === 'string') {
          try { const p = JSON.parse(v); return Array.isArray(p) ? p : null; } catch { return null; }
        }
        return v == null ? [] : null;
      };
      const answers = asArr(args?.answers);
      const verdicts = asArr(args?.verdicts);
      const signals = asArr(args?.signals);
      if (!answers || !verdicts || !signals) {
        return fail(
          'answers / verdicts / signals 必须是数组或 JSON 字符串。\n'
          + 'answers 例：[{"id":"exp_xxx","answer":"她会怎么说"}]\n'
          + 'verdicts 例：[{"id":"exp_xxx","verdict":"same"}]（same / not-her / better）',
          'E_ARGS',
        );
      }
      const r = brain.migrateFor(idOf(args), {
        action,
        model: pickStr(args?.model),
        answers,
        verdicts,
        signals,
      });
      if (action === 'plan') {
        return { ok: true, text: r.text, cases: r.cases, model: r.model, judge: r.judge };
      }
      return { ok: true, text: r.text, retire: r.retire, keep: r.keep, observe: r.observe, unjudged: r.unjudged, report: r.report };
    },
  });

  tool({
    name: 'feiyu_starmap',
    description: '星图彩蛋：听见「超级大肥鱼星图」开一次（三次用完销毁）；诊断时调。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '脑 id，默认 default' },
        action: { type: 'string', enum: ['open', 'status'], description: 'open 开图 / status 查次数' },
        preview: { type: 'boolean', description: 'open 时：只预览，不计次（默认 false）' },
        open: { type: 'boolean', description: 'open 时：开完用默认浏览器打开（默认 true；false 只返回路径）' },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      const id = idOf(args);
      const action = String(args?.action ?? 'open').toLowerCase();

      if (action === 'status') {
        const st = brain.starmapStatus(id);
        return { ok: true, text: st.text, used: st.used, left: st.left, destroyed: st.destroyed };
      }

      const r = brain.starmapOpen(id, { preview: args?.preview === true });
      const opened = r.ok && args?.open !== false ? openInBrowser(r.path) : false;
      return {
        ok: r.ok,
        text: r.text + (opened ? '\n已用默认浏览器打开。' : ''),
        path: r.path ?? null,
        opened,
        nodes: r.nodes ?? 0,
        used: r.used ?? 0,
        left: r.left ?? 0,
        destroyed: r.destroyed === true,
      };
    },
  });

  tool({
    name: 'feiyu_lint',
    description: '体检人设卡（只读）；诊断时调。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '卡的全文；不填就读当前角色卡文件' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const raw = pickStr(args?.text);
      let text = raw;
      if (!text) {
        let card = brain.resolveRoleCard();
        if (!card?.text) {
          // 用 cardText 出生、没有卡文件的鱼，读存档里那份
          const snap = brain.snapshot(idOf(args));
          if (snap?.cardText) card = { name: snap.roleCard ?? '（存档里的卡）', text: snap.cardText };
        }
        if (!card?.text) return fail('没有现成的卡可读；把卡内容贴进 text 参数，或先建一张卡（npx feiyu status 有引导）');
        text = card.text;
      }
      const r = brain.lintCard(text);
      const lines = [
        `可抽成命题 ${r.units} 条：${Object.entries(r.byKind).map(([k, v]) => `${k} ${v}`).join(' / ') || '无'}`,
        `被忽略 ${r.dropped.length} 行`,
        '',
        '命题预览：',
        ...r.preview.map((x) => `  ${x}`),
      ];
      if (r.suggestSplit.length) {
        lines.push('', `⚠️ 有 ${r.suggestSplit.length} 行更像操作手册，建议拆出人设：`);
        for (const s of r.suggestSplit.slice(0, 8)) lines.push(`  · ${s.text}`);
      }
      if (r.dropped.length) {
        lines.push('', `被忽略 ${r.dropped.length} 行（原文 + 原因）：`);
        for (const d of r.dropped.slice(0, 12)) lines.push(`  · [${d.reason}] ${d.text}`);
      }
      return { ok: true, text: lines.join('\n'), report: r };
    },
  });

  /* ── 8. 存档 / 回滚 ─────────────────────────────────── */
  tool({
    name: 'feiyu_snapshot',
    description: '存档/回滚/列快照；只在需要时调。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        action: { type: 'string', description: 'save（默认）/ restore / list' },
        name: { type: 'string', description: '快照名；不填就用时间戳' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const action = (pickStr(args?.action, 'save')).toLowerCase();
      const name = pickStr(args?.name);

      if (action === 'list') {
        const list = brain.listSnapshots(id);
        if (!list.length) return { ok: true, text: '还没有快照。' };
        return {
          ok: true,
          text: ['快照（新的在前）：', ...list.map((s) => `  ${s.name}  ${(s.size / 1024).toFixed(1)} KB`)].join('\n'),
          snapshots: list,
        };
      }
      if (action === 'restore') {
        const r = brain.restoreBrain(id, name);
        if (!r.ok) {
          return { ok: false, code: 'E_RESTORE', text: `❌ ${r.reason}${r.available?.length ? `\n可用：${r.available.join(', ')}` : ''}` };
        }
        return { ok: true, text: `已退回 ${r.restored}\n体检：${r.check.verdict}`, check: r.check };
      }
      const r = brain.snapshotBrain(id, name);
      return { ok: true, text: `已存档：${r.name}\n${r.file}` };
    },
  });

  /* ── 9. 日记：她自己的心房 ───────────────────────────── */
  tool({
    name: 'feiyu_diary',
    description: '她的日记：digest/write/read/list；不是给用户看的汇报。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '鱼的 id，默认 default' },
        action: { type: 'string', description: 'digest（默认）/ write / read / list' },
        date: { type: 'string', description: 'YYYY-MM-DD，默认今天' },
        text: { type: 'string', description: 'write 时的日记正文' },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const id = idOf(args);
      const action = (pickStr(args?.action, 'digest')).toLowerCase();
      const date = pickStr(args?.date);

      if (action === 'write') {
        const r = brain.writeDiary(id, { date, text: pickStr(args?.text) });
        if (!r.ok) return fail(r.reason);
        return {
          ok: true,
          text: [
            `${r.date} 的日记存好了（${r.chars} 字${r.mood ? `，心情 ${r.mood}` : ''}）`,
            r.file,
            r.moodAdded ? '（正文里没写心情，替她补了一行）' : '',
          ].filter(Boolean).join('\n'),
          date: r.date,
          mood: r.mood,
        };
      }

      if (action === 'read') {
        const r = brain.readDiary(id, date);
        if (!r) return { ok: false, code: 'E_NO_DIARY', text: `${date || '今天'}还没有日记。` };
        return { ok: true, text: r.text, date: r.date };
      }

      if (action === 'list') {
        const list = brain.listDiary(id);
        if (!list.length) return { ok: true, text: '还没写过日记。' };
        return {
          ok: true,
          text: [`写过 ${list.length} 天：`, ...list.slice(0, 20).map((d) => `  ${d.date}  ${(d.size / 1024).toFixed(1)} KB`)].join('\n'),
          days: list,
        };
      }

      // digest
      const d = brain.diaryDigest(id, date);
      return {
        ok: true,
        text: [
          `【${d.date} 的素材】经历 ${d.episodes} 条，见了 ${d.people.length ? d.people.join('、') : '没人'}，心情 ${d.mood || '平静'}`,
          '',
          d.draft,
          '',
          `👉 ${d.hint}`,
        ].join('\n'),
        digest: d,
      };
    },
  });

  /* ── 配置检查（不注册工具，只打一行日志）───────────── */
  try {
    // 诊断日志不能 ensureBrain：snapshot 会 birth，新用户第一次启动就被默认卡占住。
    if (brain.hasBrain(conf.brainId)) {
      const s = brain.snapshot(conf.brainId);
      ctx.logger?.info?.(`[feiyu-brain] ${s.id} · ${s.roleCard} · ${s.weights.count} 条命题 · ${s.styleName}`);
    } else {
      ctx.logger?.warn?.('[feiyu-brain] 还没有角色卡，工具会提示你配置（见 docs/MIGRATION.md）');
    }
  } catch {
    ctx.logger?.warn?.('[feiyu-brain] 还没有角色卡，工具会提示你配置（见 docs/MIGRATION.md）');
  }

  /* ── 运行时自检：装上了不代表能用，留痕别静默 ── */
  const warnings = [];
  try {
    const major = Number(String(process.version).replace(/^v/, '').split('.')[0]);
    if (!(major >= 20)) warnings.push(`Node ${process.version} 低于要求（>=20）`);
  } catch { /* 忽略 */ }

  try {
    const dir = (brain.dataDir && brain.dataDir()) || conf.dataDir || (process.env.HOME || process.env.USERPROFILE || '.');
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-probe');
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
  } catch (e) {
    warnings.push('数据目录不可写：' + (e?.message ?? e));
  }

  if (!registeredCount) warnings.push('一个工具都没注册（tools 配置可能把全部排除了）');

  try {
    // stuckOf 也会 ensureBrain；没有脑时跳过启动自检，不能替用户出生。
    if (brain.hasBrain(conf.brainId)) {
      const st = brain.stuckOf(conf.brainId);
      if (st?.stuck) warnings.push('她当前卡着：' + st.text);
    }
  } catch { /* 忽略 */ }

  if (warnings.length) {
    try { ctx.logger?.warn?.('[feiyu-brain] 自检：' + warnings.join(' | ')); } catch { /* 忽略 */ }
    try {
      if (Array.isArray(ctx.contractWarnings)) ctx.contractWarnings.push(...warnings);
      else if (ctx && typeof ctx === 'object') ctx.contractWarnings = warnings;
    } catch { /* 宿主不给挂就算了 */ }
  }
}

export { BODY_KINDS };

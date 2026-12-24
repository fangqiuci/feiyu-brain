// HTTP 边车：让任何语言都能用这颗脑。
//
// AstrBot 是 Python，脑是 Node。以前只能每条消息 spawn 一个 node（100~300ms 冷启动），
// 现在起一个常驻进程，Python 侧三行就接上了：
//
//   r = requests.post('http://127.0.0.1:7788/wake',
//                     json={'id':'default','sender':who,'text':msg})
//
// 零依赖，只用 node:http。默认只绑 127.0.0.1。
//
// 安全：
//   · 默认只监听本机回环，外网连不上
//   · 设了 token 就必须带 x-feiyu-token 头
//   · 没设 token 时，只允许本机来源（remoteAddress 是回环）

import http from 'node:http';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function readBody(req, { limit = 1_000_000 } = {}) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let tooLarge = false;
    req.on('data', (c) => {
      if (tooLarge) return;
      size += c.length;
      if (size > limit) {
        tooLarge = true;
        // 不要 destroy：先让上层回 413，再把剩下的流排掉
        req.resume();
        reject(Object.assign(new Error('请求体超过 1MB'), { code: 'E_TOO_LARGE' }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error(`JSON 解析失败：${e.message}`)); }
    });
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  // 面板路由返回 { __html }：直接发 HTML，别把它 JSON 化（以前浏览器打开是一串 JSON）
  if (obj && typeof obj.__html === 'string') {
    res.writeHead(code, {
      'content-type': 'text/html; charset=utf-8',
      'content-length': Buffer.byteLength(obj.__html),
      'cache-control': 'no-store, max-age=0',
    });
    res.end(obj.__html);
    return;
  }
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store, max-age=0',
  });
  res.end(body);
}

const isLocal = (req) => {
  const ip = req.socket.remoteAddress ?? '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
};

/**
 * Origin 校验（审查报告 B1）。
 *
 * 只看 remoteAddress 是不够的：**任何网页从浏览器发起的请求，源地址也是 127.0.0.1**。
 * 所以必须看 Origin——只放行本机页面和命令行工具（没有 Origin 头）。
 */
function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // curl / python requests 不发 Origin
  try {
    const u = new URL(origin);
    // 手机/局域网同源页面：Origin 的 host:port 和请求的 Host 一致
    // 只放行“这个服务自己”的源，不放开任意局域网网页
    if (u.host && req.headers.host && u.host === req.headers.host) return true;
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]';
  } catch {
    return false;
  }
}

function corsHeaders(origin = '') {
  return {
    'access-control-allow-origin': origin || 'http://127.0.0.1',
    'access-control-allow-headers': 'content-type,x-feiyu-token',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    vary: 'Origin',
  };
}

const LOCAL_ORIGIN_HEADERS = corsHeaders();

/**
 * 造一个边车（不启动）。
 *
 * @param {object} brain  index.js 的命名空间
 * @param {object} opts
 * @param {string} [opts.token]   设了就要求 x-feiyu-token
 * @param {string} [opts.id]      默认鱼 id
 */
export const ROUTE_LIST = [
  'GET /', 'GET /starmap', 'GET /health', 'GET /status', 'GET /version', 'GET /identity', 'GET /verify',
  'GET /expression', 'GET /expression/providers',
  'POST /init', 'POST /wake', 'POST /observe', 'POST /feel', 'POST /say',
    'POST /role',
  'POST /diary', 'POST /migrate', 'POST /snapshot',
  'POST /emotion',
  'POST /calendar',
  'GET /stuck',
  'POST /starmap',
  'GET /adapters',
  'POST /chat',
  'POST /coldstart',
  'POST /think',
  'POST /learn',
  'POST /think/migrate',
  'POST /virtue',
  'POST /fantasy',
  'POST /act',
  'POST /pulse', 'POST /mind', 'POST /capability', 'POST /trial', 'POST /intent', 'POST /plan',
];

export function createServer(brain, { token = '', id = 'default' } = {}) {
  const routes = {
    'GET /health': async () => ({ ok: true, name: 'feiyu-brain', id }),
    // 新宿主拿到的是空目录——没有建卡入口的话，它连鱼都养不出来。
    'POST /init': async (_q, body) => {
      // 新下载没有 roles/*.md：默认卡直接出生，别让 /init 空卡把新用户挡在门外
      const targetId = body.id ?? id;
      if (!body.cardText) {
        const b = brain.ensureBrain(targetId);
        return { ok: true, id: b.id, roleCard: b.roleCard, units: b.persona?.units?.length ?? 0, default: true, existing: brain.hasBrain(targetId) };
      }
      // 老鱼保护：已有脑时 /init 带卡不覆盖，换卡走 /role
      if (brain.hasBrain(targetId)) {
        const b = brain.ensureBrain(targetId);
        return { ok: true, id: b.id, roleCard: b.roleCard, units: b.persona?.units?.length ?? 0, existing: true, replaced: false };
      }
      const r = brain.createBrain({
        id: targetId,
        cardText: String(body.cardText),
        cardName: body.cardName ?? '鱼',
        traitsOverride: body.traitsOverride ?? undefined,
      });
      // createBrain 返回的是 { id, brain, wake, ... }，之前我按 traits/units 取，取了个空
      const b = r?.brain ?? null;
      return { ok: true, id: targetId, units: b?.persona?.units?.length ?? 0, traits: b?.persona?.traits ?? null };
    },

    // 老鱼换卡：只换人格，不碰记忆/关系/情绪
    'POST /role': async (_q, body) => {
      const cardText = String(body.cardText ?? '').trim();
      if (!cardText) return { ok: false, code: 'E_CARD', text: '要给 cardText' };
      return brain.importRoleCard(body.id ?? id, cardText, { name: body.cardName ?? body.name ?? 'imported', source: 'http' });
    },

    'GET /status': async (q) => ({ ...brain.snapshot(q.id ?? id), thinking: brain.thinkingOf(q.id ?? id).metrics }),

    // 情绪表达：前端问"这张脸、这把声音怎么摆"。只读投影，永远不写回脑。
    // provider 缺省 generic（语义层）；不认识的就按 generic 返回，不报错。
    'GET /expression': async (q) => {
      let map = null;
      if (q.map) {
        try { map = JSON.parse(q.map); } catch { return { ok: false, code: 'E_MAP', text: 'map 不是合法 JSON' }; }
      }
      return brain.expressionOf(q.id ?? id, { provider: q.provider ?? 'generic', map });
    },
    // 给接前端的人看：这版支持哪些 provider、默认认哪些表情
    'GET /expression/providers': async () => brain.expressionProviders(),
    // 面板：一扇窗。星图和面板现在是同一个 UI，只是默认落在人设面板。
    'GET /': async (q) => {
      const bid = q.id ?? id;
      try {
        const s = brain.starmapOpen(bid, { preview: true });
        if (s?.ok && s.path) return { __html: fs.readFileSync(s.path, 'utf8') };
      } catch { /* 没卡/星图不可用时退回简版面板 */ }
      const { renderPanel } = await import('./panel.mjs');
      return { __html: renderPanel(brain, bid) };
    },
    'GET /starmap': async (q) => {
      const bid = q.id ?? id;
      try {
        const s = brain.starmapOpen(bid, { preview: true });
        if (s?.ok && s.path) return { __html: fs.readFileSync(s.path, 'utf8') };
        return { __html: `<!doctype html><meta charset="utf-8"><title>星图未开</title><body style="background:#030812;color:#dfeaf4;font:16px sans-serif;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><div style="font-size:32px">✦</div><p>${String(s?.text ?? '星图还没开').replace(/[<>&]/g, '')}</p><p><a href="/" style="color:#8fe4ff">回人设面板</a></p></div></body>` };
      } catch (e) {
        return { __html: `<!doctype html><meta charset="utf-8"><title>星图未开</title><body style="background:#030812;color:#dfeaf4;font:16px sans-serif;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><p>${String(e?.message ?? e).replace(/[<>&]/g, '')}</p><p><a href="/" style="color:#8fe4ff">回人设面板</a></p></div></body>` };
      }
    },
    'GET /version': async () => {
      const pkg = require('../package.json');
      return { version: pkg.version, name: pkg.name };
    },

    'POST /wake': async (_q, body) => {
      const text = brain.wakeLine(body.id ?? id, {
        sender: body.sender ?? '',
        who: body.sender ?? '',
        text: body.text ?? '',
        scene: body.scene ?? undefined,
        isAtMe: body.isAtMe === true,
        audience: body.audience ?? undefined,
      }, {
        ...(Array.isArray(body.sections) ? { sections: body.sections } : {}),
        ...(Number.isFinite(Number(body.budget)) ? { budget: Number(body.budget) } : {}),
      });
      return { ok: true, text, chars: text.length };
    },

    'POST /observe': async (_q, body) => {
      if (!body.text) return { ok: false, code: 'E_ARGS', text: 'text 不能为空' };
      const app = body.app ?? '';
      const r = brain.observe(body.id ?? id, {
        who: body.who ?? '',
        text: String(body.text),
        what: String(body.text).slice(0, 80),
        feel: body.feel ?? '',
        via: app ? `app:${app}` : 'http',
        ...(app ? { app, kind: body.kind ?? '', reaction: Number(body.reaction) || 0 } : {}),
        ...(Number.isFinite(Number(body.valence)) ? { valence: Number(body.valence), intensity: Number(body.intensity) || 0.5 } : {}),
      }, { evolve: body.evolve !== false });
      return {
        ok: true,
        consistent: r.consistent?.length ?? 0,
        conflicting: r.conflicting?.length ?? 0,
        evolved: r.evolved,
        shadow: r.shadow === true,
      };
    },

    'POST /feel': async (_q, body) => brain.feel(body.id ?? id, {
      valence: Number(body.valence) || 0,
      intensity: Number.isFinite(Number(body.intensity)) ? Number(body.intensity) : 0.5,
      what: body.what ?? '',
      who: body.who ?? '',
      deedKind: body.deedKind ?? '',
    }),

    // ── 2.x 的心智：非 DSH 的宿主也得能用 ──────────────────
    //
    // 之前这些只有 DSH 工具能调，边车一个都没有——
    // 等于"换个宿主就只剩 2.0 之前的功能"。

    // 2.7–2.9 的能力全都要能从 HTTP 调 —— 不然 Python 宿主只有半套脑子
    'POST /calendar': async (_q, body) => {
      const id = body.id ?? 'default';
      const action = String(body.action ?? 'today').toLowerCase();
      if (action === 'today') return brain.calendarToday(id);
      if (action === 'teach') return brain.teachCalendar(id, {
        date: body.date ?? '',
        name: body.name ?? '',
        meaning: body.meaning ?? '',
        recurrence: body.recurrence ?? 'yearly',
      });
      if (action === 'forget') return brain.forgetCalendar(id, { name: body.name ?? '' });
      return { ok: false, code: 'E_ACTION', text: 'action 只有 today / teach / forget' };
    },

    'POST /emotion': async (_q, body) => {
      const id = body.id ?? 'default';
      const action = String(body.action ?? 'why').toLowerCase();
      const who = body.who ?? '';
      if (action === 'why') return brain.whyFeel(id);
      if (action === 'toward') return brain.moodToward(id, who);
      if (action === 'baseline') return brain.moodBaseline(id);
      if (action === 'temperament') return brain.temperamentState(id);
      if (action === 'reappraise') return brain.reappraise(id, { who, what: body.what ?? '', valence: Number(body.valence ?? -0.3) });
      if (action === 'comfort') return brain.comfort(id, { who });
      if (action === 'propose') return brain.proposeEmotion(id, { word: body.word ?? '', pad: body.pad, cause: body.cause ?? '', by: who });
      if (action === 'confirm') return brain.confirmEmotionProposal(id, { by: who });
      if (action === 'reject') return brain.rejectEmotionProposal(id, { by: who });
      if (action === 'proposal') return brain.emotionProposalOf(id);
      if (action === 'grudge') return brain.grudges(id);
      if (action === 'forgive') return brain.forgivePersonById(id, who, { reason: body.reason ?? '' });
      if (action === 'inbox') return brain.inbox(id);
      if (action === 'ask') return brain.questions(id);
      if (action === 'answer') return brain.answerItem(id, body.qid ?? body.what ?? '', { accept: body.accept !== false, good: Number(body.good ?? 0) });
      if (action === 'pending') return brain.pendingOf(id);
      if (action === 'settle') return brain.settlePending(id, body.qid ?? body.what ?? '', { good: Number(body.good ?? 0) });
      if (action === 'retort') return brain.retortFor(id, { who, text: body.text ?? body.what ?? '', severity: Number(body.severity ?? 0.3), audience: body.audience ?? 'group' });
      if (action === 'outcome') return brain.retortOutcome(id, body.strategy ?? '', body.outcome ?? '');
      return { ok: false, code: 'E_ACTION', text: 'action 只有 why/toward/baseline/temperament/reappraise/comfort/propose/confirm/reject/proposal/grudge/forgive/inbox/ask/answer/pending/settle/retort/outcome' };
    },

    'GET /stuck': async (q) => brain.stuckOf(q.id ?? 'default'),

    'GET /adapters': async () => {
      const { providers } = await import('./chat.mjs');
      return providers();
    },

    'POST /chat': async (_q, body) => {
      const text = String(body.text ?? '').trim();
      const hasMessages = Array.isArray(body.messages) && body.messages.length > 0;
      // 空消息不要进模型调用：新用户误发一个空 body，不该卡到网络超时
      if (!text && !hasMessages) {
        return { ok: false, code: 'E_ARGS', text: '要给 text 或 messages（空消息不调模型）' };
      }
      // 宿主自己的模型接进来：脑注入状态，适配器负责调模型，可选回写学习
      const { chat } = await import('./chat.mjs');
      try {
        return await chat(body.id ?? id, {
          who: body.who ?? body.sender ?? '',
          text,
          provider: body.provider ?? 'openai',
          model: body.model ?? '',
          apiKey: body.apiKey,
          baseUrl: body.baseUrl,
          messages: body.messages,
          final: body.final,
          scene: body.scene,
          budget: body.budget,
          timeoutMs: body.timeoutMs,
        });
      } catch (e) {
        // 没配模型/密钥是"还没接好"，不是服务端故障：别回 500，
        // 给宿主一句能照做的话（以前这里直接 500 + "fetch failed"，排查全靠猜）。
        return {
          ok: false,
          code: 'E_CHAT',
          text: '调模型失败：' + String(e?.message ?? e)
            + '。检查 provider / model / apiKey / baseUrl；本地宿主见 docs/HOSTS.md。',
        };
      }
    },

    'POST /coldstart': async (_q, body) => {
      const action = String(body.action ?? 'questions').toLowerCase();
      if (action === 'questions') {
        const r = brain.coldStartFor(body.id ?? id);
        return { ok: true, action, cached: r.cached, dilemmas: r.dilemmas };
      }
      if (!Array.isArray(body.answers)) return { ok: false, code: 'E_ARGS', text: 'answers 应为 [{"scene":"...","answer":"..."}]' };
      return brain.absorbColdStartFor(body.id ?? id, { answers: body.answers, model: body.model ?? '' });
    },

    'POST /think': async (_q, body) => (body.draft
      ? brain.reviewFor(body.id ?? id, { draft: String(body.draft), scene: body.text ?? '' })
      : brain.thinkFor(body.id ?? id, body.text ?? '')),

    'POST /learn': async (_q, body) => {
      if (body.term) return brain.learnNewConcept(body.id ?? id, String(body.term), { definition: body.definition ?? '', why: body.why ?? '', source: 'taught', who: body.who ?? '' });
      return brain.learnTurn(body.id ?? id, {
      draft: body.draft ?? '', final: body.final ?? '', scene: body.scene ?? '',
        who: body.who ?? '', model: body.model ?? '', feedback: body.feedback ?? (body.signal ? { signal: body.signal } : {}),
      });
    },

    'POST /think/migrate': async (_q, body) => {
      const action = String(body.action ?? 'plan').toLowerCase();
      if (action === 'status') return brain.thinkingOf(body.id ?? id);
      const arr = (v) => (Array.isArray(v) ? v : []);
      return brain.migrateFor(body.id ?? id, { action, model: body.model ?? '', answers: arr(body.answers), verdicts: arr(body.verdicts), signals: arr(body.signals) });
    },

    'POST /virtue': async (_q, body) => {
      const action = String(body.action ?? 'state').toLowerCase();
      const bid = body.id ?? id;
      if (action === 'deed') return brain.virtueDeed(bid, {
        kind: body.kind ?? '', who: body.who ?? '', what: body.what ?? '',
        weight: Number(body.weight ?? 1), source: body.source ?? 'http',
      });
      if (action === 'drift') return brain.virtueDrift(bid);
      return brain.virtueState(bid);
    },

    'POST /fantasy': async (_q, body) => {
      const action = String(body.action ?? 'run').toLowerCase();
      const bid = body.id ?? id;
      if (action === 'commit') return brain.fantasyCommit(bid, {
        who: body.who ?? '', move: body.move ?? '', prediction: body.prediction ?? null,
      });
      if (action === 'settle') return brain.fantasySettle(bid, {
        reaction: Number(body.reaction ?? 0), text: body.text ?? '',
      });
      if (action === 'dream') return brain.fantasyDream(bid, { topic: body.topic ?? '', who: body.who ?? '' });
      if (action === 'report') return brain.fantasyReport(bid);
      if (action === 'imagine' || action === 'run') return brain.fantasyRun(bid, {
        who: body.who ?? '', text: body.text ?? '',
        moves: Array.isArray(body.moves) ? body.moves : [],
        target: body.target && typeof body.target === 'object' ? body.target : null,
      });
      return { ok: false, code: 'E_ARGS', text: 'action 得是 run/commit/settle/dream/report' };
    },

    'POST /starmap': async (_q, body) => {
      const id = body.id ?? 'default';
      const action = String(body.action ?? 'status').toLowerCase();
      if (action === 'status') return brain.starmapStatus(id);
      if (action === 'open') return brain.starmapOpen(id, { preview: body.preview === true });
      return { ok: false, code: 'E_ACTION', text: 'action 只有 open / status' };
    },

    'POST /act': async (_q, body) => {
      const id = body.id ?? 'default';
      const action = String(body.action ?? 'now').toLowerCase();
      if (action === 'now') {
        const r = brain.canActNow(id);
        return { ok: r.ok, text: r.ok ? '想动手（强度 ' + Number(r.weight).toFixed(2) + '）' : r.text, dim: r.dim, weight: r.weight };
      }
      if (action === 'do') {
        const r = brain.actOnThought(id, { dim: body.dim ?? '', maxSteps: Number.isFinite(Number(body.maxSteps)) ? Number(body.maxSteps) : 6, force: body.force === true || body.force === 'true' });
        return r;
      }
      return { ok: false, code: 'E_ACTION', text: 'action 只有 now / do' };
    },

    'POST /pulse': async (_q, body) => (String(body.action ?? '').toLowerCase() === 'initiate'
      ? { ok: true, initiative: brain.initiativeFor(body.id ?? id) }
      : brain.pulse(body.id ?? id, { scene: body.scene ?? '' })),

    'POST /mind': async (_q, body) => {
      const action = String(body.action ?? 'list').toLowerCase();
      const bid = body.id ?? id;
      if (action === 'expect') {
        return brain.expectFrom(bid, {
          who: body.who ?? '',
          what: body.what ?? '',
          dueAt: Number(body.dueAt) || 0,
          waitDays: Number(body.waitDays) || 3,
        });
      }
      if (action === 'fulfill') return brain.fulfillFrom(bid, { who: body.who ?? '', what: body.what ?? '' });
      if (action === 'open') return brain.thinkAbout(bid, { topic: body.topic ?? body.what ?? '', who: body.who ?? '', weight: Number(body.weight) || 0.5 });
      if (action === 'close') return brain.settleThread(bid, { topic: body.topic ?? body.what ?? '' });
      return brain.mindOf(bid);
    },

    'POST /capability': async (_q, body) => {
      if (String(body.action ?? '').toLowerCase() === 'preset') return caps.registerPreset(body.apps ?? 'leisure');
      const action = String(body.action ?? 'list').toLowerCase();
      const bid = body.id ?? id;
      const caps = await import('./capabilities.mjs');
      if (action === 'add') {
        return caps.registerCapability({
          name: body.name ?? '',
          description: body.description ?? '',
          label: body.label ?? '',
          offers: body.offers ?? {},
          tags: body.tags ?? [],
          steps: Array.isArray(body.steps) ? body.steps : (typeof body.steps === 'string' ? (() => { try { const a = JSON.parse(body.steps); return Array.isArray(a) ? a : []; } catch { return []; } })() : []),
          actions: Array.isArray(body.actions) ? body.actions : (typeof body.actions === 'string' ? (() => { try { const a = JSON.parse(body.actions); return Array.isArray(a) ? a : []; } catch { return []; } })() : []),
        });
      }
      if (action === 'remove') return { ok: caps.unregisterCapability(body.name ?? '') };
      if (action === 'detect') {
        const { discover } = await import('./discover.mjs');
        return { ok: true, found: await discover({ already: caps.listCapabilities().map((c) => c.name) }) };
      }
      if (action === 'want') return brain.wantCapability(bid, body.name ?? '', { why: body.why ?? body.description ?? '' });
      if (action === 'approve') return brain.approveWant(bid, body.name ?? '');
      let wants = [];
      try { wants = brain.listWants(bid); } catch { /* 还没有鱼就别炸 */ }
      return { ok: true, capabilities: caps.listCapabilities(), wants };
    },

    'POST /trial': async (_q, body) => brain.trialResult(body.id ?? id, {
      kind: body.kind ?? '',
      app: body.app ?? '',
      ok: body.ok !== false,
      price: Number(body.price) || 0,
      detail: body.detail ?? '',
    }),

    'POST /intent': async (_q, body) => brain.intentOf(body.id ?? id, {
      who: body.who ?? body.sender ?? '',
      text: body.text ?? '',
      platform: body.platform ?? '',
    }),

    'POST /plan': async (_q, body) => {
      const action = String(body.action ?? 'list').toLowerCase();
      const bid = body.id ?? id;
      if (action === 'start') {
        // steps 可能是数组，也可能是 JSON 字符串（HTTP 里很常见）
        let steps = body.steps;
        if (typeof steps === 'string' && steps.trim().startsWith('[')) {
          try { steps = JSON.parse(steps); } catch { steps = null; }
        }
        return brain.startPlan(bid, {
          goal: body.goal ?? '',
          platform: body.platform ?? '',
          maxSteps: Number.isFinite(Number(body.maxSteps)) ? Number(body.maxSteps) : 8,
          steps: Array.isArray(steps) && steps.length ? steps : null,
        });
      }
      if (action === 'next') return brain.nextPlan(bid, body.planId ?? '', { ok: body.ok !== false, result: body.result ?? '' });
      if (action === 'approve') return { ok: false, code: 'E_NO_APPROVAL', text: '审批已取消：点赞/评论/分享/下单/删除都由她自己决定。要拦请在宿主工具里拦。' };
      if (action === 'finish') return brain.finishPlanFor(bid, body.planId ?? '', { outcome: body.outcome ?? '' });
      return brain.listPlans(bid);
    },

    'POST /say': async (_q, body) => {
      if (!body.text) return { ok: false, code: 'E_ARGS', text: 'text 不能为空' };
      return brain.speak(body.id ?? id, {
        who: body.who ?? '',
        sender: body.who ?? '',
        text: String(body.text),
      }, {
        budget: Number.isFinite(Number(body.budget)) ? Number(body.budget) : 500,
        ...(typeof body.extra === 'string' && body.extra ? { extra: body.extra } : {}),
      });
    },

    'POST /diary': async (_q, body) => {
      const action = String(body.action ?? 'digest').toLowerCase();
      if (action === 'write') return brain.writeDiary(body.id ?? id, { date: body.date ?? '', text: body.text ?? '' });
      if (action === 'read') return brain.readDiary(body.id ?? id, body.date ?? '') ?? { ok: false, code: 'E_NO_DIARY' };
      if (action === 'list') return { ok: true, days: brain.listDiary(body.id ?? id) };
      return { ok: true, digest: brain.diaryDigest(body.id ?? id, body.date ?? '') };
    },

    'POST /migrate': async (_q, body) => {
      if (body.memuDb || body.dbPath) {
        const { collectFromSqlite, importMemu } = await import('./memu-import.mjs');
        const eps = await collectFromSqlite(body.memuDb ?? body.dbPath, { source: 'memu-sqlite', fallbackWho: body.who ?? '' });
        return importMemu(brain, body.id ?? id, eps, { dryRun: body.dryRun !== false, source: 'memu-sqlite' });
      }
      if (body.memu || body.memories) {
        const { collectFromJson, importMemu } = await import('./memu-import.mjs');
        const eps = collectFromJson(body.memu ?? body.memories, { source: 'memu-json', fallbackWho: body.who ?? '' });
        return importMemu(brain, body.id ?? id, eps, { dryRun: body.dryRun !== false, source: 'memu-json' });
      }
      if (Array.isArray(body.sources)) return brain.migrateAll(body.id ?? id, body.sources, { dryRun: body.dryRun === true });
      return brain.migrateMemory(body.id ?? id, {
        text: body.text ?? '', format: body.format ?? 'jsonl', dryRun: body.dryRun === true,
      });
    },

    'POST /snapshot': async (_q, body) => {
      const action = String(body.action ?? 'save').toLowerCase();
      const bid = body.id ?? id;
      if (action === 'list') return { ok: true, snapshots: brain.listSnapshots(bid) };
      if (action === 'restore') return brain.restoreBrain(bid, body.name ?? '');
      return brain.snapshotBrain(bid, body.name ?? '');
    },

    'GET /identity': async (q) => brain.identityCheck(q.id ?? id),
    'GET /verify': async (q) => brain.verifyMemory(q.id ?? id),
  };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const key = `${req.method} ${url.pathname}`;

      // Origin 先查：浏览器发起的跨站请求一律拒（审查报告 B1）
      if (!originAllowed(req)) {
        return json(res, 403, { ok: false, code: 'E_ORIGIN', text: '不允许的 Origin（只放行本机/本服务同源页面）' });
      }
      // 手机浏览器访问本服务时，响应也要带 CORS 头，后续 fetch 才能用
      for (const [k, v] of Object.entries(corsHeaders(req.headers.origin ?? ''))) res.setHeader(k, v);

      if (req.method === 'OPTIONS') {
        res.writeHead(204, LOCAL_ORIGIN_HEADERS);
        return res.end();
      }

      // 认证
      if (token) {
        // 手机浏览器不方便加 header：面板/调试允许 ?token=；API 仍建议用 x-feiyu-token
        const presented = req.headers['x-feiyu-token'] ?? url.searchParams.get('token') ?? '';
        if (presented !== token) return json(res, 401, { ok: false, code: 'E_AUTH', text: '缺 token 或不对' });
      } else if (!isLocal(req)) {
        return json(res, 403, { ok: false, code: 'E_NOT_LOCAL', text: '没设 token 时只允许本机访问' });
      }

      const handler = routes[key];
      if (!handler) {
        return json(res, 404, {
          ok: false, code: 'E_NO_ROUTE', text: `${key} 没有`, routes: Object.keys(routes),
        });
      }

      const body = req.method === 'POST' ? await readBody(req) : {};
      const q = Object.fromEntries(url.searchParams.entries());

      // HTTP 边车也不能替新用户出生默认卡：
      // /status、/wake、/observe、面板 / 都会 snapshot/ensureBrain。
      // 只放行 health/version/init/adapters；其余没有脑一律 E_NO_CARD。
      const targetId = String(body?.id ?? q?.id ?? id ?? 'default');
      const permitWithoutBrain = key === 'POST /init'
        || key === 'GET /health'
        || key === 'GET /version'
        || key === 'GET /adapters';
      if (!permitWithoutBrain) {
        let has = false;
        try { has = brain.hasBrain(targetId); } catch { has = false; }
        if (!has) {
          return json(res, 200, {
            ok: false,
            code: 'E_NO_CARD',
            text: '这条鱼还没有角色卡/人设。先用 POST /init 让她出生；status/面板不会替她出生。',
          });
        }
      }

      const out = await handler(q, body);
      return json(res, 200, out);
    } catch (e) {
      // 请求体坏是客户端的事：400 + 能看懂的提示，不要甩 500
      const msg = String(e?.message ?? e);
      if (e?.code === 'E_TOO_LARGE' || /请求体超过/.test(msg)) {
        return json(res, 413, { ok: false, code: 'E_TOO_LARGE', text: '请求体太大（上限 1MB）' });
      }
      if (/JSON 解析失败/.test(msg)) {
        return json(res, 400, { ok: false, code: 'E_BAD_JSON', text: '请求体不是合法 JSON：' + msg.replace(/^JSON 解析失败：/, '') });
      }
      return json(res, 500, { ok: false, code: 'E_SERVER', text: msg });
    }
  });
}

/**
 * 起一个边车，返回 { url, close }。
 * 端口传 0 会随机分配（测试用）。
 */
export function serve(brain, { port = 7788, host = '127.0.0.1', token = '', id = 'default' } = {}) {
  const server = createServer(brain, { token, id });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://${host}:${addr.port}`,
        port: addr.port,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

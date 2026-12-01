// 意图：脑子张嘴，但不发声。
//
// 她不会自己去调 QQ、不会自己点屏幕。
// 她只输出一句话：**我现在想做什么、为什么、我有多大把握。**
//
// 由宿主决定要不要真做、怎么做。

import { listCapabilities, hasCapability } from './capabilities.mjs';

/**
 * 根据"此刻的她"和"宿主有什么工具"，给一个意图。
 *
 * 注意：这不是让代码理解语义——理解是模型的事。
 * 这里做的是**把状态整理成可执行的形式**，让模型一眼决定调哪个工具。
 *
 * @param {object} brain
 * @param {object} cue    { who, text, platform }
 * @param {object} [opts]
 * @param {string} [opts.prefer]  倾向做什么（可选）
 */
export function buildIntent(brain, cue = {}, opts = {}) {
  const caps = listCapabilities();
  const who = String(cue.who ?? cue.sender ?? '').trim();
  const text = String(cue.text ?? '').slice(0, 300);

  // 她现在的状态（只给变化，不给完整人设——kernel 模式不抢"我是谁"）
  const traits = brain?.persona?.traits ?? {};
  const top = Object.entries(traits).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} ${Number(v).toFixed(2)}`);
  const mood = brain?.affect?.mood ?? brain?.state?.mood ?? '说不上来';

  const base = {
    cue: { who, text },
    state: { mood, top },
    capabilities: caps.map((c) => c.name),
  };

  // 能发消息的话，最可能的意图就是"回一句"
  const canSend = caps.some((c) => /send|message|reply|chat/i.test(c.name));
  const canOpen = caps.some((c) => /open|launch|url|browse/i.test(c.name));
  const canSearch = caps.some((c) => /search|lookup|web/i.test(c.name));

  const candidates = [];
  if (canSend && (who || text)) {
    candidates.push({
      action: caps.find((c) => /send|message|reply|chat/i.test(c.name)).name,
      args: { target: cue.target ?? cue.chatId ?? who, text: '' },
      why: `她在意「${who || '对方'}」说了什么；此刻情绪是「${mood}」`,
      confidence: 0.6,
      needText: true,
    });
  }
  if (canSearch && /查|搜|是什么|为什么|怎么/.test(text)) {
    candidates.push({
      action: caps.find((c) => /search|lookup|web/i.test(c.name)).name,
      args: { q: text },
      why: '她不知道这件事，想先查一下',
      confidence: 0.45,
      needText: false,
    });
  }
  if (canOpen && /打开|看看|刷|放/.test(text)) {
    candidates.push({
      action: caps.find((c) => /open|launch|url|browse/i.test(c.name)).name,
      args: { target: text },
      why: '她想看看那个东西',
      confidence: 0.4,
      needText: false,
    });
  }

  const best = candidates.sort((a, b) => b.confidence - a.confidence)[0] ?? null;

  return {
    ...base,
    intent: best,
    alternatives: candidates.slice(1),
    note: best
      ? '调用这个工具，参数里 text 由你按她的人设填。'
      : (caps.length
        ? '这些工具都不适合现在的事——可以不做事，或者只在脑内想想。'
        : '宿主还没注册任何能力。先用 feiyu_capability 注册，我才知道自己能干什么。'),
  };
}

/** 意图要不要真的发出去——宿主决定。这里只做合法性检查 */
export function validateIntent(intent) {
  if (!intent?.action) return { ok: false, code: 'E_NO_INTENT' };
  if (!hasCapability(intent.action)) {
    return { ok: false, code: 'E_NO_CAPABILITY', text: `宿主没注册「${intent.action}」` };
  }
  return { ok: true };
}

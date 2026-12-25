// 自我连续性（3.5.1，L3-①）
//
// 自我叙事回答“我是谁”；这里回答“我有没有连着活”。
// 只存很小的连续状态：最近发生了什么、上次和谁说到哪、有没有变化。
// 不写主观体验，也不声称自我意识。

export const CONTINUITY_MAX = 12;
// 超过这个间隔，唤醒里不能再说成“上次”刚刚还在——要明确标出中间空了一段。
export const CONTINUITY_GAP_MS = 3600000;

function clip(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

export function ensureContinuity(brain) {
  if (!brain) return null;
  brain.self = brain.self && typeof brain.self === 'object' ? brain.self : {};
  const old = brain.self.continuity && typeof brain.self.continuity === 'object' ? brain.self.continuity : {};
  brain.self.continuity = {
    createdAt: Number(old.createdAt ?? Date.now()),
    updatedAt: Number(old.updatedAt ?? 0),
    version: Number(old.version ?? 0),
    events: Array.isArray(old.events) ? old.events.slice(-CONTINUITY_MAX) : [],
    changes: Array.isArray(old.changes) ? old.changes.slice(-8) : [],
    last: old.last && typeof old.last === 'object' ? old.last : null,
    lastGapMs: Number(old.lastGapMs ?? 0),
  };
  return brain.self.continuity;
}

/** 记一笔“我还连着”。事件只留最近 12 条，避免把自我状态写成第二份记忆库。 */
export function recordContinuity(brain, { kind = 'observe', who = '', text = '', change = '', at = Date.now() } = {}) {
  const c = ensureContinuity(brain);
  if (!c) return null;
  const ev = {
    at: Number(at),
    kind: String(kind).slice(0, 24),
    who: clip(who, 24),
    text: clip(text, 100),
  };
  const prev = c.last;
  if (prev && prev.kind === ev.kind && prev.who === ev.who && prev.text === ev.text && Math.abs(Number(prev.at) - ev.at) < 1500) {
    return c;
  }
  ev.gapMs = prev && Number(prev.at) > 0 ? Math.max(0, ev.at - Number(prev.at)) : 0;
  c.lastGapMs = ev.gapMs;
  c.events = [...c.events, ev].slice(-CONTINUITY_MAX);
  c.last = ev;
  c.version = Number(c.version ?? 0) + 1;
  c.updatedAt = ev.at;
  if (change) {
    c.changes = [...c.changes, { at: ev.at, text: clip(change, 100) }].slice(-8);
  }
  return c;
}

function ageText(ms) {
  if (ms >= 86400000) return `${Math.floor(ms / 86400000)} 天`;
  if (ms >= 3600000) return `${Math.floor(ms / 3600000)} 小时`;
  if (ms >= 60000) return `${Math.floor(ms / 60000)} 分钟`;
  return '刚刚';
}

/** 给唤醒段的一句“我还记得上次”。没有连续记录就不说，不占字；隔了很久要明确说隔了多久。 */
export function continuityLine(brain, now = Date.now()) {
  const c = brain?.self?.continuity;
  const last = c?.last;
  if (!last?.text) return '';
  const who = last.who ? `和${last.who}` : '';
  const tail = last.kind === 'learn' ? '；我把它记住了' : last.kind === 'narrative' ? '；我改了一点' : '';
  const at = Number(last.at ?? 0);
  const age = at ? Math.max(0, Number(now) - at) : 0;
  if (at && age >= CONTINUITY_GAP_MS) {
    return `我还记得 ${ageText(age)}前${who}说到「${clip(last.text, 48)}」${tail}；中间隔了${ageText(age)}，我不知道这中间发生了什么`;
  }
  // 不只最后一句：把前面几条连续事件也带出来，让她有“我们正在聊一条线”的感觉。
  const prev = [];
  const seen = new Set([String(last.text ?? '')]);
  for (const e of [...(Array.isArray(c?.events) ? c.events : [])].reverse()) {
    if (!e || e === last || !e.text) continue;
    const key = String(e.text);
    if (seen.has(key)) continue;
    seen.add(key);
    prev.push(`${e.who ? '和' + e.who : ''}「${clip(e.text, 28)}」`);
    if (prev.length >= 2) break;
  }
  const before = prev.length ? `；再往前还说过${prev.join('、')}` : '';
  return `我还记得上次${who}说到「${clip(last.text, 48)}」${tail}${before}`;
}

export function continuityOf(brain) {
  const c = ensureContinuity(brain);
  return c ? JSON.parse(JSON.stringify(c)) : null;
}

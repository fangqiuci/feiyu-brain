// 通用事件协议：任何平台的消息都先变成这个形状，再进大脑。
//
// 大脑不认 QQ、不认腾讯、不认 Discord——它只认这一种 event。
// 换平台 = 换一个把平台消息映射成 event 的适配器，大脑一行不动。

/**
 * @typedef {Object} BrainEvent
 * @property {'message'|'timer'|'poke'|'notice'} kind
 * @property {string} chatId      会话 id（group:123 / private:456）
 * @property {'group'|'private'} chatKind
 * @property {string} sender      显示名
 * @property {string} senderId    平台用户 id
 * @property {string} text        正文
 * @property {number} at          毫秒时间戳
 * @property {boolean} isSelf     是不是她自己发的
 * @property {boolean} isAtMe     有没有点名她
 * @property {string[]} mentions  被提到的名字
 * @property {number} [seq]       平台序号（用于去重）
 */

export const EVENT_KINDS = ['message', 'timer', 'poke', 'notice'];

export function normalizeEvent(raw = {}, platform = 'unknown') {
  const text = String(raw.text ?? raw.content ?? raw.message ?? '').trim();
  return {
    kind: raw.kind ?? 'message',
    platform: raw.platform ?? platform,
    app: String(raw.app ?? raw.platform ?? platform ?? ''),
    chatId: String(raw.chatId ?? raw.channelId ?? 'unknown'),
    chatKind: raw.chatKind ?? (String(raw.chatId ?? '').startsWith('group') ? 'group' : 'private'),
    sender: String(raw.sender ?? raw.userName ?? raw.from ?? ''),
    senderId: String(raw.senderId ?? raw.userId ?? raw.fromId ?? ''),
    text,
    at: Number(raw.at ?? raw.time ?? Date.now()),
    isSelf: raw.isSelf === true,
    isAtMe: raw.isAtMe === true,
    mentions: Array.isArray(raw.mentions) ? raw.mentions : [],
    seq: Number.isFinite(Number(raw.seq)) ? Number(raw.seq) : undefined,
  };
}

const STOP_SINGLE = new Set('我你她它们的是在有和就也都还吗呢吧啊这那个不就会能可着过很太更最把被给让对到上下里说想去来么什为作以之于而且但'.split(''));

/** 从中文句子里抽几个"能当检索线索"的词：先分词，再补中文 bigram 和英文/数字词。 */
export function keywords(text, limit = 5) {
  const t = String(text ?? '').trim();
  if (!t) return [];
  const out = [];
  const seen = new Set();
  const add = (w) => {
    const s = String(w ?? '').trim().toLowerCase();
    if (!s) return;
    const cjk = /[\u4e00-\u9fff]/.test(s);
    if (s.length < 2 && (!cjk || STOP_SINGLE.has(s))) return;
    if (seen.has(s)) return;
    seen.add(s);
    out.push(s);
  };
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('zh', { granularity: 'word' });
      for (const part of seg.segment(t)) if (part.isWordLike) add(part.segment);
    }
  } catch { /* 老环境没有 ICU：下面 bigram 兜底 */ }
  // 人名/昵称常被 Segmenter 拆坏；连续中文再补 bigram，保证“豆豆”“阿肥”这类能命中。
  for (const run of t.match(/[\u4e00-\u9fff]+/g) ?? []) {
    if (run.length === 1) add(run);
    for (let i = 0; i < run.length - 1; i += 1) add(run.slice(i, i + 2));
  }
  for (const w of t.match(/[A-Za-z0-9_]{2,}/g) ?? []) add(w);
  return out.slice(0, Math.max(1, Number(limit) || 5));
}

/** 事件 → 检索线索。 */
export function toCue(event) {
  if (!event) return null;
  if (typeof event === 'string') {
    return { who: '', words: keywords(event), text: event };
  }
  return { who: event.sender ?? '', words: keywords(event.text ?? ''), text: String(event.text ?? '') };
}

/** 事件 → 一条经历。没正文的事件（定时器/拍一拍）不记。 */
export function toObservation(event) {
  if (!event || !event.text) return null;
  return {
    text: event.text,
    who: event.sender ?? '',
    what: event.text.slice(0, 80),
    via: event.platform ?? 'unknown',
  };
}

/** 这条消息值得让她"经历"吗（自己的不算）。 */
export function shouldObserve(event) {
  return !!event && !event.isSelf && event.kind === 'message' && !!event.text;
}

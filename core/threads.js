// 惦记：主动想到某件事，而且没放下。
//
// 主动开口最容易穿的地方是"没来由"——
//   她突然说「在吗」，但没人知道她为什么开口。
//
// 人有连续性，是因为**心里一直挂着件事**：
//   「那个说要发我资料的人，还没发。」
//   「上次那只猫，不知道后来怎么样了。」
//
// 这里只做一件事：让"挂着的事"有地方存、有排序、会被想起来，也会被了结。

const DAY = 86400000;

/**
 * 挂一件事。
 *
 * @param {object} memory
 * @param {object} o
 * @param {string} o.topic   惦记什么（一句话）
 * @param {string} [o.who]   跟谁有关
 * @param {number} [o.weight] 有多惦记（0~1，默认 0.5）
 */
export function openThread(memory, { topic = '', who = '', weight = 0.5, at = Date.now() } = {}) {
  if (!topic) return null;
  memory.threads = Array.isArray(memory.threads) ? memory.threads : [];
  const t = String(topic).slice(0, 60);
  const found = memory.threads.find((x) => !x.closed && x.topic === t);
  if (found) {
    found.weight = Math.min(1, (found.weight ?? 0.5) + 0.1);
    found.lastThought = at;
    found.thinkCount = (found.thinkCount ?? 1) + 1;
    return found;
  }
  const item = {
    id: `th_${at}_${memory.threads.length}_${Math.random().toString(36).slice(2, 8)}`,
    topic: t,
    who,
    weight: Math.max(0, Math.min(1, Number(weight) || 0.5)),
    openedAt: at,
    lastThought: at,
    thinkCount: 1,
    closed: false,
  };
  memory.threads.push(item);
  return item;
}

/** 了结了（他自己说了、她问到了） */
export function closeThread(memory, topic = '', { at = Date.now() } = {}) {
  const t = String(topic).slice(0, 60);
  const hit = (memory.threads ?? []).find((x) => !x.closed && (x.topic === t || x.topic.includes(t) || t.includes(x.topic)));
  if (!hit) return null;
  hit.closed = true;
  hit.closedAt = at;
  return hit;
}

/**
 * 越想越重，想完也会淡。
 * 惦记不是记忆——**它是"权重"，会随时间缓慢衰减，但每次被想到就涨回来。**
 */
export function decayThreads(memory, now = Date.now(), { perDay = 0.02 } = {}) {
  for (const t of memory.threads ?? []) {
    if (t.closed) continue;
    const days = Math.max(0, (now - (t.lastThought ?? now)) / DAY);
    if (days < 1) continue;
    t.weight = Math.max(0, Number(t.weight ?? 0.5) - perDay * Math.min(days, 30));
  }
}

/** 现在最惦记的几件（重的在前） */
export function topThreads(memory, { limit = 2, minWeight = 0.25 } = {}) {
  return (memory.threads ?? [])
    .filter((t) => !t.closed && Number(t.weight ?? 0) >= minWeight)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
    .slice(0, limit);
}

/** 说一句人话 */
export function threadLine(memory, { limit = 1 } = {}) {
  const top = topThreads(memory, { limit });
  if (!top.length) return '';
  return top.map((t) => `还惦记着「${t.topic}」${t.who ? `（${t.who}）` : ''}`).join('；');
}

/**
 * 她开口时，选"为什么现在开口"。
 *
 * 这个比"随机想说话"真——**她是因为心里挂着一件事才来找你。**
 */
export function pickReasonToSpeak(memory, rng = Math.random) {
  const top = topThreads(memory, { limit: 3 });
  if (!top.length) return null;
  const total = top.reduce((s, t) => s + (t.weight ?? 0), 0);
  let r = rng() * total;
  for (const t of top) {
    r -= t.weight ?? 0;
    if (r <= 0) return { topic: t.topic, who: t.who, weight: t.weight };
  }
  return { topic: top[0].topic, who: top[0].who, weight: top[0].weight };
}

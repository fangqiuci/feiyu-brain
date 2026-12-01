// 落空：应该发生、但没发生的事。
//
// 之前只处理"发生了什么"——被骂、被夸、被吓到。
// 但人最难受的那一类情绪，恰恰是**什么都没发生**：
//
//   「他说周三陪我去看海。」（周三过去了）
//   「他说一会儿回我。」（三天了）
//
// 这不是"坏事件"，是"承诺了、然后没有"。
// 所以它需要单独一套：先记下期待，到期没兑现，才算落空。

const DAY = 86400000;

/**
 * 记一个期待。
 *
 * @param {object} memory
 * @param {object} o
 * @param {string} o.who     谁答应的
 * @param {string} o.what    答应了什么
 * @param {number} [o.dueAt] 什么时候该兑现（毫秒时间戳）
 * @param {number} [o.waitDays] 没给 dueAt 时，默认等几天
 */
export function expectSomething(memory, { who = '', what = '', dueAt = 0, waitDays = 3, at = Date.now() } = {}) {
  if (!what) return null;
  memory.expectations = Array.isArray(memory.expectations) ? memory.expectations : [];
  const due = Number(dueAt) > 0 ? Number(dueAt) : at + Math.max(1, Number(waitDays) || 3) * DAY;

  const found = memory.expectations.find((e) => e.what === what && e.who === who && !e.fulfilled && !e.unmet);
  if (found) return found;

  const item = {
    id: `exp_${at}_${memory.expectations.length}_${Math.random().toString(36).slice(2, 8)}`,
    who,
    what: String(what).slice(0, 80),
    at,
    dueAt: due,
    fulfilled: false,
    unmet: false,
    timesUnmet: 0,
  };
  memory.expectations.push(item);
  return item;
}

/** 兑现了（他来了、他回了） */
export function fulfillSomething(memory, { who = '', what = '' } = {}) {
  const list = memory.expectations ?? [];
  const hit = list.find((e) => !e.fulfilled && !e.unmet
    && (!what || e.what.includes(what) || what.includes(e.what))
    && (!who || e.who === who));
  if (!hit) return null;
  hit.fulfilled = true;
  hit.fulfilledAt = Date.now();
  return hit;
}

/**
 * 结算：到期的、还没兑现的，算落空。
 *
 * **落空的强度跟等了多久有关**——等三天和等三天半不一样，
 * 但也不能一直涨，所以封顶。
 *
 * @returns {Array<{who,what,waitedDays,intensity}>} 这一次新落空的
 */
export function settleExpectations(memory, now = Date.now(), { capDays = 14 } = {}) {
  const list = memory.expectations ?? [];
  const out = [];
  for (const e of list) {
    if (e.fulfilled || e.unmet) continue;
    if (now < e.dueAt) continue;
    const startedAt = Number(e.at) > 0 ? Number(e.at) : (Number(e.dueAt) > 0 ? Number(e.dueAt) : now);
    const waitedDays = Math.max(0, Math.floor((now - startedAt) / DAY));
    // 越等越凉，但封顶：不会因为等了一个月就崩溃
    const intensity = Math.min(1, 0.15 + 0.1 * Math.min(waitedDays, capDays));
    e.unmet = true;
    e.unmetAt = now;
    e.waitedDays = waitedDays;
    e.timesUnmet = (e.timesUnmet ?? 0) + 1;
    out.push({ who: e.who, what: e.what, waitedDays, intensity });
  }
  return out;
}

/** 还在等的（给唤醒段用） */
export function pendingExpectations(memory, now = Date.now(), { limit = 3 } = {}) {
  return (memory.expectations ?? [])
    .filter((e) => !e.fulfilled && !e.unmet)
    .sort((a, b) => a.dueAt - b.dueAt)
    .slice(0, limit)
    .map((e) => ({ ...e, leftDays: Math.max(0, Math.ceil((e.dueAt - now) / DAY)) }));
}

/** 已经落空的（给"寒心"用） */
export function unmetExpectations(memory, { limit = 3 } = {}) {
  return (memory.expectations ?? [])
    .filter((e) => e.unmet)
    .sort((a, b) => (b.unmetAt ?? 0) - (a.unmetAt ?? 0))
    .slice(0, limit);
}

/** 说一句人话 */
export function expectationLine(memory, now = Date.now()) {
  const unmet = unmetExpectations(memory, { limit: 1 });
  if (unmet.length) {
    const e = unmet[0];
    return `${e.who || '有人'}说过「${e.what}」，后来没下文（等了 ${e.waitedDays ?? '?'} 天）`;
  }
  const pending = pendingExpectations(memory, now, { limit: 1 });
  if (pending.length) {
    const e = pending[0];
    return `${e.who || '有人'}说「${e.what}」，还有 ${e.leftDays} 天`;
  }
  return '';
}

/** 攒久了会变成什么情绪——给 feel 用的一个"慢烧"负事件 */
export function expectationMood(unmetCount = 0) {
  if (!unmetCount) return null;
  // 不是"被骂"那种尖锐的难过，是"凉"——强度低、但会一直在
  return { valence: -0.45, intensity: Math.min(0.6, 0.15 + 0.12 * unmetCount), kind: 'unmet' };
}

// 试错：同类软件不是一样的。
//
// 闪购 13 块、京东 15 块、美团 10 块——**她得知道去美团**。
// 这不是"喜好"，是经验：哪家便宜、哪家有货、哪家老失败。
//
// 每次尝试留一条记录，下次就按"期望值"挑：
//
//   期望 = 成功率（试出来的）
//        × 便宜程度（记下来的）
//        × 有没有试过（没试过的给一点探索机会）

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** 记忆里按 `kind:app` 存的尝试记录 */
export function trialKey(kind, app) {
  return `${kind}:${app}`;
}

/**
 * 记一次尝试。
 *
 * @param {object} memory
 * @param {object} o
 * @param {string} o.kind   类（map / shop / video …）
 * @param {string} o.app    具体软件
 * @param {boolean} o.ok    成没成
 * @param {number} [o.price] 花了多少（购物类）
 * @param {number} [o.detail] 备注（缺货 / 太慢 / 找不到）
 */
export function recordAttempt(memory, { kind = '', app = '', ok = true, price = 0, detail = '', at = Date.now() } = {}) {
  if (!kind || !app) return null;
  memory.trials = memory.trials && typeof memory.trials === 'object' ? memory.trials : {};
  const key = trialKey(kind, app);
  const t = memory.trials[key] ?? { tries: 0, ok: 0, fail: 0, prices: [], firstAt: at };

  t.tries += 1;
  if (ok) t.ok += 1;
  else t.fail += 1;
  if (Number(price) > 0) {
    t.prices.push(Number(price));
    if (t.prices.length > 20) t.prices.shift(); // 只记最近 20 次
  }
  t.lastAt = at;
  if (detail) {
    t.lastDetail = String(detail).slice(0, 40);
    t.notes = Array.isArray(t.notes) ? t.notes : [];
    t.notes.push({ at, ok, detail: t.lastDetail });
    if (t.notes.length > 20) t.notes.shift();
  }
  memory.trials[key] = t;
  return t;
}

/** 试出来的印象 */
export function trialStats(memory, { kind = '', app = '' } = {}) {
  const t = memory?.trials?.[trialKey(kind, app)];
  if (!t || !t.tries) return { tries: 0, successRate: null, avgPrice: null };
  const successRate = Number((t.ok / t.tries).toFixed(2));
  const avgPrice = t.prices?.length
    ? Number((t.prices.reduce((a, b) => a + b, 0) / t.prices.length).toFixed(2))
    : null;
  return { tries: t.tries, successRate, avgPrice, lastDetail: t.lastDetail ?? '' };
}

/**
 * 同一类里，这些软件谁更值得用。
 *
 * @param {object} o
 * @param {string} o.kind
 * @param {Array<{tool:string}>} o.apps
 * @param {object} o.memory
 * @param {number} [o.explore] 没试过的加成（默认 0.15，越多越愿意尝新）
 */
export function rankInKind({ kind = '', apps = [], memory = null, explore = 0.15 } = {}) {
  const rows = apps.map((a) => ({ ...a, stats: trialStats(memory, { kind, app: a.tool }) }));

  // 同类里有价格的，按"最便宜"归一——这样"美团 10 块"才压过"京东 15 块"
  const withPrice = rows.filter((r) => r.stats.avgPrice !== null);
  const minPrice = withPrice.length ? Math.min(...withPrice.map((r) => r.stats.avgPrice)) : null;
  const maxPrice = withPrice.length ? Math.max(...withPrice.map((r) => r.stats.avgPrice)) : null;

  const scored = rows.map((a) => {
    const st = a.stats;
    const tried = st.tries > 0;
    const success = st.successRate ?? 0.6; // 没试过按中性算

    let priceScore = 0.5;
    if (st.avgPrice !== null && minPrice !== null && maxPrice !== null && maxPrice > minPrice) {
      priceScore = 1 - (st.avgPrice - minPrice) / (maxPrice - minPrice);
    }

    const unknown = tried ? 0 : explore;
    // 失败过了要扣分：试两次都不成的，她就不想再去了
    const failPenalty = tried ? Math.max(0, (1 - success) * 0.5) : 0;

    const ev = clamp01(success * 0.55 + priceScore * 0.35 + unknown - failPenalty + Number(a.score ?? 0) * 0.1);
    return {
      ...a,
      ev: Number(ev.toFixed(3)),
      tried,
      successRate: st.successRate,
      avgPrice: st.avgPrice,
      reason: !tried
        ? '还没试过'
        : (st.avgPrice !== null
          ? `试过 ${st.tries} 次，均价 ${st.avgPrice}，成 ${Math.round(st.tries * (st.successRate ?? 0))} 次`
          : `试过 ${st.tries} 次`),
    };
  });

  return scored.sort((x, y) => y.ev - x.ev);
}

// 还嘴：不是让脑写台词，是让脑决定"这一下怎么回"
//
// 脑子只出策略：
//   顶回去 / 冷回 / 装傻 / 不理 / 委屈 / 记账后再说
//
// 具体说什么，由模型照着策略说。
//
// "学以致用"= 记着上次哪种回法有效：
//   observe 里带 action.strategy + outcome(worked/backfired)，
//   下次同类情形，有效过的那种权重更高。

export const STRATEGIES = ['顶回去', '冷回', '装傻', '不理', '委屈', '记账后再算'];

/** 默认权重（没经验时靠性格） */
function baseWeights(brain, { severity = 0.3, isOwner = false } = {}) {
  const t = brain?.persona?.traits ?? {};
  const hard = Number(t['嘴硬'] ?? 0.4);
  const soft = Number(t['心软'] ?? 0.4);
  const outgoing = Number(t['社交'] ?? 0.4);

  return {
    顶回去: 0.2 + hard * 0.8 + severity * 0.3,
    冷回: 0.3 + hard * 0.4,
    装傻: 0.25 + (1 - Math.max(hard, outgoing)) * 0.4,
    不理: 0.15 + (isOwner ? 0 : 0.2) + severity * 0.5,
    委屈: 0.2 + soft * 0.7 - severity * 0.2,
    记账后再算: 0.25 + severity * 0.6,
  };
}

/**
 * 选一个回法。
 *
 * @param {object} o { who, text, severity, isOwner, audience }
 * @returns {{ strategy:string, tone:string, length:string, why:string, learned:boolean }}
 */
export function chooseRetort(brain, { who = '', text = '', severity = 0.3, isOwner = false, audience = 'group' } = {}) {
  const w = baseWeights(brain, { severity, isOwner });

  // 学到的经验：同类情形下哪种有效
  const stats = brain?.meta?.retortStats ?? {};
  let learned = false;
  for (const [k, v] of Object.entries(stats)) {
    const win = Number(v?.win ?? 0);
    const lose = Number(v?.lose ?? 0);
    if (!win && !lose) continue;
    const rate = win / (win + lose);
    if (w[k] !== undefined) {
      w[k] += (rate - 0.5) * 0.8 + (win + lose >= 2 ? 0.05 : 0);
      if (win + lose >= 2) learned = true;
    }
  }

  // 账越重，越不装傻；主人面前少顶嘴
  const grudge = Number(brain?.meta?.grudges?.[who]?.level ?? 0);
  if (grudge > 0.3) { w['顶回去'] += grudge * 0.5; w['不理'] += grudge * 0.3; w['装傻'] *= 0.5; }
  if (isOwner) { w['顶回去'] *= 0.6; w['委屈'] *= 1.2; }

  const best = Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];

  const tone = best === '顶回去' ? '硬' : best === '委屈' ? '软' : best === '冷回' ? '平' : '淡';
  const length = audience === 'private' ? '一句' : best === '不理' ? '不回' : '一句';

  const reasons = [];
  const hard = Number(brain?.persona?.traits?.['嘴硬'] ?? 0.4);
  if (hard > 0.6) reasons.push('她本来就嘴硬');
  if (grudge > 0.3) reasons.push(`对${who}还记着账`);
  if (isOwner) reasons.push('这是主人，不会太冲');
  if (learned) reasons.push('上次这样回有效过');

  return { strategy: best, tone, length, why: reasons.join('、') || '凭此刻的心情', learned };
}

/** 记结果：哪种回法有效 / 翻车 */
export function recordRetortOutcome(brain, strategy = '', outcome = '') {
  const k = String(strategy ?? '').trim();
  if (!STRATEGIES.includes(k)) return { ok: false, reason: '没有这种回法' };
  brain.meta = brain.meta ?? {};
  brain.meta.retortStats = brain.meta.retortStats ?? {};
  const s = brain.meta.retortStats[k] ?? { win: 0, lose: 0 };
  if (outcome === 'worked') s.win += 1;
  else if (outcome === 'backfired') s.lose += 1;
  else return { ok: false, reason: '结果只有 worked / backfired' };
  brain.meta.retortStats[k] = s;
  return { ok: true, strategy: k, ...s };
}

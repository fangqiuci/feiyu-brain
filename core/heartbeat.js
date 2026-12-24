// 心跳：让她自己冒出"我想干点什么"。
//
// 之前是"有人问她才想"。加了心跳，念头会自己冒出来——
// 但念头不能太廉价，否则一天冒出一百个，那就不叫念头，叫噪音。
//
// 四条规矩：
//   ① 门槛：先得闲得慌（或某个想要特别强），不然没什么好想的
//   ② 冷却：刚做过的事不会立刻又想做
//   ③ 会散：冒出念头不做，过一会儿就淡了
//   ④ 会攒：一直想却没做，强度会涨（这才是"惦记"）

const MINUTE = 60000;
const HOUR = 3600000;
/** 「决定完就干」的最低念头强度；canActNow / actOnThought / 宿主查询共用。 */
export const ACTION_MIN_INTENSITY = 0.55;

export const HEARTBEAT = {
  minBoredom: 0.40,   // 闲得慌
  strongWant: 0.55,   // 或者此刻某件事特别想（想搜索、想找视频）
  minTopDim: 0.55,    // 或者某一根倾向轴很强（想学点东西、想买东西）
  minWants: 1,        // 或者她手里正"要"着什么东西
  minIntensity: 0.55, // 念头本身的强度门槛
  cooldownMs: 40 * MINUTE, // 刚做过要缓这么久
  thoughtTtlMs: 6 * HOUR,  // 念头最多挂这么久
  decayPerPulse: 0.1, // 每次心跳散多少
  maxThoughts: 5,
};

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

/** 现在还有哪些活着的念头（过期的自动清掉） */
export function liveThoughts(mind, now = Date.now()) {
  const list = Array.isArray(mind?.thoughts) ? mind.thoughts : [];
  return list.filter((t) => !t.done && !t.dropped && (!t.expiresAt || t.expiresAt > now));
}

/**
 * 心跳一次：可能冒出一个念头，也可能什么都没冒。
 *
 * @param {object} o
 * @param {object} o.mind      brain.mind（会就地更新）
 * @param {object} o.drive     { boredom, fatigue, energy }
 * @param {object|null} o.want 已经算好的"她想干什么"（null 表示没有可做的）
 * @param {number} [o.now]
 * @returns {{pulsed:boolean, thought:object|null, reason:string}}
 */
export function pulse({ mind, drive = {}, want = null, topDim = 0, wantsCount = 0, now = Date.now() } = {}) {
  if (!mind) return { pulsed: false, thought: null, reason: '没有 mind' };
  mind.thoughts = Array.isArray(mind.thoughts) ? mind.thoughts : [];

  // ① 冷却
  if (mind.cooldownUntil && now < mind.cooldownUntil) {
    return { pulsed: false, thought: null, reason: '刚做完一件事，在缓' };
  }

  // ② 清理 + 衰减
  // 过了 TTL 的念头标记 dropped（不是悄悄过滤）：状态里能看到“想过但没做，过期了”
  for (const t of mind.thoughts) {
    const tooOld = now - Number(t.createdAt ?? now) > HEARTBEAT.thoughtTtlMs;
    const expired = !t.expiresAt || t.expiresAt <= now;
    if (!t.done && !t.dropped && (tooOld || expired)) {
      t.dropped = true;
      t.droppedAt = now;
    }
  }
  mind.thoughts = liveThoughts(mind, now);
  for (const t of mind.thoughts) {
    t.intensity = clamp01(Number(t.intensity ?? 0.6) - HEARTBEAT.decayPerPulse);
    if (t.intensity <= 0.1) t.expired = true;
  }
  mind.thoughts = mind.thoughts.filter((t) => !t.expired);

  // ③ 门槛：**多路触发**——无聊、某根轴很强、某件事很想、或者手里正缺东西
  //
  //    只看无聊是错的：她不闲的时候也可能突然想搜个东西、想看个视频。
  const boredom = clamp01(drive?.boredom ?? 0.3);
  const wantScore = Number(want?.score ?? 0);
  const triggers = [];
  if (boredom >= HEARTBEAT.minBoredom) triggers.push('闲得慌');
  if (wantScore >= HEARTBEAT.strongWant) triggers.push('这会儿特别想');
  if (topDim >= HEARTBEAT.minTopDim) triggers.push('某个念头很强');
  if (wantsCount >= HEARTBEAT.minWants) triggers.push('手里正缺东西');

  if (!triggers.length) {
    return { pulsed: false, thought: null, reason: '她现在不闲，也没什么特别想要的' };
  }
  if (!want) {
    return { pulsed: false, thought: null, reason: '闲着，但手里没有能做的事' };
  }

  // ④ 强度：闲得越狠、匹配越高，念头越强
  const intensity = clamp01(0.30 + boredom * 0.25 + wantScore * 0.25 + topDim * 0.2 + Math.min(0.15, wantsCount * 0.1));
  if (intensity < HEARTBEAT.minIntensity) {
    return { pulsed: false, thought: null, reason: `念头不够强（${intensity.toFixed(2)}）` };
  }

  // ⑤ 已经有同一件事的念头 → 攒起来，不新开
  const same = mind.thoughts.find((t) => !t.done && t.thought === want.thought);
  if (same) {
    const times = Number(same.times ?? 1);
    // 同一件事想 3 次就够了：再加热只会变成“100% 想了 113 次”的假念头
    if (times >= 3) {
      same.lastAt = now;
      return { pulsed: false, thought: null, reason: '这件事已经想了 3 次，等她自己动手' };
    }
    // 前面刚统一衰减了 0.1，这里补一点：净效果是缓慢降温，不是越攒越热
    same.intensity = clamp01(Number(same.intensity ?? 0.6) + 0.06);
    same.lastAt = now;
    same.times = times + 1;
    same.expiresAt = now + HEARTBEAT.thoughtTtlMs;
    if (want.dim) same.dim = want.dim;
    return { pulsed: true, thought: same, reason: '又想到这件事了' };
  }

  const thought = {
    id: `t_${now}_${mind.thoughts.length}_${Math.random().toString(36).slice(2, 8)}`,
    thought: want.thought,
    tool: want.tool,
    detail: want.detail ?? '',
    dim: want.dim ?? '',
    why: want.why,
    intensity,
    createdAt: now,
    lastAt: now,
    expiresAt: now + HEARTBEAT.thoughtTtlMs,
    times: 1,
    done: false,
    dropped: false,
  };
  mind.thoughts.push(thought);
  if (mind.thoughts.length > HEARTBEAT.maxThoughts) {
    mind.thoughts.sort((a, b) => (b.intensity ?? 0) - (a.intensity ?? 0));
    mind.thoughts.length = HEARTBEAT.maxThoughts;
  }
  mind.lastPulseAt = now;
  return { pulsed: true, thought, reason: '冒出一个念头（' + triggers.join('、') + '）' };
}

/** 她真的去做了 */
export function markDone(mind, id, now = Date.now()) {
  const t = (mind?.thoughts ?? []).find((x) => x.id === id);
  if (t) {
    t.done = true;
    t.doneAt = now;
  }
  if (mind) mind.cooldownUntil = now + HEARTBEAT.cooldownMs;
  return Boolean(t);
}

/** 想了一下，又不想了 */
export function dropThought(mind, id, now = Date.now()) {
  const t = (mind?.thoughts ?? []).find((x) => x.id === id);
  if (t) {
    t.dropped = true;
    t.droppedAt = now;
  }
  return Boolean(t);
}

/** 她此刻最想的那个念头 */
export function topThought(mind, now = Date.now()) {
  const live = liveThoughts(mind, now);
  if (!live.length) return null;
  return [...live].sort((a, b) => (b.intensity ?? 0) - (a.intensity ?? 0))[0];
}

/** 说一句人话 */
export function thoughtLine(mind, now = Date.now()) {
  const t = topThought(mind, now);
  if (!t) return '';
  return `${t.thought}（${Math.round(t.intensity * 100)}%${t.times > 1 ? `，想了 ${t.times} 次` : ''}）`;
}

/**
 * 两帧之间无聊应该涨多少。
 * 心跳是唯一的时钟，所以放这儿算。
 */
export function boredomGrowth(drive = {}, now = Date.now(), { perMinute = 0.002 } = {}) {
  const last = Number(drive?.lastPulseAt ?? drive?.lastActive ?? now);
  const minutes = Math.max(0, (now - last) / MINUTE);
  return Math.min(0.3, perMinute * Math.min(minutes, 180));
}

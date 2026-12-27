// 幻想推演：动手之前先在脑子里演一遍
//
// 人不是"收到消息→回一句"的映射器。她会在心里先过一遍：
//   我说这句，他会怎么接？会不会翻脸？我下不下得来台？
// 然后把最有把握的那条拿出来用；演错了会记住"我猜错了"。
//
// 这里不调模型，是**便宜的先验**：
//   招式 × 对方状态（好感/欠账/心情）× 她的德性（体面/克制/护短）
//   → 预期收益 / 风险 / 面子成本 → 选一条，给出"赌多大"
//
// 三条规矩：
//   ① 拿不准就承认拿不准（两条分差太小 → 犹豫），不硬编
//   ② 推演不是预言：落空要记账，校准下一次的把握
//   ③ 只产出"她想怎么做"，不产出台词 —— 台词是模型的事

export const FANTASY_VERSION = 1;
export const LOG_MAX = 30;

/** 她会的几手。每手的先验收益/面子/风险。 */
export const MOVES = {
  顶回去: { dp: -0.06, face: +0.30, risk: +0.28, soft: false },
  软下来: { dp: +0.16, face: -0.22, risk: +0.06, soft: true },
  装傻: { dp: +0.02, face: +0.08, risk: -0.12, soft: true },
  讲道理: { dp: -0.03, face: +0.04, risk: +0.12, soft: false },
  撒娇: { dp: +0.19, face: -0.16, risk: +0.18, soft: true },
  沉默: { dp: -0.09, face: +0.22, risk: -0.06, soft: false },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const r3 = (v) => Number(Number(v).toFixed(3));

/** 一句轻量的情境偏置：不猜语义，只让"这句话在说什么"进公式。 */
function cueBias(text = '') {
  const s = String(text ?? '');
  const out = {};
  const add = (move, v) => { out[move] = (out[move] ?? 0) + v; };
  // 普通请求不是撒娇；打招呼也不是撒娇；被骂废物要能顶回去，而不是卡在「没想好」。
  if (/(帮我|帮忙|请问|能不能|可以帮|怎么办|怎么做|怎么才能|怎么样|教我|写个|写一篇|写一段|查一下|翻译|推荐一下)/.test(s)) {
    add('讲道理', 0.12); add('软下来', 0.04); add('撒娇', -0.08); add('顶回去', -0.04);
  }
  if (/^(?:在吗|在不在|你好|嗨|哈喽|hello|hi|早上好|晚上好|早安|午安|晚安)[\s\S]{0,24}$/i.test(s.trim())) {
    add('软下来', 0.08); add('讲道理', 0.02); add('撒娇', -0.06); add('顶回去', -0.04);
  }
  if (/(废物|垃圾|滚蛋|去死|傻逼|白痴|闭嘴|没用|滚)/.test(s)) {
    add('顶回去', 0.32); add('沉默', 0.06); add('软下来', -0.16); add('撒娇', -0.10);
  }
  if (/(忘了|忘记了|答应|不算数|放鸽子|失约|怎么又)/.test(s)) {
    add('软下来', 0.08); add('装傻', 0.04); add('顶回去', -0.03);
  }
  if (/(累|加班|难受|烦|委屈|疼|哭|生病|不舒服)/.test(s)) {
    add('软下来', 0.07); add('撒娇', 0.01); add('顶回去', -0.02);
  }
  // “你怎么这么烦”是冲着她的，不是“我今天好累”；别把挨骂判成累。
  if (/(你(今天)?怎么这么烦|你真烦|烦死你|你.*(烦|讨厌)|讨厌你)/.test(s)) {
    add('顶回去', 0.24); add('沉默', 0.06); add('软下来', -0.08);
  }
  if (/(一起吃|火锅|吃饭|约|明天|要不要|一起去|想我|喜欢)/.test(s)) {
    add('撒娇', 0.07); add('装傻', 0.02); add('顶回去', -0.01);
  }
  if (/(不行|难看|蠢|废物|闭嘴|讨厌)/.test(s)) {
    add('顶回去', 0.08); add('沉默', 0.02); add('软下来', -0.04);
  }
  if (/(谢谢|感谢|陪我|一直陪|辛苦|喜欢你|爱你|想你了|幸好有你|厉害|真棒|聪明|可爱)/.test(s)) {
    add('软下来', 0.15); add('撒娇', 0.02); add('顶回去', -0.05);
  }
  if (/(随便|不管了|算了|无所谓|随你|不想理|别管我)/.test(s)) {
    add('顶回去', 0.42); add('沉默', 0.30); add('撒娇', -0.22); add('软下来', -0.18);
  }
  return out;
}

export function ensureFantasy(brain) {
  if (!brain || typeof brain !== 'object') return null;
  if (!brain.fantasy || typeof brain.fantasy !== 'object') brain.fantasy = {};
  const f = brain.fantasy;
  f.v = FANTASY_VERSION;
  f.active = f.active && typeof f.active === 'object' ? f.active : null;
  f.log = Array.isArray(f.log) ? f.log : [];
  f.calib = f.calib && typeof f.calib === 'object' ? f.calib : {};
  f.calib.runs = Number(f.calib.runs ?? 0);
  f.calib.hits = Number(f.calib.hits ?? 0);
  f.calib.misses = Number(f.calib.misses ?? 0);
  if (!f.calib.hitRate) {
    const n = f.calib.hits + f.calib.misses;
    f.calib.hitRate = n ? Number((f.calib.hits / n).toFixed(3)) : 0.5;
  }
  return f;
}

/**
 * 在心里演一遍。
 *
 * @param {object} brain
 * @param {{who?:string, text?:string, target?:object, moves?:string[]}} opts
 *   target = { p:0~1 好感, grudge:0~1 欠账, mood:-1~1 他最近的心情, bond:0~1 熟不熟 }
 * @returns {{branches:Array, pick:object|null, confidence:number, unsure:boolean, line:string}}
 */
export function imagine(brain, { who = '', text = '', target = {}, moves } = {}) {
  const f = ensureFantasy(brain);
  const t = {
    p: clamp(target.p ?? 0.5, 0, 1),
    grudge: clamp(target.grudge ?? 0, 0, 1),
    mood: clamp(target.mood ?? 0, -1, 1),
    bond: clamp(target.bond ?? 0.4, 0, 1),
  };
  const de = brain?.de?.axes ?? {};
  const traits = brain?.persona?.traits ?? {};
  const pride = clamp((de.体面 ?? 0.58) * 2 - 1, -1, 1);
  const hold = clamp((de.克制 ?? 0.5) * 2 - 1, -1, 1);
  const loyal = clamp((de.护短 ?? 0.62) * 2 - 1, -1, 1);
  const soft = clamp((traits.心软 ?? 0.5) * 2 - 1, -1, 1);
  const prickly = clamp((traits.嘴硬 ?? 0.5) * 2 - 1, -1, 1);
  const sharp = clamp((traits.敏感 ?? 0.5) * 2 - 1, -1, 1);
  const cue = cueBias(text);

  const list = (Array.isArray(moves) && moves.length ? moves : Object.keys(MOVES)).filter((m) => MOVES[m]);
  const branches = list.map((move) => {
    const b = MOVES[move];
    // 对方好感越高，"软"的路越有效；欠着账的人，"顶"更容易翻脸
    const dp = b.dp * (0.4 + t.p) + (b.soft ? t.mood * 0.08 : 0) - (b.soft ? 0 : t.grudge * 0.18);
    const faceGain = b.face * (0.5 + Math.max(0, pride) * 0.8);
    const risk = Math.max(0, b.risk * (0.6 + sharp * 0.6) + t.grudge * (b.soft ? 0.05 : 0.2));
    // 和行为习惯的一致性：心软的人硬不起来，嘴硬的人软不下去
    // 系数给足，否则会出现"嘴硬 0.9 却选撒娇"——那就不是她了
    const softFit = (soft - prickly * 0.7) * 0.12;
    const hardFit = (prickly - soft * 0.5) * 0.10;
    const fit = b.soft ? softFit : hardFit;
    const loyalBoost = move === '顶回去' ? loyal * 0.04 : 0;
    const restraintBoost = hold * (b.risk > 0.15 ? -0.05 : 0.02);
    // 撒娇是“有来由的软”，不是所有话的默认答案。没有明确撒娇线索时，压住先验；
    // 否则好感高的熟人只要开口，哪怕问“豆豆怎么了”也会推成撒娇。
    const noCoquetryCue = move === '撒娇' && !((cue[move] ?? 0) > 0) ? -0.12 : 0;
    const score = r3(dp * 2.2 + faceGain * 0.7 - risk + fit + loyalBoost + restraintBoost + (cue[move] ?? 0) + noCoquetryCue);
    return { move, dp: r3(dp), risk: r3(risk), face: r3(faceGain), score };
  }).sort((a, b) => b.score - a.score);

  // 调用方可能传了全是非法招式名（工具本身不暴露 moves，但公开 API 会）。
  // 过滤后为空就当作"拿不准"，不要拿 undefined 去读 top.move。
  if (!branches.length) {
    return {
      branches: [],
      pick: null,
      confidence: 0,
      unsure: true,
      line: `【推演】${who || '他'}这一句，我说不好——想不出该怎么接。`,
      target: t,
    };
  }

  const top = branches[0];
  const gap = branches.length > 1 ? top.score - branches[1].score : 1;
  const calib = Number(f?.calib?.hitRate ?? 0.5);
  const confidence = r3(clamp(0.36 + t.bond * 0.35 + (calib - 0.5) * 0.4 + Math.min(0.2, gap * 2), 0.15, 0.88));
  const unsure = gap < 0.015 || confidence < 0.385;

  const expect = top.move === '顶回去' ? '会愣一下，然后不太高兴'
    : top.move === '软下来' ? '会顺着台阶下'
      : top.move === '撒娇' ? '嘴上说我，其实拿我没办法'
        : top.move === '装傻' ? '多半就不追究了'
          : top.move === '讲道理' ? '会听，但不一定服'
            : '会当我在生气';
  const line = unsure
    ? `【推演】${who || '他'}这一句，我说不好——想${top.move}，又怕${top.move === '顶回去' ? '翻脸' : '下不来台'}。`
    : `【推演】我想${top.move}：${expect}（赌 ${Math.round(confidence * 100)}%）`;

  return { branches, pick: unsure ? null : top, confidence, unsure, line, target: t };
}

/** 记下她真选了哪一手（配合 imagine 用） */
export function commitFantasy(brain, { who = '', move = '', prediction = null, at = Date.now() } = {}) {
  const f = ensureFantasy(brain);
  if (!f || !MOVES[move]) return null;
  const rec = {
    id: `fa_${at.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    at, who: String(who).slice(0, 24), move,
    pred: prediction && typeof prediction === 'object'
      ? { dp: Number(prediction.dp ?? 0), risk: Number(prediction.risk ?? 0), score: Number(prediction.score ?? 0) }
      : null,
    settled: false,
  };
  f.active = rec;
  f.log.push(rec);
  if (f.log.length > LOG_MAX) f.log = f.log.slice(-LOG_MAX);
  f.calib.runs = Number(f.calib.runs ?? 0) + 1;
  return rec;
}

/**
 * 现实回来了：跟推演对一对。
 * @param {{reaction:number, text?:string}} opts reaction -1~1，对方实际的反应好坏
 */
export function settleFantasy(brain, { reaction = 0, text = '' } = {}, now = Date.now()) {
  const f = ensureFantasy(brain);
  if (!f || !f.active || f.active.settled) return { ok: false, reason: '没有待验证的推演' };
  const a = f.active;
  const pred = Number(a.pred?.dp ?? 0);
  const actual = clamp(reaction, -1, 1);
  // 只判方向：说会变好结果变差 = 猜错。
  // 反应接近 0 时没有方向，既不算对也不算错——以前无条件 hit，会把校准灌水。
  const neutral = Math.abs(actual) < 0.08;
  const hit = neutral ? null : Math.sign(pred) === Math.sign(actual);
  a.settled = true;
  a.neutral = neutral;
  a.actual = r3(actual);
  a.hit = hit;
  a.settledAt = now;
  if (!neutral) {
    f.calib.hits = Number(f.calib.hits ?? 0) + (hit ? 1 : 0);
    f.calib.misses = Number(f.calib.misses ?? 0) + (hit ? 0 : 1);
    const n = f.calib.hits + f.calib.misses;
    f.calib.hitRate = n ? Number((f.calib.hits / n).toFixed(3)) : 0.5;
  }
  f.active = null;
  const line = neutral
    ? `${a.move}这手，结果看不出来。`
    : (hit
      ? `${a.move}这手，猜对了。`
      : `我以为${a.move}会是${pred > 0 ? '好' : '坏'}的结果，猜错了。`);
  return { ok: true, hit, neutral, move: a.move, prediction: pred, actual: r3(actual), line };
}

/** 唤醒里那一行：只在她"心里还演着"或刚猜错的时候出现 */
export function fantasyLine(brain) {
  const f = ensureFantasy(brain);
  if (!f) return '';
  if (f.active && !f.active.settled) {
    const m = f.active.move;
    const conf = Number(f.calib?.hitRate ?? 0.5);
    return `【推演】还在想：${m}这手会不会把话说死（我自己猜中过 ${Math.round(conf * 100)}%）。`;
  }
  const last = [...f.log].reverse().find((x) => x.settled);
  if (last && last.hit === false && Date.now() - Number(last.settledAt ?? 0) < 6 * 3600000) {
    return `【推演】刚才想岔了：我以为${last.move}会好使，结果不是。`;
  }
  return '';
}

/**
 * 没事的时候做白日梦：拿一件她挂着的事，演一个"如果…会怎样"。
 * 产物进 memory.imagination（永不混进真实记忆）。
 */
export function daydream(brain, { topic = '', who = '', now = Date.now() } = {}) {
  const f = ensureFantasy(brain);
  if (!f) return null;
  const t = String(topic || '').slice(0, 40);
  if (!t) return null;
  const de = brain?.de?.axes ?? {};
  const pride = Number(de.体面 ?? 0.58);
  const soft = Number(brain?.persona?.traits?.心软 ?? 0.5);
  const moves = Object.keys(MOVES);
  // 用她的德性挑一个更像她的剧本
  const pick = pride > 0.62 ? (soft > 0.55 ? '沉默' : '顶回去')
    : soft > 0.6 ? '软下来' : moves[Math.floor((now / 86400000) % moves.length)];
  const scenes = {
    沉默: `要是${who || '他'}真来了，我大概就当没看见，等他自己开口。`,
    顶回去: `要是${who || '他'}又提这茬，我大概会顶回去，看他怎么接。`,
    软下来: `要是${who || '他'}先低头，我大概就顺台阶下了，不硬撑。`,
    装傻: `要是${who || '他'}问起，我大概装听不懂，先糊过去。`,
    撒娇: `要是${who || '他'}在，我大概会赖一下，看他哄不哄。`,
    讲道理: `要是${who || '他'}较真，我大概会把道理摊开讲一遍。`,
  };
  const scene = scenes[pick] ?? scenes['沉默'];
  const rec = {
    id: `im_${now}_f`,
    at: now,
    about: t,
    move: pick,
    text: `${t}——${scene}`,
    isReal: false,
    source: 'fantasy',
  };
  f.log.push({ id: rec.id, at: now, who: who || '', move: pick, pred: null, settled: true, hit: true, actual: 0, daydream: true });
  if (f.log.length > LOG_MAX) f.log = f.log.slice(-LOG_MAX);
  return rec;
}

/** 校准分（给面板/工具看） */
export function fantasyStats(brain) {
  const f = ensureFantasy(brain);
  const n = Number(f?.calib?.hits ?? 0) + Number(f?.calib?.misses ?? 0);
  return {
    runs: Number(f?.calib?.runs ?? 0),
    settled: n,
    hitRate: Number(f?.calib?.hitRate ?? 0.5),
    active: f?.active ?? null,
  };
}

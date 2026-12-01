// 动机：她为什么这时候会打开某个软件、用它干什么。
//
// 不是"六种需求选一个"——那是抽屉，不是人。
//
//   心情 + 人设 + 状态 + 场景  →  六根连续的轴
//   卡里的兴趣 + 软件画像      →  各软件匹配分
//   按分加权抽一个             →  不是每次都想同一件事
//   配上"具体做什么"           →  这才叫"一种想法"，不是"一个分类"
//
// 100 个人应该出 100 种想法：不是 100 个软件，而是
// 「听老歌」「逛购物看衣服」「刷猫的视频」这样一格一格都不同的东西。

import { effectiveTaste as appTasteOf, APP_AFFINITY } from './apps.js';
import { rankInKind } from './trial.js';

/** 六根轴 */
export const DIMS = {
  stimulation: { label: '想看热闹', word: '热闹' },
  quiet: { label: '想安静一会儿', word: '安静' },
  social: { label: '想和人说话', word: '有人说话' },
  consume: { label: '想看看有什么可买的', word: '看看东西' },
  learn: { label: '想看新鲜的', word: '新鲜事' },
  rest: { label: '想歇着', word: '歇着' },
};

const DIM_KEYS = Object.keys(DIMS);
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** 她此刻的倾向向量 */
export function behaviorVector({ traits = {}, affect = null, drive = {}, scene = 'idle', memory = null } = {}) {
  const g = (k, d = 0.5) => Number(traits[k] ?? d);
  const p = Math.max(-1, Math.min(1, Number(affect?.p ?? 0)));
  const d = Number(affect?.d ?? 0.5);
  const boredom = clamp01(drive?.boredom ?? 0.3);
  const fatigue = clamp01(drive?.fatigue ?? 0.2);
  const energy = clamp01(drive?.energy ?? 0.7);

  const threads = (memory?.threads ?? []).filter((t) => !t.closed).length;
  const unmet = (memory?.expectations ?? []).filter((e) => e.unmet).length;

  const vec = {
    stimulation: clamp01(0.15 + boredom * 0.38 + g('活泼') * 0.38 + (p > 0 ? 0.10 : 0) - fatigue * 0.35),
    quiet: clamp01(0.08 + fatigue * 0.50 + (p < 0 ? -p * 0.25 : 0) + (1 - g('社交')) * 0.28 + g('敏感') * 0.28),
    social: clamp01(g('社交') * 0.62 + (threads > 0 ? 0.2 : 0) + (scene === 'alone' ? 0.25 : 0) + (unmet > 0 ? 0.1 : 0) - fatigue * 0.2 - g('懒') * 0.12),
    consume: clamp01(0.04 + g('好奇') * 0.30 + g('敏感') * 0.26 + boredom * 0.10 + (scene === 'idle' ? 0.04 : 0)),
    learn: clamp01(g('好奇') * 0.62 + (d > 0.6 ? 0.10 : 0) - fatigue * 0.25 - g('懒') * 0.12),
    rest: clamp01(fatigue * 0.58 + (1 - energy) * 0.24 + g('懒') * 0.22 + (p < -0.5 ? 0.1 : 0)),
  };

  const BONUS = {
    working: { quiet: 0.20, stimulation: -0.10, consume: 0.08, learn: 0.15 },
    late_night: { rest: 0.25, stimulation: -0.10 },
    alone: { social: 0.20 },
    upset: { quiet: 0.15, social: -0.15 },
    happy: { stimulation: 0.15, social: 0.10 },
    idle: { stimulation: 0.06, consume: 0.03 },
    going_out: { learn: 0.25, stimulation: 0.1 },
  };
  for (const [k, v] of Object.entries(BONUS[scene] ?? {})) {
    if (vec[k] !== undefined) vec[k] = clamp01(vec[k] + v);
  }
  for (const k of DIM_KEYS) vec[k] = Number(vec[k].toFixed(2));
  return vec;
}

export function topDims(vec, limit = 2) {
  return DIM_KEYS
    .map((k) => ({ dim: k, value: vec[k], label: DIMS[k].label }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/* ── 软件画像 ── */

const GUESS = [
  { kind: 'shop', re: /taobao|tmall|pdd|pinduoduo|jd|shop|mall|meituan|shangou|eleme|淘宝|天猫|拼多多|京东|购物|美团|闪购|饿了么/i,
    offers: { consume: 0.95, stimulation: 0.5, learn: 0.2 }, label: '逛购物',
    tags: ['衣服', '小玩意', '零食', '数码', '家居', '化妆品', '鞋', '文具', '绿植', '杯子'], act: '看{tag}' },
  { kind: 'video', re: /douyin|kuaishou|tiktok|抖音|快手/i,
    offers: { stimulation: 0.9, consume: 0.45, learn: 0.3 }, label: '刷短视频',
    tags: ['猫', '搞笑', '美食', '唱歌', '穿搭', '宠物', '舞蹈', '健身', '露营', '手工'], act: '看{tag}的视频' },
  { kind: 'longvideo', re: /bilibili|b站|youtube|好看/i,
    offers: { stimulation: 0.55, learn: 0.85, consume: 0.2 }, label: '看视频',
    tags: ['番剧', '知识', '鬼畜', '纪录片', '游戏', '科技', '历史', '音乐'], act: '看{tag}' },
  { kind: 'live', re: /live|直播/i,
    offers: { stimulation: 0.8, social: 0.5, consume: 0.4 }, label: '看直播',
    tags: ['唱歌', '游戏', '聊天', '带货', '户外', '乐器'], act: '看{tag}直播' },
  { kind: 'note', re: /xiaohongshu|小红书|ins/i,
    offers: { consume: 0.7, learn: 0.5, stimulation: 0.4 }, label: '逛小红书',
    tags: ['穿搭', '美食', '旅行', '装修'], act: '看{tag}' },
  { kind: 'chat', re: /wechat|weixin|qq|weibo|微博|微信/i,
    offers: { social: 0.9, stimulation: 0.3 }, label: '聊天', tags: [], act: '找人说话' },
  { kind: 'search', re: /search|lookup|web|查|搜|browse/i,
    offers: { learn: 0.85, stimulation: 0.2 }, label: '查东西',
    tags: ['知识', '新闻', '教程', '百科'], act: '查{tag}' },
  { kind: 'map', re: /map|amap|baidu_map|gaode|navigation|导航|地图|高德|百度地图|腾讯地图/i,
    offers: { learn: 0.55, social: 0.1, stimulation: 0.3 }, label: '查路线',
    tags: ['路线', '附近', '怎么走'], act: '查{tag}' },
  { kind: 'doc', re: /word|excel|ppt|doc|office|文档|表格|幻灯片|笔记/i,
    offers: { learn: 0.7, quiet: 0.45 }, label: '写东西',
    tags: ['文档', '表格', '笔记'], act: '做{tag}' },
  { kind: 'browser', re: /browser|chrome|edge|firefox|浏览器/i,
    offers: { learn: 0.7, stimulation: 0.3 }, label: '开浏览器',
    tags: ['新闻', '攻略', '教程'], act: '看{tag}' },
  { kind: 'gallery', re: /photo|camera|album|相册|相机|拍照/i,
    offers: { quiet: 0.4, stimulation: 0.4 }, label: '翻相册',
    tags: ['旧照片', '截图', '风景'], act: '看{tag}' },
  { kind: 'files', re: /file|explorer|finder|文件|文件夹/i,
    offers: { learn: 0.55, quiet: 0.5 }, label: '整理文件',
    tags: ['下载', '桌面', '旧文件'], act: '整理{tag}' },
  { kind: 'music', re: /music|musicapp|歌|音乐/i,
    offers: { quiet: 0.8, rest: 0.5, stimulation: 0.2 }, label: '听歌',
    tags: ['老歌', '纯音乐', '摇滚', '说唱', '民谣', '爵士', '电子'], act: '听{tag}' },
  { kind: 'book', re: /read|book|novel|小说|读书/i,
    offers: { learn: 0.6, quiet: 0.7 }, label: '看书',
    tags: ['小说', '悬疑', '历史', '散文', '科幻', '武侠'], act: '看{tag}' },
  { kind: 'game', re: /game|游戏/i,
    offers: { stimulation: 0.85, social: 0.3 }, label: '玩游戏',
    tags: ['开黑', '单机', '手游', '解谜', '休闲'], act: '玩{tag}' },
];

export function appProfile(cap = {}) {
  if (cap.offers && typeof cap.offers === 'object' && Object.keys(cap.offers).length) {
    const nameOnly = String(cap.name ?? '') + ' ' + String(cap.description ?? '');
    const guessed = GUESS.find((g) => g.re.test(nameOnly));
    return {
      kind: cap.kind ?? guessed?.kind ?? 'custom',
      label: cap.label ?? guessed?.label ?? cap.name,
      offers: cap.offers,
      tags: cap.tags ?? guessed?.tags ?? [],
      act: cap.act ?? guessed?.act ?? '看{tag}',
    };
  }
  const name = String(cap.name ?? '') + ' ' + String(cap.description ?? '');
  for (const g of GUESS) if (g.re.test(name)) return g;
  return null;
}

function cosine(vec, offers) {
  let dot = 0; let na = 0; let nb = 0;
  for (const k of DIM_KEYS) {
    const a = Number(vec[k] ?? 0);
    const b = Number(offers?.[k] ?? 0);
    dot += a * b; na += a * a; nb += b * b;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** 卡里的兴趣跟这个软件能对上几个 */
export function interestHits(profile, taste = {}) {
  const tags = Array.isArray(profile?.tags) ? profile.tags : [];
  const keys = Object.keys(taste ?? {}).filter((k) => Number(taste[k]) > 0.3);
  return keys.filter((k) => tags.some((t) => k.includes(t) || t.includes(k)));
}

/**
 * 一个软件对她的匹配分。
 * 基础分压到 0~0.55，**兴趣加成能压过它**——"喜欢猫"应该比"有点累"更管用。
 */
/** 内容类型 → 人话 */
const KIND_LABEL = {
  解压: '解压视频', 搞笑: '搞笑段子', 动物: '小动物', 做饭: '做饭视频',
  游戏: '游戏', 科技: '科技', 情感: '情感故事', 历史: '历史',
  离谱新闻: '离谱新闻', 带货: '带货', 美妆: '美妆', 穿搭: '穿搭',
  旅行: '旅行', 美食: '美食', 宠物: '宠物', 家居: '家居', 学习: '学习',
  老歌: '老歌', 翻唱: '翻唱', 纪录片: '纪录片', 新闻: '新闻',
};
const kindLabel = (k) => KIND_LABEL[k] ?? k;

/** 平台名不是内容类型，别混进来 */
const PLATFORM_KINDS = new Set(['xiaohongshu', 'video', 'douyin', 'bilibili', 'qq', 'wechat', 'kuaishou', 'weibo']);

/** 她和某个平台天生合不合（来自 apps.js 的 APP_AFFINITY） */
function affinityOf(app, traits = {}) {
  const w = APP_AFFINITY[app];
  if (!w) return 0;
  let score = 0;
  let total = 0;
  for (const [k, v] of Object.entries(w)) {
    score += (Number(traits[k] ?? 0.5)) * v;
    total += Math.abs(v);
  }
  return total ? Math.max(0, Math.min(1, score / total)) : 0;
}

/**
 * 一个软件对她的匹配分，三段：
 *   ① 她这会儿要什么（六轴余弦）   权重 0.55
 *   ② 她跟这个平台天生合不合       权重 0.25
 *   ③ 这个平台里她爱看什么（含经历） 权重 0.25
 */
export function scoreApp(vec, profile, { traits = {}, memory = null, app = '' } = {}) {
  if (!profile) return { base: 0, content: [], affinity: 0, score: 0 };

  const base = cosine(vec, profile.offers) * 0.55;

  const kinds = Object.entries(appTasteOf(memory ?? {}, app || profile.label, traits))
    .filter(([k, v]) => Number(v) > 0.35 && !PLATFORM_KINDS.has(k))
    .sort((a, b) => b[1] - a[1]);

  const content = kinds.slice(0, 2).map(([k, v]) => ({ kind: k, value: Number(v.toFixed(2)) }));
  const contentScore = content.length ? content.reduce((s2, x) => s2 + x.value, 0) / content.length : 0;
  const affinity = affinityOf(app || profile.label, traits);

  const score = Math.min(1, base + affinity * 0.25 + contentScore * 0.25 + 0.03);
  return { base: Number(base.toFixed(3)), content, affinity: Number(affinity.toFixed(2)), score: Number(score.toFixed(3)) };
}

/**
 * 同一类软件里挑一个（高德 / 百度地图 都是"查路线"）。
 *
 * 按"她用得多不多 + 她更习惯哪个"选，而不是永远第一个注册的。
 */
export function pickInKind(list = [], memory = null, rng = Math.random) {
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const weightOf = (x) => {
    const bucket = memory?.apps?.[x.tool];
    const used = Array.isArray(bucket?.seen) ? bucket.seen.length : 0;
    const learned = Object.values(bucket?.taste ?? {}).reduce((s2, v) => s2 + Math.abs(Number(v) || 0), 0);
    return 1 + Math.min(3, used * 0.2) + Math.min(1, learned);
  };
  const weights = list.map((x) => weightOf(x) * (0.5 + x.score));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < list.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

/** 按分加权抽一个（不是永远取最高） */
function weightedPick(list, rng, temperature = 3) {
  if (!list.length) return null;
  const weights = list.map((x) => Math.pow(Math.max(0.001, x.score), temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < list.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

/** 程度/时间感：同一个动作，不同状态下的说法不同 */
function makeModifier({ drive = {}, memory = null } = {}) {
  const fatigue = Number(drive?.fatigue ?? 0.2);
  const energy = Number(drive?.energy ?? 0.7);
  const boredom = Number(drive?.boredom ?? 0.3);
  const threads = (memory?.threads ?? []).filter((t) => !t.closed).length;

  if (threads > 0 && boredom > 0.5) return '，顺便看看有没有人回我';
  if (fatigue > 0.8) return '，看两眼就困了';
  if (fatigue > 0.7) return '，刷一会儿就睡';
  if (energy > 0.85) return '，能看挺久';
  if (energy > 0.7 && boredom > 0.6) return '，看到没意思为止';
  if (boredom > 0.8) return '，直到不无聊为止';
  if (fatigue > 0.5) return '，看两条就歇';
  if (boredom > 0.6) return '，打发一会儿';
  if (boredom < 0.3 && fatigue < 0.4) return '，就随便看看';
  return '';
}

/** 具体做什么——这一层才让"100 个人"有 100 种想法 */
/**
 * 轴和内容不能打架。
 *
 * 之前出过「想安静，去听搞笑段子」——加权抽签抽到哪就是哪，
 * 读起来像闹鬼，不像她自己的想法。
 */
const DIM_BAN = {
  quiet: ['搞笑', '鬼畜', '摇滚', '说唱', '带货', '跳舞', '高燃'],
  rest: ['搞笑', '鬼畜', '摇滚', '说唱', '带货', '跳舞'],
  stimulation: ['散文', '纯音乐', '冥想'],
  learn: ['鬼畜', '跳舞'],
  social: [],
  consume: [],
};

function fitsDim(dim, kind) {
  return !(DIM_BAN[dim] ?? []).includes(kind);
}

const CONTENT_KINDS = new Set(['video', 'longvideo', 'shop', 'live', 'note', 'music', 'book', 'game']);

/**
 * 两类东西，两种思维：
 *
 *   娱乐（抖音/B站/音乐/游戏）→ **想去就去**，凭心情，不需要比较
 *   工具（地图/购物/文档/文件/浏览器）→ **有目标**，要出几条解法让她挑
 */
export const KIND_MODE = {
  video: 'fun', longvideo: 'fun', note: 'fun', music: 'fun', book: 'fun', game: 'fun', live: 'fun',
  map: 'tool', doc: 'tool', browser: 'tool', files: 'tool', gallery: 'tool',
  shop: 'tool', search: 'tool', chat: 'tool',
};

/** 工具类：同一个目标，几条不同的走法 */
const PLAN_VARIANTS = {
  map: [
    { label: '走最快的那条', why: '赶时间就算了，走快点的' },
    { label: '走少收费的', why: '能省一点是一点' },
    { label: '避开堵的那段', why: '不想堵在路上' },
  ],
  shop: [],   // 购物不靠模板：靠同类比价（trial.js）
  doc: [
    { label: '先列个提纲', why: '想清楚再写' },
    { label: '直接往下写', why: '不想想太多' },
    { label: '翻翻上次那篇照着来', why: '有个底子稳一点' },
  ],
  files: [
    { label: '只清下载目录', why: '那里最乱' },
    { label: '按日期归档', why: '以后好找' },
    { label: '只留最近的', why: '旧的不看了' },
  ],
  browser: [
    { label: '直接搜', why: '想知道答案' },
    { label: '翻两页看看', why: '不着急' },
  ],
  search: [
    { label: '直接搜关键词', why: '先看看有什么' },
    { label: '换个说法再搜一次', why: '刚那个没搜到' },
  ],
  gallery: [
    { label: '翻最近的', why: '想看看最近拍的' },
    { label: '找找以前的', why: '突然想起点旧的' },
  ],
  chat: [
    { label: '找那个一直在的人', why: '想说说话' },
    { label: '回一下没回的', why: '心里记着' },
  ],
};

function makeDetail(profile, content, rng, dim = '') {
  const pool = CONTENT_KINDS.has(profile?.kind)
    ? (content ?? []).map((x) => x.kind).filter((k) => fitsDim(dim, k))
    : [];
  if (!pool.length) {
    const tags = profile.tags ?? [];
    if (!tags.length) return '';
    const tag = tags[Math.floor(rng() * tags.length)];
    return String(profile.act ?? '看{tag}').replace('{tag}', tag);
  }
  // 两条内容里抽一个——今天想看猫、明天想看游戏，是正常的
  const kind = kindLabel(pool[Math.floor(rng() * pool.length)]);
  const verb = /听|music|歌/i.test(profile.label ?? '') ? '听' : (/游戏|game/i.test(profile.label ?? '') ? '玩' : '看');
  return verb + kind;
}

/**
 * 她这会儿想干什么。
 * @param {Function} [o.rng] 传了就能复现（同一个人同一刻）
 */
export function motivation({ traits, affect, drive, scene, memory, capabilities = [], rng = Math.random } = {}) {
  const vec = behaviorVector({ traits, affect, drive, scene, memory });
  const top = topDims(vec, 2);
  // 口味从 apps.js 取：人设是先验（七成），刷出来的经历压在上面（三成）

  const ranked = capabilities
    .map((c) => {
      const profile = appProfile(c);
      if (!profile) return null;
      const s = scoreApp(vec, profile, { traits: traits ?? {}, memory, app: c.name });
      return { tool: c.name, label: profile.label, profile, ...s };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  const lazy = Number(traits?.懒 ?? 0.5);
  const threshold = Number((0.40 + 0.24 * lazy).toFixed(2));

  // 按"类"分组：高德和百度地图都是"查路线"，不各算一份
  const byKind = new Map();
  for (const item of ranked) {
    const k = item.profile?.kind ?? item.tool;
    if (!byKind.has(k)) byKind.set(k, []);
    byKind.get(k).push(item);
  }
  const groups = [...byKind.entries()]
    .map(([kind, list]) => ({ kind, list, score: list[0].score, label: list[0].label, profile: list[0].profile }))
    .sort((a, b) => b.score - a.score);

  // 只跟最好那一档比：差太多的不参与抽签（免得抽出「想安静却去刷搞笑」）
  const topScore = groups[0]?.score ?? 0;
  const candidates = groups.filter((g) => g.score >= threshold && g.score >= topScore * 0.75);
  if (!candidates.length) {
    const idleBase = { rest: '就躺着，什么也不想干', quiet: '想安静待着，不想翻手机', stimulation: '有点闷，但也不想动', consume: '想看看东西，又懒得打开', learn: '有点想看点新鲜的，但没劲', social: '想找人说话，又不知道找谁' }[top[0].dim] ?? '什么也不想干';
    const idleTail = (() => {
      const mod = makeModifier({ drive, memory });
      if (!mod) return '，就这么待着';
      if (/打发|看挺久|没意思|不无聊/.test(mod)) return '，但又懒得起';
      return mod;
    })();
    const idle = idleBase + idleTail;
    return {
      want: null, vector: vec, top, ranked, idle,
      note: ranked.length
        ? `她现在${top[0].label}，但手里这些软件都对不上（最接近的是 ${ranked[0].label}，${ranked[0].score}）。`
        : '手里还没有能用的软件。',
    };
  }

  // 先在"类"之间抽一个，再在类里挑一个具体软件
  const pickedGroup = weightedPick(candidates, rng, 1.7);
  // 同类里：**先按试出来的经验排**（哪家便宜、哪家老失败），再按习惯抽
  const tried = rankInKind({ kind: pickedGroup.kind, apps: pickedGroup.list, memory });
  const picked = (tried.length && rng() > 0.15 ? (tried[0].tried ? tried[0] : pickInKind(tried, memory, rng)) : pickInKind(pickedGroup.list, memory, rng)) ?? pickedGroup.list[0];

  const dim = DIM_KEYS
    .map((k) => ({ k, v: Number(vec[k]) * Number(picked.profile.offers?.[k] ?? 0) }))
    .sort((a, b) => b.v - a.v)[0].k;
  const detail = makeDetail(picked.profile, picked.content, rng, dim);
  const modifier = makeModifier({ drive, memory });

  // 工具类：不只给一个答案，给几条走法让她挑
  const mode = KIND_MODE[pickedGroup.kind] ?? 'fun';
  const variants = (PLAN_VARIANTS[pickedGroup.kind] ?? []).map((v, i) => ({
    label: v.label,
    why: v.why,
    tool: picked.tool,
    score: Number(Math.max(0.3, picked.score - i * 0.04).toFixed(2)),
  }));
  const sameKindOptions = mode === 'tool' && pickedGroup.list.length > 1
    ? rankInKind({ kind: pickedGroup.kind, apps: pickedGroup.list, memory }).map((x) => ({
      label: x.avgPrice !== null ? `${x.tool}（均价 ${x.avgPrice}）` : x.tool,
      why: x.reason,
      tool: x.tool,
      score: x.ev,
    }))
    : [];
  const options = sameKindOptions.length ? sameKindOptions : variants;

  const want = {
    tool: picked.tool,
    kind: pickedGroup.kind,
    mode,
    options,

    label: picked.label,
    detail,
    thought: (detail ? `想${DIMS[dim].word}，去${detail}` : `想${DIMS[dim].word}，去${picked.label}`) + modifier,
    dim,
    dimLabel: DIMS[dim].label,
    score: picked.score,
    content: picked.content,
    why: detail ? `${DIMS[dim].label}，所以去${detail}` : `${DIMS[dim].label}，所以想${picked.label}`,
    sameKind: pickedGroup.list.map((x) => x.tool),
    trialReason: picked.reason ?? '',
    alternatives: groups.slice(0, 3).map((g) => g.label),
  };

  return { want, vector: vec, top, ranked, note: `${want.why}（匹配 ${picked.score}）` };
}

// 从人设卡里"长"出东西——不是从外部配置读。
//
// 规范 §2.1：人设是根，其余都是长出来的。
// 所以 traits 和 units 都必须从 roles/<角色>.md 抽取，而不是写死一组数字。
// 同一张卡永远抽出同一组值（确定性），换一张卡就长出另一条鱼。

/**
 * 特质词表：特质 → 该特质在文本里的说法。
 * 这不是"设定"，是"词典"——用来读人设卡，不是用来规定她。
 */
export const TRAIT_LEXICON = {
  嘴硬: ['傲娇', '嘴硬', '毒舌', '顶回去', '怼', '不服软', '嘴不饶人', '嘴炮', '不认错', '伶牙俐齿'],
  心软: ['心软', '温柔', '在意', '心疼', '放下傲娇', '认真接一句', '软了', '舍不得', '护着'],
  好奇: ['好奇', '有意思', '新鲜', '好玩', '感兴趣', '想看看', '新鲜感', '什么都想'],
  好动: ['好动', '闲不住', '主动', '活跃', '动起来', '坐不住', '折腾', '跑来跑去'],
  敏感: ['敏感', '察觉', '细腻', '注意到', '放在心上', '记着', '被戳'],
  固执: ['固执', '倔', '不认', '坚持', '一根筋', '改不了', '认死理'],
  自信: ['自信', '实力', '靠谱', '不含糊', '有把握', '我说了算'],
  爱反思: ['反思', '琢磨', '想过', '回头看', '复盘', '反省'],
  理性: ['理性', '逻辑', '判断', '正事', '分析', '讲道理'],
  社交: ['黏人', '找人', '陪聊', '社交', '熟人', '热闹', '凑过去', '搭话'],
  活泼: ['活泼', '元气', '开心', '高兴', '爱笑', '欢喜', '闹'],
  懒: ['懒', '懒得', '不想动', '躺', '摆烂', '摸鱼'],
};

/** 角色卡里可以直接写：`性格：嘴硬=0.9 心软=0.6` —— 手写覆盖自动统计 */
// 「性格：」后面可以同一行，也可以换行往下写，直到空行为止
const HINT_RE = /^[\s#>*\-\d.、]*?(?:性格|特质|traits)\s*[:：][ \t]*([\s\S]*?)(?=\n[ \t]*\n|\n#{1,6}\s|(?![\s\S]))/im;
// 列表写法：- 嘴硬 0.85 / * 心软=低
const HINT_LIST_RE = /^[ \t]*[-*+][ \t]+([\u4e00-\u9fa5A-Za-z]{2,8})[ \t]*[=:：]?[ \t]*(\d+(?:\.\d+)?%?|很高|偏高|中等|低|高|很低|偏低|极低)[ \t]*$/gm;

/** 压缩指数：让"出现最多的特质"不至于把其余全部压到地板。
 *  1.0 = 原始比例（很极端）；0.7 = 感知上更接近"人都有一点"。 */
const TRAIT_CURVE = 0.7;

function countKeyword(text, words) {
  let n = 0;
  for (const w of words) {
    let from = 0;
    for (;;) {
      const at = text.indexOf(w, from);
      if (at < 0) break;
      n += 1;
      from = at + w.length;
    }
  }
  return n;
}

/**
 * 从人设卡正文抽出 traits（0~1）——**已知的 12 个维度**。
 * 这是"常见结果"的先验词表，不是封闭枚举；新维度由 extractOpenTraits 自己长。
 */
// 程度副词 → 强度系数。以前只数次数，然后拿"最多那个"归一成 1，
// 结果卡里写一句"有点嘴硬"就是 1.00 —— 每条鱼的性格都是满格。
const DEGREE = {
  有点: 0.72, 有些: 0.75, 比较: 0.8, 稍微: 0.7, 不太: 0.6,
  挺: 1.05, 蛮: 1.05, 很: 1.12, 相当: 1.15, 太: 1.15,
  特别: 1.22, 非常: 1.25, 超级: 1.25, 超: 1.2, 极其: 1.3,
};

/** 次数 → 基础强度：一次出现只是"提过"，四次以上才算"这就是她" */
function baseStrength(n) {
  if (n <= 0) return 0;
  if (n === 1) return 0.5;
  if (n === 2) return 0.66;
  if (n === 3) return 0.8;
  return 0.92;
}

/** 每次命中，往回看 4 个字里有没有程度词，取平均 */
function strengthOf(text, words) {
  let n = 0;
  let modSum = 0;
  let modCount = 0;
  for (const w of words) {
    let at = 0;
    while (true) {
      const i = text.indexOf(w, at);
      if (i < 0) break;
      n += 1;
      const before = text.slice(Math.max(0, i - 4), i);
      const hit = Object.entries(DEGREE).find(([k]) => before.includes(k));
      if (hit) { modSum += hit[1]; modCount += 1; }
      at = i + w.length;
    }
  }
  const mod = modCount ? modSum / modCount : 1;
  return { n, mod };
}

export function extractTraits(cardText) {
  const text = String(cardText ?? '');
  const traits = {};
  for (const [trait, words] of Object.entries(TRAIT_LEXICON)) {
    const { n, mod } = strengthOf(text, words);
    if (!n) { traits[trait] = 0.15; continue; }
    const v = baseStrength(n) * mod;
    traits[trait] = Math.max(0.15, Math.min(1, Number(v.toFixed(3))));
  }
  return traits;
}

/* ── 开放维度：她自己长出来的性格 ─────────────────────────────
 *
 * 12 个已知维度只是"常见说法"的词表，不是唯一答案。
 * 卡里写"我这人特别较真""我有点社恐"，「较真」「社恐」不是词表里的，
 * 但它们确实描述她——那就该成为维度。
 *
 * 抽取规则（确定性，不靠模型）：
 *   ① 「很/有点/特别/太/超/挺/比较 + X」里的 X
 *   ② 行首「我 + X，」里的 X
 *   ③ 命中已知词表的归到已知维度，其余作为新维度
 */

const ADVERB_RE = /(?:很|有点|特别|太|超|挺|比较|蛮|相当)([\u4e00-\u9fa5]{2,3})/g;
const SELF_RE = /我(?:这人|这个人|嘛|呢)?([\u4e00-\u9fa5]{2,3})(?=[，,。；;]|\s|$)/g;

/** 这些不是性格，是动作/虚词 */
const NOT_TRAIT = new Set([
  // 语气/判断碎片
  '觉得', '认为', '知道', '喜欢', '讨厌', '想要', '需要', '可以', '应该', '不会', '不要',
  '就是', '还是', '也是', '不是', '有点', '一些', '什么', '这个', '那个', '一个', '时候',
  '说话', '做事', '这样', '那样', '一样', '很多', '多少', '怎么', '为什么',
  // 客套/礼貌/情绪短语：这些是"当下反应"，不是"她是谁"
  '不好意思', '没关系', '没问题', '不客气', '谢谢', '对不起', '抱歉', '辛苦',
  '开心', '难过', '生气', '高兴', '无聊', '累了', '困了', '饿了',
  // 指代/泛称
  '大家', '别人', '有人', '东西', '事情', '地方', '时间', '感觉', '反正', '其实',
]);

/** 这些词尾/词头一律不当性格（「的鱼」「是鱼」这类碎片） */
const NOT_TRAIT_RE = /^(?:的|是|在|有|和|与|或|把|被|让|给|对|跟|就|也|还|都|很|太|挺|更|最|不|没)/;

/** 已被已知词表覆盖的说法，不再重复建维度 */
function knownTraitOf(word) {
  for (const [trait, words] of Object.entries(TRAIT_LEXICON)) {
    if (trait === word) return trait;
    if (words.some((w) => w === word || w.includes(word) || word.includes(w))) return trait;
  }
  return null;
}

/**
 * 抽出「开放维度」——卡里出现、但不在 12 维词表里的性格词。
 * @returns {Record<string, number>} 新维度 → 权重
 */
const ADVERBS = ['比较', '相当', '特别', '有点', '很', '太', '超', '挺', '蛮'];

function stripAdverb(word) {
  for (const a of ADVERBS) {
    if (word.startsWith(a) && word.length > a.length + 1) return word.slice(a.length);
  }
  return word;
}

export function extractOpenTraits(cardText, { max = 8, known = null } = {}) {
  const text = plainText(cardText);
  const counts = new Map();

  const add = (raw) => {
    const word = stripAdverb(String(raw ?? '').trim());
    if (!word || word.length < 2 || word.length > 4) return;
    if (NOT_TRAIT.has(word)) return;
    // 系动词/程度词的碎片：「的鱼」「是鱼」这种不是性格
    if (NOT_TRAIT_RE.test(word)) return;
    if (knownTraitOf(word)) return;          // 归到已知维度了，不重复
    if (known && known[word] !== undefined) return;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  };

  for (const m of text.matchAll(ADVERB_RE)) add(m[1]);
  for (const m of text.matchAll(SELF_RE)) add(m[1]);

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, max);
  const maxN = Math.max(1, ...sorted.map(([, n]) => n));
  const out = {};
  for (const [word, n] of sorted) {
    out[word] = Math.max(0.3, Math.min(1, Math.pow(n / maxN, TRAIT_CURVE)));
  }
  return out;
}
/**
 * 手写覆盖：卡里写一行 `性格：嘴硬=0.9 心软=0.6`，就按这个来。
 * 用来治"自动统计抽不准"——人比算法更知道她是啥样。
 */
/**
 * 把"高/低/中等"这种说法翻成数字。
 *
 * 以前是非数字就 `continue`——用户写「嘴硬=低」直接被丢掉，
 * 然后自动抽取把嘴硬填成 1，用户以为自己写了"低"，实际得到"很高"，**而且没有任何提示**。
 */
const QUALITATIVE = [
  [/^(?:极高|非常高|特别高|超级高|拉满|爆表)$/, 0.95],
  [/^(?:很高|偏高|较高|有点高|挺高)$/, 0.75],
  [/^(?:高|强|明显)$/, 0.8],
  [/^(?:中等|一般|普通|普通水平|中)$/, 0.5],
  [/^(?:很低|极低|几乎没有|偏弱)$/, 0.15],
  [/^(?:偏低|较低|有点低|挺低|弱)$/, 0.3],
  [/^(?:低|小|不明显)$/, 0.25],
];

export function parseTraitValue(raw) {
  const t = String(raw ?? '').trim();
  if (!t) return null;
  const num = Number(t);
  if (Number.isFinite(num)) return Math.max(0, Math.min(1, num));
  const pct = t.match(/^(\d+(?:\.\d+)?)\s*[%％]$/);
  if (pct) return Math.max(0, Math.min(1, Number(pct[1]) / 100));
  for (const [re, v] of QUALITATIVE) if (re.test(t)) return v;
  return null; // 真的不认识
}

/**
 * 解析卡里的手写特质。
 * @returns {{traits:object, hints:Array<{name:string,raw:string,value:number|null}>}}
 */
export function parseTraitHints(traits = {}, cardText = '') {
  const m = HINT_RE.exec(String(cardText));
  const out = { ...traits };
  const hints = [];
  // 没有「性格：」块时也要往下走——卡可能只用了列表写法
  if (!m) {
    // 跳过整块解析，直接进列表兜底
  } else {

  // ① 整块写法：同一行写多个、或者一行一个，都行
  //    先把 " = " 收成 "="，再按空白/逗号切，这样两种都能认
  const normalized = String(m[1]).replace(/[ \t]*[=＝][ \t]*/g, '=').replace(/[ \t]*[：:][ \t]*/g, '：');
  for (const part of normalized.split(/[\s,，;；、]+/).filter(Boolean)) {
    const idx = part.search(/[=：]/);
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    if (!name || !raw) continue;
    const val = parseTraitValue(raw);
    if (val === null) {
      hints.push({ name, raw, value: null });
      continue;
    }
    out[name] = val;
    hints.push({ name, raw, value: val });
  }

  }

  // ② 列表写法：- 嘴硬 0.85
  const text = String(cardText);
  let lm;
  HINT_LIST_RE.lastIndex = 0;
  while ((lm = HINT_LIST_RE.exec(text)) !== null) {
    const name = String(lm[1] ?? '').trim();
    const raw = String(lm[2] ?? '').trim();
    if (!name || hints.some((h) => h.name === name)) continue;
    const val = parseTraitValue(raw);
    if (val === null) {
      hints.push({ name, raw, value: null });
      continue;
    }
    out[name] = val;
    hints.push({ name, raw, value: val });
  }

  return { traits: out, hints };
}

/** 兼容旧接口：只关心结果不要提示的调用方 */
export function applyTraitHints(traits = {}, cardText = '') {
  return parseTraitHints(traits, cardText).traits;
}

const SKIP_SECTIONS = [/^六、/, /^七、/]; // 六：AI 味黑名单；七：回复示例

/** 关于"这张卡本身"的说明，不是她。 */
const META_RE = /本卡|提示词|角色卡|这里不重复|完整角色卡|由 .*预设/;

/** 以"你是/我叫/本体是"开头的才是身份。放宽会误伤"你是谁"这种引用。 */
// 「我叫X」算身份，「我是X」也算——只认前者的话，20 年后每条鱼都会忘了自己是谁。
// 「我叫X」「我是X」「你是X」都算身份描述。
// 只认「我叫」的话，20 年后每条鱼都会忘了自己是谁。
const IDENTITY_RE = /^(?:我(?:叫|名叫|是一名|是个|是|这个人|就是)|你是(?:一个|一位)?|我的名字|大家都叫我|本人)/;
const CONSTRAINT_RE = /不要|别|绝不|禁止|不认|不叫/;

/** 去掉 Markdown 标记——QQ 上 ** 和 ` 会显示成乱码。 */
export function plainText(t) {
  return String(t)
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^#+\s*/, '')
    .replace(/^>\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 从人设卡抽出"命题"（units）。
 *
 * kind 决定初始权重：
 *   identity   1.00  → 永不衰减（I2）
 *   constraint 0.85  → 强约束
 *   preference 0.70
 *   其余        0.60  → 靠经历慢慢涨落
 */
export function extractUnits(cardText, { max = 200, log = null } = {}) {
  const lines = cardText.split(/\r?\n/);
  const units = [];
  let section = '';
  let sectionSkipped = false;

  const drop = (raw, reason) => {
    if (log) log({ kept: false, reason, section, text: plainText(raw) });
  };

  const push = (raw, kind, weight) => {
    // 先截到 4000 字：1MB 的整行卡以前会被整行丢光（命题 0 条）
    let t = plainText(raw).slice(0, 4000);
    if (t.length < 5) { drop(raw, 'too-short'); return; }
    // 身份行太长也要留：截到 140 字，而不是整条扔掉
    if (t.length > 140) {
      if (kind === 'identity') t = t.slice(0, 140);
      else { drop(raw, 'too-long'); return; }
    }
    if (/^(例如|比如|例子)/.test(t)) { drop(raw, 'example'); return; }
    if (META_RE.test(t)) { drop(raw, 'meta'); return; }
    // `性格：嘴硬=0.9` 是给解析器的指令，不是她的一条人格
    if (/^(?:性格|特质|traits)\s*[:：]/i.test(t)) { drop(raw, 'trait-hint'); return; }
    if (units.length >= max) { drop(raw, 'over-max'); return; }
    units.push({
      id: `u${String(units.length + 1).padStart(3, '0')}`,
      text: t,
      kind,
      weight,
      born: 0,
      lastTouched: 0,
      section,
    });
    if (log) log({ kept: true, kind, weight, section, text: t });
  };

  for (const rawLine of lines) {
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();
    if (!line) continue;
    // 缩进的子项是"例子"，不是"命题"（梗列表、示范句都在这一层）
    if (indent >= 2) { drop(line, 'indented'); continue; }

    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      section = plainText(heading[1]);
      sectionSkipped = SKIP_SECTIONS.some((re) => re.test(section));
      if (log) log({ kept: false, reason: 'heading', section, text: section });
      continue;
    }
    if (sectionSkipped) { drop(line, 'skipped-section'); continue; }

    let text = null;
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    const numbered = /^\d+\.\s+(.+)$/.exec(line);
    const quote = /^>\s+(.+)$/.exec(line);
    if (bullet) text = bullet[1];
    else if (numbered) text = numbered[1];
    else if (quote) text = quote[1];
    else if (!line.startsWith('#')) {
      // 普通段落也算命题；但太短的行多半是标题或噪音。
      // 例外：身份/约束短句不能因为短就丢（比如「不删记忆。」）。
      if (line.length >= 8 || IDENTITY_RE.test(line) || CONSTRAINT_RE.test(line) || /^(不删|不能|不许|不准|禁止|别)/.test(line)) text = line;
      else { drop(line, 'too-short-line'); continue; }
    }
    if (!text) { drop(line, 'heading-ish'); continue; }

    // 「你不要：xxx」这种是反例，不是她
    if (/^(你不要|也不要|你可以|或者：)/.test(text)) { drop(text, 'counter-example'); continue; }

    const clean = plainText(text);
    let kind = 'trait';
    let weight = 0.6;
    if (IDENTITY_RE.test(clean)) {
      kind = 'identity';
      weight = 1;
    } else if (CONSTRAINT_RE.test(clean)) {
      kind = 'constraint';
      weight = 0.85;
    } else if (/喜欢|爱吃|偏|更愿意|懒得/.test(clean)) {
      kind = 'preference';
      weight = 0.7;
    }
    push(clean, kind, weight);
  }

  return units;
}

/**
 * 卡体检：告诉你这份卡会被怎么读。
 *
 * 真实用户的卡往往是「人设 + 工具说明 + 红线 + 语气规则」混在一份 md 里，
 * 抽命题时会把"怎么调用 doubao_style_lock"也抽成"她是谁"。
 * 这个函数不猜，只如实分类，然后把该拆出去的段落指出来。
 */
export function lintCard(cardText) {
  const trace = [];
  const units = extractUnits(cardText, { log: (l) => trace.push(l) });

  const kept = trace.filter((l) => l.kept);
  const dropped = trace.filter((l) => !l.kept);

  // 像“操作手册”的行：讲调用、参数、命令、安装、报错。
  // 不能只看“工具/插件”两个词——「不是谁的工具」是身份，不是手册。
  const OPS_STRONG_RE = /(调用|参数|返回值|命令行|命令|步骤|接口|配置|json|yaml|npm|dsh |安装|部署|http|api|shell|脚本|报错|日志|路径)/i;
  const OPS_WEAK_RE = /(工具|插件)/;
  const OPS_ACTION_RE = /(调用|安装|配置|打开|查询|执行|运行|卸载)/;
  const opsLines = kept.filter((l) => OPS_STRONG_RE.test(l.text) || (OPS_WEAK_RE.test(l.text) && OPS_ACTION_RE.test(l.text)));
  const opsSections = [...new Set(opsLines.map((l) => l.section).filter(Boolean))];

  const out = {
    units: units.length,
    byKind: units.reduce((acc, u) => { acc[u.kind] = (acc[u.kind] ?? 0) + 1; return acc; }, {}),
    kept: kept.map((l) => ({ text: l.text, kind: l.kind, section: l.section })),
    dropped: dropped.map((l) => ({ text: l.text.slice(0, 120), reason: l.reason, section: l.section })),
    /** 这些行更像“操作手册”，建议拆到单独文件，别留在人设里 */
    suggestSplit: opsLines.map((l) => ({ text: l.text.slice(0, 80), section: l.section })),
    suggestSplitSections: opsSections,
    /** 命题预览：抽完之后她到底“是谁” */
    preview: units.slice(0, 20).map((u) => `${u.id} [${u.kind}] ${u.text}`),
  };

  // 手写值认不出的，体检时直接说
  try {
    const { hints } = parseTraitHints({}, cardText);
    const bad = hints.filter((h) => h.value === null);
    if (bad.length) out.badHints = bad.map((h) => ({ name: h.name, raw: h.raw }));
  } catch { /* 忽略 */ }
  return out;
}

/**
 * 一条鱼从一张人设卡出生。
 * 同一张卡 → 同一组 units（确定性，可回放）。
 */
export function birthFromCard(cardText, { traitsOverride = null } = {}) {
  const auto = extractTraits(cardText);
  const open = extractOpenTraits(cardText, { known: auto });
  const { traits: hinted, hints } = parseTraitHints(auto, cardText);
  return {
    // 已知 12 维 + 她自己长出来的开放维度（同名时以手写覆盖为准）
    traits: { ...auto, ...open, ...hinted, ...(traitsOverride ?? {}) },
    knownTraits: auto,
    openTraits: open,
    traitHints: hints,
    units: extractUnits(cardText),
  };
}

// 常见软件的活动预设：宿主一次注册，脑子才有更多"念头"。
// 不自动注册 —— 她只该想宿主真能打开的东西；这里给你一张现成的清单。

export const ACTIVITY_PRESETS = {
  douyin: {
    label: '刷短视频', actions: ['open', 'scroll', 'like'],
    offers: { stimulation: 0.9, consume: 0.45, learn: 0.3 },
    tags: ['猫', '搞笑', '美食', '唱歌', '穿搭', '宠物', '舞蹈', '健身', '露营', '手工'],
    act: '看{tag}的视频',
  },
  bilibili: {
    label: '刷B站', actions: ['open', 'scroll', 'like', 'search'],
    offers: { stimulation: 0.6, learn: 0.85, consume: 0.25 },
    tags: ['番剧', '知识', '鬼畜', '纪录片', '游戏', '科技', '历史', '音乐'],
    act: '看{tag}',
  },
  xiaohongshu: {
    label: '逛小红书', actions: ['open', 'scroll', 'like', 'save'],
    offers: { consume: 0.75, learn: 0.5, stimulation: 0.4 },
    tags: ['穿搭', '美食', '旅行', '装修', '美妆', '家居'],
    act: '看{tag}',
  },
  zhihu: {
    label: '刷知乎', actions: ['open', 'scroll', 'like', 'search'],
    offers: { learn: 0.9, quiet: 0.4, stimulation: 0.25 },
    tags: ['历史', '科技', '心理', '职场', '科普', '故事'],
    act: '看{tag}',
  },
  weibo: {
    label: '刷微博', actions: ['open', 'scroll', 'like', 'comment'],
    offers: { stimulation: 0.55, social: 0.45, consume: 0.4 },
    tags: ['热搜', '明星', '新闻', '段子', '宠物'],
    act: '看{tag}',
  },
  kuaishou: {
    label: '刷快手', actions: ['open', 'scroll', 'like'],
    offers: { stimulation: 0.85, consume: 0.4, social: 0.3 },
    tags: ['老铁', '搞笑', '生活', '三农', '手工', '唱歌'],
    act: '看{tag}的视频',
  },
  music: {
    label: '听歌', actions: ['open', 'play'],
    offers: { quiet: 0.85, rest: 0.55, stimulation: 0.2 },
    tags: ['老歌', '纯音乐', '摇滚', '说唱', '民谣', '爵士', '电子'],
    act: '听{tag}',
  },
  book: {
    label: '看小说', actions: ['open', 'read'],
    offers: { learn: 0.6, quiet: 0.75, rest: 0.3 },
    tags: ['小说', '悬疑', '历史', '散文', '科幻', '武侠'],
    act: '看{tag}',
  },
  game: {
    label: '打游戏', actions: ['open', 'play'],
    offers: { stimulation: 0.85, social: 0.3 },
    tags: ['开黑', '单机', '手游', '解谜', '休闲'],
    act: '玩{tag}',
  },
  browser: {
    label: '上网逛逛', actions: ['open', 'search'],
    offers: { learn: 0.75, stimulation: 0.3 },
    tags: ['新闻', '攻略', '教程', '百科'],
    act: '看{tag}',
  },
  tieba: {
    label: '逛贴吧', actions: ['open', 'scroll', 'reply'],
    offers: { social: 0.55, stimulation: 0.5, learn: 0.3 },
    tags: ['八卦', '游戏', '动漫', '学校', '生活'],
    act: '看{tag}',
  },
};

export const PRESET_BUNDLES = {
  leisure: ['bilibili', 'xiaohongshu', 'zhihu', 'weibo', 'music', 'book', 'game'],
  all: Object.keys(ACTIVITY_PRESETS),
};

/** 把一个预设变成 registerCapability 能吃的形状 */
export function presetToCapability(key) {
  const k = String(key ?? '').toLowerCase();
  const p = ACTIVITY_PRESETS[k];
  if (!p) return null;
  return {
    name: k,
    label: p.label,
    description: p.label,
    offers: p.offers,
    tags: p.tags,
    actions: p.actions,
    steps: p.actions.map((a) => `${k}_${a}`),
    satisfies: Object.keys(p.offers),
    preset: true,
  };
}

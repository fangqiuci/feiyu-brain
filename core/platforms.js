// 平台 → 怎么打开。
//
// 「让她去开抖音」这句话要能真的落地，得知道在每个系统上它叫什么。
// 以前 Start-Process "douyin" 直接失败，因为没人做这层映射。

export const PLATFORMS = {
  douyin:      { name: '抖音',   win: 'douyin',  android: 'com.ss.android.ugc.aweme' },
  kuaishou:    { name: '快手',   win: 'kuaishou', android: 'com.smile.gifmaker' },
  bilibili:    { name: 'B站',    win: 'bilibili', android: 'tv.danmaku.bili' },
  xiaohongshu: { name: '小红书', win: 'xiaohongshu', android: 'com.xingin.xhs' },
  wechat:      { name: '微信',   win: 'WeChat',  android: 'com.tencent.mm' },
  qq:          { name: 'QQ',     win: 'QQ',      android: 'com.tencent.mobileqq' },
  video:       { name: '视频号', win: 'WeChat',  android: 'com.tencent.mm' },
  weibo:       { name: '微博',   win: 'weibo',   android: 'com.sina.weibo' },
  browser:     { name: '浏览器', win: 'msedge',  android: 'com.android.chrome' },
};

/** 她说的平台名 → 这个系统上该传什么 */
export function resolveTarget(platform, { android = false } = {}) {
  const key = String(platform ?? '').toLowerCase().trim();
  const p = PLATFORMS[key];
  if (!p) return String(platform ?? '');
  return android ? p.android : p.win;
}

export function platformName(platform) {
  return PLATFORMS[String(platform ?? '').toLowerCase()]?.name ?? String(platform ?? '');
}

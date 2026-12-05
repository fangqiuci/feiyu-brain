// 时间 / 节日：全部在鱼脑里算，不访问外部日历服务。
//
// 公历固定节日只提供“名字”，不提供意义；
// 农历用 Node 自带 ICU 的中文日历（Intl.DateTimeFormat），不引入大表。
// 用户教的意义另存 brain.calendar.meanings。

export const DEFAULT_TZ = 'Asia/Shanghai';

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// 只给名字，不给意义。用户没教过，她只知道“今天叫这个”。
export const SOLAR_FESTIVALS = new Map(Object.entries({
  '01-01': '元旦',
  '02-14': '情人节',
  '03-08': '妇女节',
  '04-01': '愚人节',
  '05-01': '劳动节',
  '05-04': '青年节',
  '06-01': '儿童节',
  '09-10': '教师节',
  '10-01': '国庆节',
  '12-24': '平安夜',
  '12-25': '圣诞节',
  '12-31': '跨年夜',
}));

export const LUNAR_FESTIVALS = new Map(Object.entries({
  '1-1': '春节',
  '1-15': '元宵节',
  '5-5': '端午节',
  '7-7': '七夕',
  '8-15': '中秋节',
  '9-9': '重阳节',
  '12-8': '腊八节',
}));

const CN_MONTH = { 正月: 1, 二月: 2, 三月: 3, 四月: 4, 五月: 5, 六月: 6, 七月: 7, 八月: 8, 九月: 9, 十月: 10, 冬月: 11, 腊月: 12 };
const CN_DAY = { 初一: 1, 初二: 2, 初三: 3, 初四: 4, 初五: 5, 初六: 6, 初七: 7, 初八: 8, 初九: 9, 初十: 10, 十一: 11, 十二: 12, 十三: 13, 十四: 14, 十五: 15, 十六: 16, 十七: 17, 十八: 18, 十九: 19, 二十: 20, 廿一: 21, 廿二: 22, 廿三: 23, 廿四: 24, 廿五: 25, 廿六: 26, 廿七: 27, 廿八: 28, 廿九: 29, 三十: 30 };

function safeTz(tz) {
  const s = String(tz ?? '').trim() || DEFAULT_TZ;
  try { new Intl.DateTimeFormat('en-US', { timeZone: s }).format(0); return s; } catch { return DEFAULT_TZ; }
}

function partsMap(fmt, d) {
  const out = {};
  for (const p of fmt.formatToParts(d)) if (p.type !== 'literal') out[p.type] = p.value;
  return out;
}

/** 公历时间：年月日、时分、周几、当天 key。 */
export function timeParts(now = Date.now(), tz = DEFAULT_TZ) {
  const zone = safeTz(tz);
  const d = new Date(Number(now) || Date.now());
  const p = partsMap(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  }), d);
  const wd = partsMap(new Intl.DateTimeFormat('zh-CN', { timeZone: zone, weekday: 'short' }), d).weekday || '';
  const date = `${p.year}-${p.month}-${p.day}`;
  return {
    at: d.getTime(),
    tz: zone,
    date,
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    weekday: wd,
    md: `${p.month}-${p.day}`,
    timeText: `${date} ${wd} ${p.hour}:${p.minute}`,
  };
}

/** 农历：月份/日/是否闰月。ICU 不支持时返回 null，不影响公历。 */
export function lunarParts(now = Date.now(), tz = DEFAULT_TZ) {
  const zone = safeTz(tz);
  try {
    const fmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { timeZone: zone, month: 'long', day: 'numeric' });
    const p = partsMap(fmt, new Date(Number(now) || Date.now()));
    const rawMonth = String(p.month ?? '');
    const leap = rawMonth.startsWith('闰');
    const monthName = leap ? rawMonth.slice(1) : rawMonth;
    const month = CN_MONTH[monthName];
    const day = CN_DAY[String(p.day ?? '')] ?? Number(p.day);
    if (!month || !day) return null;
    return { leap, month, day, monthName, label: `${leap ? '闰' : ''}${monthName}${p.day}` };
  } catch {
    return null;
  }
}

/** 今天所有有名字的节日。只返回名字，不返回意义。 */
export function festivalsFor(now = Date.now(), tz = DEFAULT_TZ) {
  const t = timeParts(now, tz);
  const out = [];
  const solar = SOLAR_FESTIVALS.get(t.md);
  if (solar) out.push({ name: solar, calendar: 'solar', dateKey: t.md });
  const lunar = lunarParts(now, tz);
  if (lunar && !lunar.leap) {
    const name = LUNAR_FESTIVALS.get(`${lunar.month}-${lunar.day}`);
    if (name) out.push({ name, calendar: 'lunar', dateKey: `${lunar.month}-${lunar.day}` });
    // 除夕 = 明天是正月初一
    try {
      const tomorrow = lunarParts(Number(now) + 86400000, tz);
      if (tomorrow && !tomorrow.leap && tomorrow.month === 1 && tomorrow.day === 1) {
        out.push({ name: '除夕', calendar: 'lunar', dateKey: '12-last' });
      }
    } catch { /* 忽略 */ }
  }
  // 同一名字只留一个（公历农历撞车时）
  const seen = new Set();
  return out.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
}

/** 给宿主/工具看的今天。 */
export function todayInfo({ now = Date.now(), tz = DEFAULT_TZ } = {}) {
  const t = timeParts(now, tz);
  return { ...t, festivals: festivalsFor(now, tz), lunar: lunarParts(now, tz) };
}

export function isTimeQuestion(text = '') {
  return /几点|现在.*(时间|钟)|现在.*几点|今天.*(几号|日期|星期|周几)|今天.*什么日子|今天.*节日|今天.*节日|今天.*什么节|几月几号/.test(String(text ?? ''));
}

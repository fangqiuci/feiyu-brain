// 生成「功能全图」高级版 SVG（深色霓虹 / 卡片光泽 / 星场）
import fs from 'node:fs';

const W = 2200;
const H = 1420;
const PAD = 64;
const COLS = 4;
const GAP = 20;
const CARD_W = Math.floor((W - PAD * 2 - GAP * (COLS - 1)) / COLS);
const CARD_H = 268;
const HEADER = 300;

const cards = [
  { n: '01', icon: '◈', title: '定位', color: '#9fdcff', sub: '只做脑子', lines: [
    '不说话 · 不点屏 · 不接群',
    '只输出状态 / 意愿 / 意图 / 计划',
    '手和嘴永远在宿主那边',
    '换身体一行不改',
  ] },
  { n: '02', icon: '◍', title: '记忆', color: '#7ef0d8', sub: '六层会褪色', lines: [
    '细节 21 天 → 卡片 2 年 → 纲 / 伞 / 概念',
    '反复提 ≥3 次：永不压扁',
    '1.5 年没人提：沉进「旧我」',
    '压扁不丢原文，归档轮转留 8 包',
  ] },
  { n: '03', icon: '✦', title: '情绪', color: '#ffd166', sub: '能解释', lines: [
    'OCC 四维 → 五激素 → PAD → 找词',
    'DA .5h / SER 36h / OXY 8h / CORT 4h / MEL 10h',
    '前因 · 对象 · 重评 · 哄 · 底色',
    '「刚刚阿肥说『你嘴真硬』」',
  ] },
  { n: '04', icon: '◐', title: '人格漂移', color: '#8ef0a8', sub: '五源 · 橡皮筋', lines: [
    '初始 / 内容 / 情绪 / 经历 / 记忆 / 状态',
    '每 3 天一次，每次 ≤0.01',
    '离出厂值永远 ≤ ±0.30',
    '刷 500 条也跑不出自己',
  ] },
  { n: '05', icon: '✷', title: '记仇 · 道歉', color: '#ff8b8b', sub: '会记，也会消', lines: [
    '玩笑不记，「废物」保底 0.45',
    '严重的事记更久：21 + 严重度×180 天',
    '见到他就偏：P −0.35×账',
    '道歉分真假 · 三次好来往才和解',
  ] },
  { n: '06', icon: '◉', title: '关系', color: '#ff9ec4', sub: '分人', lines: [
    '主人：priority 100，意愿地板 0.68',
    '其他人：恩情分，上限 99',
    '六级 bond：生人 → 主人',
    '缺位：主人无条件，别人要攒够',
  ] },
  { n: '07', icon: '◇', title: '意愿 · 表达', color: '#7cc7ff', sub: '说不说、说多少', lines: [
    '五路：基础 .32 / 心情 .18 / 话题 .18',
    '是谁 .23 / 场合 .09 —— 归一为 1',
    '说多少是累加式，不是乘法',
    '私聊 / 群 / 工作 / 生人 / 被点名',
  ] },
  { n: '08', icon: '✺', title: '自主', color: '#c79bff', sub: '会自己想', lines: [
    '六轴：刺激 / 安静 / 社交 / 消费 / 学 / 歇',
    '15 类软件画像 + 试错比价',
    '心跳四路，冷却 40 分钟',
    '决定完就干：force 跳不过「没手」',
  ] },
  { n: '09', icon: '▤', title: '计划', color: '#9fdcff', sub: '拆成步', lines: [
    'steps 拼前缀：douyin_open / scroll',
    '自己挑动作：烦就只刷，高兴会点赞',
    'start / next / finish 三步闭环',
    '计划存脑里，换进程不丢',
  ] },
  { n: '10', icon: '⚖', title: '判断 · 还嘴', color: '#ffb86b', sub: '会判，也会学', lines: [
    '好坏：经历过 / 对人 / 猜的（置信度）',
    '置信度 <0.4 不硬判 → 挂起问主人',
    '六种回法：顶 / 冷 / 傻 / 不理 / 委屈 / 记账',
    '哪种有效会记住，下次优先',
  ] },
  { n: '11', icon: '◌', title: '卡住 · 问人', color: '#8fd3ff', sub: '不装作没事', lines: [
    '【卡住的】我弄不了，你能帮我吗',
    '办完自动清，不一直挂着',
    '收件箱：道歉真假 + 好坏待定',
    'inbox / answer 一套入口',
  ] },
  { n: '12', icon: '■', title: '接口 · 规模', color: '#d6dbe6', sub: '可搬运', lines: [
    '16 工具（kernel 15 / full 16）',
    '22 协议路由 + 1 面板',
    '34 core + 15 lib 模块 · 0 依赖',
    '326 项测试 · DSH 插件 / HTTP 边车',
  ] },
];

const flow = [
  ['细节', '21 天'], ['卡片', '2 年'], ['纲', '不老化'], ['伞', '不老化'], ['概念', '不老化'], ['自述', '蜕壳重写'],
];

/* 伪随机星场（固定种子，保证每次一样） */
let seed = 20260904;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const stars = Array.from({ length: 160 }, () => {
  const x = rnd() * W; const y = rnd() * H; const r = rnd() * 1.4 + 0.3; const o = (rnd() * 0.5 + 0.15).toFixed(2);
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="#cfe4ff" opacity="${o}"/>`;
}).join('');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const rows = Math.ceil(cards.length / COLS);
const cardSvg = cards.map((c, i) => {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const x = PAD + col * (CARD_W + GAP);
  const y = HEADER + row * (CARD_H + GAP);
  const lines = c.lines.map((t, k) => `
    <circle cx="${x + 30}" cy="${y + 104 + k * 34}" r="2.6" fill="${c.color}" opacity=".85"/>
    <text x="${x + 46}" y="${y + 110 + k * 34}" fill="#c6d4e4" font-size="16.5">${esc(t)}</text>`).join('');
  return `<g>
  <rect x="${x}" y="${y}" width="${CARD_W}" height="${CARD_H}" rx="16" fill="url(#card)" stroke="url(#stroke)" stroke-width="1"/>
  <rect x="${x}" y="${y}" width="${CARD_W}" height="3" rx="1.5" fill="${c.color}" opacity=".9"/>
  <circle cx="${x + 34}" cy="${y + 52}" r="21" fill="${c.color}" opacity=".12"/>
  <circle cx="${x + 34}" cy="${y + 52}" r="21" fill="none" stroke="${c.color}" stroke-opacity=".45"/>
  <text x="${x + 34}" y="${y + 58}" text-anchor="middle" fill="${c.color}" font-size="19">${c.icon}</text>
  <text x="${x + 68}" y="${y + 46}" fill="#eaf2fb" font-size="22" font-weight="600">${esc(c.title)}</text>
  <text x="${x + 68}" y="${y + 70}" fill="${c.color}" font-size="13.5" opacity=".9">${esc(c.sub)}</text>
  <text x="${x + CARD_W - 26}" y="${y + 44}" text-anchor="end" fill="#39506b" font-size="30" font-weight="700">${c.n}</text>
  ${lines}
</g>`;
}).join('\n');

const flowY = HEADER + rows * (CARD_H + GAP) + 8;
const stepW = (W - PAD * 2 - (flow.length - 1) * 20) / flow.length;
const flowSvg = flow.map(([name, life], i) => {
  const x = PAD + i * (stepW + 20);
  const arrow = i < flow.length - 1 ? `<path d="M${x + stepW + 2} ${flowY + 36} l12 0" stroke="#3f5876" stroke-width="1.5"/><path d="M${x + stepW + 10} ${flowY + 32} l6 4 -6 4" fill="none" stroke="#3f5876" stroke-width="1.5"/>` : '';
  return `<g>
    <rect x="${x}" y="${flowY}" width="${stepW}" height="72" rx="12" fill="#0d1622" stroke="#1d2c40"/>
    <text x="${x + stepW / 2}" y="${flowY + 32}" text-anchor="middle" fill="#dfe9f5" font-size="18">${name}</text>
    <text x="${x + stepW / 2}" y="${flowY + 54}" text-anchor="middle" fill="#6d8299" font-size="12.5">${life}</text>
    ${arrow}
  </g>`;
}).join('');

const kpis = [
  ['2.9.4', '当前版本'],
  ['0', '运行时依赖'],
  ['326', '项测试'],
  ['16 / 22', '工具 / 路由'],
];
const kpiSvg = kpis.map(([v, k], i) => {
  const w = 172; const x = W - PAD - (kpis.length - i) * (w + 14);
  return `<g>
    <rect x="${x}" y="72" width="${w}" height="86" rx="12" fill="#0e1826" stroke="#223247"/>
    <text x="${x + w / 2}" y="116" text-anchor="middle" fill="#eaf3ff" font-size="26" font-weight="700">${v}</text>
    <text x="${x + w / 2}" y="140" text-anchor="middle" fill="#6d8299" font-size="12.5">${k}</text>
  </g>`;
}).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <radialGradient id="bg1" cx="22%" cy="6%" r="70%">
    <stop offset="0%" stop-color="#1b2c46"/><stop offset="100%" stop-color="#080d15"/>
  </radialGradient>
  <radialGradient id="bg2" cx="86%" cy="18%" r="60%">
    <stop offset="0%" stop-color="#10233a" stop-opacity=".9"/><stop offset="100%" stop-color="#080d15" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="title" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#eaf6ff"/><stop offset="45%" stop-color="#9fdcff"/><stop offset="100%" stop-color="#7ef0d8"/>
  </linearGradient>
  <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#101b29"/><stop offset="100%" stop-color="#0b1320"/>
  </linearGradient>
  <linearGradient id="stroke" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#2a4160"/><stop offset="100%" stop-color="#1a2a40"/>
  </linearGradient>
  <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
    <path d="M40 0 H0 V40" fill="none" stroke="#16223400" stroke-width="0"/>
  </pattern>
  <filter id="glow"><feGaussianBlur stdDeviation="8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>

<rect width="${W}" height="${H}" fill="url(#bg1)"/>
<rect width="${W}" height="${H}" fill="url(#bg2)"/>
${stars}

<!-- 顶部装饰线 -->
<path d="M${PAD} 40 H${W - PAD}" stroke="#1e3149" stroke-width="1"/>
<path d="M${PAD} 40 h140" stroke="#9fdcff" stroke-width="2"/>
<text x="${PAD}" y="28" fill="#5f7b96" font-size="13" letter-spacing="6">FEIYU · BRAIN</text>

<text x="${PAD}" y="150" fill="url(#title)" font-size="64" font-weight="700" letter-spacing="1">feiyu-brain</text>
<text x="${PAD}" y="192" fill="#9fb4ca" font-size="20">一颗会变、会忘、会记仇、会自己找事干的脑子</text>
<text x="${PAD}" y="224" fill="#5f7288" font-size="16" letter-spacing="1">人设是根 —— 其余都是长出来的</text>
${kpiSvg}

<!-- 主体 -->
${cardSvg}

<!-- 记忆流 -->
<text x="${PAD}" y="${flowY - 16}" fill="#6d8299" font-size="14" letter-spacing="2">记忆不是存着，是一层一层变得更不像原话</text>
${flowSvg}

<!-- 底部 -->
<path d="M${PAD} ${H - 78} H${W - PAD}" stroke="#1e3149" stroke-width="1"/>
<text x="${PAD}" y="${H - 44}" fill="#7e94ab" font-size="15">github.com/fangqiuci/feiyu-brain　·　npm i feiyu-brain　·　npx feiyu serve --port 7788</text>
<text x="${W - PAD}" y="${H - 44}" text-anchor="end" fill="#44607c" font-size="14">DSH 插件 · HTTP 边车 · MIT</text>
</svg>`;

fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/feiyu-brain-poster.svg', svg, 'utf8');
console.log('✔ docs/feiyu-brain-poster.svg', W + '×' + H, (Buffer.byteLength(svg) / 1024).toFixed(1) + 'KB');

// 星图彩蛋的视觉层：深海 / 呼吸核心 / 可点亮的记忆星。
// 这里是单文件 HTML（零依赖、零外部字体），数据从 starmap.mjs 传入。

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')
  .trim();

const GN = {
  self: '她自己', trait: '性格', unit: '命题', concept: '概念',
  umbrella: '记忆伞', person: '人', thread: '惦记', want: '想要', topic: '话题',
};

const C = {
  self: '#9fdcff', trait: '#8ef0a8', unit: '#e4e9f2', concept: '#ffd166',
  umbrella: '#ff9ec4', person: '#7cc7ff', thread: '#c79bff', want: '#ff8b8b', topic: '#7ef0d8',
};

export function renderHtml({ id, name, nodes, sideHtml, info, css, home = {} }) {
  const N = nodes.map((n) => ({ l: n.l, g: n.g, x: n.x0, y: n.y0, z: n.z0, w: n.w, d: n.d }));
  const N_JSON = JSON.stringify(N).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const title = esc(name || id);
  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title} · 深海星图</title>
<style>
:root{
  --abyss:#030812; --deep:#061827; --ink:#dfeaf4; --muted:#7f9ab0;
  --line:rgba(140,190,230,.14); --line2:rgba(140,190,230,.28);
  --cyan:#8fe4ff; --mint:#8ef0b0; --amber:#ffd166; --rose:#ff9ec4; --violet:#c7a6ff;
}
*{box-sizing:border-box}
html,body{margin:0;height:100%;overflow:hidden;background:var(--abyss);color:var(--ink);font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}
body{display:flex;isolation:isolate}
body::before{content:"";position:fixed;inset:0;z-index:-1;background:
  radial-gradient(ellipse 70% 55% at 62% 38%,rgba(26,86,126,.30),transparent 66%),
  radial-gradient(ellipse 40% 32% at 78% 62%,rgba(64,45,100,.16),transparent 70%),
  radial-gradient(ellipse 60% 45% at 30% 88%,rgba(10,70,82,.20),transparent 70%),
  linear-gradient(160deg,#030812,#06121f 52%,#02060c)}
body::after{content:"";position:fixed;inset:0;z-index:20;pointer-events:none;opacity:.15;mix-blend-mode:soft-light;background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px)}
#rail{width:360px;flex:0 0 360px;height:100vh;overflow:auto;position:relative;z-index:5;border-right:1px solid var(--line);background:linear-gradient(180deg,rgba(4,13,22,.94),rgba(5,18,29,.84));backdrop-filter:blur(18px);scrollbar-width:thin;scrollbar-color:#294257 transparent}
#rail::before{content:"";position:absolute;left:0;right:0;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--cyan),transparent);opacity:.55}
#rail .pnl{width:100%;height:auto;min-height:100%;border:0;padding:26px 20px 22px;background:transparent;font:13px/1.65 inherit;color:var(--ink)}
#rail .pnl h1{font-size:20px;letter-spacing:.04em;font-weight:650;margin:0 0 3px;color:#f0f7ff}
#rail .pnl h1::after{content:" ✦";color:var(--cyan);font-size:12px;vertical-align:middle;opacity:.85}
#rail .pnl .pid{font-size:10.5px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted);margin:0 0 20px}
#rail .pnl .card{position:relative;background:linear-gradient(145deg,rgba(18,37,55,.72),rgba(8,20,32,.58));border:1px solid var(--line);border-radius:14px;padding:13px 14px 12px;margin:0 0 10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.035),0 12px 30px rgba(0,0,0,.18)}
#rail .pnl .card::before{content:"";position:absolute;left:14px;right:14px;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(143,228,255,.35),transparent);opacity:.55}
#rail .pnl .card h2{font-size:10px;color:#7f9ab0;font-weight:600;letter-spacing:.18em;margin:0 0 8px;text-transform:uppercase}
#rail .pnl .big{font-size:25px;letter-spacing:.02em;font-weight:650;color:#eaf8ff}
#rail .pnl .row{display:flex;justify-content:space-between;gap:12px;font-size:12px;padding:4px 0;border-bottom:1px dashed rgba(255,255,255,.055);color:#b9cbd9}
#rail .pnl .row:last-child{border-bottom:0}
#rail .pnl .row b{color:#e7f2fb;font-weight:600;font-variant-numeric:tabular-nums}
#rail .pnl .bar{height:3px;background:rgba(140,190,230,.12);border-radius:4px;overflow:hidden;margin:3px 0 9px}
#rail .pnl .bar i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#5fc7ef,#9fdcff);box-shadow:0 0 12px rgba(143,228,255,.45)}
#rail .pnl .muted{color:#6f879c;font-size:11.5px;line-height:1.7}
#rail .pnl .nar{margin:0;color:#c8d9e6;font-size:12.5px;line-height:1.8}
#rail .pnl .recent{margin:8px 0 0;padding-left:15px;color:#748ca1;font-size:11.5px}
#rail .pnl .recent li{margin:4px 0}
#rail .pnl code{font-size:10.5px;color:#9fdcff;background:rgba(143,228,255,.08);border:1px solid rgba(143,228,255,.12);border-radius:5px;padding:1px 5px}
#stage{flex:1;position:relative;min-width:0;height:100vh;overflow:hidden}
body[data-view="panel"] #map,body[data-view="panel"] #hud,body[data-view="panel"] #usage,body[data-view="panel"] #legend,body[data-view="panel"] #hint,body[data-view="panel"] #detail{display:none}
body[data-view="map"] #home{display:none}
#home{position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:0 40px;text-align:center}
#home .core{position:relative;max-width:520px;z-index:1}
#home .orb{position:relative;width:96px;height:96px;margin:0 auto 24px;border-radius:50%;border:1px solid rgba(143,228,255,.45);display:grid;place-items:center;color:#bff4ff;font-size:30px;background:radial-gradient(circle at 35% 30%,rgba(143,228,255,.25),rgba(8,30,46,.5) 60%);box-shadow:0 0 50px rgba(143,228,255,.18),inset 0 0 35px rgba(143,228,255,.08);cursor:pointer;transition:transform .25s ease;font-family:inherit}
#home .orb::before,#home .orb::after{content:"";position:absolute;border-radius:50%;pointer-events:auto}
#home .orb::before{inset:-11px;border:1px dashed rgba(143,228,255,.22);animation:spin 22s linear infinite}
#home .orb::after{inset:-21px;border:1px solid rgba(143,228,255,.08);animation:spin 34s linear infinite reverse}
#home .orb span{position:relative;z-index:2}
#home .orb:hover{transform:scale(1.05)}
#home h2{font-size:clamp(26px,3.4vw,42px);font-weight:600;letter-spacing:.06em;margin:0;color:#f1fcff;text-shadow:0 0 40px rgba(143,228,255,.2)}
#home .sub{color:#7f9ab0;font-size:11px;letter-spacing:.28em;text-transform:uppercase;margin:9px 0 26px}
#home p{color:#9fb7c8;font-size:13px;line-height:2;margin:0 auto 24px;max-width:420px}
#home .stats{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
#home .stat{min-width:78px;padding:9px 13px;border:1px solid rgba(140,190,230,.14);border-radius:10px;background:rgba(8,22,34,.5);backdrop-filter:blur(8px)}
#home .stat b{display:block;color:#eaf8ff;font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
#home .stat span{font-size:9.5px;color:#6f8ba0;letter-spacing:.12em}
#home .hint{margin-top:30px;padding:12px 16px;border:1px solid rgba(255,158,196,.16);border-radius:999px;background:rgba(28,14,28,.35);color:#d7b7c9;font-size:11px;letter-spacing:.08em;display:inline-block;backdrop-filter:blur(8px)}
#home .hint b{color:#ffd6e6;font-weight:500}
#home .enter{margin-top:14px;display:block;width:100%;border:1px solid rgba(143,228,255,.25);border-radius:999px;background:rgba(20,60,80,.35);color:#ccefff;padding:10px 16px;font:11px/1 inherit;letter-spacing:.14em;cursor:pointer;transition:all .2s ease}
#home .enter:hover{background:rgba(40,100,130,.42);border-color:rgba(143,228,255,.55);box-shadow:0 0 24px rgba(143,228,255,.12)}
#stars{position:absolute;inset:0;width:100%;height:100%;z-index:0;opacity:.95}
#stage::before{content:"";position:absolute;left:50%;top:48%;width:min(70vw,860px);height:min(70vw,860px);transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(44,143,190,.14),rgba(22,74,108,.06) 35%,transparent 66%);filter:blur(10px);pointer-events:none}
#map{position:absolute;inset:0;width:100%;height:100%;z-index:2;cursor:grab;touch-action:none}
#map.drag{cursor:grabbing}
#map .node{cursor:pointer}
#map .node text{pointer-events:auto;cursor:pointer;font-family:inherit;letter-spacing:.02em;paint-order:stroke;stroke:rgba(3,8,18,.72);stroke-width:2.4px}
#map .node .halo{opacity:.10}
#map .node.self .halo{animation:corePulse 4.2s ease-in-out infinite}
@keyframes corePulse{0%,100%{opacity:.08}50%{opacity:.22}}
#map .node.sel .halo{opacity:.34}
#map .node.sel text{fill:#fff!important;opacity:1!important}
#hud{position:absolute;left:30px;top:24px;z-index:6;pointer-events:none}
#hud .eyebrow{display:flex;align-items:center;gap:9px;font-size:10px;letter-spacing:.3em;color:#78a0b7;text-transform:uppercase}
#hud .eyebrow i{width:26px;height:1px;background:linear-gradient(90deg,var(--cyan),transparent);display:block}
#hud h1{margin:8px 0 4px;font-size:clamp(22px,2.4vw,32px);font-weight:600;letter-spacing:.06em;color:#effaff;text-shadow:0 0 30px rgba(143,228,255,.22)}
#hud .sub{font-size:11.5px;color:#7f9ab0;letter-spacing:.08em}
#usage{position:absolute;right:30px;top:26px;z-index:6;display:flex;align-items:center;gap:9px;padding:8px 13px;border:1px solid var(--line);border-radius:999px;background:rgba(5,17,28,.55);backdrop-filter:blur(12px);font-size:11px;color:#a9c1d2;letter-spacing:.06em}
#usage .dot{width:6px;height:6px;border-radius:50%;background:var(--mint);box-shadow:0 0 10px var(--mint)}
#legend{position:absolute;left:30px;bottom:26px;z-index:6;display:flex;flex-wrap:wrap;gap:7px;max-width:calc(100% - 420px)}
.chip{border:1px solid var(--line);background:rgba(5,17,28,.5);color:#8fa9bc;border-radius:999px;padding:5px 10px;font:10.5px/1 inherit;letter-spacing:.04em;cursor:pointer;transition:all .18s ease;display:flex;align-items:center;gap:6px;backdrop-filter:blur(8px)}
.chip:hover{border-color:var(--line2);color:#d9edf9;transform:translateY(-1px)}
.chip.on{border-color:rgba(143,228,255,.6);background:rgba(40,110,140,.23);color:#e8fbff;box-shadow:0 0 18px rgba(143,228,255,.12)}
.chip i{width:5px;height:5px;border-radius:50%;display:block}
#hint{position:absolute;right:30px;bottom:28px;z-index:6;color:#5f788c;font-size:10.5px;letter-spacing:.1em;display:flex;gap:12px}
#back{position:absolute;left:30px;top:24px;z-index:9;border:1px solid rgba(140,190,230,.18);background:rgba(5,17,28,.58);color:#a9c1d2;border-radius:999px;padding:8px 13px;font:10.5px/1 inherit;letter-spacing:.08em;cursor:pointer;backdrop-filter:blur(12px);transition:all .18s ease}
#back:hover{color:#effaff;border-color:rgba(143,228,255,.45);background:rgba(20,55,75,.5)}
body[data-view="panel"] #back{display:none}
#hud{top:78px}
#layer{position:absolute;inset:0;z-index:30;display:none;align-items:center;justify-content:center;padding:54px 40px 30px;background:radial-gradient(circle at 50% 42%,rgba(18,54,74,.92),rgba(3,8,18,.97) 68%);backdrop-filter:blur(18px);overflow:auto}
#layer.on{display:flex}
#layerBack{position:absolute;left:24px;top:20px;border:1px solid rgba(140,190,230,.18);background:rgba(5,17,28,.58);color:#a9c1d2;border-radius:999px;padding:8px 13px;font:10.5px/1 inherit;letter-spacing:.08em;cursor:pointer;z-index:2}
#layerBack:hover{color:#effaff;border-color:rgba(143,228,255,.45)}
.layer-core{position:relative;width:min(620px,100%);text-align:center;animation:layerIn .35s cubic-bezier(.2,.8,.2,1) both}
.layer-orb{position:relative;width:104px;height:104px;margin:0 auto 20px;display:grid;place-items:center;color:#c9f6ff;font-size:28px;cursor:pointer}
.layer-orb:hover{transform:scale(1.05)}
.layer-orb span{position:relative;z-index:2;text-shadow:0 0 20px rgba(143,228,255,.8)}
.layer-orb i,.layer-orb b{position:absolute;inset:0;border-radius:50%;border:1px solid rgba(143,228,255,.35)}
.layer-orb i{border-style:dashed;animation:spin 16s linear infinite}
.layer-orb b{inset:12px;border-color:rgba(143,228,255,.2);animation:spin 9s linear infinite reverse}
.layer-orb::before{content:"";position:absolute;inset:27px;border-radius:50%;background:radial-gradient(circle,rgba(143,228,255,.42),rgba(20,80,110,.12) 62%,transparent);box-shadow:0 0 45px rgba(143,228,255,.28)}
.layer-eyebrow{font-size:9.5px;letter-spacing:.24em;color:#7e9bb0;text-transform:uppercase}
.layer-core h2{font-size:clamp(22px,3vw,32px);font-weight:600;color:#f0fbff;margin:9px 0 3px}
.layer-meta{font-size:10.5px;color:#6f8ba0;letter-spacing:.06em;margin-bottom:16px}
.layer-lines{text-align:left;max-width:520px;margin:0 auto;border-top:1px solid rgba(143,228,255,.12)}
.layer-lines .l{padding:10px 2px;border-bottom:1px dashed rgba(255,255,255,.07);color:#c5d8e6;font-size:12.5px;line-height:1.8}
.layer-lines .l:last-child{border-bottom:0}
.layer-lines.fragments{display:grid;grid-template-columns:1fr 1fr;gap:8px;border-top:0;max-width:620px}
.layer-lines .frag{display:flex;gap:10px;align-items:flex-start;padding:10px 11px;border:1px solid rgba(140,190,230,.12);border-radius:10px;background:rgba(9,25,38,.5);color:#c5d8e6;font:12px/1.7 inherit;text-align:left;width:100%;cursor:pointer;transition:all .18s ease}
.layer-lines .frag:hover{border-color:rgba(143,228,255,.4);background:rgba(20,55,75,.45);transform:translateY(-1px)}
.layer-lines .frag b{color:#6f8ba0;font:9px/1 inherit;letter-spacing:.1em;padding-top:3px}
.layer-lines .frag span{min-width:0}
.layer-orbit{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:22px}
.layer-orbit button{border:1px solid rgba(140,190,230,.16);background:rgba(8,22,34,.55);color:#a9c1d2;border-radius:999px;padding:6px 10px;font:10px/1 inherit;cursor:pointer;display:flex;align-items:center;gap:6px;backdrop-filter:blur(8px)}
.layer-orbit button:hover{color:#effaff;border-color:rgba(143,228,255,.4)}
.layer-orbit button i{width:5px;height:5px;border-radius:50%;background:var(--cyan);box-shadow:0 0 8px var(--cyan)}
@keyframes layerIn{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
@keyframes spin{to{transform:rotate(360deg)}}
#hint b{color:#88a8bd;font-weight:500}
#detail{position:absolute;right:28px;top:82px;width:340px;max-height:calc(100vh - 150px);overflow:auto;z-index:8;padding:20px 20px 18px;border:1px solid rgba(143,228,255,.2);border-radius:18px;background:linear-gradient(155deg,rgba(13,31,47,.94),rgba(4,13,22,.92));box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(20px);transform:translateX(calc(100% + 40px));transition:transform .28s cubic-bezier(.2,.8,.2,1);scrollbar-width:thin}
#detail.on{transform:none}
#detail .eyebrow{display:flex;align-items:center;gap:8px;font-size:9.5px;letter-spacing:.22em;color:#7e9bb0;text-transform:uppercase}
#detail .eyebrow i{width:7px;height:7px;border-radius:50%;box-shadow:0 0 12px currentColor}
#detail h2{margin:9px 0 4px;font-size:21px;line-height:1.35;font-weight:600;color:#f0fbff}
#detail .meta{font-size:10.5px;color:#6f8ba0;letter-spacing:.06em;margin-bottom:14px}
#detail .l{font-size:12.5px;line-height:1.8;color:#c0d3e1;padding:9px 0;border-bottom:1px dashed rgba(255,255,255,.07)}
#detail .l:last-child{border-bottom:0}
#detail .x{position:absolute;right:12px;top:12px;width:28px;height:28px;border-radius:50%;border:1px solid var(--line);background:rgba(255,255,255,.03);color:#8fa9bc;font-size:15px;cursor:pointer;line-height:1}
#detail .x:hover{color:#fff;border-color:var(--line2)}
#veil{position:fixed;inset:0;z-index:50;background:#02060c;display:flex;align-items:center;justify-content:center;flex-direction:column;transition:opacity 1.1s ease,visibility 1.1s;overflow:hidden;animation:veilGone .8s ease 2.6s forwards}
#veil::before{content:"";position:absolute;width:60vmax;height:60vmax;border-radius:50%;background:radial-gradient(circle,rgba(48,150,190,.16),transparent 62%);animation:breathe 3.6s ease-in-out infinite}
#veil.off{opacity:0;visibility:hidden;pointer-events:none}
.veil-inner{position:relative;text-align:center;z-index:1;animation:rise .9s cubic-bezier(.2,.8,.2,1) both}
.veil-seal{width:52px;height:52px;margin:0 auto 18px;border:1px solid rgba(143,228,255,.45);border-radius:50%;display:grid;place-items:center;color:var(--cyan);font-size:21px;box-shadow:0 0 40px rgba(143,228,255,.13),inset 0 0 26px rgba(143,228,255,.06)}
.veil-phrase{font-size:10px;letter-spacing:.38em;color:#6f93a8;text-transform:uppercase;margin:0 0 10px}
.veil-inner h1{font-size:clamp(26px,3vw,40px);font-weight:500;letter-spacing:.1em;margin:0;color:#effcff}
.veil-inner .sub{margin:8px 0 0;color:#6f8ca2;font-size:10.5px;letter-spacing:.3em;text-transform:uppercase}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes breathe{0%,100%{transform:scale(.92);opacity:.6}50%{transform:scale(1.06);opacity:1}}
@keyframes veilGone{to{opacity:0;visibility:hidden}}
@media (max-width:900px){
  #rail{display:none}
  #hud{left:18px;top:82px}
  #home{padding:0 18px}
  #usage{right:16px;top:18px}
  #detail{left:12px;right:12px;top:auto;bottom:12px;width:auto;max-height:52vh;border-radius:16px;transform:translateY(calc(100% + 24px))}
  #detail.on{transform:none}
  #legend{left:16px;bottom:16px;max-width:calc(100% - 32px)}
  #hint{display:none}
}
@media (max-width:480px){
  #hud{left:12px;top:70px;font-size:11px}
  #usage{right:12px;top:12px;font-size:11px}
  #home p{font-size:12px;line-height:1.8}
  #home .core h1{font-size:26px}
  #detail{max-height:60vh;padding:14px}
  #legend{left:12px;bottom:12px;gap:5px}
}
@media (prefers-reduced-motion:reduce){
  #veil::before,.veil-inner{animation:none}
  *{scroll-behavior:auto!important}
}
</style>
<body data-view="panel">
<div id="rail">${sideHtml}</div>
<main id="stage">
  <canvas id="stars"></canvas>
  <svg id="map" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice" aria-label="记忆星图">
    <defs>
      <filter id="glow" x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="soft" x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation="10"/>
      </filter>
      <radialGradient id="coreGrad"><stop offset="0" stop-color="#dffaff"/><stop offset=".34" stop-color="#8fe4ff"/><stop offset="1" stop-color="#2a7fa8" stop-opacity="0"/></radialGradient>
    </defs>
    <g id="whale" opacity=".20" fill="none" stroke="rgba(143,228,255,.30)" stroke-width="1" stroke-dasharray="1 9" stroke-linecap="round">
      <path d="M 310 352 C 370 300 470 292 555 315 C 610 330 660 345 700 365 C 660 388 610 400 555 405 C 470 420 370 405 310 352 Z"/>
      <path d="M 310 352 C 288 332 270 318 248 308 C 262 334 262 360 248 392 C 270 380 290 366 310 352"/>
      <path d="M 430 310 C 450 288 492 285 515 302" opacity=".6"/>
    </g>
    <g id="rings" opacity=".5">
      <circle cx="500" cy="340" r="116" fill="none" stroke="rgba(143,228,255,.15)" stroke-width="1"/>
      <circle cx="500" cy="340" r="196" fill="none" stroke="rgba(143,228,255,.10)" stroke-width="1" stroke-dasharray="2 7"/>
      <circle cx="500" cy="340" r="286" fill="none" stroke="rgba(143,228,255,.07)" stroke-width="1" stroke-dasharray="1 10"/>
      <circle cx="500" cy="340" r="380" fill="none" stroke="rgba(143,228,255,.05)" stroke-width="1"/>
    </g>
    <g id="links"></g>
    <g id="nodes"></g>
  </svg>
  <div id="home">
    <div class="core">
      <button type="button" class="orb" id="enter" aria-label="进入深海星图" onclick="document.body.dataset.view='map'">✦</button>
      <h2>${title}</h2>
      <div class="sub">A Window Into Her</div>
      <p>她的大脑在跑。这里不是控制台，只是给人看的一扇窗。</p>
      <div class="stats">
        <div class="stat"><b>${Number(home.episodes ?? 0)}</b><span>经历</span></div>
        <div class="stat"><b>${Number(home.people ?? 0)}</b><span>人</span></div>
        <div class="stat"><b>${Number(home.units ?? 0)}</b><span>命题</span></div>
        <div class="stat"><b>${esc(home.mood ?? '—')}</b><span>心情</span></div>
      </div>
      <div class="hint">对她说 <b>「超级大肥鱼星图」</b>，也许会有不一样的东西。</div>
    </div>
  </div>
  <button id="back" type="button" aria-label="回人设面板" onclick="document.body.dataset.view='panel'">← 人设面板</button>
  <header id="hud">
    <div class="eyebrow"><i></i>Deep Sea Memory</div>
    <h1>${title}的星图</h1>
    <div class="sub">每一颗星，都是她记得的一件事</div>
  </header>
  <div id="usage"><span class="dot"></span><span>${esc(info)}</span></div>
  <div id="legend"></div>
  <div id="hint"><span><b>点中心 ✦</b> 回面板</span><span><b>拖拽</b> 旋转</span><span><b>滚轮</b> 缩放</span><span><b>点击</b> 一颗星</span></div>
  <aside id="detail">
    <button class="x" type="button" aria-label="关闭">×</button>
    <div class="eyebrow"><i id="dd"></i><span id="dk"></span></div>
    <h2 id="dt"></h2>
    <div class="meta" id="dm"></div>
    <div id="dl"></div>
  </aside>
  <section id="layer">
    <button id="layerBack" type="button">← 回星图</button>
    <div class="layer-core">
      <div class="layer-orb"><span>✦</span><i></i><b></b></div>
      <div class="layer-eyebrow" id="layerGroup"></div>
      <h2 id="layerTitle"></h2>
      <div class="layer-meta" id="layerMeta"></div>
      <div class="layer-lines" id="layerLines"></div>
      <div class="layer-orbit" id="layerOrbit"></div>
    </div>
  </section>
</main>
<div id="veil" onclick="this.classList.add('off')" style="cursor:pointer"><div class="veil-inner"><div class="veil-seal">✦</div><div class="veil-phrase">你念出了暗号</div><h1>${title}</h1><div class="sub">Deep Sea Star Map</div></div></div>
<script>
setTimeout(function(){var v=document.getElementById('veil');if(v)v.classList.add('off')},1400);
</script>
<script>
var N=${N_JSON},C=${JSON.stringify(C)},GN=${JSON.stringify(GN)};
var svg=document.getElementById('map'),gN=document.getElementById('nodes'),gL=document.getElementById('links');
var CX=500,CY=340,yaw=.62,pitch=-.22,zoom=innerWidth<700?.94:1.18,drag=false,lx=0,ly=0,auto=true,last=0,sel=-1,hover=-1,focus='',moved=false;
var spread=innerWidth<700?1.15:1.65;
function setView(v){
  if(v==='panel') closeLayer();
  document.body.dataset.view=v;
  if(v==='map') setTimeout(function(){auto=true},60);
}
var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function mk(t){return document.createElementNS('http://www.w3.org/2000/svg',t)}
var els=N.map(function(n,i){
  var g=mk('g');g.setAttribute('class','node'+(n.g==='self'?' self':''));g.setAttribute('data-group',n.g);
  var halo=mk('circle');halo.setAttribute('class','halo');halo.setAttribute('fill',C[n.g]||'#9fdcff');halo.setAttribute('filter','url(#soft)');
  var d=mk('circle');d.setAttribute('class','d');d.setAttribute('fill',C[n.g]||'#9fdcff');d.setAttribute('filter','url(#glow)');
  var h=mk('circle');h.setAttribute('class','hit');h.setAttribute('fill','transparent');
  var t=mk('text');t.setAttribute('fill','#e7f2fb');t.textContent=n.l;
  g.appendChild(halo);g.appendChild(d);g.appendChild(h);g.appendChild(t);
  g.addEventListener('mouseenter',function(){hover=i});
  g.addEventListener('mouseleave',function(){if(hover===i)hover=-1});
  g.addEventListener('click',function(ev){ev.stopPropagation();if(suppressClick)return;openLayer(i)});
  gN.appendChild(g);
  return {h:h,d:d,halo:halo,t:t,n:n,g:g};
});
var links=els.filter(function(e){return e.n.g!=='self'}).map(function(e){
  var l=mk('line');l.setAttribute('stroke',C[e.n.g]||'#7f9ab0');l.setAttribute('stroke-opacity','.24');gL.appendChild(l);return{el:l,e:e};
});
var groups={};N.forEach(function(n){groups[n.g]=(groups[n.g]||0)+1});
var legend=document.getElementById('legend');
Object.keys(GN).forEach(function(g){
  if(!groups[g])return;
  var b=document.createElement('button');b.className='chip';b.type='button';b.dataset.g=g;
  b.innerHTML='<i style="background:'+C[g]+'"></i>'+GN[g]+' <span style="opacity:.55">'+groups[g]+'</span>';
  b.onclick=function(){focus=focus===g?'':g;renderLegend()};
  legend.appendChild(b);
});
function renderLegend(){
  Array.prototype.forEach.call(legend.children,function(b){b.classList.toggle('on',b.dataset.g===focus)});
}
function rot(p){
  var cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
  var x=p.x*cy-p.z*sy,z=p.x*sy+p.z*cy,y=p.y*cx-z*sx;z=p.y*sx+z*cx;
  return{x:x,y:y,z:z};
}
function draw(){
  var arr=[];
  els.forEach(function(e,i){
    var p=rot(e.n),s=680/(680+p.z+320),sx=CX+p.x*s*zoom*spread,sy=CY+p.y*s*zoom*spread;
    lastPos[i]={x:sx,y:sy};
    var base=(e.n.g==='self'?13:3.2+e.n.w*4.6)*s;
    var dim=focus&&e.n.g!==focus?.16:1;
    var hov=hover===i||sel===i;
    var op=Math.max(.05,Math.min(1,s*1.05))*dim;
    e.d.setAttribute('cx',sx);e.d.setAttribute('cy',sy);
    e.d.setAttribute('r',Math.max(.6,base*(hov?1.5:1)));
    e.d.setAttribute('opacity',op);
    e.halo.setAttribute('cx',sx);e.halo.setAttribute('cy',sy);
    e.halo.setAttribute('r',Math.max(10,base*(hov?5.2:3.4)));
    e.halo.setAttribute('opacity',(hov?.24:0.10)*dim);
    e.h.setAttribute('cx',sx);e.h.setAttribute('cy',sy);
    e.h.setAttribute('r',Math.max(20,e.n.g==='self'?base*8:base*5));
    var showText=e.n.g==='self'||e.n.g==='trait'||e.n.g==='person'||e.n.g==='thread'||e.n.g==='want'||e.n.g==='umbrella'||hov;
    if(innerWidth<700) showText=(e.n.g==='self'||e.n.g==='trait'||hov);
    var anchor=sx>760?'end':'start';
    e.t.setAttribute('text-anchor',anchor);
    e.t.setAttribute('x',sx+(anchor==='end'?-base-5:base+5));e.t.setAttribute('y',sy+4);
    e.t.setAttribute('font-size',(9.5+s*2.4).toFixed(1));
    e.t.setAttribute('opacity',showText?op:.0);
    arr.push({s:s,e:e,i:i});
  });
  arr.sort(function(a,b){return a.s-b.s}).forEach(function(o){gN.appendChild(o.e.g)});
  links.forEach(function(L){
    var p=rot(L.e.n),s=680/(680+p.z+320);
    var dim=focus&&L.e.n.g!==focus?.12:1;
    L.el.setAttribute('x1',CX);L.el.setAttribute('y1',CY);
    L.el.setAttribute('x2',CX+p.x*s*zoom*spread);L.el.setAttribute('y2',CY+p.y*s*zoom*spread);
    L.el.setAttribute('stroke-opacity',(.035+Math.max(0,s)*.18)*dim);
    L.el.setAttribute('stroke-width',String(.5+L.e.n.w*.9));
  });
}
function showD(i){
  var n=N[i],d=n.d||{};
  if(sel>=0&&els[sel])els[sel].g.classList.remove('sel');
  sel=i;els[i].g.classList.add('sel');
  document.getElementById('dt').textContent=d.title||n.l;
  document.getElementById('dk').textContent=(GN[n.g]||n.g).toUpperCase();
  document.getElementById('dd').style.background=C[n.g]||'#8fe4ff';
  document.getElementById('dd').style.color=C[n.g]||'#8fe4ff';
  document.getElementById('dm').textContent='记忆权重 '+(n.w||0).toFixed(2)+' / 1.00';
  var box=document.getElementById('dl');box.textContent='';
  (d.lines||['（这条还没有细节）']).forEach(function(x){
    var div=document.createElement('div');div.className='l';div.textContent=x;box.appendChild(div);
  });
  document.getElementById('detail').classList.add('on');
  auto=false;
}
function hideD(){
  document.getElementById('detail').classList.remove('on');
  if(sel>=0&&els[sel])els[sel].g.classList.remove('sel');
  sel=-1;auto=true;
}
function nearestNode(evt){
  try {
    var pt=svg.createSVGPoint();pt.x=evt.clientX;pt.y=evt.clientY;
    var m=svg.getScreenCTM();if(!m)return -1;
    var p=pt.matrixTransform(m.inverse());
    var best=-1,bd=1e9,limit=innerWidth<700?52:38;
    lastPos.forEach(function(q,i){if(!q)return;var d=Math.hypot(q.x-p.x,q.y-p.y);if(d<bd){bd=d;best=i}});
    return bd<=limit?best:-1;
  } catch { return -1; }
}
svg.addEventListener('click',function(ev){
  if(suppressClick){downNode=-1;return}
  if(downNode>=0){var pick=downNode;downNode=-1;openLayer(pick);return}
  var i=nearestNode(ev);if(i>=0)openLayer(i);else hideD();
});
document.querySelector('#detail .x').addEventListener('click',function(e){e.stopPropagation();hideD()});
document.getElementById('enter').addEventListener('click',function(e){e.stopPropagation();setView('map')});
var layerStack=[],layerDepth=0,fragmentIndex=0;
var lastPos=[],suppressClick=false,downNode=-1;
function closeLayer(){
  layerStack=[];layerDepth=0;fragmentIndex=0;
  document.getElementById('layer').classList.remove('on');
  auto=true;
}
function openLayer(i){
  if(!N[i])return;
  layerStack.push(i);layerDepth=0;fragmentIndex=0;
  auto=false;
  renderLayer();
}
function renderLayer(){
  var i=layerStack[layerStack.length-1],n=N[i],d=n.d||{};
  var deep=layerDepth>0,deep2=layerDepth>1;
  var allLines=d.lines||['（这条还没有细节）'];
  var lines=deep2?[allLines[fragmentIndex]||allLines[0]]:allLines;
  document.getElementById('layerGroup').textContent=deep2?'记忆碎片 · 明细':(deep?'记忆碎片 · 第 2 层':(GN[n.g]||n.g));
  document.getElementById('layerTitle').textContent=deep2?('碎片 '+String(fragmentIndex+1).padStart(2,'0')):(d.title||n.l);
  document.getElementById('layerMeta').textContent=deep2?('来自「'+(d.title||n.l)+'」'):(deep?('从「'+(d.title||n.l)+'」里拆出来的 '+allLines.length+' 条'):'记忆权重 '+(n.w||0).toFixed(2)+' / 1.00');
  var box=document.getElementById('layerLines');box.textContent='';
  box.className='layer-lines'+(deep&&!deep2?' fragments':'');
  lines.forEach(function(x,idx){
    if(deep&&!deep2){
      var frag=document.createElement('button');frag.type='button';frag.className='frag';
      var n0=document.createElement('b');n0.textContent=String(idx+1).padStart(2,'0');
      var t0=document.createElement('span');t0.textContent=x;
      frag.appendChild(n0);frag.appendChild(t0);
      frag.onclick=function(ev){ev.stopPropagation();fragmentIndex=idx;layerDepth=2;renderLayer()};
      box.appendChild(frag);
    } else {
      var div=document.createElement('div');div.className='l';div.textContent=x;box.appendChild(div);
    }
  });
  var orbit=document.getElementById('layerOrbit');orbit.textContent='';
  if(!deep){
    var rel=N.map(function(x,j){return{x:x,j:j}}).filter(function(o){
      if(o.j===i)return false;
      if(n.g==='self')return o.x.g==='trait'||o.x.g==='person';
      return o.x.g===n.g;
    }).slice(0,6);
    rel.forEach(function(o){
      var b=document.createElement('button');b.type='button';
      var dot=document.createElement('i');dot.style.background=C[o.x.g]||'#8fe4ff';dot.style.boxShadow='0 0 8px '+(C[o.x.g]||'#8fe4ff');
      b.appendChild(dot);b.appendChild(document.createTextNode(o.x.l));
      b.onclick=function(ev){ev.stopPropagation();openLayer(o.j)};
      orbit.appendChild(b);
    });
    orbit.style.display=rel.length?'flex':'none';
  } else {
    orbit.style.display='none';
  }
  var back=document.getElementById('layerBack');
  back.textContent=deep2?'← 回碎片':(deep?'← 回这颗星':(layerStack.length>1?'← 上一颗':'← 回星图'));
  document.getElementById('layer').classList.add('on');
  document.getElementById('layer').scrollTop=0;
}
document.getElementById('layerBack').addEventListener('click',function(e){
  e.stopPropagation();
  if(layerDepth>1){layerDepth=1;renderLayer();return}
  if(layerDepth>0){layerDepth=0;renderLayer();return}
  if(layerStack.length>1){layerStack.pop();renderLayer()}
  else closeLayer();
});
document.querySelector('.layer-orb').addEventListener('click',function(e){
  e.stopPropagation();
  if(layerDepth===0){layerDepth=1;renderLayer()}
});
['click','mousedown','wheel'].forEach(function(t){
  document.getElementById('layer').addEventListener(t,function(e){e.stopPropagation()},{passive:t==='wheel'});
});
document.getElementById('back').addEventListener('click',function(e){e.stopPropagation();closeLayer();setView('panel')});
window.addEventListener('keydown',function(e){
  if(e.key!=='Escape')return;
  if(document.getElementById('layer').classList.contains('on')){closeLayer();return}
  if(document.body.dataset.view==='map')setView('panel');
});
function loop(t){
  if(!last)last=t;var dt=Math.min(.05,(t-last)/1000);last=t;
  if(auto&&!drag)yaw+=dt*.22;
  draw();requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
function down(e){drag=true;moved=false;downNode=nearestNode(e);lx=e.clientX;ly=e.clientY;svg.classList.add('drag');auto=false}
function move(e){
  if(!drag)return;
  if(Math.abs(e.clientX-lx)+Math.abs(e.clientY-ly)>3)moved=true;
  yaw+=(e.clientX-lx)*.008;pitch=Math.max(-1.15,Math.min(1.15,pitch+(e.clientY-ly)*.006));
  lx=e.clientX;ly=e.clientY;
}
function up(){if(!drag)return;drag=false;svg.classList.remove('drag');if(moved){suppressClick=true;downNode=-1;setTimeout(function(){suppressClick=false},250)}setTimeout(function(){auto=true},2200)}
svg.addEventListener('mousedown',down);window.addEventListener('mousemove',move);window.addEventListener('mouseup',up);
svg.addEventListener('wheel',function(e){e.preventDefault();zoom=Math.max(.55,Math.min(3.4,zoom*(e.deltaY>0?.93:1.07)))},{passive:false});
svg.addEventListener('dblclick',function(){yaw=.62;pitch=-.22;zoom=1.18;auto=true});
var st=document.getElementById('stars'),sc=st&&st.getContext?st.getContext('2d'):null,stars=[];
function rs(){
  if(!sc)return;
  st.width=innerWidth;st.height=innerHeight;stars=[];
  var n=Math.max(120,Math.floor(innerWidth*innerHeight/9000));
  for(var i=0;i<n;i++)stars.push({x:Math.random()*st.width,y:Math.random()*st.height,r:Math.random()*1.35+.2,a:Math.random()*.5+.08,v:Math.random()*.06+.012});
  if(reduce)drawStars(0); 
}
function drawStars(t){
  if(!sc)return;
  sc.clearRect(0,0,st.width,st.height);
  for(var i=0;i<stars.length;i++){var s=stars[i];var y=(s.y+t*s.v)%st.height;
    sc.fillStyle='rgba(210,240,255,'+s.a+')';sc.beginPath();sc.arc(s.x,y,s.r,0,6.283);sc.fill();
  }
}
function starLoop(t){drawStars(t);requestAnimationFrame(starLoop)}
rs();if(sc){addEventListener('resize',rs);if(!reduce)requestAnimationFrame(starLoop);}
if(location.pathname.replace(/\\/+$/,'')==='/starmap') setView('map');
setTimeout(function(){document.getElementById('veil').classList.add('off')},1400);
</script>
</body>
</html>`;
}

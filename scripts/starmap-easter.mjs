// 超级大肥鱼星图 · 宣传彩蛋（3D 可旋转版）
//
//   npm run map -- 超级大肥鱼星图
//
// ① 念对暗号才开（这是唯一收紧的地方）
// ② 一共三次，用完脚本自己删
//
// 交互：左右拖 = 水平转，上下拖 = 俯仰，滚轮 = 缩放，双击 = 复位，
//       松手 2.5 秒后自动慢慢转（录视频用）。

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as brain from '../index.js';
import { sidebarHtml, PANEL_CSS } from '../lib/panel.mjs';

const PHRASE = '超级大肥鱼星图';
const MAX = 3;
const ID = process.argv[3] ?? 'default';
const PREVIEW = process.env.FEIYU_MAP_PREVIEW === '1';
const OUT = path.join(process.cwd(), 'dist', `star-map-${ID}.html`);
const STATE = path.join(process.env.FEIYU_STATE_DIR || path.join(process.env.USERPROFILE || process.env.HOME || '.', '.feiyu-brain'), 'starmap-uses.json');

const heard = (() => { try { const b = brain.exportBrain(ID); return b?.meta?.starMap?.unlocked === true; } catch { return false; } })();
if (!heard && !process.argv.slice(2).join(' ').includes(PHRASE)) {
  console.log('（没反应）她没听懂。暗号是「' + PHRASE + '」——先对她说一遍，或者命令行带上它。');
  console.log('用法：npm run map -- ' + PHRASE);
  process.exit(0);
}

const gatePre = brain.starMapUse(ID, { max: MAX, peek: true });
if (!PREVIEW && gatePre.destroyed) { console.log('（星图道具已销毁，三次用完了）'); process.exit(0); }

const gate = PREVIEW ? brain.starMapUse(ID, { max: MAX, peek: true }) : brain.starMapUse(ID, { max: MAX });
if (!gate.used) { /* 不会发生 */ }
if (gate.used > MAX) { console.log('（三次用完了，道具已销毁）'); process.exit(0); }

const b = brain.exportBrain(ID);
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, '').trim();

const nodes = [];
const add = (label, group, r, w) => nodes.push({ label: esc(label), group, r: Number(r) || 0, w: Number(w) || 0.5 });
add(esc(String(b?.self?.narrativeText ?? b?.self?.narrative ?? '她')).slice(0, 14), 'self', 0, 1);

for (const [k, v] of Object.entries(b?.persona?.traits ?? {})) if (Number(v) >= 0.3) add(k, 'trait', 130, v);
for (const u of (b?.persona?.units ?? []).slice(0, 14)) add(String(u.text).slice(0, 9), 'unit', 190, u.weight ?? 0.5);
for (const k of Object.keys(b?.memory?.concepts ?? {}).slice(0, 10)) add(k, 'concept', 190, 0.8);
for (const u of (b?.memory?.umbrellas ?? []).slice(0, 8)) add(u?.who ?? u?.key ?? '?', 'umbrella', 190, 1);
for (const [k, v] of Object.entries(b?.memory?.impressions ?? {}).slice(0, 12)) {
  const c = Number(v?.count ?? 1);
  add(k, 'person', 190, Math.min(1.8, 0.5 + c / 40));
}
const EP = b?.memory?.episodes ?? [];
const STOP = new Set(['在吗', '嗯', '哦', '好', '这个', '那个', '什么', '怎么', '今天', '现在', '然后', '可以', '不是', '就是', '没有', '一个', '一下']);
const freq = new Map();
for (const e of EP) for (const w of String(e?.what ?? e?.text ?? '').split(/[^\u4e00-\u9fa5A-Za-z0-9]+/)) {
  const k = w.trim();
  if (k.length >= 2 && k.length <= 4 && !STOP.has(k)) freq.set(k, (freq.get(k) ?? 0) + 1);
}
for (const [k, n] of [...freq.entries()].filter(([, n]) => n >= 2).sort((a, z) => z[1] - a[1]).slice(0, 14)) {
  add(k, 'topic', 260, Math.min(1.8, 0.5 + n / 12));
}
for (const t of (b?.memory?.threads ?? []).filter((x) => !x.closed).slice(0, 6)) add(`惦记${String(t.topic).slice(0, 6)}`, 'thread', 220, t.weight ?? 0.6);
for (const w of (b?.memory?.wants ?? []).filter((x) => !x.approved).slice(0, 4)) add(`想要${w.name}`, 'want', 220, 0.8);

/* 球面分布：按类别分纬度带 */
const BANDS = { topic: -55, self: 0, trait: 34, unit: 16, concept: 16, umbrella: 16, person: 16, thread: -30, want: -30 };
const byGroup = new Map();
for (const n of nodes) { if (!byGroup.has(n.group)) byGroup.set(n.group, []); byGroup.get(n.group).push(n); }
for (const [g, list] of byGroup) {
  const band = ((BANDS[g] ?? 0) * Math.PI) / 180;
  list.forEach((n, i) => {
    const phi = (i / Math.max(1, list.length)) * Math.PI * 2 + (g === 'unit' ? 0.4 : 0);
    const th = band + ((i % 3) - 1) * 0.14;
    n.x0 = n.r * Math.cos(th) * Math.cos(phi);
    n.y0 = n.r * Math.sin(th);
    n.z0 = n.r * Math.cos(th) * Math.sin(phi);
  });
}

const C = {
  self: '#9fdcff', trait: '#8ef0a8', unit: '#d6dbe6', concept: '#ffd166',
  umbrella: '#ff9ec4', person: '#7cc7ff', thread: '#c79bff', want: '#ff8b8b', topic: '#7ef0d8',
};

const SIDE = sidebarHtml(brain, ID);
const html = `<!doctype html><meta charset="utf-8"><title>${ID} · 星图</title>
<style>${PANEL_CSS}
html,body{margin:0;height:100%;overflow:hidden;font-family:-apple-system,"Microsoft YaHei",sans-serif;background:#080c13}body{display:flex}#wrap{flex:1;position:relative;background:radial-gradient(circle at 50% 45%,#16273f,#05070c 70%)}
#stars{position:fixed;inset:0;z-index:0}
svg{position:relative;z-index:1;width:100vw;height:100vh;display:block;cursor:grab}
svg.drag{cursor:grabbing}
#t{position:fixed;left:24px;top:16px;color:#e8ecf3;font-size:18px;font-weight:600;z-index:2}
#s2{position:fixed;left:24px;top:44px;color:#8fa3b8;font-size:12px;z-index:2}
</style>
<div id="side">${SIDE}</div><div id="wrap"><canvas id="stars"></canvas>
<div id="t">${ID} · 大脑星图</div>
<div id="s2">左右拖=转 · 上下拖=俯仰 · 滚轮=缩放 · 双击复位</div>
<svg id="s" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice">
<defs><filter id="glow"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<g id="gL"></g><g id="gN"></g>
</svg></div>
<script>;</script>
<script>
</script>
<script>
var N=${JSON.stringify(nodes.map((n) => ({ l: n.label, g: n.group, x: n.x0, y: n.y0, z: n.z0, w: n.w })))},C=${JSON.stringify(C)};
var svg=document.getElementById('s'),gN=document.getElementById('gN'),gL=document.getElementById('gL');
var CX=500,CY=350,yaw=.6,pitch=-.25,zoom=1.1,drag=false,lx=0,ly=0,auto=true,last=0;
function mk(t){return document.createElementNS('http://www.w3.org/2000/svg',t)}
var els=N.map(function(n){
  var g=mk('g');
  var h=mk('circle');h.setAttribute('fill',C[n.g]||'#ccc');h.setAttribute('opacity','.16');
  var d=mk('circle');d.setAttribute('fill',C[n.g]||'#ccc');d.setAttribute('filter','url(#glow)');
  var t=mk('text');t.setAttribute('fill','#e6eef8');t.textContent=n.l;
  g.appendChild(h);g.appendChild(d);g.appendChild(t);gN.appendChild(g);
  return {h:h,d:d,t:t,n:n};
});
var lines=els.slice(1).map(function(e){
  var l=mk('line');l.setAttribute('stroke',C[e.n.g]||'#889');l.setAttribute('stroke-opacity','.22');
  l.setAttribute('stroke-width',String(.6+e.n.w*1.4));gL.appendChild(l);return{el:l,e:e};
});
function rot(p){
  var cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
  var x=p.x*cy-p.z*sy, z=p.x*sy+p.z*cy;
  var y=p.y*cx-z*sx; z=p.y*sx+z*cx;
  return {x:x,y:y,z:z};
}
function draw(){
  var arr=[];
  els.forEach(function(e){
    var p=rot(e.n), s=620/(620+p.z+300), sx=CX+p.x*s*zoom, sy=CY+p.y*s*zoom;
    var r=(e.n.g==='self'?12:3+e.n.w*5)*s, op=Math.max(.18,Math.min(1,s*1.05));
    e.d.setAttribute('cx',sx);e.d.setAttribute('cy',sy);e.d.setAttribute('r',Math.max(.6,r));e.d.setAttribute('opacity',op);
    e.h.setAttribute('cx',sx);e.h.setAttribute('cy',sy);e.h.setAttribute('r',Math.max(1,r*2.8));
    e.t.setAttribute('x',sx+r+5);e.t.setAttribute('y',sy+4);
    e.t.setAttribute('opacity',op>.55?.95:.4);
    e.t.setAttribute('font-size',(10+s*3).toFixed(1));
    arr.push({s:s,e:e});
  });
  arr.sort(function(a,b){return a.s-b.s}).forEach(function(o){gN.appendChild(o.e.h.parentNode)});
  lines.forEach(function(L){
    var p=rot(L.e.n), s=620/(620+p.z+300);
    L.el.setAttribute('x1',CX);L.el.setAttribute('y1',CY);
    L.el.setAttribute('x2',CX+p.x*s*zoom);L.el.setAttribute('y2',CY+p.y*s*zoom);
    L.el.setAttribute('stroke-opacity',(.04+Math.max(0,s)*.2).toFixed(2));
  });
}
function loop(t){
  if(!last)last=t;
  var dt=Math.min(.05,(t-last)/1000);last=t;
  if(auto&&!drag) yaw+=dt*.3;
  draw();requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
svg.addEventListener('mousedown',function(e){drag=true;lx=e.clientX;ly=e.clientY;svg.classList.add('drag')});
window.addEventListener('mouseup',function(){drag=false;svg.classList.remove('drag');setTimeout(function(){auto=true},2500)});
window.addEventListener('mousemove',function(e){
  if(!drag)return;
  yaw+=(e.clientX-lx)*.008;
  pitch=Math.max(-1.2,Math.min(1.2,pitch+(e.clientY-ly)*.006));
  lx=e.clientX;ly=e.clientY;auto=false;
});
svg.addEventListener('wheel',function(e){e.preventDefault();zoom=Math.max(.45,Math.min(3.2,zoom*(e.deltaY>0?.93:1.07)))},{passive:false});
svg.addEventListener('dblclick',function(){yaw=.6;pitch=-.25;zoom=1.1;auto=true});
var st=document.getElementById('stars'),sc=st.getContext('2d');
function rs(){st.width=innerWidth;st.height=innerHeight;sc.clearRect(0,0,st.width,st.height);
for(var i=0;i<150;i++){sc.fillStyle='rgba(255,255,255,'+(Math.random()*.45+.08)+')';sc.beginPath();
sc.arc(Math.random()*st.width,Math.random()*st.height,Math.random()*1.3,0,6.28);sc.fill()}}
rs();addEventListener('resize',rs);
</script>`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
// 次数已由 starMapUse 记在脑里，这里不再单独存
console.log(`星图：${OUT}`);
console.log(`节点 ${nodes.length} · ${PREVIEW ? '预览（不计次）' : `第 ${gate.used} 次（共 ${MAX} 次）`}`);
if (!PREVIEW && gate.destroyed) {
  console.log('三次用完了。道具销毁。');
  try {
    const self = new URL(import.meta.url);
    fs.writeFileSync(self, '// 道具已销毁\nconsole.log("（星图道具已销毁，三次用完了）");\n', 'utf8');
  } catch { /* 写不进就留着 */ }
  try { fs.unlinkSync(STATE); } catch { /* 同上 */ }
  process.exit(0);
}
if (!PREVIEW) {
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', OUT], { detached: true, stdio: 'ignore' }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [OUT], { detached: true }).unref();
    console.log('已在浏览器打开。');
  } catch { console.log('双击打开：' + OUT); }
}

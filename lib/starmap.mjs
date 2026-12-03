// 星图彩蛋：构建节点、渲染可点开细节的 3D 星图、三次后永久销毁。
//
// 设计要点：
//   ① 打开入口不再只存在于 CLI —— index.js 暴露 starmapOpen，插件注册 feiyu_starmap
//   ② 销毁是「软标记」：只写 brain.meta.starMap.destroyed + 一个全局标记文件，
//      绝不改写源码（旧版把 scripts/starmap-easter.mjs 覆写成一行注释，升级/重装必踩）
//   ③ 全局标记放在数据目录根部：删掉某条鱼、重装插件都搬不走它 —— 三次就是三次

import fs from 'node:fs';
import path from 'node:path';

export const PHRASES = ['超级大肥鱼星图', '大肥鱼星图'];
// 不包含单独的「星图」：群里任何人提一句星图都会触发，太滥

/** 去掉空白/标点后判断有没有念对暗号（模型转述时经常多几个字） */
export function heardPhrase(text) {
  const t = String(text ?? '').replace(/[\s，。！？、,.!?~～"'“”‘’]/g, '');
  if (!t) return false;
  return PHRASES.some((p) => t.includes(p));
}

export function normalizePhrase(text) {
  return String(text ?? '').replace(/[\s，。！？、,.!?~～"'“”‘’]/g, '');
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')
  .trim();
const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
};

const GROUP_NAME = {
  self: '她自己', trait: '性格', unit: '命题', concept: '概念',
  umbrella: '记忆伞', person: '人', thread: '惦记', want: '想要', topic: '话题',
};

/** 把一份 exportBrain 快照变成带细节的节点 */
export function buildNodes(b) {
  const nodes = [];
  const add = (label, group, r, w, detail) => {
    const l = esc(label);
    if (!l) return;
    nodes.push({ l, g: group, r: Number(r) || 0, w: Number(w) || 0.5, d: detail ?? {} });
  };

  const nar = String(b?.self?.narrativeText ?? b?.self?.narrative ?? '她');
  add(nar.slice(0, 14), 'self', 0, 1, {
    title: '她自己',
    lines: [`自述：${clip(nar, 220)}`],
  });

  for (const [k, v] of Object.entries(b?.persona?.traits ?? {})) {
    if (Number(v) < 0.3) continue;
    add(k, 'trait', 130, v, {
      title: `性格 · ${k}`,
      lines: [`强度：${Number(v).toFixed(2)}（0 完全不像 / 1 非常像）`, '来源：人设卡 + 长期漂移'],
    });
  }

  for (const u of (b?.persona?.units ?? []).slice(0, 14)) {
    add(String(u.text).slice(0, 9), 'unit', 190, u.weight ?? 0.5, {
      title: '命题',
      lines: [`原文：${clip(u.text, 200)}`, `权重：${Number(u.weight ?? 0.5).toFixed(2)}`],
    });
  }

  for (const [k, v] of Object.entries(b?.memory?.concepts ?? {}).slice(0, 10)) {
    add(k, 'concept', 190, 0.8, {
      title: `概念 · ${k}`,
      lines: [typeof v === 'object' ? `提及：${v.count ?? v.n ?? 1} 次` : `提及：${v}`],
    });
  }

  for (const u of (b?.memory?.umbrellas ?? []).slice(0, 8)) {
    const label = u?.who ?? u?.key ?? '?';
    add(label, 'umbrella', 190, 1, {
      title: `记忆伞 · ${label}`,
      lines: [
        `涉及 ${Array.isArray(u?.members) ? u.members.length : 0} 件事`,
        ...(Array.isArray(u?.members) ? u.members.slice(0, 5).map((m) => '· ' + clip(m?.what ?? m?.text ?? m, 60)) : []),
      ],
    });
  }

  for (const [k, v] of Object.entries(b?.memory?.impressions ?? {}).slice(0, 12)) {
    const c = Number(v?.count ?? 1);
    add(k, 'person', 190, Math.min(1.8, 0.5 + c / 40), {
      title: `人 · ${k}`,
      lines: [
        `打过 ${c} 次交道`,
        `最近一次：${v?.lastAt ? new Date(v.lastAt).toLocaleString('zh-CN') : '未知'}`,
        ...(Array.isArray(v?.traits) && v.traits.length ? [`印象：${v.traits.slice(0, 6).join('、')}`] : []),
      ],
    });
  }

  const EP = b?.memory?.episodes ?? [];
  const STOP = new Set(['在吗', '嗯', '哦', '好', '这个', '那个', '什么', '怎么', '今天', '现在', '然后', '可以', '不是', '就是', '没有', '一个', '一下']);
  const freq = new Map();
  const sample = new Map();
  for (const e of EP) {
    for (const w of String(e?.what ?? e?.text ?? '').split(/[^\u4e00-\u9fa5A-Za-z0-9]+/)) {
      const k = w.trim();
      if (k.length < 2 || k.length > 4 || STOP.has(k)) continue;
      freq.set(k, (freq.get(k) ?? 0) + 1);
      if (!sample.has(k)) sample.set(k, e?.what ?? e?.text ?? '');
    }
  }
  for (const [k, n] of [...freq.entries()].filter(([, n]) => n >= 2).sort((a, z) => z[1] - a[1]).slice(0, 14)) {
    add(k, 'topic', 260, Math.min(1.8, 0.5 + n / 12), {
      title: `话题 · ${k}`,
      lines: [`提过 ${n} 次`, `例如：${clip(sample.get(k), 90)}`],
    });
  }

  for (const t of (b?.memory?.threads ?? []).filter((x) => !x.closed).slice(0, 6)) {
    add(`惦记${String(t.topic).slice(0, 6)}`, 'thread', 220, t.weight ?? 0.6, {
      title: `惦记 · ${t.topic}`,
      lines: [
        `分量：${Number(t.weight ?? 0.6).toFixed(2)}`,
        t?.note ? `起因：${clip(t.note, 80)}` : '还没办完，也没放下',
      ],
    });
  }

  for (const w of (b?.memory?.wants ?? []).filter((x) => !x.approved).slice(0, 4)) {
    add(`想要${w.name}`, 'want', 220, 0.8, {
      title: `想要 · ${w.name}`,
      lines: [`分量：${Number(w.weight ?? 0.8).toFixed(2)}`, '还没得到'],
    });
  }

  /* 球面分布 */
  const BANDS = { topic: -55, self: 0, trait: 34, unit: 16, concept: 16, umbrella: 16, person: 16, thread: -30, want: -30 };
  const byGroup = new Map();
  for (const n of nodes) {
    if (!byGroup.has(n.g)) byGroup.set(n.g, []);
    byGroup.get(n.g).push(n);
  }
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
  return nodes;
}

export const GROUP_COLOR = {
  self: '#9fdcff', trait: '#8ef0a8', unit: '#d6dbe6', concept: '#ffd166',
  umbrella: '#ff9ec4', person: '#7cc7ff', thread: '#c79bff', want: '#ff8b8b', topic: '#7ef0d8',
};

/** 渲染成单文件 HTML（节点可点开看细节） */
export function renderHtml({ id, nodes, sideHtml, info, css }) {
  const N = nodes.map((n) => ({ l: n.l, g: n.g, x: n.x0, y: n.y0, z: n.z0, w: n.w, d: n.d }));
  // 嵌进 <script> 的 JSON 必须把 < 转成 \u003c，否则昵称里一个 </script> 就能截断页面
  const N_JSON = JSON.stringify(N).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<!doctype html><meta charset="utf-8"><title>${esc(id)} · 星图</title>
<style>${css}
html,body{margin:0;height:100%;overflow:hidden;font-family:-apple-system,"Microsoft YaHei",sans-serif;background:#080c13}body{display:flex}
#wrap{flex:1;position:relative;background:radial-gradient(circle at 50% 45%,#16273f,#05070c 70%)}
#stars{position:fixed;inset:0;z-index:0}
svg{position:relative;z-index:1;width:100vw;height:100vh;display:block;cursor:grab}
svg.drag{cursor:grabbing}
#t{position:fixed;left:24px;top:16px;color:#e8ecf3;font-size:18px;font-weight:600;z-index:2}
#s2{position:fixed;left:24px;top:44px;color:#8fa3b8;font-size:12px;z-index:2}
#info{position:fixed;left:24px;bottom:18px;color:#5f7288;font-size:12px;z-index:2}
#detail{position:fixed;right:18px;top:18px;width:320px;max-height:calc(100vh - 36px);overflow:auto;z-index:3;
  background:rgba(12,19,30,.94);border:1px solid #22314a;border-radius:12px;padding:16px 18px;color:#dfe6f0;
  box-shadow:0 18px 50px rgba(0,0,0,.5);transform:translateX(120%);transition:transform .22s ease}
#detail.on{transform:none}
#detail h3{margin:0 0 4px;font-size:15px}
#detail .k{font-size:11px;color:#7f95ad;letter-spacing:1px;margin-bottom:10px}
#detail .l{font-size:13px;line-height:1.7;color:#c6d4e4;padding:5px 0;border-bottom:1px dashed rgba(255,255,255,.06)}
#detail .l:last-child{border:0}
#detail .x{position:absolute;right:12px;top:10px;background:none;border:0;color:#7f95ad;font-size:18px;cursor:pointer}
.node{cursor:pointer}
.node circle.hit{fill:transparent}
.node.sel circle.d{stroke:#fff;stroke-width:2}
</style>
<div id="side">${sideHtml}</div><div id="wrap"><canvas id="stars"></canvas>
<div id="t">${esc(id)} · 大脑星图</div>
<div id="s2">左右拖=转 · 上下拖=俯仰 · 滚轮=缩放 · 双击复位 · 点节点看细节</div>
<div id="info">${esc(info)}</div>
<svg id="s" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice">
<defs><filter id="glow"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<g id="gL"></g><g id="gN"></g>
</svg></div>
<div id="detail"><button class="x" onclick="hideD()">×</button><h3 id="dt">—</h3><div class="k" id="dk"></div><div id="dl"></div></div>
<script>
var N=${N_JSON},C=${JSON.stringify(GROUP_COLOR)},GN=${JSON.stringify(GROUP_NAME)};
var svg=document.getElementById('s'),gN=document.getElementById('gN'),gL=document.getElementById('gL');
var CX=500,CY=350,yaw=.6,pitch=-.25,zoom=1.1,drag=false,lx=0,ly=0,auto=true,last=0,sel=-1;
function mk(t){return document.createElementNS('http://www.w3.org/2000/svg',t)}
var els=N.map(function(n,i){
  var g=mk('g');g.setAttribute('class','node');
  var h=mk('circle');h.setAttribute('class','hit');h.setAttribute('fill',C[n.g]||'#ccc');h.setAttribute('opacity','.16');
  var d=mk('circle');d.setAttribute('class','d');d.setAttribute('fill',C[n.g]||'#ccc');d.setAttribute('filter','url(#glow)');
  var t=mk('text');t.setAttribute('fill','#e6eef8');t.textContent=n.l;t.setAttribute('pointer-events','none');
  g.appendChild(h);g.appendChild(d);g.appendChild(t);
  g.addEventListener('click',function(ev){ev.stopPropagation();showD(i)});
  gN.appendChild(g);
  return {h:h,d:d,t:t,n:n,g:g};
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
    e.h.setAttribute('cx',sx);e.h.setAttribute('cy',sy);e.h.setAttribute('r',Math.max(8,r*2.8));
    e.t.setAttribute('x',sx+r+5);e.t.setAttribute('y',sy+4);
    e.t.setAttribute('opacity',op>.55?.95:.4);
    e.t.setAttribute('font-size',(10+s*3).toFixed(1));
    arr.push({s:s,e:e});
  });
  arr.sort(function(a,b){return a.s-b.s}).forEach(function(o){gN.appendChild(o.e.g)});
  lines.forEach(function(L){
    var p=rot(L.e.n), s=620/(620+p.z+300);
    L.el.setAttribute('x1',CX);L.el.setAttribute('y1',CY);
    L.el.setAttribute('x2',CX+p.x*s*zoom);L.el.setAttribute('y2',CY+p.y*s*zoom);
    L.el.setAttribute('stroke-opacity',(.04+Math.max(0,s)*.2).toFixed(2));
  });
}
function showD(i){
  var n=N[i],d=n.d||{};
  if(sel>=0&&els[sel])els[sel].g.classList.remove('sel');
  sel=i;els[i].g.classList.add('sel');
  document.getElementById('dt').textContent=d.title||n.l;
  document.getElementById('dk').textContent=(GN[n.g]||n.g)+' · '+(n.w||0).toFixed(2);
  var box=document.getElementById('dl');box.innerHTML='';
  (d.lines||['（这条还没有细节）']).forEach(function(x){
    var div=document.createElement('div');div.className='l';div.textContent=x;box.appendChild(div);
  });
  document.getElementById('detail').classList.add('on');
  auto=false;
}
function hideD(){document.getElementById('detail').classList.remove('on');if(sel>=0&&els[sel])els[sel].g.classList.remove('sel');sel=-1;auto=true}
svg.addEventListener('click',hideD);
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
}

/* ── 全局销毁标记：删鱼、重装插件都带不走 ── */
export function markerPath(dataDir) {
  return path.join(dataDir, '.starmap-destroyed');
}
export function isDestroyedGlobal(dataDir) {
  try { return fs.existsSync(markerPath(dataDir)); } catch { return false; }
}
export function markDestroyedGlobal(dataDir, info = {}) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(markerPath(dataDir), JSON.stringify({ at: Date.now(), ...info }), 'utf8');
  } catch { /* 写不进就只靠脑里的标记 */ }
}

/* ── 名额令牌：用"独占创建"保证跨进程最多 max 次 ──
 *
 * 文件锁在 Windows 上并发时可能降级成无锁写，实测 6 个进程能同时"抢到第 1 次"。
 * 这里换成 O_EXCL 创建令牌文件：同名文件第二次创建必然失败，天然互斥，不用锁。
 */
export function takeUseToken(dataDir, brainId, max = 3) {
  const dir = path.join(dataDir, 'starmap', 'uses');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* 已存在 */ }

  const usedCount = () => {
    try {
      return fs.readdirSync(dir).filter((f) => f.startsWith(encodeURIComponent(brainId) + '-') && f.endsWith('.token')).length;
    } catch { return 0; }
  };

  for (let n = 1; n <= max; n += 1) {
    const f = path.join(dir, `${encodeURIComponent(brainId)}-${n}.token`);
    try {
      const fd = fs.openSync(f, 'wx');
      fs.writeSync(fd, String(Date.now()));
      fs.closeSync(fd);
      return { granted: true, used: n, left: Math.max(0, max - n), destroyed: n >= max };
    } catch (e) {
      if (e?.code === 'EEXIST') continue;
      // 写不进就退回计数（至少不会崩）
      break;
    }
  }
  const used = usedCount();
  return { granted: false, used, left: Math.max(0, max - used), destroyed: used >= max };
}

export function peekUseTokens(dataDir, brainId, max = 3) {
  const dir = path.join(dataDir, 'starmap', 'uses');
  let used = 0;
  try {
    used = fs.readdirSync(dir).filter((f) => f.startsWith(encodeURIComponent(brainId) + '-') && f.endsWith('.token')).length;
  } catch { used = 0; }
  return { used, left: Math.max(0, max - used), destroyed: used >= max };
}

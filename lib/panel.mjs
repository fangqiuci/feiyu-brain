// 面板：一栏卡片（心情 / 旁白 / 性格 / 记忆 / 心里的事 / 接口）
//
// 两个地方用：
//   ① GET /          独立面板页
//   ② 星图彩蛋        和 3D 星图并排

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export const PANEL_CSS = `
:root{--bg:#030812;--card:rgba(18,37,55,.62);--line:rgba(140,190,230,.14);--txt:#dfeaf4;--dim:#7f9ab0;--acc:#8fe4ff}
.pnl{width:360px;flex:0 0 360px;height:100vh;overflow:auto;padding:26px 20px 22px;border-right:1px solid var(--line);background:linear-gradient(180deg,rgba(4,13,22,.94),rgba(5,18,29,.84));font:13px/1.65 -apple-system,"Microsoft YaHei",sans-serif;color:var(--txt);text-align:left;backdrop-filter:blur(18px);scrollbar-width:thin;scrollbar-color:#294257 transparent}
.pnl h1{font-size:20px;letter-spacing:.04em;font-weight:650;margin:0 0 3px;color:#f0f7ff}
.pnl h1::after{content:" ✦";color:var(--acc);font-size:12px;vertical-align:middle;opacity:.85}
.pnl .pid{color:var(--dim);font-size:10.5px;letter-spacing:.22em;text-transform:uppercase;margin:0 0 20px}
.pnl .card{position:relative;background:linear-gradient(145deg,rgba(18,37,55,.72),rgba(8,20,32,.58));border:1px solid var(--line);border-radius:14px;padding:13px 14px 12px;margin:0 0 10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.035),0 12px 30px rgba(0,0,0,.18)}
.pnl .card::before{content:"";position:absolute;left:14px;right:14px;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(143,228,255,.35),transparent);opacity:.55}
.pnl .card h2{font-size:10px;color:var(--dim);font-weight:600;letter-spacing:.18em;margin:0 0 8px;text-transform:uppercase}
.pnl .big{font-size:25px;letter-spacing:.02em;font-weight:650;color:#eaf8ff}
.pnl .row{display:flex;justify-content:space-between;gap:12px;font-size:12px;padding:4px 0;border-bottom:1px dashed rgba(255,255,255,.055);color:#b9cbd9}
.pnl .row:last-child{border:0}
.pnl .row b{color:#e7f2fb;font-weight:600;font-variant-numeric:tabular-nums}
.pnl .bar{height:3px;background:rgba(140,190,230,.12);border-radius:4px;overflow:hidden;margin:3px 0 9px}
.pnl .bar i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#5fc7ef,#9fdcff);box-shadow:0 0 12px rgba(143,228,255,.45)}
.pnl .muted{color:#6f879c;font-size:11.5px;line-height:1.7}
.pnl .nar{margin:0;color:#c8d9e6;font-size:12.5px;line-height:1.8}
.pnl .recent{margin:8px 0 0;padding-left:15px;color:#748ca1;font-size:11.5px}
.pnl .recent li{margin:4px 0}
.pnl code{font-size:10.5px;color:#9fdcff;background:rgba(143,228,255,.08);border:1px solid rgba(143,228,255,.12);border-radius:5px;padding:1px 5px}
`;

export function sidebarHtml(brain, id) {
  let b = null;
  try { b = brain.exportBrain(id); } catch { /* 没卡/坏档也给一扇空窗，不把面板打成 500 */ }
  const traits = Object.entries(b?.persona?.traits ?? {}).sort((x, y) => y[1] - x[1]).slice(0, 6);
  const nar = esc(b?.self?.narrativeText ?? b?.self?.narrative ?? '（还没写过自己）');
  const recent = (b?.memory?.episodes ?? []).slice(-4).reverse()
    .map((e) => esc(String(e?.what ?? e?.text ?? '').slice(0, 46))).filter(Boolean);
  const mood = esc(b?.affect?.mood ?? '—');
  const mem = b?.memory ?? {};
  const hints = Array.isArray(b?.meta?.traitHintsUnknown) ? b.meta.traitHintsUnknown.filter(Boolean) : [];
  const perf = b?.meta?.observePerf;
  const vaxes = b?.de?.axes ?? {};
  const vrows = ['诚信', '护短', '体面', '记恩', '克制', '底线'].filter((k) => typeof vaxes[k] === 'number');
  const fantasyActive = b?.fantasy?.active && !b.fantasy.active.settled ? b.fantasy.active : null;
  const lastImagine = Array.isArray(b?.memory?.imagination) ? (b.memory.imagination.slice(-1)[0]?.text ?? '') : '';
  const mind = [
    ...((mem.threads ?? []).filter((t) => !t.closed).slice(0, 3).map((t) => `惦记 ${esc(t.topic)}`)),
    ...((mem.wants ?? []).filter((w) => !w.approved).slice(0, 2).map((w) => `想要 ${esc(w.name)}`)),
    ...((mem.expectations ?? []).filter((e) => !e.fulfilled && !e.unmet).slice(0, 2).map((e) => `等着 ${esc(e.what)}`)),
  ];

  const card = (t, body) => `<div class="card"><h2>${t}</h2>${body}</div>`;
  const row = (k, v) => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
  const bar = (v) => `<div class="bar"><i style="width:${Math.round(Number(v) * 100)}%"></i></div>`;

  const traitHtml = traits.map(([k, v]) => row(esc(k), Number(v).toFixed(2)) + bar(v)).join('') || '<div class="muted">还没有性格</div>';
  const memHtml = [
    row('命题', (b?.persona?.units ?? []).length),
    row('经历', (mem.episodes ?? []).length),
    row('卡片', (mem.cards ?? []).length),
    row('人', Object.keys(mem.impressions ?? {}).length),
    row('observe P95', perf?.count ? `${Number(perf.p95Ms ?? 0)}ms / ${perf.count} 次` : '—'),
  ].join('');
  const narHtml = `<p class="nar">${nar}</p>` + (recent.length ? `<ul class="recent">${recent.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<div class="muted">还没聊过什么</div>');
  const mindHtml = mind.length ? mind.map((x) => `<div class="row"><span>${x}</span></div>`).join('') : '<div class="muted">心里空着</div>';
  const hintHtml = hints.length
    ? card('人设提示', `<div class="muted">⚠ 卡里这些手写特质认不出，已忽略：${esc(hints.slice(0, 8).join('、'))}</div>`)
    : '';
  const virtueHtml = vrows.length
    ? vrows.map((k) => row(esc(k), Number(vaxes[k]).toFixed(2))).join('')
    : '<div class="muted">还没有德行</div>';
  const fantasyHtml = fantasyActive
    ? `<div class="row"><span>挂着</span><b>${esc(fantasyActive.move)}</b></div>`
    : '<div class="muted">现在没有挂起的推演</div>';
  const imagineHtml = lastImagine
    ? `<p class="nar">${esc(String(lastImagine).slice(0, 80))}</p>`
    : '<div class="muted">最近没有走神</div>';

  let sm = { used: 0, left: 3, destroyed: false };
  try { sm = brain.starMapUse ? brain.starMapUse(id, { peek: true }) : sm; } catch { /* 忽略 */ }
  const smLine = sm.destroyed ? '已销毁' : '还剩 ' + sm.left + ' 次';

  return `<div class="pnl">
  <h1>${esc(b?.roleCard ?? '她')}</h1><div class="pid">${esc(id)}</div>
  ${card('心情', `<div class="big">${mood}</div>`)}
  ${card('旁白', narHtml)}
  ${card('性格', traitHtml)}
  ${hintHtml}
  ${card('德行', virtueHtml)}
  ${card('推演', fantasyHtml)}
  ${card('胡思乱想', imagineHtml)}
  ${card('记忆', memHtml)}
  ${card('心里的事', mindHtml)}
  ${card('星图道具', `<div class="muted">${smLine}（对她说「超级大肥鱼星图」解锁；打开星图才计次）</div>`)}
  ${card('接口', '<div class="muted" style="font-size:12px"><div>状态 <code>/status</code></div><div>唤醒 <code>POST /wake</code></div><div>心跳 <code>POST /pulse</code></div></div>')}
</div>`;
}

export function renderPanel(brain, id) {
  let b = null;
  try { b = brain.exportBrain(id); } catch { /* 空机器也要能看 */ }
  const name = esc(b?.roleCard ?? id);
  const essays = (b?.memory?.episodes ?? []).length;
  const people = Object.keys(b?.memory?.impressions ?? {}).length;
  const units = (b?.persona?.units ?? []).length;
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} · 面板</title>
<style>
html,body{margin:0;min-height:100%;background:#030812;color:#dfeaf4;font:14px/1.6 -apple-system,"Microsoft YaHei",sans-serif}
body{overflow:auto}
body::before{content:"";position:fixed;inset:0;z-index:-1;background:
  radial-gradient(ellipse 65% 55% at 70% 35%,rgba(30,96,136,.28),transparent 65%),
  radial-gradient(ellipse 40% 35% at 80% 70%,rgba(70,48,110,.16),transparent 70%),
  linear-gradient(160deg,#030812,#06121f 55%,#02060c)}
body::after{content:"";position:fixed;inset:0;z-index:20;pointer-events:none;opacity:.12;mix-blend-mode:soft-light;background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.04) 0 1px,transparent 1px 3px)}
${PANEL_CSS}
.shell{display:flex;min-height:100vh}
.room{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;position:relative;padding:40px;overflow:hidden}
.room::before{content:"";position:absolute;width:min(62vw,720px);height:min(62vw,720px);border-radius:50%;border:1px solid rgba(143,228,255,.09);box-shadow:0 0 90px rgba(30,120,160,.12) inset;animation:breathe 7s ease-in-out infinite}
.room::after{content:"";position:absolute;width:min(42vw,480px);height:min(42vw,480px);border-radius:50%;border:1px dashed rgba(143,228,255,.12);animation:spin 40s linear infinite}
.core{position:relative;z-index:2;text-align:center;max-width:520px}
.orb{width:96px;height:96px;margin:0 auto 24px;border-radius:50%;border:1px solid rgba(143,228,255,.45);display:grid;place-items:center;color:#bff4ff;font-size:30px;background:radial-gradient(circle at 35% 30%,rgba(143,228,255,.25),rgba(8,30,46,.5) 60%);box-shadow:0 0 50px rgba(143,228,255,.18),inset 0 0 35px rgba(143,228,255,.08);cursor:pointer;transition:transform .25s ease}
.orb:hover{transform:scale(1.04)}
.core h2{font-size:clamp(26px,3.4vw,42px);font-weight:600;letter-spacing:.06em;margin:0;color:#f1fcff;text-shadow:0 0 40px rgba(143,228,255,.2)}
.core .sub{color:#7f9ab0;font-size:11px;letter-spacing:.28em;text-transform:uppercase;margin:9px 0 26px}
.core p{color:#9fb7c8;font-size:13px;line-height:2;margin:0 auto 24px;max-width:420px}
.stats{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
.stat{min-width:78px;padding:9px 13px;border:1px solid rgba(140,190,230,.14);border-radius:10px;background:rgba(8,22,34,.5);backdrop-filter:blur(8px)}
.stat b{display:block;color:#eaf8ff;font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
.stat span{font-size:9.5px;color:#6f8ba0;letter-spacing:.12em}
.hint{margin-top:30px;padding:12px 16px;border:1px solid rgba(255,158,196,.16);border-radius:999px;background:rgba(28,14,28,.35);color:#d7b7c9;font-size:11px;letter-spacing:.08em;display:inline-block;backdrop-filter:blur(8px)}
.hint b{color:#ffd6e6;font-weight:500}
.toast{position:fixed;left:50%;bottom:34px;transform:translate(-50%,14px);opacity:0;pointer-events:none;padding:9px 16px;border:1px solid rgba(143,228,255,.25);border-radius:999px;background:rgba(5,18,30,.75);color:#ccefff;font-size:11px;letter-spacing:.1em;transition:all .35s ease;z-index:9;backdrop-filter:blur(10px)}
.toast.on{opacity:1;transform:translate(-50%,0)}
@keyframes breathe{0%,100%{transform:scale(.96);opacity:.7}50%{transform:scale(1.04);opacity:1}}
@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:900px){.shell{display:block}.pnl{width:100%;height:auto;border-right:0;border-bottom:1px solid var(--line)}.room{min-height:70vh;padding:28px 18px}.room::before{width:80vw;height:80vw}.room::after{display:none}}
@media(max-width:480px){.pnl{padding:18px 14px}.room{min-height:62vh;padding:22px 12px}.core h1{font-size:26px}.core p{font-size:12px;line-height:1.8}.stat{min-width:calc(50% - 6px)}pre,code{max-width:100%;overflow-wrap:anywhere}}
@media(prefers-reduced-motion:reduce){.room::before,.room::after{animation:none}}
</style>
<body>
<div class="shell">
  ${sidebarHtml(brain, id)}
  <main class="room">
    <div class="core">
      <div class="orb" id="orb">✦</div>
      <h2>${name}</h2>
      <div class="sub">A Window Into Her</div>
      <p>她的大脑在跑。这里不是控制台，只是给人看的一扇窗。</p>
      <div class="stats">
        <div class="stat"><b>${essays}</b><span>经历</span></div>
        <div class="stat"><b>${people}</b><span>人</span></div>
        <div class="stat"><b>${units}</b><span>命题</span></div>
        <div class="stat"><b>${esc(b?.affect?.mood ?? '—')}</b><span>心情</span></div>
      </div>
      <div class="hint">对她说 <b>「超级大肥鱼星图」</b>，也许会有不一样的东西。</div>
    </div>
  </main>
</div>
<div class="toast" id="toast">她轻轻动了一下。</div>
<script>
var orb=document.getElementById('orb'),toast=document.getElementById('toast'),n=0,t=0;
orb.addEventListener('click',function(){
  n+=1;clearTimeout(t);t=setTimeout(function(){n=0},1200);
  if(n>=3){n=0;toast.classList.add('on');setTimeout(function(){toast.classList.remove('on')},2200)}
  else orb.style.transform='scale(1.06)';
  setTimeout(function(){orb.style.transform=''},180);
});
</script>
</body></html>`;
}

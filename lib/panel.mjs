// 面板片段：一栏卡片（心情 / 旁白 / 性格 / 记忆 / 心里的事 / 接口）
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
:root{--bg:#080c13;--card:#111826;--line:#1e2a3d;--txt:#dfe6f0;--dim:#8fa3b8;--acc:#7cc7ff}
.pnl{width:340px;flex:0 0 340px;border-right:1px solid var(--line);padding:20px 18px;overflow:auto;background:rgba(8,12,19,.92);font:14px/1.6 -apple-system,"Microsoft YaHei",sans-serif;color:var(--txt);text-align:left}
.pnl h1{font-size:17px;margin:0 0 2px;font-weight:600}
.pnl .pid{color:var(--dim);font-size:12px;margin-bottom:16px}
.pnl .card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:10px}
.pnl .card h2{font-size:12px;color:var(--dim);font-weight:500;margin:0 0 8px;letter-spacing:.4px}
.pnl .big{font-size:22px;font-weight:600}
.pnl .row{display:flex;justify-content:space-between;font-size:13px;padding:3px 0;border-bottom:1px dashed rgba(255,255,255,.05)}
.pnl .row:last-child{border:0}
.pnl .bar{height:4px;background:#1b2434;border-radius:3px;overflow:hidden;margin:4px 0 8px}
.pnl .bar i{display:block;height:100%;background:var(--acc)}
.pnl .muted{color:var(--dim);font-size:12.5px}
.pnl .nar{margin:0;color:#cfd9e6;font-size:13px;line-height:1.75}
.pnl .recent{margin:8px 0 0;padding-left:16px;color:var(--dim);font-size:12px}
.pnl .recent li{margin:3px 0}
`;

export function sidebarHtml(brain, id) {
  const b = brain.exportBrain(id);
  const traits = Object.entries(b?.persona?.traits ?? {}).sort((x, y) => y[1] - x[1]).slice(0, 8);
  const nar = esc(b?.self?.narrativeText ?? b?.self?.narrative ?? '（还没写过自己）');
  const recent = (b?.memory?.episodes ?? []).slice(-4).reverse()
    .map((e) => esc(String(e?.what ?? e?.text ?? '').slice(0, 46))).filter(Boolean);
  const mood = esc(b?.affect?.mood ?? '—');
  const mem = b?.memory ?? {};
  const mind = [
    ...((mem.threads ?? []).filter((t) => !t.closed).slice(0, 3).map((t) => `惦记 ${esc(t.topic)}`)),
    ...((mem.wants ?? []).filter((w) => !w.approved).slice(0, 2).map((w) => `想要 ${esc(w.name)}`)),
    ...((mem.expectations ?? []).filter((e) => !e.fulfilled && !e.unmet).slice(0, 2).map((e) => `等着 ${esc(e.what)}`)),
  ];

  const card = (t, body) => `<div class="card"><h2>${t}</h2>${body}</div>`;
  const row = (k, v) => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
  const bar = (v) => `<div class="bar"><i style="width:${Math.round(Number(v) * 100)}%"></i></div>`;

  const traitHtml = traits.map(([k, v]) => row(esc(k), Number(v).toFixed(2)) + bar(v)).join('') || '<div class="muted">还没有性格</div>';
  const memHtml = [row('命题', (b?.persona?.units ?? []).length), row('经历', (mem.episodes ?? []).length), row('卡片', (mem.cards ?? []).length), row('人', Object.keys(mem.impressions ?? {}).length)].join('');
  const narHtml = `<p class="nar">${nar}</p>` + (recent.length ? `<ul class="recent">${recent.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<div class="muted">还没聊过什么</div>');
  const mindHtml = mind.length ? mind.map((x) => `<div class="row"><span>${x}</span></div>`).join('') : '<div class="muted">心里空着</div>';

  let sm = { used: 0, left: 3, destroyed: false };
  try { sm = brain.starMapUse ? brain.starMapUse(id, { peek: true }) : sm; } catch { /* 忽略 */ }
  const smLine = sm.destroyed ? '已销毁' : '还剩 ' + sm.left + ' 次';

  return `<div class="pnl">
  <h1>她</h1><div class="pid">${esc(id)}</div>
  ${card('心情', `<div class="big">${mood}</div>`)}
  ${card('旁白', narHtml)}
  ${card('性格', traitHtml)}
  ${card('记忆', memHtml)}
  ${card('心里的事', mindHtml)}
  ${card('星图道具', `<div class="muted">${smLine}（对她说「超级大肥鱼星图」解锁；打开星图才计次）</div>`)}
  ${card('接口', '<div class="muted" style="font-size:12px"><div>状态 <code>/status</code></div><div>唤醒 <code>POST /wake</code></div><div>心跳 <code>POST /pulse</code></div></div>')}
</div>`;
}

export function renderPanel(brain, id) {
  return `<!doctype html><meta charset="utf-8"><title>${esc(id)} · 面板</title>
<style>html,body{margin:0;background:#080c13;color:#dfe6f0;font:14px/1.6 -apple-system,"Microsoft YaHei",sans-serif}body{display:flex;min-height:100vh}${PANEL_CSS}
#main{flex:1;display:flex;align-items:center;justify-content:center;color:#2b3a4d;font-size:13px}</style>
${sidebarHtml(brain, id)}
<div id="main">她的大脑在跑，这里只是给人看的一扇窗</div>`;
}

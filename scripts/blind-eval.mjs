// 100 轮盲测工具：把同一句用户话的两版回复随机成 A/B，
// 人工只判断“更像她 / 记得住 / 不像客服”，不告诉评估者哪版带脑子。
//
//   node scripts/blind-eval.mjs transcripts.jsonl dist/blind-eval.html
//
// 输入每行：
//   {"id":"t1","user":"用户原话","a":"只有人设卡的回复","b":"带记忆/情绪/思维的回复","context":"可选"}
//
// 输出：可直接双击打开的 HTML；评分存在浏览器 localStorage，可导出 JSON/CSV。
import fs from 'node:fs';
import path from 'node:path';

const input = process.argv[2] || 'scripts/eval-sample.jsonl';
const output = process.argv[3] || 'dist/blind-eval.html';
const rows = fs.readFileSync(input, 'utf8').split(/\r?\n/).filter(Boolean).map((line, i) => {
  try { return JSON.parse(line); } catch { throw new Error(`第 ${i + 1} 行不是 JSON`); }
});
if (!rows.length) throw new Error('没有样本');

// 固定种子洗牌：同一批样本每次生成顺序一致，便于复测
let seed = 20261205;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const items = rows.map((r, i) => {
  const flip = rnd() > 0.5;
  return {
    id: String(r.id ?? i + 1),
    user: String(r.user ?? ''),
    context: String(r.context ?? ''),
    A: String(flip ? r.b : r.a ?? ''),
    B: String(flip ? r.a : r.b ?? ''),
    map: flip ? 'ba' : 'ab',
  };
});

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>feiyu-brain 盲测 · ${items.length} 轮</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f7fb;color:#17202a;font:15px/1.65 system-ui,"Microsoft YaHei",sans-serif}
header{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #dde5ef;padding:14px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
h1{font-size:17px;margin:0} .muted{color:#68788b}.grow{flex:1}
main{max-width:980px;margin:0 auto;padding:20px}
.card{background:#fff;border:1px solid #dde5ef;border-radius:12px;padding:18px;margin:0 0 16px}
.user{background:#eef4fb;border-radius:8px;padding:10px 12px;margin:10px 0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:760px){.pair{grid-template-columns:1fr}}
.reply{border:1px solid #dde5ef;border-radius:8px;padding:12px;white-space:pre-wrap}
.reply b{display:block;color:#68788b;font-size:12px;margin-bottom:6px}
.q{margin:12px 0 0}.q span{display:inline-block;margin-right:10px}
button{border:1px solid #c9d6e5;background:#fff;border-radius:7px;padding:8px 12px;cursor:pointer;font:inherit}
button.on{background:#145da0;color:#fff;border-color:#145da0}
textarea{width:100%;min-height:44px;margin-top:8px;border:1px solid #dde5ef;border-radius:7px;padding:8px}
footer{max-width:980px;margin:0 auto 40px;padding:0 20px;display:flex;gap:10px;flex-wrap:wrap}
code{background:#eef4fb;padding:1px 5px;border-radius:4px}
</style></head><body>
<header><h1>feiyu-brain 盲测</h1><span class="muted" id="progress"></span><span class="grow"></span><button onclick="exportJSON()">导出 JSON</button><button onclick="exportCSV()">导出 CSV</button></header>
<main id="main"></main><footer><button onclick="exportJSON()">导出 JSON</button><button onclick="exportCSV()">导出 CSV</button></footer>
<script>
const ITEMS=${JSON.stringify(items)};
const KEY='feiyu-blind-v1';
const saved=JSON.parse(localStorage.getItem(KEY)||'{}');
const $=(s)=>document.querySelector(s);
function render(){
  const main=$('#main');main.innerHTML='';
  ITEMS.forEach((it,idx)=>{
    const r=saved[it.id]||{};
    const card=document.createElement('section');card.className='card';
    card.innerHTML='<div class="muted">#'+(idx+1)+' · '+esc(it.id)+'</div>'
      +(it.context?'<div class="muted">语境：'+esc(it.context)+'</div>':'')
      +'<div class="user"><b>用户：</b>'+esc(it.user)+'</div>'
      +'<div class="pair"><div class="reply"><b>A</b>'+esc(it.A)+'</div><div class="reply"><b>B</b>'+esc(it.B)+'</div></div>'
+''; 
    const qs=[['like','更像她'],['memory','记得住'],['notService','不像客服']];
    qs.forEach(([k,label])=>{
      const q=document.createElement('div');q.className='q';q.innerHTML='<span>'+label+'</span>';
      ['A','B','='].forEach(v=>{
        const b=document.createElement('button');b.textContent=v;b.className=(r[k]===v?'on':'');
        b.onclick=()=>{r[k]=v;saved[it.id]=r;localStorage.setItem(KEY,JSON.stringify(saved));render();};
        q.appendChild(b);
      });card.appendChild(q);
    });
    const ta=document.createElement('textarea');ta.placeholder='备注（可选）';ta.value=r.note||'';
    ta.oninput=()=>{r.note=ta.value;saved[it.id]=r;localStorage.setItem(KEY,JSON.stringify(saved));};
    card.appendChild(ta);main.appendChild(card);
  });
  const done=ITEMS.filter(x=>saved[x.id]&&saved[x.id].like&&saved[x.id].memory&&saved[x.id].notService).length;
  $('#progress').textContent='完成 '+done+' / '+ITEMS.length;
}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
function exportJSON(){
  const out=ITEMS.map(it=>({id:it.id,user:it.user,A:it.A,B:it.B,map:it.map,...(saved[it.id]||{})}));
  download('feiyu-blind-'+Date.now()+'.json',JSON.stringify(out,null,2),'application/json');
}
function exportCSV(){
  const head=['id','like','memory','notService','note','map'];
  const lines=[head.join(',')].concat(ITEMS.map(it=>{const r=saved[it.id]||{};return head.map(k=>JSON.stringify(r[k]??'')).join(',');}));
  download('feiyu-blind-'+Date.now()+'.csv',lines.join('\\n'),'text/csv');
}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();}
render();
</script></body></html>`;

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, html);
console.log(`✔ ${items.length} 轮盲测 → ${output}`);
console.log('  每轮只判断：更像她 / 记得住 / 不像客服；评分在浏览器本地，可导出 JSON/CSV。');

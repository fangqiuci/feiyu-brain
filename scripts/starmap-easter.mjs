// 超级大肥鱼星图 · 命令行入口（彩蛋本体在 lib/starmap.mjs，插件里还有 feiyu_starmap 工具）
//
//   npm run map -- 超级大肥鱼星图
//   npm run map -- 超级大肥鱼星图 cici
//
// 三次用完就真的用完：只写软标记（脑里 + 数据目录根部），不改这个文件。

import fs from 'node:fs';
import { spawn } from 'node:child_process';
import * as brain from '../index.js';

const args = process.argv.slice(2);
const phrase = args.find((x) => !/^[a-zA-Z0-9_-]+$/.test(x)) ?? '';
const id = args.find((x) => /^[a-zA-Z0-9_-]+$/.test(x)) ?? 'default';
const preview = process.env.FEIYU_MAP_PREVIEW === '1' || args.includes('--preview');

const heard = (() => {
  try { return brain.exportBrain(id)?.meta?.starMap?.unlocked === true; } catch { return false; }
})();

if (!heard && !brain.starmapHeard(phrase)) {
  console.log('（没反应）她没听懂。暗号是「超级大肥鱼星图」—— 先对她说一遍，或者命令行带上它。');
  console.log('用法：npm run map -- 超级大肥鱼星图');
  process.exit(0);
}

const r = brain.starmapOpen(id, { preview });
if (!r.ok) {
  console.log(r.text);
  process.exit(0);
}

console.log(r.text);
if (!preview) {
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', r.path], { detached: true, stdio: 'ignore' }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [r.path], { detached: true }).unref();
    console.log('已在浏览器打开。');
  } catch { console.log('双击打开：' + r.path); }
}

// 留一个只读的"已销毁"提示文件，方便人看（不参与逻辑）
if (r.destroyed) {
  try {
    fs.writeFileSync(new URL('./STARMAP-DESTROYED.txt', import.meta.url), '星图三次用完了。这是彩蛋的结局，不是 bug。\n', 'utf8');
  } catch { /* 忽略 */ }
}

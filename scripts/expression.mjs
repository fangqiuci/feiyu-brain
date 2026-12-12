// 看一眼"她现在这张脸、这把声音怎么摆"。
//
//   node scripts/expression.mjs
//   node scripts/expression.mjs --provider live2d
//   node scripts/expression.mjs --all
//   node scripts/expression.mjs --map my-map.json --provider vrm
//
// 只读：不训练、不写入、不改情绪。接前端时先跑这个对映射。

import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const has = (name) => args.includes('--' + name);

const dataDir = flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state'));
const id = flag('id', 'default');
const provider = flag('provider', 'generic');
const mapFile = flag('map', '');
const asJson = has('json');

let map = null;
if (mapFile) {
  try {
    map = JSON.parse(fs.readFileSync(path.resolve(mapFile), 'utf8'));
  } catch (e) {
    console.error(`读不了 map：${mapFile}（${e.message}）`);
    process.exit(2);
  }
}

const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir });
if (!B.hasBrain(id)) {
  console.error(`没有脑：${id}（${dataDir}）。先 feiyu_init，别让脚本替她出生。`);
  process.exit(1);
}

if (has('all')) {
  const out = {};
  for (const p of B.EXPRESSION_PROVIDERS) out[p] = B.expressionOf(id, { provider: p, map });
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

const out = B.expressionOf(id, { provider, map });
if (asJson) {
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

const b = B.ensureBrain(id);
console.log(`${b.roleCard ?? id} · ${out.mood}${out.moodKnown ? '' : '（这个词她还不会）'} · ${out.source}`);
console.log(`PAD   ${out.pad.join(' / ')}   强度 ${out.intensity}`);
console.log(`脸    ${out.hint.face} / ${out.hint.nuance}   动作 ${out.hint.gesture}`);
console.log(`声音  ${out.voice.style}  rate ${out.voice.rate}  pitch ${out.voice.pitch}  energy ${out.voice.energy}`);
console.log(`输出  ${JSON.stringify(out.output)}`);

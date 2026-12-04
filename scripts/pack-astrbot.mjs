// 打 AstrBot 插件包：astrbot_plugin_feiyu_brain.zip
//   node scripts/pack-astrbot.mjs
//
// AstrBot 只认 metadata.yaml + main.py，不认 Node 包。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HERE = path.resolve('.');
const SRC = path.join(HERE, 'integrations', 'astrbot');
const DIST = path.join(HERE, 'dist');
const STAGE = path.join(DIST, 'astrbot_plugin_feiyu_brain');
const OUT = path.join(DIST, 'astrbot_plugin_feiyu_brain.zip');

const must = ['metadata.yaml', 'main.py', '_conf_schema.json', 'README.md'];
for (const f of must) {
  if (!fs.existsSync(path.join(SRC, f))) {
    console.error('缺少 ' + f);
    process.exit(1);
  }
}

fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });
for (const f of must) fs.copyFileSync(path.join(SRC, f), path.join(STAGE, f));

fs.rmSync(OUT, { force: true });
// Windows 自带 bsdtar：-a 按扩展名选 zip
execFileSync('tar', ['-a', '-c', '-f', OUT, '-C', STAGE, ...must], { stdio: 'inherit' });
const size = fs.statSync(OUT).size;
console.log(`✔ ${path.relative(HERE, OUT)} · ${(size / 1024).toFixed(1)} KB · 4 个文件`);

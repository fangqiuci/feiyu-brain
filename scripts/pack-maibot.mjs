// 打 MaiBot 插件包：maibot_plugin_feiyu_brain.zip
//   node scripts/pack-maibot.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HERE = path.resolve('.');
const SRC = path.join(HERE, 'integrations', 'maibot');
const DIST = path.join(HERE, 'dist');
const STAGE = path.join(DIST, 'maibot_plugin_feiyu_brain');
const OUT = path.join(DIST, 'maibot_plugin_feiyu_brain.zip');
const must = ['_manifest.json', 'plugin.py', 'README.md'];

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
execFileSync('tar', ['-a', '-c', '-f', OUT, '-C', STAGE, ...must], { stdio: 'inherit' });
const size = fs.statSync(OUT).size;
console.log(`✔ ${path.relative(HERE, OUT)} · ${(size / 1024).toFixed(1)} KB · ${must.length} 个文件`);

// 打「大肥鱼旁挂」安装包：dist/dafeiyu-feiyu-brain-A.zip
//   node scripts/pack-dafeiyu.mjs
//
// 包里：install.mjs / install.ps1 / README.md / feiyu-brain-<版本>.tgz
// 用法：解压到大肥鱼根目录 → powershell -ExecutionPolicy Bypass -File install.ps1
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HERE = path.resolve('.');
const DIST = path.join(HERE, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'));
const TGZ = path.join(DIST, `feiyu-brain-${pkg.version}.tgz`);
if (!fs.existsSync(TGZ)) {
  console.error('先跑 npm run release（没有 ' + path.relative(HERE, TGZ) + '）');
  process.exit(1);
}

const STAGE = path.join(DIST, `dafeiyu-feiyu-brain-A`);
const OUT = path.join(DIST, `dafeiyu-feiyu-brain-A.zip`);
const SRC = path.join(HERE, 'integrations', 'dafeiyu');

fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });
for (const f of ['install.mjs', 'install.ps1', 'README.md']) {
  fs.copyFileSync(path.join(SRC, f), path.join(STAGE, f));
}
fs.copyFileSync(TGZ, path.join(STAGE, path.basename(TGZ)));

fs.rmSync(OUT, { force: true });
execFileSync('tar', ['-a', '-c', '-f', OUT, '-C', STAGE, ...fs.readdirSync(STAGE)], { stdio: 'inherit' });
console.log(`✔ ${path.relative(HERE, OUT)} · ${(fs.statSync(OUT).size / 1024).toFixed(1)} KB · ${fs.readdirSync(STAGE).length} 个文件`);

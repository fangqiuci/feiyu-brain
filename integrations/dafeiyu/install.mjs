// 大肥鱼（安顺桌面版）· feiyu-brain 旁挂安装器
//
//   node install.mjs                 # 自动找 ./data/profiles/work
//   node install.mjs --profile "D:/dafeiyu/data/profiles/work"
//   node install.mjs --remove        # 卸载（保留 ~/.feiyu-brain 数据）
//
// 做的事：
//   1. 备份 package.json
//   2. dependencies 加 feiyu-brain（file:./tgz）
//   3. dsh.profile.bundles 加 feiyu-brain
//   4. 把 tgz 解压成 profile/node_modules/feiyu-brain
//   5. 校验版本，打印下一步

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const REMOVE = args.includes('--remove');

// 安装器所在目录 = 解压出来的目录（通常是大肥鱼根目录）
const APP_ROOT = path.resolve(flag('app', HERE));
const DEFAULT_PROFILE = path.join(APP_ROOT, 'data', 'profiles', 'work');
const PROFILE = path.resolve(flag('profile', DEFAULT_PROFILE));
// 不写死 3.0.0：安装器所在目录里有哪个版本的 tgz 就用哪个；没有就明确报错。
const localTgz = fs.readdirSync(HERE)
  .filter((f) => /^feiyu-brain-.*\.tgz$/i.test(f))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
const TGZ = path.resolve(flag('tgz', path.join(HERE, localTgz.at(-1) ?? 'feiyu-brain.tgz')));

const log = (s = '') => console.log(s);
const die = (s) => { console.error('✘ ' + s); process.exit(1); };

if (!fs.existsSync(TGZ)) {
  die('没找到 feiyu-brain tgz：' + TGZ
    + '\n  把 feiyu-brain-<版本>.tgz 放到安装器同目录，或用 --tgz 指定完整路径。');
}
if (!fs.existsSync(path.join(PROFILE, 'package.json'))) {
  die('没找到 profile：' + PROFILE + '\n  用 --profile 指定，例如：--profile "D:/dafeiyu/data/profiles/work"');
}

const pkgFile = path.join(PROFILE, 'package.json');
const raw = fs.readFileSync(pkgFile, 'utf8');
const pkg = JSON.parse(raw);
pkg.dependencies = pkg.dependencies ?? {};
pkg.dsh = pkg.dsh ?? {};
pkg.dsh.profile = pkg.dsh.profile ?? {};
pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : [];

const target = path.join(PROFILE, 'node_modules', 'feiyu-brain');

if (REMOVE) {
  delete pkg.dependencies['feiyu-brain'];
  pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((x) => x !== 'feiyu-brain');
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  fs.rmSync(target, { recursive: true, force: true });
  log('✔ 已卸载 feiyu-brain（数据仍在 ~/.feiyu-brain，没删）');
  log('  重启大肥鱼生效。');
  process.exit(0);
}

if (!fs.existsSync(TGZ)) die('没找到 tgz：' + TGZ);

/* 1. 备份 */
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
fs.copyFileSync(pkgFile, pkgFile + '.bak-feiyu-' + stamp);
log('✔ 已备份 profile/package.json');

/* 2. 依赖 + bundles */
const tgzName = path.basename(TGZ);
pkg.dependencies['feiyu-brain'] = 'file:./' + tgzName;
if (!pkg.dsh.profile.bundles.includes('feiyu-brain')) pkg.dsh.profile.bundles.push('feiyu-brain');
fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
log('✔ dependencies + bundles 已更新');

/* 3. 把 tgz 拷进 profile 并解压 */
const localTgz = path.join(PROFILE, tgzName);
if (path.resolve(localTgz) !== path.resolve(TGZ)) fs.copyFileSync(TGZ, localTgz);

const tmp = path.join(PROFILE, '.feiyu-unpack-' + stamp);
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });
try {
  execFileSync('tar', ['-xzf', localTgz, '-C', tmp], { stdio: 'pipe' });
} catch (e) {
  die('解压失败（需要系统 tar）：' + String(e.message).slice(0, 120));
}
const unpacked = path.join(tmp, 'package');
if (!fs.existsSync(path.join(unpacked, 'package.json'))) die('tgz 结构不对：没有 package/package.json');

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.renameSync(unpacked, target);
fs.rmSync(tmp, { recursive: true, force: true });

/* 4. 校验 */
const installed = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'));
log('✔ 已安装 ' + installed.name + '@' + installed.version + ' → ' + path.relative(PROFILE, target));

log('');
log('下一步：');
log('  1. 重启大肥鱼');
log('  2. 她的模型会多出 20 个 feiyu_* 工具');
log('  3. 数据默认在 ~/.feiyu-brain/state（想改就设环境变量 FEIYU_DATA_DIR）');
log('');
log('确认装上了：');
log('  node -e "console.log(require(\'' + target.replace(/\\/g, '/') + '/package.json\').version)"');

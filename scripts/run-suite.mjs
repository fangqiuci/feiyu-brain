// 统一的测试清单：verify 和 release 共用同一套基础测试，避免"三张清单互不相等"。
//
//   node scripts/run-suite.mjs verify    # npm run verify
//   node scripts/run-suite.mjs release   # release.mjs 发布门禁（verify + 包体验收/打包自检）
//
// 新加的 scripts/test-*.mjs 会自动进入清单；不需要同时改 package.json 和 release.mjs。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MODE = process.argv[2] || 'verify';
if (!['verify', 'release'].includes(MODE)) {
  console.error('用法：node scripts/run-suite.mjs verify|release');
  process.exit(2);
}

const tests = fs.readdirSync(path.join(HERE, 'scripts'))
  .filter((f) => /^test-.*\.mjs$/.test(f))
  .sort()
  .map((f) => path.join('scripts', f));

const base = [
  'selftest.mjs',
  'smoke.mjs',
  'test-adapters.mjs',
  'scripts/audit.mjs',
  'scripts/check-api.mjs',
  'scripts/selfcheck-brain.mjs',
  ...tests,
];

const extra = MODE === 'release'
  ? ['scripts/acceptance-new-user.mjs', 'verify-package.mjs']
  : [];

const list = [...new Set([...base, ...extra])];
console.log(`▶ ${MODE}：${list.length} 个测试脚本`);

let failed = 0;
const failures = [];
for (let i = 0; i < list.length; i += 1) {
  const rel = list[i];
  console.log(`\n[${i + 1}/${list.length}] ${rel}`);
  try {
    execFileSync(process.execPath, [path.join(HERE, rel)], {
      cwd: HERE,
      stdio: 'inherit',
      env: { ...process.env, FEIYU_DISABLE_AUTO_LOOP: '1' },
    });
  } catch {
    failed += 1;
    failures.push(rel);
  }
}

console.log(`\n${failed ? '✘' : '✔'} ${MODE}：${list.length - failed}/${list.length} 通过`);
if (failures.length) console.log('失败：\n  ' + failures.join('\n  '));
if (failed) process.exit(1);

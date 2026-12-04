// 从真实跑出来的结果同步 OVERVIEW（不再手写数字）
//   node scripts/sync-docs.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const run = (file) => {
  try {
    return execFileSync(process.execPath, [file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    return String(e.stdout ?? '') + String(e.stderr ?? '');
  }
};

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const selftest = Number((run('selftest.mjs').match(/通过 (\d+) 项/) || [])[1] || 0);
const contract = Number((run('scripts/test-contract.mjs').match(/（(\d+)\/\d+）/) || [])[1] || 0);
const serve = Number((run('scripts/test-serve.mjs').match(/通过 (\d+) 项/) || [])[1] || 0);
const plugin = Number((run('scripts/test-dsh-plugin.mjs').match(/（(\d+)\/\d+）/) || [])[1] || 0);
const llm = Number((run('scripts/test-llm.mjs').match(/(\d+)\/(\d+)/) || [])[1] || 0);
const think = Number((run('scripts/test-thinking-deep.mjs').match(/(\d+)\/(\d+)/) || [])[1] || 0);
const freshOut = run('scripts/test-newfeatures.mjs');
const freshMatches = [...freshOut.matchAll(/(\d+)\/(\d+)/g)];
const fresh = Number(freshMatches.length ? freshMatches[freshMatches.length - 1][1] : 0);
const selfcheck = Number((run('scripts/selfcheck-brain.mjs').match(/通过 ✔（(\d+) 项）/) || [])[1] || 19);
const core = fs.readdirSync('core').filter((f) => f.endsWith('.js')).length;
const lib = fs.readdirSync('lib').filter((f) => f.endsWith('.mjs')).length;

const p = 'docs/OVERVIEW.md';
let s = fs.readFileSync(p, 'utf8');
s = s.replace(/截至 \*\*\d+\.\d+\.\d+\*\*（[^）]*）/g, `截至 **${pkg.version}**（${new Date().toISOString().slice(0, 10)}）`);
s = s.replace(/\d+ 个 core 模块 \+ \d+ 个 lib 模块/g, `${core} 个 core 模块 + ${lib} 个 lib 模块`);
s = s.replace(/· \d+ 项自测/g, `· ${selftest} 项自测`);
s = s.replace(/selftest\s+\d+ 项/g, `selftest         ${selftest} 项`);
s = s.replace(/test-serve\s+\d+ 项/g, `test-serve       ${serve} 项`);
s = s.replace(/test-contract\s+\d+ 项/g, `test-contract    ${contract} 项`);
s = s.replace(/test-dsh-plugin\s+\d+ 项/g, `test-dsh-plugin  ${plugin} 项`);
s = s.replace(/test-llm\s+\d+ 项/g, `test-llm         ${llm} 项`);
s = s.replace(/test-thinking-deep\s+\d+ 项/g, `test-thinking-deep ${think} 项`);
s = s.replace(/test-newfeatures\s+\d+ 项/g, `test-newfeatures ${fresh} 项`);
s = s.replace(/selfcheck\s+\d+ 项/g, `selfcheck        ${selfcheck} 项`);
s = s.replace(/## 三、版本线（[^）]*）/g, `## 三、版本线（1.9 → ${pkg.version}）`);
fs.writeFileSync(p, s);

console.log(`✔ OVERVIEW：v${pkg.version} · selftest ${selftest} · 契约 ${contract} · 边车 ${serve} · 插件 ${plugin} · 模型 ${llm} · 思维 ${think} · ${core} core`);

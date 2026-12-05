// 校验 MaiBot 插件：Python 语法 + 假宿主 Hook + 包结构
//   node scripts/check-maibot.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HERE = path.resolve('.');
const SRC = path.join(HERE, 'integrations', 'maibot');
const PY = process.env.FEIYU_PYTHON || 'python';
const problems = [];
const ok = [];

for (const f of ['_manifest.json', 'plugin.py', 'README.md']) {
  if (!fs.existsSync(path.join(SRC, f))) problems.push('缺少 ' + f);
}
if (fs.existsSync(path.join(SRC, '_manifest.json'))) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(SRC, '_manifest.json'), 'utf8'));
    if (m.manifest_version !== 2) problems.push('manifest_version 不是 2');
    if (!m.id || !m.version) problems.push('manifest 缺 id/version');
    ok.push('manifest 字段齐');
  } catch (e) { problems.push('manifest JSON: ' + e.message); }
}

try {
  execFileSync(PY, ['-m', 'py_compile', path.join(SRC, 'plugin.py')], { stdio: 'pipe' });
  fs.rmSync(path.join(SRC, '__pycache__'), { recursive: true, force: true });
  ok.push('plugin.py 语法通过');
  try {
    execFileSync(PY, [path.join(HERE, 'scripts', 'test-maibot-hooks.py')], {
      stdio: 'pipe',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    ok.push('observe/wake Hook 模拟通过');
  } catch (e) {
    problems.push('MaiBot Hook 模拟失败：' + String(e.stderr ?? e.message).slice(0, 180));
  }
  fs.rmSync(path.join(SRC, '__pycache__'), { recursive: true, force: true });
} catch (e) {
  problems.push('py_compile 失败：' + String(e.stderr ?? e.message).slice(0, 180));
}

console.log('MaiBot 包检查：');
for (const x of ok) console.log('  ✔ ' + x);
for (const x of problems) console.log('  ✘ ' + x);
if (problems.length) {
  console.log('\nMaiBot 包检查失败');
  process.exit(1);
}
console.log('\nMaiBot 包检查通过 ✔');

// 校验 AstrBot 插件包：Python 语法 + metadata 字段 + zip 根目录结构
//   node scripts/check-astrbot.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HERE = path.resolve('.');
const SRC = path.join(HERE, 'integrations', 'astrbot');
const ZIP = path.join(HERE, 'dist', 'astrbot_plugin_feiyu_brain.zip');
const PY = process.env.FEIYU_PYTHON || 'python';
const problems = [];
const ok = [];

/* ① metadata */
const meta = fs.readFileSync(path.join(SRC, 'metadata.yaml'), 'utf8');
for (const k of ['name', 'author', 'desc', 'version', 'repo']) {
  if (!new RegExp('^' + k + ':', 'm').test(meta)) problems.push('metadata 缺 ' + k);
}
if (!/^name:\s*astrbot_plugin_feiyu_brain$/m.test(meta)) problems.push('name 必须是 astrbot_plugin_feiyu_brain');
if (!problems.length) ok.push('metadata 字段齐');

/* ② Python 语法 */
try {
  execFileSync(PY, ['-m', 'py_compile', path.join(SRC, 'main.py')], { stdio: 'pipe' });
  fs.rmSync(path.join(SRC, '__pycache__'), { recursive: true, force: true });
  ok.push('main.py 语法通过');
  try {
    execFileSync(PY, [path.join(HERE, 'scripts', 'test-astrbot-hooks.py')], {
      stdio: 'pipe',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    ok.push('草稿→终稿→/learn 模拟通过');
  } catch (e) {
    problems.push('AstrBot 回调模拟失败：' + String(e.stderr ?? e.message).slice(0, 180));
  }
  fs.rmSync(path.join(SRC, '__pycache__'), { recursive: true, force: true });
} catch (e) {
  problems.push('main.py 语法失败：' + String(e.stderr ?? e.message).slice(0, 160));
}

/* ③ 关键接口 */
const py = fs.readFileSync(path.join(SRC, 'main.py'), 'utf8');
for (const [pat, name] of [
  [/from astrbot\.api\.event import.*filter/, 'import filter'],
  [/from astrbot\.api\.star import.*Star/, 'import Star'],
  [/@register\(/, '@register'],
  [/@filter\.on_llm_request\(\)/, 'on_llm_request'],
  [/@filter\.command\("feiyu"\)/, 'feiyu 命令'],
]) if (!pat.test(py)) problems.push('main.py 缺少 ' + name);
if (!problems.length) ok.push('AstrBot 接口在');

/* ④ zip 结构 */
if (fs.existsSync(ZIP)) {
  const list = execFileSync('tar', ['-tf', ZIP], { encoding: 'utf8' })
    .split('\n').map((x) => x.trim().replace(/^\.\//, '')).filter(Boolean);
  for (const f of ['metadata.yaml', 'main.py', '_conf_schema.json', 'README.md']) {
    if (!list.includes(f)) problems.push('zip 根目录缺 ' + f);
  }
  if (!problems.length) ok.push('zip 根目录结构对（' + list.length + ' 项）');
} else {
  problems.push('没有 dist/astrbot_plugin_feiyu_brain.zip（先跑 npm run pack:astrbot）');
}

console.log(ok.map((x) => '  ✔ ' + x).join('\n'));
if (problems.length) {
  console.log('\n✘ 问题 ' + problems.length + '：');
  problems.forEach((p) => console.log('  · ' + p));
  process.exit(1);
}
console.log('\nAstrBot 包检查通过 ✔');

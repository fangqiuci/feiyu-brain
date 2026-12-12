// 一键配置脚本的自检：就地改、不吞字段、能回退、改完回读一致。
//
//   node scripts/test-token-profile.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TARGETS, readValues, patchEntry } from './apply-dsh-token-profile.mjs';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ok  ' + name); } catch (e) { fails.push(name + ': ' + e.message); console.log('  FAIL ' + name + '\n      ' + e.message); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// 造一份和真实 profile 结构相同的样本：已有三个 entry，还带未知字段和注释。
const FIXTURE = `# 顶部注释
- id: ui-chat
  config:
    transcriptView: standard
- id: compaction-basic
  config:
    thresholdRatio: 0.25
    retainRatio: 0.06
    extraKeep: 42   # 不是脚本管的字段
- id: spill-policy
  config:
    maxInlineTokens: 12500
- id: tool-result-pruner
  config:
    thresholdChars: 20000
    unknownKnob: keep-me
- id: agent-default-model
  config:
    model: deepseek-flash
`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-token-profile-'));
const makeProfile = (content) => {
  const dir = fs.mkdtempSync(path.join(tmp, 'p-'));
  fs.writeFileSync(path.join(dir, 'cordis.patch.yml'), content, 'utf8');
  return dir;
};

const run = (dir, args) => {
  const before = fs.readFileSync(path.join(dir, 'cordis.patch.yml'), 'utf8');
  const log = console.log;
  let out = '';
  console.log = (...a) => { out += a.join(' ') + '\n'; };
  try {
    // 直接调 main：避免起子进程，也能拿到 process.exitCode
    process.exitCode = 0;
    // eslint-disable-next-line no-undef
    applyMain([...args, '--profile', dir]);
  } finally {
    console.log = log;
  }
  const after = fs.readFileSync(path.join(dir, 'cordis.patch.yml'), 'utf8');
  return { before, after, out, code: process.exitCode ?? 0 };
};

const { main: applyMain } = await import('./apply-dsh-token-profile.mjs');

t('已有 entry：就地改值', () => {
  const dir = makeProfile(FIXTURE);
  const { after, code } = run(dir, ['apply']);
  assert(code === 0, '退出码 ' + code);
  const values = readValues(after.split('\n'), 'compaction-basic');
  assert(values.thresholdRatio === '0.6', 'thresholdRatio 没改：' + values.thresholdRatio);
  assert(values.retainRatio === '0.1', 'retainRatio 没改：' + values.retainRatio);
  assert(values.headroomTokens === '32768', 'headroomTokens 没补');
});

t('已有 entry：不吞未知字段和注释', () => {
  const dir = makeProfile(FIXTURE);
  const { after } = run(dir, ['apply']);
  assert(after.includes('extraKeep: 42'), 'extraKeep 被吞了');
  assert(after.includes('# 不是脚本管的字段'), '行内注释被吞了');
  assert(after.includes('unknownKnob: keep-me'), 'unknownKnob 被吞了');
  assert(after.includes('# 顶部注释'), '顶部注释被吞了');
  assert(after.includes('model: deepseek-flash'), '别的 entry 被动了');
});

t('已有 entry：写盘前留备份', () => {
  const dir = makeProfile(FIXTURE);
  const { out } = run(dir, ['apply']);
  const bak = /"backup":\s*"([^"]+)"/.exec(out)?.[1];
  assert(bak && fs.existsSync(bak), '没备份：' + bak);
  assert(fs.readFileSync(bak, 'utf8') === FIXTURE, '备份内容不是原文件');
});

t('没有 entry：追加托管块并可回退', () => {
  const dir = makeProfile('- id: ui-chat\n  config:\n    transcriptView: standard\n');
  const applied = run(dir, ['apply']);
  assert(applied.code === 0, 'apply 失败 ' + applied.code);
  assert(applied.after.includes('feiyu-brain token profile BEGIN'), '没写托管块');
  const reverted = run(dir, ['revert']);
  assert(reverted.code === 0, 'revert 失败');
  assert(!reverted.after.includes('feiyu-brain token profile BEGIN'), '托管块没删掉');
});

t('--dry 不落盘', () => {
  const dir = makeProfile(FIXTURE);
  const { after } = run(dir, ['apply', '--dry']);
  assert(after === FIXTURE, 'dry 模式也写了盘');
});

t('缺 config 子块时会补出来', () => {
  const lines = ['- id: compaction-basic', '- id: other'].map((x) => x);
  const next = patchEntry(lines, 'compaction-basic', TARGETS['compaction-basic']);
  assert(next !== null, '没找到 entry');
  const values = readValues(next, 'compaction-basic');
  assert(values.thresholdRatio === '0.6', '没补 config：' + JSON.stringify(values));
});

t('不认识的 entry 不动', () => {
  const lines = ['- id: something-else', '  config:', '    a: 1'];
  assert(patchEntry(lines, 'compaction-basic', TARGETS['compaction-basic']) === null, '不应命中别的 entry');
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${'─'.repeat(40)}`);
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { fails.forEach((f) => console.log('  ✘ ' + f)); process.exit(1); }
console.log('token profile 补丁器自检通过 ✔');
process.exit(0);

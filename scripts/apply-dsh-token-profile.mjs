// DSH profile 的 token 调参：一键看状态 / 应用 / 回退。
//
//   node scripts/apply-dsh-token-profile.mjs status [--profile <dir>]
//   node scripts/apply-dsh-token-profile.mjs apply  [--profile <dir>] [--dry]
//   node scripts/apply-dsh-token-profile.mjs revert [--profile <dir>]
//
// 只管三样宿主配置，不碰鱼脑、不碰记忆：
//   compaction-basic     thresholdRatio / retainRatio / headroomTokens / maxTokens
//   spill-policy         maxInlineTokens
//   tool-result-pruner   thresholdChars / headChars / tailChars
//
// 关键行为（3.2.1 起）：
//   1. profile 里已经有这些 entry 时，**就地改**已知字段，其它字段和注释原样保留；
//      不再像以前那样拒绝覆盖，也不必手工合并。
//   2. 没有 entry 时才追加一个带 BEGIN/END 的托管块。
//   3. 改前一定备份；改完回读校验，校验失败自动还原并报错。
//   4. 纯零依赖：自己按行解析 YAML 的这个子集，不引入 yaml 包。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BEGIN = '# === feiyu-brain token profile BEGIN ===';
const END = '# === feiyu-brain token profile END ===';

/** 要写进去的推荐值。只覆盖这里列出的键，其余字段一律不动。 */
export const TARGETS = {
  'compaction-basic': { thresholdRatio: 0.6, retainRatio: 0.1, headroomTokens: 32768, maxTokens: 4096 },
  'spill-policy': { maxInlineTokens: 8000 },
  'tool-result-pruner': { thresholdChars: 8000, headChars: 4000, tailChars: 1200 },
};

const indentOf = (line) => (/^(\s*)/.exec(line) ?? ['', ''])[1].length;
const isBlank = (line) => /^\s*(#.*)?$/.test(line);

/** 找 `- id: <id>` 这一条 entry 的行范围（含 config 子块）。 */
export function findEntry(lines, id) {
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*)-\s+id:\s*(\S+)\s*$/.exec(lines[i]);
    if (!m || m[2] !== id) continue;
    const indent = m[1].length;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j += 1) {
      if (isBlank(lines[j])) continue;
      const ind = indentOf(lines[j]);
      // 同级的下一条 entry，或缩进退回 entry 层的顶层键，都算本条结束
      if (ind <= indent) { end = j; break; }
    }
    return { start: i, end, indent };
  }
  return null;
}

/** 找 entry 里的 config 子块；没有就返回 null。 */
export function findConfig(lines, entry) {
  for (let i = entry.start + 1; i < entry.end; i += 1) {
    const m = /^(\s*)config:\s*$/.exec(lines[i]);
    if (!m || m[1].length <= entry.indent) continue;
    const configIndent = m[1].length;
    let end = entry.end;
    for (let j = i + 1; j < lines.length && j < entry.end; j += 1) {
      if (isBlank(lines[j])) continue;
      if (indentOf(lines[j]) <= configIndent) { end = j; break; }
    }
    return { line: i, configIndent, end };
  }
  return null;
}

/** 读 entry 当前的 config 值（字符串原样）。 */
export function readValues(lines, id) {
  const entry = findEntry(lines, id);
  if (!entry) return null;
  const config = findConfig(lines, entry);
  if (!config) return {};
  const values = {};
  for (let i = config.line + 1; i < config.end; i += 1) {
    const m = /^\s*([A-Za-z0-9_.-]+):\s*(.*?)\s*$/.exec(lines[i]);
    if (m) values[m[1]] = m[2].replace(/\s+#.*$/, '');
  }
  return values;
}

/**
 * 就地把 patch 写进 entry 的 config：已有键换值，没有键按顺序补在 config 末尾。
 * 返回新的行数组；entry 不存在时返回 null（交给调用方追加托管块）。
 */
export function patchEntry(lines, id, patch) {
  const entry = findEntry(lines, id);
  if (!entry) return null;
  const next = lines.slice();
  let config = findConfig(next, entry);
  if (!config) {
    // 没有 config 子块：在 entry 后补一个
    const childIndent = ' '.repeat(entry.indent + 4);
    next.splice(entry.start + 1, 0, `${' '.repeat(entry.indent + 2)}config:`);
    let at = entry.start + 2;
    for (const [key, value] of Object.entries(patch)) {
      next.splice(at, 0, `${childIndent}${key}: ${value}`);
      at += 1;
    }
    return next;
  }
  const childIndent = ' '.repeat(config.configIndent + 2);
  const remaining = { ...patch };
  for (let i = config.line + 1; i < config.end; i += 1) {
    const m = /^(\s*)([A-Za-z0-9_.-]+):\s*(.*)$/.exec(next[i]);
    if (!m || m[1].length !== config.configIndent + 2) continue;
    if (!Object.hasOwn(remaining, m[2])) continue;
    next[i] = `${m[1]}${m[2]}: ${remaining[m[2]]}`;
    delete remaining[m[2]];
  }
  let insertAt = config.end;
  const addOn = Object.entries(remaining).map(([key, value]) => `${childIndent}${key}: ${value}`);
  if (addOn.length) next.splice(insertAt, 0, ...addOn);
  return next;
}

function validate(lines) {
  for (const [id, patch] of Object.entries(TARGETS)) {
    const values = readValues(lines, id);
    if (!values) continue;
    for (const [key, want] of Object.entries(patch)) {
      if (values[key] === undefined) continue;
      if (String(values[key]) !== String(want)) return `${id}.${key} 期望 ${want}，回读是 ${values[key]}`;
    }
  }
  return '';
}

function appendManagedBlock(lines) {
  const body = [BEGIN, '# 由 feiyu-brain/scripts/apply-dsh-token-profile.mjs 管理；revert 可删除本块。', '# 目标：只影响 DSH 长上下文，不改鱼脑记忆/人格。'];
  for (const [id, patch] of Object.entries(TARGETS)) {
    body.push(`- id: ${id}`, '  config:');
    for (const [key, value] of Object.entries(patch)) body.push(`    ${key}: ${value}`);
  }
  body.push(END);
  return [...lines, '', ...body];
}

export function main(rawArgs = process.argv.slice(2)) {
  const args = rawArgs;
  const flag = (name, fallback = '') => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? (args[i + 1] ?? '') : fallback;
  };
  const cmd = args.find((x) => !x.startsWith('--') && x !== flag('profile')) || 'status';
  const dry = args.includes('--dry');
  const profileDir = path.resolve(flag('profile', process.env.DSH_PROFILE_DIR || path.join(os.homedir(), '.dsh', 'profiles', 'desktop')));
  const file = path.join(profileDir, 'cordis.patch.yml');

  if (!fs.existsSync(file)) {
    console.error('找不到 profile 的 cordis.patch.yml：' + file);
    process.exitCode = 1;
    return;
  }
  const raw = fs.readFileSync(file, 'utf8');
  let lines = raw.split('\n');
  const hasBlock = raw.includes(BEGIN) && raw.includes(END);

  if (cmd === 'status') {
    const state = {};
    for (const id of Object.keys(TARGETS)) {
      const values = readValues(lines, id);
      state[id] = values ? { present: true, values } : { present: false };
    }
    console.log(JSON.stringify({
      profile: profileDir,
      file,
      managedBlock: hasBlock,
      entries: state,
      // 兼容旧字段名，别让老文档/老脚本的检查突然失效
      existingCompaction: Boolean(state['compaction-basic'].present),
      safeToApply: true,
    }, null, 2));
    return;
  }

  if (cmd === 'apply') {
    let changed = false;
    for (const [id, patch] of Object.entries(TARGETS)) {
      const next = patchEntry(lines, id, patch);
      if (next) { lines = next; changed = true; }
    }
    if (!changed) lines = appendManagedBlock(lines);
    const nextRaw = lines.join('\n').replace(/\s*$/, '\n');
    const problem = validate(lines);
    if (problem) {
      console.error('拒绝写入：补丁自检失败（' + problem + '）');
      process.exitCode = 3;
      return;
    }
    if (dry) {
      console.log(JSON.stringify({ ok: true, dry: true, file, changedInPlace: changed, managedBlock: !changed }, null, 2));
      return;
    }
    const bak = file + '.bak-feiyu-token-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    fs.copyFileSync(file, bak);
    fs.writeFileSync(file, nextRaw, 'utf8');
    const check = validate(fs.readFileSync(file, 'utf8').split('\n'));
    if (check) {
      fs.copyFileSync(bak, file);
      console.error('写盘后回读不一致，已还原：' + check);
      process.exitCode = 4;
      return;
    }
    console.log(JSON.stringify({ ok: true, applied: true, backup: bak, file, changedInPlace: changed }, null, 2));
    return;
  }

  if (cmd === 'revert') {
    if (!hasBlock) {
      console.log(JSON.stringify({ ok: true, reverted: false, reason: '没有托管块（就地改的字段请用备份还原）' }, null, 2));
      return;
    }
    const next = raw.replace(new RegExp(`\\n?${BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`, 'g'), '\n').replace(/\n{3,}/g, '\n\n');
    const bak = file + '.bak-feiyu-token-revert-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    fs.copyFileSync(file, bak);
    fs.writeFileSync(file, next, 'utf8');
    console.log(JSON.stringify({ ok: true, reverted: true, backup: bak, file }, null, 2));
    return;
  }

  console.error('用法：status | apply [--profile <dir>] [--dry] | revert [--profile <dir>]');
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

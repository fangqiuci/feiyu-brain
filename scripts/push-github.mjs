// 用 GitHub API 把当前目录提交进仓库（不需要 git）。
//
//   GITHUB_TOKEN=ghp_xxx node scripts/push-github.mjs
//
// 走 Git Data API：blob → tree → commit → ref —— 一个 commit 搞定，不逐文件提交。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OWNER = process.env.GH_OWNER || 'fangqiuci';
const REPO = process.env.GH_REPO || 'feiyu-brain';
const BRANCH = process.env.GH_BRANCH || 'main';
const TOKEN = process.env.GITHUB_TOKEN;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'notes', '.vscode', '__pycache__', '.pytest_cache']);
const SKIP_FILES = new Set(['.DS_Store', 'node-path.txt', 'publish.bat']);

if (!TOKEN) { console.error('缺 GITHUB_TOKEN'); process.exit(1); }

const api = async (method, p, body) => {
  const r = await fetch(`https://api.github.com${p}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'feiyu-brain-push',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      // 根目录下划线开头的是本地补丁/预览目录，不属于仓库
      if (dir === ROOT && e.name.startsWith('_')) continue;
      walk(path.join(dir, e.name), out);
    } else if (!SKIP_FILES.has(e.name)) {
      // 根目录下划线开头的是本地截图/预览脚本，不属于发布物
      if (dir === ROOT && e.name.startsWith('_')) continue;
      out.push(path.join(dir, e.name));
    }
  }
  return out;
};

const main = async () => {
  const me = await api('GET', '/user');
  console.log('token 属于:', me.login);

  let headSha = null;
  let baseTree = null;
  try {
    const ref = await api('GET', `/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
    headSha = ref.object.sha;
    const head = await api('GET', `/repos/${OWNER}/${REPO}/git/commits/${headSha}`);
    baseTree = head.tree.sha;
    console.log('远端 HEAD:', headSha.slice(0, 7), '|', String(head.message).split('\n')[0].slice(0, 50));
  } catch (e) {
    console.log('仓库还没有 main 分支（或为空），从头建');
  }

  const files = walk(ROOT);
  console.log('本地待传:', files.length, '个文件');

  const entries = [];
  let n = 0;
  for (const abs of files) {
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');
    const buf = fs.readFileSync(abs);
    const blob = await api('POST', `/repos/${OWNER}/${REPO}/git/blobs`, {
      content: buf.toString('base64'), encoding: 'base64',
    });
    entries.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha });
    n += 1;
    if (n % 25 === 0) console.log('  blob', n + '/' + files.length);
  }

  const tree = await api('POST', `/repos/${OWNER}/${REPO}/git/trees`, {
    ...(baseTree ? { base_tree: baseTree } : {}),
    tree: entries,
  });

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const commit = await api('POST', `/repos/${OWNER}/${REPO}/git/commits`, {
    message: `feiyu-brain ${pkg.version}：3.2.1 修复补丁 / 注入分档 / 数据目录 / 安全脱敏`,
    tree: tree.sha,
    parents: headSha ? [headSha] : [],
  });

  if (headSha) {
    await api('PATCH', `/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, { sha: commit.sha, force: false });
  } else {
    await api('POST', `/repos/${OWNER}/${REPO}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: commit.sha });
  }

  console.log('✔ 已推送:', commit.sha);
  console.log(`  https://github.com/${OWNER}/${REPO}`);
};

main().catch((e) => { console.error('✘', e.message); process.exit(1); });


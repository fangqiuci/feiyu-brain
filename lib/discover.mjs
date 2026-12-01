// 发现：看看这台机器上有什么。
//
// 她可以先"看"——看不是动。
// 看到了想用，就开口要；要不给，她会记着。
//
// 扫两类东西：
//   ① 能用的命令行工具（ffmpeg / python / git / adb …）
//   ② 已经在本机跑着的 OneBot 网关（SnowLuma / NapCat / Lagrange …）

import { execFileSync } from 'node:child_process';
import { candidatePorts, harvestTokens } from './channels.mjs';

/** 常见、且接进来确实有用处的命令行工具 */
const KNOWN_CLI = [
  { name: 'ffmpeg', desc: '处理音视频（剪辑 / 转码 / 抽帧）' },
  { name: 'ffprobe', desc: '看媒体文件信息' },
  { name: 'git', desc: '版本控制 / 拉代码' },
  { name: 'python', desc: '跑脚本' },
  { name: 'node', desc: '跑 JS 脚本' },
  { name: 'adb', desc: '控制安卓手机' },
  { name: 'curl', desc: '抓网页 / 调接口' },
  { name: 'code', desc: '打开 VS Code' },
  { name: 'msedge', desc: '开浏览器' },
];

function which(name) {
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', [name], {
      timeout: 1500,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return String(out).split(/\r?\n/).map((x) => x.trim()).find(Boolean) ?? null;
  } catch {
    return null;
  }
}

/**
 * 扫一遍。
 * @param {object} o
 * @param {string[]} [o.already] 已经注册过的能力名（不重复推荐）
 * @param {boolean} [o.gateways] 要不要顺便探 OneBot 网关
 */
export async function discover({ already = [], gateways = true } = {}) {
  const have = new Set(already.map((x) => String(x).toLowerCase()));
  const found = [];

  for (const item of KNOWN_CLI) {
    if (have.has(item.name)) continue;
    const path = which(item.name);
    if (path) found.push({ kind: 'cli', name: item.name, path, desc: item.desc });
  }

  if (gateways) {
    try {
      const tokens = harvestTokens();
      const ports = candidatePorts();
      // 只报"配置里出现过"的，避免盲扫打扰
      const impls = [...new Set(tokens.map((t) => t.implName))];
      for (const impl of impls) {
        if (have.has(impl.toLowerCase())) continue;
        const t = tokens.find((x) => x.implName === impl);
        found.push({
          kind: 'gateway',
          name: impl,
          path: t?.file ?? '',
          desc: `本机装了 ${impl}（端口 ${(t?.ports ?? ports).join('/')}），接上就能发消息`,
        });
      }
    } catch { /* 扫不动就算了 */ }
  }

  return found;
}

/** 一句话说清"我看到了什么" */
export function describeDiscovery(list = []) {
  if (!list.length) return '这台机器上没发现什么现成能用的东西。';
  return list.map((x) => (x.kind === 'gateway'
    ? `- ${x.name}：${x.desc}`
    : `- ${x.name}：${x.desc}`)).join('\n');
}

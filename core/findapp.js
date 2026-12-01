// 桌面程序到底能不能开。
//
// 光有"名字"没用：Windows 上 douyin / WeChat 都不在 PATH 里。
// 但**不许瞎猜路径**——没装就是没装，要说清楚。
//
// 顺序：PATH → 注册表 App Paths → 明确失败。

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PLATFORMS } from './platforms.js';

/** 已知一定能开的（Windows 自带） */
export const ALWAYS_OPENABLE = ['notepad', 'calc', 'mspaint', 'explorer', 'cmd', 'msedge'];

function viaPath(name) {
  try {
    // stderr 会被 where.exe 写成 INFO: Could not find... 别漏到用户控制台
    const out = execFileSync('where.exe', [name], { timeout: 2000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const first = String(out).split(/\r?\n/).map((x) => x.trim()).find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

function viaRegistry(name) {
  const base = name.replace(/\.exe$/i, '');
  const ps = [
    `$p = (Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${base}.exe" -ErrorAction SilentlyContinue).'(default)'`,
    'if ($p) { Write-Output $p }',
  ].join('; ');
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { timeout: 3000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const first = String(out).trim().split(/\r?\n/).map((x) => x.trim()).find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

/**
 * 找得到就返回绝对路径，找不到返回 null。
 * **不编路径**——这台电脑没装，就该说没装。
 */
export function findDesktopApp(name) {
  const raw = String(name ?? '').trim();
  if (!raw) return null;
  if (/^[A-Za-z]:[\\/]/.test(raw)) return fs.existsSync(raw) ? raw : null;

  const candidates = [raw];
  if (!/\.exe$/i.test(raw)) candidates.push(raw + '.exe');

  for (const c of candidates) {
    const p = viaPath(c);
    if (p) return p;
  }
  for (const c of candidates) {
    const p = viaRegistry(c);
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

/** 找不到时给她一句能照做的话 */
export function notInstalledHint(name) {
  const key = String(name ?? '').toLowerCase();
  const p = PLATFORMS[key];
  const label = p ? p.name : String(name ?? '');
  return [
    '这台电脑上没找到「' + label + '」。',
    '可能没装，也可能装在很偏的地方。',
    '现在能直接开的：' + ALWAYS_OPENABLE.join(' / ') + '。',
    '要开别的，就把完整路径当 target 传进来。',
  ].join('');
}

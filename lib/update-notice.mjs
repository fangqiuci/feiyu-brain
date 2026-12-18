// 一次性更新提醒：只提醒一次，不常驻、不联网、不轮询。
// 3.1.5 已经发布，npm 不可覆盖；运行时提醒作为 3.1.6 补丁。
import fs from 'node:fs';
import path from 'node:path';

export const UPDATE_NOTICE = {
  version: '3.1.5',
  title: 'feiyu-brain 3.1.5 已发布',
  text: '【更新提醒】3.1.5 已修复角色卡/冷启动/记忆/学习等严重问题；老鱼人格卡和记忆不会被默认卡覆盖。旧版请升级，本次只提醒一次。',
};

/** 内测版（版本号带 `-beta` / `-rc` 之类）不弹更新提醒：测试的人不该被旧公告打扰。 */
const SELF_VERSION = (() => {
  try {
    return String(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version ?? '');
  } catch { return ''; }
})();

function parseVersion(v) {
  return String(v ?? '').split('-')[0].split('.').map((x) => Number(x) || 0);
}

/** 当前版本 >= 提醒版本时不再弹旧公告（3.2.1/3.3.1 不该被告知“请升级到 3.1.5”）。 */
function atLeast(a, b) {
  const A = parseVersion(a);
  const B = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if ((A[i] ?? 0) !== (B[i] ?? 0)) return (A[i] ?? 0) > (B[i] ?? 0);
  }
  return true;
}

export function takeUpdateNotice(dataDir, selfVersion = SELF_VERSION) {
  const cur = String(selfVersion ?? '').trim();
  if (!cur || cur.includes('-')) return '';
  if (atLeast(cur, UPDATE_NOTICE.version)) return '';
  const dir = String(dataDir ?? '').trim();
  if (!dir) return '';
  const file = path.join(dir, 'update-notice.json');
  try {
    if (fs.existsSync(file)) {
      const seen = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (seen?.version === UPDATE_NOTICE.version) return '';
    }
  } catch { /* 坏档按没看过处理，最多再提醒一次 */ }
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ version: UPDATE_NOTICE.version, at: Date.now() }, null, 2), 'utf8');
  } catch { return ''; }
  return UPDATE_NOTICE.text;
}

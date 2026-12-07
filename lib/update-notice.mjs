// 一次性更新提醒：只提醒一次，不常驻、不联网、不轮询。
// 3.1.5 已经发布，npm 不可覆盖；运行时提醒作为 3.1.6 补丁。
import fs from 'node:fs';
import path from 'node:path';

export const UPDATE_NOTICE = {
  version: '3.1.5',
  title: 'feiyu-brain 3.1.5 已发布',
  text: '【更新提醒】3.1.5 已修复角色卡/冷启动/记忆/学习等严重问题；老鱼人格卡和记忆不会被默认卡覆盖。旧版请升级，本次只提醒一次。',
};

export function takeUpdateNotice(dataDir) {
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

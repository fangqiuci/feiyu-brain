import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { takeUpdateNotice } from '../lib/update-notice.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-'));
let pass = 0;
const fails = [];
function t(name, fn) {
  try { fn(); pass += 1; console.log('  ✔', name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘', name, '->', e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg); }

console.log('更新提醒：');
t('旧版本看到提醒，第二次不提醒', () => {
  const a = takeUpdateNotice(dir, '3.1.4');
  ok(a.includes('3.1.5'), '第一次没提醒');
  const b = takeUpdateNotice(dir, '3.1.4');
  ok(b === '', '第二次又提醒');
  ok(fs.existsSync(path.join(dir, 'update-notice.json')), 'marker 没落盘');
});
t('当前版本不会再看到 3.1.5 的旧公告', () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'notice2-'));
  ok(takeUpdateNotice(d2, '3.3.1') === '', '当前版本还弹旧公告');
  ok(takeUpdateNotice(d2, '3.3.1-beta.3') === '', 'beta 也弹了旧公告');
  fs.rmSync(d2, { recursive: true, force: true });
});
t('不同数据目录各自提醒一次', () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'notice3-'));
  ok(takeUpdateNotice(d2, '3.1.4').includes('3.1.5'), '新目录没提醒');
  ok(takeUpdateNotice(d2, '3.1.4') === '', '新目录重复提醒');
  fs.rmSync(d2, { recursive: true, force: true });
});
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) process.exit(1);

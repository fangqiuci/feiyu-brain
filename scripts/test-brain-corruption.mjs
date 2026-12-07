// 损坏脑恢复：brain.json 坏了、有/没有备份，不能静默生成第二条鱼。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

import * as B from '../index.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-corrupt-'));
B.configure({ dataDir: tmp, roleDir: path.join(tmp, 'roles') });
B.createBrain({ id: 'c', dataDir: tmp, roleDir: path.join(tmp, 'roles'), cardText: '你是阿鱼。\n- 嘴硬。', cardName: '阿鱼' });
const file = path.join(tmp, 'brains', 'c', 'brain.json');
const good = fs.readFileSync(file, 'utf8');
fs.writeFileSync(file, '{broken json', 'utf8');
let recovered = false;
try {
  const s = B.snapshot('c');
  recovered = Boolean(s?.id === 'c');
} catch { recovered = false; }
assert.ok(recovered, '有备份时损坏脑没有恢复');
assert.ok(fs.readFileSync(file, 'utf8').length > 10, '恢复后 brain.json 仍为空');

// 没有备份时不能静默换成默认卡；至少要抛错或保留原文件。
const noBak = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-corrupt2-'));
B.configure({ dataDir: noBak, roleDir: path.join(noBak, 'roles') });
B.createBrain({ id: 'd', dataDir: noBak, roleDir: path.join(noBak, 'roles'), cardText: '你是阿鱼。\n- 嘴硬。', cardName: '阿鱼' });
const f2 = path.join(noBak, 'brains', 'd', 'brain.json');
fs.rmSync(f2 + '.bak', { force: true });
fs.writeFileSync(f2, '{broken json', 'utf8');
// 同进程有 cache，不能证明磁盘恢复路径；用新进程模拟重启。
let survived = false;
try {
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import * as B from ${JSON.stringify(new URL('../index.js', import.meta.url).href)};
    B.configure({ dataDir: ${JSON.stringify(noBak)} });
    try { B.snapshot('d'); process.exit(0); } catch (e) { process.exit(e?.code === 'E_BRAIN_CORRUPT' ? 3 : 4); }
  `], { stdio: 'ignore' });
  survived = true;
} catch (e) {
  survived = e?.status !== 3;
}
assert.equal(survived, false, '没有备份时损坏脑竟静默成功');
assert.ok(fs.existsSync(f2) || fs.readdirSync(path.dirname(f2)).some((n) => n.startsWith('brain.json.broken-')), '损坏原文件没有被隔离');
console.log('PASS corrupt brain recovery / no silent replacement');

// 模拟 DSH 0.2.2-rc.5：defineTool 只收平铺参数、不认 type 数组。
// 这个测试防止"条件拆包被重装覆盖"后再次整包 schema 把宿主弄挂。
process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-rc5-'));
const pkgDir = path.join(tmp, '@deepseek-ai', 'dsh-tools');
fs.mkdirSync(pkgDir, { recursive: true });
fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({
  name: '@deepseek-ai/dsh-tools',
  type: 'module',
  exports: { '.': './index.js' },
}));
fs.writeFileSync(path.join(pkgDir, 'index.js'), `export function defineTool(o) {
  if (o.parameters && o.parameters.type === 'object') throw new Error('parameters.type must be a value schema object');
  for (const v of Object.values(o.parameters ?? {})) {
    if (Array.isArray(v.type)) throw new Error('parameters.steps.type must be string/... or oneOf');
  }
  return o;
}\n`);
process.env.DSH_HOST_MODULES = path.join(tmp, '@deepseek-ai');
const plugin = await import(pathToFileURL(path.resolve('lib/dsh-plugin.mjs')).href);
const registered = [];
plugin.apply({ tools: { register: (o) => { registered.push(o); return () => {}; } } }, { brainId: 'x', dataDir: tmp });
const expectedKernel = plugin.ALL_TOOLS.filter((n) => n !== 'feiyu_app').length;
if (registered.length !== expectedKernel) throw new Error(`kernel 应注册 ${expectedKernel} 个，实际 ${registered.length}`);
for (const t of registered) {
  if (t.parameters?.type === 'object') throw new Error('仍是整包 schema：' + t.name);
  for (const [k, v] of Object.entries(t.parameters ?? {})) {
    if (Array.isArray(v?.type)) throw new Error(`联合类型没转 oneOf：${t.name}.${k}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ rc.5 平铺 schema 兼容（' + registered.length + ' 个工具）');

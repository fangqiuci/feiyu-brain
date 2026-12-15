// 没人设卡的现场：status 不能吓人，init 必须能出生。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runAutoTick } from '../lib/auto-loop.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-card-'));
const roles = path.join(tmp, 'roles');
fs.mkdirSync(roles, { recursive: true });
const plugin = await import(pathToFileURL(path.resolve('lib/dsh-plugin.mjs')).href);
const tools = [];
plugin.apply({
  tools: { register: (t) => { tools.push(t); return () => {}; } },
  logger: { info() {}, warn() {}, error() {} },
}, { brainId: 'new', dataDir: tmp, roleDir: roles, mode: 'kernel', autoBirth: false });
const by = Object.fromEntries(tools.map((t) => [t.name, t]));

// 自动循环不能在没脑时 ensureBrain，否则用户还没 init 就被默认卡占住。
runAutoTick(plugin, { id: 'new', dataDir: tmp });
if (plugin.hasBrain('new')) throw new Error('没脑时自动循环不该出生默认卡');

const st = await by.feiyu_status.execute({ id: 'new' });
if (st.ok !== false || !/角色卡|人设/.test(st.text)) throw new Error('没卡时 status 不友好：' + JSON.stringify(st).slice(0, 160));

const init = await by.feiyu_init.execute({
  id: 'new',
  cardText: '你是阿鱼，一条嘴硬但心软的鲸鱼。\n- 说话短，不客服腔。\n- 被怼会顶回去。',
  cardName: '阿鱼',
  address: '老爹',
});
if (!init.ok) throw new Error('init 失败：' + JSON.stringify(init).slice(0, 160));

const st2 = await by.feiyu_status.execute({ id: 'new' });
if (!st2.ok || !/阿鱼/.test(st2.text)) throw new Error('出生后 status 不对：' + JSON.stringify(st2).slice(0, 160));

console.log('✔ 没人设卡 → init 出生 → status 正常');

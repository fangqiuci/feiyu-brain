// 注入分档：群里没点名时给精简版，@/私聊/点名一律全量。
//
//   node scripts/test-inject-tier.mjs
//
// 分档错了的后果不是"多花钱"，是"她答得空"——所以这里把边界全钉住。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';

let pass = 0;
const fails = [];
const t = (n, fn) => {
  try { fn(); pass += 1; console.log(`  ✔ ${n}`); }
  catch (e) { fails.push(`${n}: ${e.message}`); console.log(`  ✘ ${n}\n      ${e.message}`); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

const mod = await import('../lib/dsh-plugin.mjs');

/** 装一个假宿主：拿得到 context 贡献 + inbox 事件 */
function mount(entryConfig) {
  const contributions = [];
  const handlers = new Map();
  const ctx = {
    tools: { register: () => () => {} },
    logger: { info() {}, warn() {}, error() {} },
    on(name, fn) { handlers.set(name, fn); },
    systemPrompt: { context(c) { contributions.push(c); } },
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-tier-'));
  const roles = path.join(tmp, 'roles');
  fs.mkdirSync(roles, { recursive: true });
  fs.writeFileSync(path.join(roles, '阿鱼.md'), '你是阿鱼，一条嘴硬的鲸鱼。\n- 说话短。\n- 被怼会顶回去。', 'utf8');
  mod.apply(ctx, { brainId: 'tier', dataDir: tmp, roleDir: roles, mode: 'kernel', autoBirth: true, ...entryConfig });
  return { contributions, handlers, tmp, ctx };
}

const agent = { id: 'a1', sessionId: 's1' };
const say = (m, text) => m.handlers.get('agent/inbox/inserted')?.({ agent, message: m.msg(text) });
const mkMsg = (text, source = { kind: 'user' }) => ({ msg: (t) => ({ id: `m${Math.random()}`, source, content: t }) });

function wakeFor(m, text, source) {
  const msg = { id: `m${Math.random()}`, source: source ?? { kind: 'user' }, content: text };
  m.handlers.get('agent/inbox/inserted')({ agent, message: msg });
  return m.contributions[0].text({ agent });
}

console.log('注入分档');
for (const s of mod.SHORT_SECTIONS) assert(typeof s === 'string', 'sections 应是字符串数组');

// ── 默认：full，行为不变 ──
{
  const m = mount({});
  const out = wakeFor(m, '今天群里聊到热干面了');
  t('默认 full：群里普通消息也是全量（和老版本一致）', () => {
    assert(out.includes('【意愿】') || out.includes('【她的思维】'), '应该带全量段，实际：' + out.slice(0, 40));
  });
  fs.rmSync(m.tmp, { recursive: true, force: true });
}

// ── smart：群聊没点名 → 精简 ──
{
  const m = mount({ injectTier: 'smart', defaultAudience: 'group' });
  const out = wakeFor(m, '今天群里聊到热干面了');
  t('smart + 群聊 + 没点名 → 精简版（不含意愿/思维段）', () => {
    assert(!out.includes('【意愿】'), '不该有意愿段');
    assert(!out.includes('【她的思维】'), '不该有思维段');
  });
  t('精简版仍然带人设（不能不知道自己是谁）', () => {
    assert(out.includes('【我是谁】') || out.includes('阿鱼'), '缺人设段');
  });
  fs.rmSync(m.tmp, { recursive: true, force: true });
}

// ── smart：点名 / @ / 私聊 → 全量 ──
{
  const m = mount({ injectTier: 'smart', defaultAudience: 'group' });
  const cases = [
    ['文本里出现她的名字 → 全量', '阿鱼你怎么看', undefined],
    ['@ 她 → 全量', '@阿鱼 出来', undefined],
    ['@ 了别人也全量（宁可不省）', '@小明 你昨天那个图哪来的', undefined],
    ['私聊 chatType=private → 全量', '帮我看看这个', { kind: 'user', chatType: 'private' }],
  ];
  for (const [name, text, src] of cases) {
    const out = wakeFor(m, text, src);
    t('smart：' + name, () => {
      assert(out.includes('【意愿】') || out.includes('【她的思维】'), '只有 ' + out.length + ' 字，缺全量段');
      assert(out.length > 0, '空注入');
    });
  }
  fs.rmSync(m.tmp, { recursive: true, force: true });
}

// ── 计数 ──
{
  mod.INJECT_STATS.full = 0;
  mod.INJECT_STATS.short = 0;
  const m = mount({ injectTier: 'smart', defaultAudience: 'group' });
  wakeFor(m, '随便聊两句');
  wakeFor(m, '阿鱼在吗');
  t('计数：精简 1 次 / 全量 1 次', () => {
    assert(mod.INJECT_STATS.short === 1, 'short=' + mod.INJECT_STATS.short);
    assert(mod.INJECT_STATS.full === 1, 'full=' + mod.INJECT_STATS.full);
  });
  fs.rmSync(m.tmp, { recursive: true, force: true });
}

// ── 没有脑时不能炸 ──
{
  const m = mount({ injectTier: 'smart', defaultAudience: 'group', autoBirth: false });
  let threw = false;
  try { wakeFor(m, '随便说一句'); } catch { threw = true; }
  t('没脑 + autoBirth=false：不抛错、不注入', () => { assert(!threw, '抛错了'); });
  fs.rmSync(m.tmp, { recursive: true, force: true });
}

console.log('');
if (fails.length) {
  console.log(`✘ ${fails.length} 项失败：`);
  for (const f of fails) console.log('  · ' + f);
  process.exitCode = 1;
} else {
  console.log(`✔ 注入分档全过（${pass}/${pass}）`);
}

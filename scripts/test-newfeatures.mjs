// 新功能深检：主动发起 / 交互记忆 / 分支 / 思维并排
//   node scripts/test-newfeatures.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as brain from '../index.js';
import * as caps from '../lib/capabilities.mjs';

let pass = 0;
const fails = [];
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('  ✔ ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('  ✘ ' + name + '\n      ' + e.message); }
};
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg || '') + ' 期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a)); };
const ok = (v, msg) => { if (!v) throw new Error(msg || '断言失败'); };

function fresh(id, { address = '老爹' } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'newf-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id, dataDir: tmp, cardText: '你是阿鱼。\n- 我嘴硬\n- 我有点心软', cardName: '阿鱼' });
  const b = brain.exportBrain(id);
  b.relation.address = address;
  brain.importBrain(b);
  return tmp;
}

console.log('\n── 交互记忆 ──');

t('回复/评论会记下对象、内容、平台', () => {
  fresh('im');
  const r = brain.recordAppAction('im', { app: 'douyin', action: 'reply', target: '小刘', text: '这个我会' });
  eq(r.entry.target, '小刘');
  const list = brain.interactionsOf('im');
  eq(list.length, 1);
  eq(list[0].app, 'douyin');
});

t('一分钟内同一句话不重复记', () => {
  fresh('im2');
  brain.recordAppAction('im2', { app: 'douyin', action: 'reply', target: '小刘', text: '好' });
  brain.recordAppAction('im2', { app: 'douyin', action: 'reply', target: '小刘', text: '好' });
  eq(brain.interactionsOf('im2').length, 1);
});

t('交互记忆进唤醒【回过谁】，重启不丢', () => {
  const tmp = fresh('im3');
  brain.recordAppAction('im3', { app: 'douyin', action: 'reply', target: '阿凯', text: '哈哈哈' });
  ok(brain.wakeLine('im3', { who: '老爹', text: '在吗' }).includes('【回过谁】'), '唤醒没回过谁');
  brain.forgetCache('im3');
  eq(brain.interactionsOf('im3')[0].target, '阿凯');
});

t('交互记忆有上限，不会无限长', () => {
  fresh('im4');
  for (let i = 0; i < 220; i += 1) brain.recordAppAction('im4', { app: 'douyin', target: 'u' + i, text: 't' + i, at: Date.now() + i });
  ok(brain.interactionsOf('im4', { limit: 500 }).length <= 200, '超过 200');
});

t('内部事件能自己产生情绪（无聊/冷落）', () => {
  fresh('emo');
  const b = brain.exportBrain('emo');
  b.born = Date.now() - 10 * 86400000;
  b.drive = { ...(b.drive ?? {}), boredom: 0.8 };
  brain.importBrain(b);
  brain.forgetCache('emo');
  const r = brain.internalFeel('emo');
  ok(r.ok, '没产生内部情绪：' + JSON.stringify(r));
  ok(r.valence < 0, '内部情绪不是负的：' + r.valence);
});

console.log('\n── 主动发起 ──');

t('谁都不认识也会想找主人；没手也成立', () => {
  fresh('in1', { address: '' });
  const i = brain.initiativeFor('in1');
  ok(i && i.who, '没有对象');
  eq(i.who, '主人');
  eq(i.hasHand, false);
  eq(i.tool, 'send_message');
});

t('注册了 send_message 就有手', () => {
  fresh('in2');
  caps.registerCapability({ name: 'send_message', description: '发消息' });
  const i = brain.initiativeFor('in2');
  eq(i.hasHand, true);
  eq(i.tool, 'send_message');
  caps.unregisterCapability('send_message');
});

t('pulse 没手也会冒主动念头，dispatch 标没接上', () => {
  fresh('in3');
  const b = brain.exportBrain('in3');
  b.drive = { ...(b.drive ?? {}), boredom: 0.9 };
  brain.importBrain(b);
  const r = brain.pulse('in3', {});
  ok(r.want && /想找/.test(r.want.thought), '没冒念头：' + JSON.stringify(r.want));
  if (r.dispatch) {
    eq(typeof r.dispatch.tool, 'string');
    eq(r.dispatch.hasHand, false);
  }
});

t('主动发起有冷却，但不会消失', () => {
  fresh('in4');
  const first = brain.initiativeFor('in4');
  ok(first, '第一次没有');
  const b = brain.exportBrain('in4');
  b.mind = { ...(b.mind ?? {}), lastInitiativeAt: Date.now() };
  brain.importBrain(b);
  const second = brain.initiativeFor('in4');
  ok(second && second.thought, '冷却后不该消失');
});

console.log('\n── 迁移幂等 / 双写自愈 ──');

t('迁移重复提交不重复计数', () => {
  fresh('midem');
  for (const scene of ['甲说累', '乙说累', '丙说累']) {
    brain.learnTurn('midem', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene });
  }
  const plan = brain.migrateFor('midem', { action: 'plan' });
  const answers = plan.cases.map((c) => ({ id: c.id, answer: c.herMove }));
  const verdicts = plan.cases.map((c) => ({ id: c.id, verdict: 'same' }));
  const first = brain.migrateFor('midem', { action: 'submit', model: 'V5', answers, verdicts });
  const second = brain.migrateFor('midem', { action: 'submit', model: 'V5', answers, verdicts });
  eq(first.retire, 3);
  eq(second.retire, 0, '第二次又退役了');
  ok(second.skipped >= 3, '第二次没跳过');
  eq(brain.thinkingOf('midem').metrics.judged, 3, 'judged 被重复计数');
});

t('importEpisodes 历史 at 真落年档，不只在内存', () => {
  const tmp = fresh('imp');
  const at = Date.now() - 400 * 86400000;
  const r = brain.importEpisodes('imp', [{ at, who: '用户', text: '补录持久化测试' }], { source: 'recovery' });
  eq(r.imported, 1);
  const y = new Date(at).getFullYear();
  const f = path.join(tmp, 'brains', 'imp', 'years', `${y}.jsonl`);
  ok(fs.existsSync(f), '年档没写：' + f);
  ok(fs.readFileSync(f, 'utf8').includes('补录持久化测试'), '年档没内容');
  brain.forgetCache('imp');
  ok(brain.ensureBrain('imp').memory.episodes.some((e) => e.what === '补录持久化测试'), '重启后补录丢了');
});

t('宿主覆盖率：观察/唤醒/学习/感受都能被数出来', () => {
  fresh('cov');
  brain.wakeLine('cov', { who: 'p', text: '在吗' });
  brain.observe('cov', { sender: 'p', text: '在吗' });
  brain.learnTurn('cov', { draft: '总之早点睡。', final: '谁惹的？', scene: '在吗' });
  brain.feel('cov', { kind: 'praised', what: '被夸了' });
  const c = brain.coverageOf('cov');
  eq(c.counts.wake, 1); eq(c.counts.observe, 1); eq(c.counts.learn, 1);
  eq(c.counts.learnWithDiff, 1); eq(c.counts.feelWithSignal, 1);
  ok(c.rates.observePerWake === 1, '覆盖率算错');
});

t('情绪：宿主给事件类型也能算 PAD（不必手填 valence）', () => {
  fresh('ekp');
  const up = brain.feel('ekp', { kind: 'praised', what: '被夸了' });
  ok(up.pad[0] > 0, '被夸了却不愉悦：' + up.pad[0]);
  fresh('ekn');
  const down = brain.feel('ekn', { kind: 'insulted', what: '被骂了' });
  ok(down.pad[0] < 0, '被骂了却不难受：' + down.pad[0]);
});

t('thinking.json 主档坏了用 .bak 并写回', () => {
  const tmp = fresh('theal');
  brain.learnTurn('theal', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '甲说累' });
  brain.learnTurn('theal', { draft: '总之别想太多，希望能帮到你。', final: '咋了？', scene: '乙说累' });
  const f = path.join(tmp, 'brains', 'theal', 'thinking.json');
  ok(fs.existsSync(f + '.bak'), '没有备份');
  fs.writeFileSync(f, '{坏', 'utf8');
  brain.forgetCache('theal');
  ok(brain.thinkingOf('theal').metrics.active >= 1, '备份没被用上');
  ok(JSON.parse(fs.readFileSync(f, 'utf8')).v === 1, '主档没写回');
});

t('wake 遇到运行中坏档也回写', () => {
  const tmp = fresh('wakeheal');
  brain.learnTurn('wakeheal', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '甲说累' });
  const f = path.join(tmp, 'brains', 'wakeheal', 'thinking.json');
  fs.writeFileSync(f, '{坏', 'utf8');
  brain.wakeLine('wakeheal', { who: 'p', text: '甲说累' });
  ok(JSON.parse(fs.readFileSync(f, 'utf8')).v === 1, 'wake 没回写坏档');
});

t('thinking.json 被删也能从镜像补回', () => {
  const tmp = fresh('tmissing');
  brain.learnTurn('tmissing', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '甲说累' });
  const f = path.join(tmp, 'brains', 'tmissing', 'thinking.json');
  fs.rmSync(f, { force: true });
  fs.rmSync(f + '.bak', { force: true });
  brain.forgetCache('tmissing');
  ok(brain.thinkingOf('tmissing').metrics.active >= 1, '删档后镜像没恢复');
  ok(fs.existsSync(f), '删档后没补回 thinking.json');
});

t('thinking.json 坏了且无备份：用镜像回写', () => {
  const tmp = fresh('tnobak');
  brain.learnTurn('tnobak', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '甲说累' });
  const f = path.join(tmp, 'brains', 'tnobak', 'thinking.json');
  fs.rmSync(f + '.bak', { force: true });
  fs.writeFileSync(f, '{坏', 'utf8');
  brain.forgetCache('tnobak');
  ok(brain.thinkingOf('tnobak').metrics.active >= 1, '镜像没恢复');
  ok(JSON.parse(fs.readFileSync(f, 'utf8')).v === 1, '无备份时没回写');
});

t('主档多出的经验会同步进 thinking.json', () => {
  const tmp = fresh('tsync');
  brain.learnTurn('tsync', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '甲说累' });
  const b = brain.exportBrain('tsync');
  b.thinking.experiences.push({
    id: 'exp_extra', scene: '乙说累', keys: ['乙说'], move: '说完就停，别总结', anti: '',
    features: {}, evidence: [{ draft: 'd', final: 'f', at: Date.now() }],
    confidence: 0.35, sourceModel: 'V4', at: Date.now(), hits: 0, wins: 0, losses: 0, status: 'active',
  });
  brain.importBrain(b);
  brain.forgetCache('tsync');
  brain.thinkingOf('tsync');
  const f = path.join(tmp, 'brains', 'tsync', 'thinking.json');
  const disk = JSON.parse(fs.readFileSync(f, 'utf8'));
  ok((disk.experiences ?? []).some((e) => e.id === 'exp_extra'), '多出的经验没同步进文件');
});

console.log('\n── 分支保留 ──');

t('同场景相反做法保留第二种说法，重启还在', () => {
  const tmp = fresh('br');
  brain.learnTurn('br', { draft: '总之别想太多，希望能帮到你。', final: '问吧。', scene: '对方追问' });
  brain.learnTurn('br', { draft: '总之别想太多，希望能帮到你。', final: '别问了。', scene: '对方追问' });
  brain.learnTurn('br', { draft: '总之别想太多，希望能帮到你。', final: '问吧。', scene: '对方追问' });
  brain.learnTurn('br', { draft: '总之别想太多，希望能帮到你。', final: '别问了。', scene: '对方追问' });
  const e = brain.thinkingOf('br').experiences[0];
  ok(Array.isArray(e.variants) && e.variants.length >= 1, '没保留分支');
  brain.forgetCache('br');
  ok((brain.thinkingOf('br').experiences[0].variants ?? []).length >= 1, '重启丢了分支');
});

console.log('\n── 思维并排 ──');

t('身份块里没有思维，思考块单独给', () => {
  fresh('pp');
  for (const s of ['甲说累', '乙说累', '丙说累']) {
    brain.learnTurn('pp', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: s });
  }
  const p = brain.wakeParts('pp', { who: '老爹', text: '甲说累' });
  ok(!p.identity.includes('【她的思维】'), '身份块混进思维');
  ok(p.thinking.includes('思考的一部分'), '没写成思考的一部分');
  ok(p.thinking.includes('1:1'), '没写 1:1');
});

t('可选审稿：撞原则 revise，不撞 pass', () => {
  fresh('rv');
  for (const s of ['甲说累', '乙说累', '丙说累']) {
    brain.learnTurn('rv', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: s });
  }
  eq(brain.reviewFor('rv', { draft: '听着累。总之你要早点睡。', scene: '老爹说累' }).verdict, 'revise');
  eq(brain.reviewFor('rv', { draft: '听着累。谁惹的？', scene: '老爹说累' }).verdict, 'pass');
});

console.log('\n── 并发 / 自愈 ──');

const cp = await import('node:child_process');
const { pathToFileURL } = await import('node:url');
const url = pathToFileURL(path.join(process.cwd(), 'index.js')).href;

{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'conc-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id: 'cc', dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  const code = `import(${JSON.stringify(url)}).then(async (B) => {
    B.configure({ dataDir: ${JSON.stringify(tmp)} });
    for (let i = 0; i < 20; i += 1) {
      B.learnTurn('cc', { draft: '总之早点睡，希望能帮到你。', final: '谁惹的？', scene: '场景' + process.argv[1] + '-' + i + '-' + Math.random() });
    }
  })`;
  const run = (tag) => new Promise((res, rej) => {
    const c = cp.spawn(process.execPath, ['--input-type=module', '-e', code, tag], { stdio: 'pipe' });
    let e = '';
    c.stderr.on('data', (x) => { e += x; });
    c.on('exit', (n) => (n === 0 ? res() : rej(new Error(e.slice(0, 200)))));
  });
  try {
    await Promise.all(Array.from({ length: 10 }, (_, i) => run('p' + i)));
    brain.forgetCache('cc');
    const turns = brain.thinkingOf('cc').metrics.turns;
    if (turns < 200) throw new Error('10 进程 ×20 丢轮：' + turns);
    pass += 1; console.log('  ✔ 10 进程并发学习不丢 turns（' + turns + '/200）');
  } catch (e) { fails.push('并发学习: ' + e.message); console.log('  ✘ 并发学习: ' + e.message); }
}

{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'heal-'));
  brain.configure({ dataDir: tmp });
  brain.createBrain({ id: 'hc', dataDir: tmp, cardText: '你是鱼。', cardName: '鱼' });
  brain.observe('hc', { who: 'p', text: '在吗' });
  const f = path.join(tmp, 'brains', 'hc', 'brain.json');
  fs.writeFileSync(f, '{坏', 'utf8');
  brain.forgetCache('hc');
  brain.wakeLine('hc', { who: 'p', text: '在吗' });
  try {
    JSON.parse(fs.readFileSync(f, 'utf8'));
    pass += 1; console.log('  ✔ 自愈后 wake 就回写主档');
  } catch { fails.push('自愈回写: 主档仍是坏的'); console.log('  ✘ 自愈回写: 主档仍是坏的'); }
}

console.log('');
if (fails.length) {
  console.log('✘ ' + fails.length + ' 项失败：');
  for (const f of fails) console.log('  · ' + f);
  process.exit(1);
}
console.log('新功能深检 ✔（' + pass + '/' + pass + '）');

// 3.2.3 诊断可见性：认不出的手写特质 + observe 耗时。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-health-'));
const B = await import('../index.js');
const { dataChecks } = await import('../lib/checks.mjs');
const { sidebarHtml } = await import('../lib/panel.mjs');

B.configure({ dataDir: tmp });
B.createBrain({ id: 'h', cardText: '你是阿鱼，一条嘴硬的鲸鱼。\n性格：\n- 嘴硬\n- 说话=短句', cardName: '阿鱼' });

const b = B.exportBrain('h');
assert.ok((b.meta.traitHintsUnknown ?? []).some((x) => x.startsWith('说话=')), '认不出的特质没有落到 brain.meta');
const checks = dataChecks({ dataDir: tmp, id: 'h' });
assert.ok(checks.some((c) => c.key === 'trait-hints-unknown' && c.level === 'warn'), 'doctor 没把认不出的特质汇总成警告');
assert.ok(sidebarHtml(B, 'h').includes('人设提示'), '面板没显示人设提示');

B.observe('h', { who: 'A', text: '你好' });
const perf = B.exportBrain('h').meta.observePerf;
assert.ok(perf && perf.count >= 1, 'observe 没写耗时统计');
assert.ok(Number.isFinite(Number(perf.p95Ms)), 'observe 没算 P95');
const checks2 = dataChecks({ dataDir: tmp, id: 'h' });
assert.ok(checks2.some((c) => c.key === 'observe-perf'), 'doctor 没报 observe 耗时');
assert.ok(checks2.some((c) => c.key === 'memory-truth'), 'doctor 没报记忆真身');

// 数据目录旧名 FEIYU_HOME 要能当 FEIYU_DATA_DIR 用，不能再用错就丢。
const homeData = path.join(tmp, 'home-data');
const envOut = execFileSync(process.execPath, [
  '--input-type=module',
  '-e',
  "import { dataDir, dataDirSource } from './store.js'; console.log(dataDir() + '|' + dataDirSource());",
], {
  cwd: process.cwd(),
  env: { ...process.env, FEIYU_HOME: homeData, FEIYU_DATA_DIR: '' },
  encoding: 'utf8',
}).trim();
assert.ok(envOut.startsWith(homeData), 'FEIYU_HOME 没生效：' + envOut);
assert.ok(envOut.endsWith('env:FEIYU_HOME'), 'FEIYU_HOME 来源没标对：' + envOut);

// 记忆长大了，唤醒里要有一个可感知的小标记，但不把全部经历塞回去。
B.createBrain({ id: 'm', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
for (let i = 0; i < 4; i += 1) B.observe('m', { who: 'A', text: '今天一起看海 ' + i });
const memWake = B.wakeLine('m', { who: 'A', text: '看海' });
assert.ok(/记得 \d+ 条 · \d+ 年/.test(memWake), '唤醒记忆段没有数量标记');

// guiltOf 真的接进 feel：自己失信后 PAD 偏负，不是只在注释里。
B.createBrain({ id: 'g', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
B.virtueDeed('g', { kind: '失信', who: 'A' });
B.feel('g', { valence: 0, deedKind: '失信', who: 'A' });
assert.ok(Number(B.exportBrain('g').affect?.p ?? 0) < 0, '失信后的 feel 没产生内疚 PAD');

// 鱼自己的消息不能把“你答应过”记成她失信；isSelf 也要认。
B.createBrain({ id: 's', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
B.observe('s', { who: 'A', text: '你答应过我要来的', isSelf: true });
assert.ok(!(B.exportBrain('s').de?.ledger ?? []).some((d) => d.kind === '失信'), 'isSelf 消息被记成她失信');

// 不带 valence 的自动失信，也要能触发内疚 PAD（不能只在显式 feel 时才走）。
B.createBrain({ id: 'a', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });
B.observe('a', { who: 'A', text: '你答应过我要来的' });
assert.ok((B.exportBrain('a').de?.ledger ?? []).some((d) => d.kind === '失信'), '自动记账没记上');
assert.ok(Number(B.exportBrain('a').affect?.p ?? 0) < 0, '不带 valence 的自动失信没触发内疚 PAD');
assert.equal(B.exportBrain('a').affect?.mood, '心虚', '内疚没有落到心情');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 诊断可见性自检通过');

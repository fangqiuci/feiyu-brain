// 3.4.1：德行偏置接进行为链、面板卡片、DSH 自动推演预览。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.FEIYU_DISABLE_AUTO_LOOP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feiyu-341-'));
const B = await import('../index.js');
const { desireToReply } = await import('../core/desire.js');
const { expressiveness } = await import('../core/audience.js');
const { sidebarHtml } = await import('../lib/panel.mjs');

B.configure({ dataDir: tmp });
B.createBrain({ id: 't', cardText: '你是阿鱼，一条嘴硬的鲸鱼。', cardName: '阿鱼' });

// 德性会改“想不想回”和“愿意说多少”，不再只躺在 virtueState 里。
const cue = { traits: { 社交: 0.5 }, affect: { p: 0, d: 0.5 }, memory: null, text: '在吗', sender: 'A', relation: null, bond: null };
const warm = desireToReply({ ...cue, virtue: { loyalty: 1, pride: 0, restraint: 0 } });
const guarded = desireToReply({ ...cue, virtue: { loyalty: 0, pride: 1, restraint: 0 } });
assert.ok(warm.score > guarded.score, '德行没有影响意愿分数');
assert.ok(warm.factors.virtue > 0 && guarded.factors.virtue < 0, '意愿 factors 没显示德行偏置');
const v1 = expressiveness({ traits: { 社交: 0.5 }, affect: { p: 0, d: 0.5 }, virtue: { loyalty: 1 } });
const v2 = expressiveness({ traits: { 社交: 0.5 }, affect: { p: 0, d: 0.5 }, virtue: { pride: 1 } });
assert.ok(v1.verbosity > v2.verbosity, '德行没有影响表达倾向');

// 面板能看到德行/推演/胡思乱想。
try { B.virtueState('t'); } catch { /* 旧导出名兜底：wake 也会初始化 */ }
const html = sidebarHtml(B, 't');
for (const label of ['德行', '推演', '胡思乱想']) assert.ok(html.includes(label), '面板缺少 ' + label);
for (const label of ['诚信', '护短', '体面', '记恩', '克制', '底线']) assert.ok(html.includes(label), '面板德行缺少 ' + label);

// DSH 自动推演预览：不 commit，但能看到这一手。
const wake = B.wakeLine('t', { who: 'A', text: '你今天怎么这么烦' }, { autoFantasy: true });
assert.ok(wake.includes('【推演】'), '自动推演没有进唤醒');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 3.4.1 行为适配自检通过');

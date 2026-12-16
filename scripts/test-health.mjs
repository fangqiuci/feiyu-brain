// 3.2.3 诊断可见性：认不出的手写特质 + observe 耗时。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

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

fs.rmSync(tmp, { recursive: true, force: true });
console.log('✔ 诊断可见性自检通过');

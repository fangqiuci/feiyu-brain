// memoryV2 开关 / 回档工具。不发布，不碰旧 memory。
//
//   node scripts/memory-v2-ctl.mjs status
//   node scripts/memory-v2-ctl.mjs promote          # 过门才切 active（claims>=2 且召回不输旧 memory）
//   node scripts/memory-v2-ctl.mjs enable [--mode shadow|active] [--data <dir>] [--id default]
//   node scripts/memory-v2-ctl.mjs disable
//   node scripts/memory-v2-ctl.mjs drop
//   node scripts/memory-v2-ctl.mjs rollback <snapshot-name>
//
// enable 会先自动打快照；rollback 恢复整条鱼的 brain.json（不恢复年档/思维/日记）。

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { saveBrain } from '../store.js';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const dataDir = flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state'));
const id = flag('id', 'default');
const cmd = args.find((x) => !x.startsWith('--') && x !== flag('data') && x !== flag('id') && x !== flag('mode')) || 'status';

const B = await import(pathToFileURL(path.resolve('index.js')).href);
B.configure({ dataDir });
if (!B.hasBrain(id)) {
  console.error(`没有脑：${id}（${dataDir}）；先 feiyu_init，别让工具脚本替你出生默认卡。`);
  process.exit(1);
}
const brain = B.ensureBrain(id);
const M = await import(pathToFileURL(path.resolve('core/memory-v2.js')).href);
const I = await import(pathToFileURL(path.resolve('core/memory-v2-index.js')).href);

if (cmd === 'status') {
  const st = M.memoryV2Status(brain);
  // active 不是"开关一拨就换"，它要过两道门：claims 够、且召回不输旧 memory。
  // 这里只报第一道门，第二道门在 promote 时才跑（30 条评估，慢）。
  const gate = {
    claimsAtLeast2: (st.active ?? 0) >= 2,
    hint: (st.active ?? 0) >= 2
      ? 'claims 够了，跑 promote 看召回是否也够'
      : 'claims 还不够：claims 只从 feiyu_observe 的显式 facts 来；没有 facts 就一直停在 1 条',
  };
  console.log(JSON.stringify({ id, dataDir, brain: brain.id, card: brain.roleCard, ...st, activeReady: gate }, null, 2));
  process.exit(0);
}

if (cmd === 'promote') {
  // 我（12-09）对 active 的决定：
  //   不从 episode 自动抽 claim —— 自由文本抽事实会编，记忆宁缺毋滥；
  //   也不把门放宽 —— claims>=2 且 30 条评估召回不低于旧 memory，才允许 active。
  //   过不了就明说差多少，不假装能开。
  const st = M.memoryV2Status(brain);
  if (!st.enabled) {
    console.error('memoryV2 还没开；先 enable --mode shadow');
    process.exit(1);
  }
  if ((st.active ?? 0) < 2) {
    console.error(`拒绝 promote：claims 只有 ${st.active ?? 0} 条，active 要 >= 2。`);
    console.error('claims 只从 feiyu_observe 的显式 facts 来；先把明确的事实喂进去，别从聊天文本硬抽。');
    process.exit(2);
  }
  const casesFile = path.resolve('scripts', 'memory-cases-v2.json');
  const fs = await import('node:fs');
  const cases = JSON.parse(fs.readFileSync(casesFile, 'utf8'));
  let oldHits = 0;
  let v2Hits = 0;
  for (const c of cases) {
    const oldText = String(B.wakeLine(id, { text: c.cue }, { budget: 700 }) ?? '');
    const v2Text = String(B.wakeLine(id, { text: c.cue }, { budget: 700, memoryV2Mode: 'active' }) ?? '');
    if ((c.expect ?? []).some((x) => oldText.includes(x))) oldHits += 1;
    if ((c.expect ?? []).some((x) => v2Text.includes(x))) v2Hits += 1;
  }
  const report = { cases: cases.length, oldHits, v2Hits, claims: st.active ?? 0 };
  if (v2Hits < oldHits) {
    console.error(JSON.stringify({ ok: false, reason: 'active 召回不如旧 memory，不切', ...report }, null, 2));
    process.exit(3);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const snap = B.snapshotBrain(id, `before-memory-v2-active-${stamp}`);
  M.setMemoryV2(brain, { enabled: true, mode: 'active' });
  saveBrain(brain);
  console.log(JSON.stringify({ ok: true, snapshot: snap, mode: 'active', ...report }, null, 2));
  process.exit(0);
}

if (cmd === 'migrate') {
  const st = M.memoryV2Status(brain);
  if (!st.enabled) {
    console.error('memoryV2 还没开；先 enable --mode shadow');
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const snap = B.snapshotBrain(id, `before-memory-v2-migrate-${stamp}`);
  const r = M.seedFromLegacy(brain, { maxEventsPerPerson: 200 });
  saveBrain(brain);
  console.log(JSON.stringify({ ok: true, snapshot: snap, ...r, ...M.memoryV2Status(brain) }, null, 2));
  process.exit(0);
}

if (cmd === 'enable') {
  const mode = flag('mode', 'shadow');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const snap = B.snapshotBrain(id, `before-memory-v2-${stamp}`);
  M.setMemoryV2(brain, { enabled: true, mode });
  saveBrain(brain);
  console.log(JSON.stringify({ ok: true, snapshot: snap, mode, ...M.memoryV2Status(brain) }, null, 2));
  process.exit(0);
}

if (cmd === 'disable') {
  M.disableMemoryV2(brain);
  saveBrain(brain);
  console.log(JSON.stringify({ ok: true, ...M.memoryV2Status(brain) }, null, 2));
  process.exit(0);
}

if (cmd === 'drop') {
  const snap = B.snapshotBrain(id, `before-memory-v2-drop-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`);
  M.dropMemoryV2(brain);
  I.removeIndex();
  saveBrain(brain);
  console.log(JSON.stringify({ ok: true, snapshot: snap, ...M.memoryV2Status(brain) }, null, 2));
  process.exit(0);
}

if (cmd === 'rollback') {
  const name = args[args.indexOf('rollback') + 1] ?? '';
  if (!name) {
    console.error('用法：node scripts/memory-v2-ctl.mjs rollback <snapshot-name>');
    process.exit(1);
  }
  // 回档到 v2 之前的快照：先撤开关，再恢复 brain，避免恢复后又自动写影子层。
  M.dropMemoryV2(brain);
  I.removeIndex();
  const r = B.restoreBrain(id, name);
  console.log(JSON.stringify({ ok: r.ok !== false, ...r }, null, 2));
  process.exit(r.ok === false ? 1 : 0);
}

console.error('用法：status | promote | enable [--mode shadow|active] | migrate | disable | drop | rollback <snapshot-name>');
process.exit(1);

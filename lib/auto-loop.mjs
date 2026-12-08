// 轻量自主循环：不调模型，只做本地 tick。
//
// 每 60 秒：
//   pulse()        她自己冒念头
//   settleBrain()  每日结算（内部幂等）
//   learn-queue    宿主记录的草稿/终稿差 → learnTurn
// 启动一次：
//   registerPreset 能力表
//
// 设计成可拔：DSH 插件 apply 时启动一次；AstrBot/HTTP 不强行启动。

import fs from 'node:fs';
import path from 'node:path';
import { registerPreset } from './capabilities.mjs';

const GLOBAL_KEY = Symbol.for('feiyu.autoLoop.started');
const PRESETS = ['douyin', 'bilibili', 'xiaohongshu', 'zhihu', 'weibo', 'music', 'book', 'game', 'browser'];

function pickQueuePath(dataDir, id) {
  const env = String(process.env.FEIYU_LEARN_QUEUE ?? '').trim();
  if (env) return path.resolve(env);
  const candidates = [
    path.join(dataDir ?? '', 'learn-queue.jsonl'),
    path.join(dataDir ?? '', 'brains', id, 'learn-queue.jsonl'),
  ];
  for (const f of candidates) {
    try { if (fs.existsSync(f)) return f; } catch { /* 忽略 */ }
  }
  return candidates[0];
}

/** 消费宿主写的 learn-queue.jsonl；坏行不丢，留在文件里下次再试。 */
export function consumeLearnQueue(brain, { dataDir, id, log = () => {}, max = 80 } = {}) {
  // 宿主经常只传 id 不传 dataDir；这不代表“没有东西要学”，只代表路径丢了。
  // 优先用脑自己的数据目录，避免静默 consumed:0。
  const dir = dataDir || (typeof brain?.dataDir === 'function' ? brain.dataDir() : '') || '';
  const file = pickQueuePath(dir, id);
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return { ok: true, consumed: 0, skipped: 0, queue: file, missing: true }; }
  const lines = raw.split(/\r?\n/).filter((x) => x.trim());
  if (!lines.length) return { ok: true, consumed: 0, skipped: 0, queue: file };

  let consumed = 0;
  const keep = [];
  for (const line of lines) {
    if (consumed >= max) { keep.push(line); continue; }
    let it;
    try { it = JSON.parse(line); } catch { keep.push(line); continue; }
    const draft = String(it?.draft ?? '').trim();
    const final = String(it?.final ?? '').trim();
    if (!draft || !final || draft === final || draft.length > 2000 || final.length > 2000) {
      keep.push(line);
      continue;
    }
    try {
      brain.learnTurn(id, {
        draft: draft.slice(0, 600),
        final: final.slice(0, 600),
        scene: String(it?.scene ?? '').slice(0, 200),
        who: String(it?.who ?? '').slice(0, 80),
        model: String(it?.model ?? '').slice(0, 64),
      });
      consumed += 1;
    } catch (e) {
      log('[feiyu] learn-queue 消费失败：' + (e?.message ?? e));
      keep.push(line);
    }
  }
  try {
    if (keep.length) fs.writeFileSync(file, keep.join('\n') + '\n', 'utf8');
    else fs.rmSync(file, { force: true });
  } catch { /* 写不回就下次再读 */ }
  return { ok: true, consumed, skipped: keep.length, queue: file };
}

/** 跑一次 tick；导出给测试直接调用，不依赖定时器。 */
export function runAutoTick(brain, { dataDir, id, now = Date.now(), log = () => {} } = {}) {
  const out = {};
  // 没有脑/卡时绝不 ensureBrain：否则新用户第一次启动就被默认卡"出生"，
  // 之后 feiyu_init 会把她当成已有卡，自定义人设永远进不去。
  let exists = false;
  try { exists = typeof brain.hasBrain === 'function' ? brain.hasBrain(id) : true; } catch { exists = false; }
  if (!exists) return { ok: true, skipped: 'no-brain' };
  try {
    const b = brain.ensureBrain(id);
    b.meta = b.meta ?? {};
    if (!b.meta.autoPresetAt) {
      const r = registerPreset(PRESETS);
      b.meta.autoPresetAt = now;
      b.meta.autoPreset = r;
      out.capabilities = r.added ?? 0;
    }
  } catch (e) { log('[feiyu] 能力登记失败：' + (e?.message ?? e)); }

  try { out.pulse = brain.pulse(id, { scene: 'idle', now }); } catch (e) { log('[feiyu] pulse 失败：' + (e?.message ?? e)); }
  try { out.settle = brain.settleBrain(id, now); } catch (e) { log('[feiyu] settle 失败：' + (e?.message ?? e)); }

  // 22:00 后生成当天素材；只写一次，不覆盖她写的正文
  try {
    const d = new Date(now);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const b = brain.ensureBrain(id);
    b.meta = b.meta ?? {};
    if (d.getHours() >= 22 && b.meta.diaryNudge !== day) {
      const digest = brain.diaryDigest(id, day);
      if (digest?.text) {
        const dir = path.join(dataDir ?? '', 'brains', id, 'days');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${day}.md.digest.md`), String(digest.text), 'utf8');
        b.meta.diaryNudge = day;
        out.diary = day;
      }
    }
  } catch (e) { log('[feiyu] 日记素材失败：' + (e?.message ?? e)); }

  try { out.learn = consumeLearnQueue(brain, { dataDir, id, log }); } catch (e) { log('[feiyu] learn-queue 失败：' + (e?.message ?? e)); }
  return out;
}

/** DSH 进程内只启动一次；unref 不阻塞退出。 */
export function startAutoLoop(brain, { dataDir = '', id = 'default', intervalMs = 60000, log = () => {} } = {}) {
  if (globalThis[GLOBAL_KEY]) return { ok: true, already: true };
  globalThis[GLOBAL_KEY] = true;
  let stopped = false;
  const tick = () => { if (!stopped) runAutoTick(brain, { dataDir, id, log }); };
  const timer = setInterval(tick, Math.max(10000, intervalMs));
  try { timer.unref?.(); } catch { /* 忽略 */ }
  setTimeout(tick, 1000).unref?.();
  return { ok: true, stop: () => { stopped = true; clearInterval(timer); } };
}

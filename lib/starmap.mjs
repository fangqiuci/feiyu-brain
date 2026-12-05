// 星图彩蛋：构建节点、渲染可点开细节的 3D 星图、三次后永久销毁。
//
// 设计要点：
//   ① 打开入口不再只存在于 CLI —— index.js 暴露 starmapOpen，插件注册 feiyu_starmap
//   ② 销毁是「软标记」：只写 brain.meta.starMap.destroyed + 一个全局标记文件，
//      绝不改写源码（旧版把 scripts/starmap-easter.mjs 覆写成一行注释，升级/重装必踩）
//   ③ 全局标记放在数据目录根部：删掉某条鱼、重装插件都搬不走它 —— 三次就是三次

import fs from 'node:fs';
import path from 'node:path';
import { renderHtml } from './starmap-ui.mjs';
export { renderHtml };

export const PHRASES = ['超级大肥鱼星图', '大肥鱼星图'];
// 不包含单独的「星图」：群里任何人提一句星图都会触发，太滥

/** 去掉空白/标点后判断有没有念对暗号（模型转述时经常多几个字） */
export function heardPhrase(text) {
  const t = String(text ?? '').replace(/[\s，。！？、,.!?~～"'“”‘’]/g, '');
  if (!t) return false;
  return PHRASES.some((p) => t.includes(p));
}

export function normalizePhrase(text) {
  return String(text ?? '').replace(/[\s，。！？、,.!?~～"'“”‘’]/g, '');
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')
  .trim();
const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
};

const GROUP_NAME = {
  self: '她自己', trait: '性格', unit: '命题', concept: '概念',
  umbrella: '记忆伞', person: '人', thread: '惦记', want: '想要', topic: '话题',
};

/** 把一份 exportBrain 快照变成带细节的节点 */
export function buildNodes(b) {
  const nodes = [];
  const add = (label, group, r, w, detail) => {
    const l = esc(label);
    if (!l) return;
    nodes.push({ l, g: group, r: Number(r) || 0, w: Number(w) || 0.5, d: detail ?? {} });
  };

  const nar = String(b?.self?.narrativeText ?? b?.self?.narrative ?? '她');
  const selfTraits = Object.entries(b?.persona?.traits ?? {}).sort((x, y) => Number(y[1]) - Number(x[1])).slice(0, 4)
    .map(([k, v]) => `${k} ${Number(v).toFixed(2)}`);
  const selfRecent = (b?.memory?.episodes ?? []).slice(-4).reverse()
    .map((e) => `${e?.who ? e.who + '：' : ''}${clip(e?.what ?? e?.text ?? '', 56)}`).filter(Boolean);
  add(nar.slice(0, 14), 'self', 0, 1, {
    title: '她自己',
    lines: [
      `自述：${clip(nar, 220)}`,
      selfTraits.length ? `性格：${selfTraits.join(' · ')}` : '',
      ...selfRecent.map((x) => `记得：${x}`),
      `记忆：经历 ${(b?.memory?.episodes ?? []).length} 条 · 人 ${Object.keys(b?.memory?.impressions ?? {}).length} 个 · 命题 ${(b?.persona?.units ?? []).length} 条`,
    ].filter(Boolean),
  });

  for (const [k, v] of Object.entries(b?.persona?.traits ?? {})) {
    if (Number(v) < 0.3) continue;
    add(k, 'trait', 130, v, {
      title: `性格 · ${k}`,
      lines: [`强度：${Number(v).toFixed(2)}（0 完全不像 / 1 非常像）`, '来源：人设卡 + 长期漂移'],
    });
  }

  for (const u of (b?.persona?.units ?? []).slice(0, 14)) {
    add(String(u.text).slice(0, 9), 'unit', 190, u.weight ?? 0.5, {
      title: '命题',
      lines: [`原文：${clip(u.text, 200)}`, `权重：${Number(u.weight ?? 0.5).toFixed(2)}`],
    });
  }

  for (const [k, v] of Object.entries(b?.memory?.concepts ?? {}).slice(0, 10)) {
    add(k, 'concept', 190, 0.8, {
      title: `概念 · ${k}`,
      lines: [typeof v === 'object' ? `提及：${v.count ?? v.n ?? 1} 次` : `提及：${v}`],
    });
  }

  for (const u of (b?.memory?.umbrellas ?? []).slice(0, 8)) {
    const label = u?.who ?? u?.key ?? '?';
    add(label, 'umbrella', 190, 1, {
      title: `记忆伞 · ${label}`,
      lines: [
        `涉及 ${Array.isArray(u?.members) ? u.members.length : 0} 件事`,
        ...(Array.isArray(u?.members) ? u.members.slice(0, 5).map((m) => '· ' + clip(m?.what ?? m?.text ?? m, 60)) : []),
      ],
    });
  }

  for (const [k, v] of Object.entries(b?.memory?.impressions ?? {}).slice(0, 12)) {
    const c = Number(v?.count ?? 1);
    add(k, 'person', 190, Math.min(1.8, 0.5 + c / 40), {
      title: `人 · ${k}`,
      lines: [
        `打过 ${c} 次交道`,
        `最近一次：${v?.lastAt ? new Date(v.lastAt).toLocaleString('zh-CN') : '未知'}`,
        ...(Array.isArray(v?.traits) && v.traits.length ? [`印象：${v.traits.slice(0, 6).join('、')}`] : []),
      ],
    });
  }

  const EP = b?.memory?.episodes ?? [];
  const STOP = new Set(['在吗', '嗯', '哦', '好', '这个', '那个', '什么', '怎么', '今天', '现在', '然后', '可以', '不是', '就是', '没有', '一个', '一下']);
  const freq = new Map();
  const sample = new Map();
  for (const e of EP) {
    for (const w of String(e?.what ?? e?.text ?? '').split(/[^\u4e00-\u9fa5A-Za-z0-9]+/)) {
      const k = w.trim();
      if (k.length < 2 || k.length > 4 || STOP.has(k)) continue;
      freq.set(k, (freq.get(k) ?? 0) + 1);
      if (!sample.has(k)) sample.set(k, e?.what ?? e?.text ?? '');
    }
  }
  for (const [k, n] of [...freq.entries()].filter(([, n]) => n >= 2).sort((a, z) => z[1] - a[1]).slice(0, 14)) {
    add(k, 'topic', 260, Math.min(1.8, 0.5 + n / 12), {
      title: `话题 · ${k}`,
      lines: [`提过 ${n} 次`, `例如：${clip(sample.get(k), 90)}`],
    });
  }

  for (const t of (b?.memory?.threads ?? []).filter((x) => !x.closed).slice(0, 6)) {
    add(`惦记${String(t.topic).slice(0, 6)}`, 'thread', 220, t.weight ?? 0.6, {
      title: `惦记 · ${t.topic}`,
      lines: [
        `分量：${Number(t.weight ?? 0.6).toFixed(2)}`,
        t?.note ? `起因：${clip(t.note, 80)}` : '还没办完，也没放下',
      ],
    });
  }

  for (const w of (b?.memory?.wants ?? []).filter((x) => !x.approved).slice(0, 4)) {
    add(`想要${w.name}`, 'want', 220, 0.8, {
      title: `想要 · ${w.name}`,
      lines: [`分量：${Number(w.weight ?? 0.8).toFixed(2)}`, '还没得到'],
    });
  }

  /* 球面分布 */
  const BANDS = { topic: -55, self: 0, trait: 34, unit: 16, concept: 16, umbrella: 16, person: 16, thread: -30, want: -30 };
  const byGroup = new Map();
  for (const n of nodes) {
    if (!byGroup.has(n.g)) byGroup.set(n.g, []);
    byGroup.get(n.g).push(n);
  }
  for (const [g, list] of byGroup) {
    const band = ((BANDS[g] ?? 0) * Math.PI) / 180;
    list.forEach((n, i) => {
      const phi = (i / Math.max(1, list.length)) * Math.PI * 2 + (g === 'unit' ? 0.4 : 0);
      const th = band + ((i % 3) - 1) * 0.14;
      n.x0 = n.r * Math.cos(th) * Math.cos(phi);
      n.y0 = n.r * Math.sin(th);
      n.z0 = n.r * Math.cos(th) * Math.sin(phi);
    });
  }
  return nodes;
}

export const GROUP_COLOR = {
  self: '#9fdcff', trait: '#8ef0a8', unit: '#d6dbe6', concept: '#ffd166',
  umbrella: '#ff9ec4', person: '#7cc7ff', thread: '#c79bff', want: '#ff8b8b', topic: '#7ef0d8',
};

/* ── 全局销毁标记：删鱼、重装插件都带不走 ── */
export function markerPath(dataDir) {
  return path.join(dataDir, '.starmap-destroyed');
}
export function isDestroyedGlobal(dataDir) {
  try { return fs.existsSync(markerPath(dataDir)); } catch { return false; }
}
export function markDestroyedGlobal(dataDir, info = {}) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(markerPath(dataDir), JSON.stringify({ at: Date.now(), ...info }), 'utf8');
  } catch { /* 写不进就只靠脑里的标记 */ }
}

/* ── 名额令牌：用"独占创建"保证跨进程最多 max 次 ──
 *
 * 文件锁在 Windows 上并发时可能降级成无锁写，实测 6 个进程能同时"抢到第 1 次"。
 * 这里换成 O_EXCL 创建令牌文件：同名文件第二次创建必然失败，天然互斥，不用锁。
 */
export function takeUseToken(dataDir, brainId, max = 3) {
  const dir = path.join(dataDir, 'starmap', 'uses');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* 已存在 */ }

  const usedCount = () => {
    try {
      return fs.readdirSync(dir).filter((f) => f.startsWith(encodeURIComponent(brainId) + '-') && f.endsWith('.token')).length;
    } catch { return 0; }
  };

  for (let n = 1; n <= max; n += 1) {
    const f = path.join(dir, `${encodeURIComponent(brainId)}-${n}.token`);
    try {
      const fd = fs.openSync(f, 'wx');
      fs.writeSync(fd, String(Date.now()));
      fs.closeSync(fd);
      return { granted: true, used: n, left: Math.max(0, max - n), destroyed: n >= max };
    } catch (e) {
      if (e?.code === 'EEXIST') continue;
      // 写不进就退回计数（至少不会崩）
      break;
    }
  }
  const used = usedCount();
  return { granted: false, used, left: Math.max(0, max - used), destroyed: used >= max };
}

export function peekUseTokens(dataDir, brainId, max = 3) {
  const dir = path.join(dataDir, 'starmap', 'uses');
  let used = 0;
  try {
    used = fs.readdirSync(dir).filter((f) => f.startsWith(encodeURIComponent(brainId) + '-') && f.endsWith('.token')).length;
  } catch { used = 0; }
  return { used, left: Math.max(0, max - used), destroyed: used >= max };
}

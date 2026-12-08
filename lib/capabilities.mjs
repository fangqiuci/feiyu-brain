// 能力表：宿主有什么工具，脑就只知道这些。
//
// 这是 1.7 的核心转变——
//   1.6.x：脑子自己长嘴（say）和手（driver），于是跟宿主抢活。
//   1.7  ：脑子只输出**意图**，谁去执行由宿主决定。
//
// 好处：
//   · 不跟已有的 bot 抢「两套嘴」
//   · 不重复往 prompt 里塞「两套我是谁」
//   · 宿主装了什么工具，她就知道自己能干什么
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from '../store.js';
import { presetToCapability, PRESET_BUNDLES } from '../core/activities.js';

let currentId = 'default';
const CAP_FILE = () => path.join(dataDir(), 'capabilities-' + currentId + '.json');

function loadCaps() {
  // 2.4.2 之前是单文件 capabilities.json：升级后先搬一次，别让人白注册
  try {
    const legacyFile = path.join(dataDir(), 'capabilities.json');
    if (currentId === 'default' && registry.size === 0
      && !fs.existsSync(CAP_FILE()) && fs.existsSync(legacyFile)) {
      const obj = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
      for (const [k, v] of Object.entries(obj ?? {})) registry.set(k, v);
      persistCaps();
    }
  } catch { /* 迁移失败就按空的来 */ }
  try {
    const f = CAP_FILE();
    if (!fs.existsSync(f)) return;
    const obj = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const [k, v] of Object.entries(obj ?? {})) registry.set(k, v);
  } catch { /* 读不动就当空的 */ }
}

function persistCaps() {
  try {
    const f = CAP_FILE();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(Object.fromEntries(registry), null, 2), 'utf8');
  } catch { /* 写不动不影响内存 */ }
}


let registry = new Map();
const BY_BRAIN = new Map();
BY_BRAIN.set('default', registry);

/**
 * 注册一个能力。
 * @param {object} cap
 * @param {string} cap.name        宿主工具名，例如 send_message
 * @param {string} [cap.description]
 * @param {object} [cap.args]      参数说明（给模型看）
 */
export function registerCapability(cap = {}) {
  const name = String(cap.name ?? '').trim();
  if (!name) return { ok: false, reason: '能力要有名字' };
  registry.set(name, {
    name,
    description: String(cap.description ?? '').slice(0, 200),
    label: String(cap.label ?? ''),
    offers: (cap.offers && typeof cap.offers === 'object' && Object.keys(cap.offers).length) ? cap.offers : undefined,
    tags: Array.isArray(cap.tags) ? cap.tags.slice(0, 12) : [],
    args: cap.args && typeof cap.args === 'object' ? cap.args : {},
    // 这个工具能满足哪些需求（relax / pass_time / social / engage / rest / learn）
    // 不填就按名字猜
    satisfies: Array.isArray(cap.satisfies) ? cap.satisfies.slice(0, 6) : [],
    // 宿主可以说"做这件事分几步"（不声明就用内置模板）
    steps: Array.isArray(cap.steps) ? cap.steps.slice(0, 8) : [],
    actions: Array.isArray(cap.actions) ? cap.actions.slice(0, 12) : [],
  });
  persistCaps();
  return { ok: true, name, total: registry.size };
}

/** 一次注册一组常见软件（leisure / all / 逗号分隔的 key） */
export function registerPreset(names) {
  const raw = Array.isArray(names) ? names : String(names ?? '').split(/[,，\s]+/);
  const keys = raw.flatMap((x) => {
    const k = String(x ?? '').trim().toLowerCase();
    if (!k) return [];
    if (PRESET_BUNDLES[k]) return PRESET_BUNDLES[k];
    return [k];
  });
  const added = [];
  const skipped = [];
  for (const k of [...new Set(keys)]) {
    const cap = presetToCapability(k);
    if (!cap) { skipped.push(k); continue; }
    if (registry.has(cap.name)) { skipped.push(k); continue; }
    const r = registerCapability(cap);
    if (r.ok) added.push(k);
  }
  return { ok: added.length > 0, added, skipped, total: registry.size };
}

export function unregisterCapability(name) {
  const removed = registry.delete(String(name ?? ''));
  if (removed) persistCaps();
  return removed;
}

export function listCapabilities() {
  return [...registry.values()];
}

export function hasCapability(name) {
  return registry.has(String(name ?? ''));
}

export function clearCapabilities() {
  registry.clear();
  persistCaps();
}

/** 给模型看的一份清单（短） */
export function capabilityPrompt() {
  const list = listCapabilities();
  if (!list.length) return '';
  return list.map((c) => `- ${c.name}${c.description ? `：${c.description}` : ''}`).join('\n');
}


/** 切到某条鱼：能力表也跟着切（A 注册的工具 B 不该看得见） */
export function useBrain(id) {
  const next = String(id || 'default');
  if (next === currentId) return;
  currentId = next;
  if (!BY_BRAIN.has(next)) BY_BRAIN.set(next, new Map());
  registry = BY_BRAIN.get(next); // 换表，不清别人的
  loadCaps();
}

loadCaps();

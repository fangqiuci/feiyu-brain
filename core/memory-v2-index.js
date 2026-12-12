// memoryV2 的可选本地索引：零依赖倒排，后续可插 embedding。
//
// 索引是独立文件 memory-v2-index.json，不碰 brain，也不影响旧 memory。
// 默认不启用 active；先给 shadow / 评估用。

import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from '../store.js';
import { ensureMemoryV2, memoryV2Enabled } from './memory-v2.js';

export const INDEX_VERSION = 1;
const indexFile = () => path.join(dataDir() || '.', 'memory-v2-index.json');

export function tokenize(text = '') {
  const t = String(text ?? '').toLowerCase();
  const out = new Set();
  for (const w of t.match(/[a-z0-9_]{2,}/g) ?? []) out.add(w);
  const cn = t.replace(/[^\u4e00-\u9fff]+/g, '');
  for (let i = 0; i < cn.length - 1; i += 1) out.add(cn.slice(i, i + 2));
  return [...out];
}

export function buildIndex(brain) {
  const s = ensureMemoryV2(brain);
  const docs = [];
  const push = (id, kind, text, extra = {}) => {
    const toks = tokenize(text);
    if (toks.length) docs.push({ id, kind, text: String(text).slice(0, 240), tokens: toks, ...extra });
  };
  for (const c of Object.values(s.claims ?? {})) {
    if (c.status !== 'active') continue;
    push(`claim:${c.id}`, 'claim', `${c.subject} ${c.predicate} ${c.value}`, { claim: c });
  }
  for (const [who, p] of Object.entries(s.people ?? {})) {
    for (let i = 0; i < (p.events ?? []).length; i += 1) {
      const e = p.events[i];
      push(`event:${who}:${i}`, 'event', `${who} ${e.text}`, { who, at: e.at });
    }
  }
  const postings = Object.create(null);
  for (const d of docs) {
    for (const t of d.tokens) {
      if (!postings[t]) postings[t] = [];
      postings[t].push(d.id);
    }
  }
  return { version: INDEX_VERSION, builtAt: Date.now(), docs, postings };
}

export function saveIndex(index) {
  const f = indexFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(index), 'utf8');
  return f;
}

export function loadIndex() {
  try {
    const f = indexFile();
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch { return null; }
}

export function searchIndex(index, cue, { limit = 6 } = {}) {
  if (!index?.docs?.length) return [];
  const words = tokenize(cue);
  if (!words.length) return [];
  const byId = new Map(index.docs.map((d) => [d.id, d]));
  const scores = new Map();
  for (const w of words) {
    for (const id of index.postings?.[w] ?? []) {
      scores.set(id, (scores.get(id) ?? 0) + 1);
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id, score]) => ({ ...byId.get(id), score }))
    .filter((d) => d.text);
}

export function searchMemoryV2(brain, cue, { limit = 6 } = {}) {
  if (!memoryV2Enabled(brain)) return [];
  const s = ensureMemoryV2(brain);
  let index = loadIndex();
  // store 更新过的旧索引会漏掉新 claims/events；自动重建，失败则本次内存里重建。
  if (!index || Number(index.builtAt ?? 0) < Number(s.updatedAt ?? 0)) {
    index = buildIndex(brain);
    try { saveIndex(index); } catch { /* 读不到就每次重建 */ }
  }
  return searchIndex(index, cue, { limit });
}

/**
 * 可选语义索引：embed 是调用方注入的 async 函数，输入 string[]，输出 number[][]。
 * 不配置就永远不联网，仍走零依赖倒排。
 */
export async function buildEmbeddingIndex(brain, { embed, model = 'external' } = {}) {
  const index = buildIndex(brain);
  if (typeof embed !== 'function') return index;
  const vectors = await embed(index.docs.map((d) => d.text));
  if (!Array.isArray(vectors) || vectors.length !== index.docs.length) {
    throw new Error('embedder 返回的向量数量不对');
  }
  index.docs = index.docs.map((d, i) => ({ ...d, vector: vectors[i] }));
  index.embedding = { model, dim: vectors[0]?.length ?? 0 };
  index.builtAt = Date.now();
  return index;
}

export async function searchEmbeddingIndex(index, cue, { embed, limit = 6 } = {}) {
  if (typeof embed !== 'function' || !index?.docs?.some((d) => Array.isArray(d.vector))) {
    return searchIndex(index, cue, { limit });
  }
  const [qv] = await embed([cue]);
  if (!Array.isArray(qv)) return searchIndex(index, cue, { limit });
  const dot = (a, b) => {
    let s = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) s += a[i] * b[i];
    return s;
  };
  const norm = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0)) || 1;
  return index.docs
    .filter((d) => Array.isArray(d.vector))
    .map((d) => ({ ...d, score: dot(qv, d.vector) / (norm(qv) * norm(d.vector)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export async function searchMemoryV2Semantic(brain, cue, { embed, limit = 6 } = {}) {
  if (!memoryV2Enabled(brain) || typeof embed !== 'function') return searchMemoryV2(brain, cue, { limit });
  let index = loadIndex();
  const s = ensureMemoryV2(brain);
  if (!index || !index.docs?.some((d) => Array.isArray(d.vector)) || Number(index.builtAt ?? 0) < Number(s.updatedAt ?? 0)) {
    index = await buildEmbeddingIndex(brain, { embed, model: 'external' });
    try { saveIndex(index); } catch { /* 忽略 */ }
  }
  return searchEmbeddingIndex(index, cue, { embed, limit });
}

export function indexStatus() {
  const f = indexFile();
  if (!fs.existsSync(f)) return { exists: false, docs: 0, builtAt: 0 };
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    return { exists: true, docs: j.docs?.length ?? 0, builtAt: j.builtAt ?? 0, version: j.version };
  } catch { return { exists: false, docs: 0, builtAt: 0 }; }
}

export function removeIndex() {
  try { fs.rmSync(indexFile(), { force: true }); } catch { /* 忽略 */ }
}

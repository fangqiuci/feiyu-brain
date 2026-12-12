// 档案层：10 年窗口外的旧年份，按年索引 + 按需加载。
//
// 目标：不把 150 年的经历全读进内存，也不让 10 年前的事“永远想不起来”。
//
//   years/2019.jsonl      原文（只追加）
//   years/2019.idx.json   词 → 该年经历 id 的索引（第一次查时构建）
//
// 查询：cue 的词 → 扫窗口外年份的 idx → 命中的年份才读 jsonl → 返回候选经历。
// 只读，不改年档、不改老化、不改 brain.json。

import fs from 'node:fs';
import path from 'node:path';
import { brainDir, readYear, yearsDir, episodeWindow } from '../store.js';

const DAY = 24 * 60 * 60 * 1000;
const IDX_VERSION = 1;
const MAX_TERMS_PER_ROW = 48;
const MAX_IDS_PER_TERM = 800;

const idxCache = new Map();  // `${id}:${year}` -> { count, terms }
const rowCache = new Map();  // `${id}:${year}` -> rows（LRU 3）

function clampYear(y) {
  const n = Number(y);
  return Number.isFinite(n) && n > 1900 && n < 3000 ? Math.floor(n) : 0;
}

function yearOf(at) {
  const t = Number(at);
  return Number.isFinite(t) && t > 0 ? new Date(t).getFullYear() : 0;
}

/** 中文二元组 + 英文/数字词 + 人名 */
function termsOf(text, who = '') {
  const out = new Set();
  const s = String(text ?? '').toLowerCase();
  const clean = s.replace(/[\s，。；、！？,.!?;:"'（）()【】「」\[\]]/g, '');
  for (let i = 0; i < clean.length - 1; i += 1) {
    const g = clean.slice(i, i + 2);
    if (/^[\u4e00-\u9fa5]{2}$/.test(g)) out.add(g);
  }
  for (const w of s.match(/[a-z0-9_]{2,}/g) ?? []) out.add(w);
  const name = String(who ?? '').trim().toLowerCase();
  if (name) out.add(name);
  return [...out].slice(0, MAX_TERMS_PER_ROW);
}

function idxFile(id, year) {
  return path.join(yearsDir(id), `${year}.idx.json`);
}

function readIdx(id, year) {
  const key = `${id}:${year}`;
  const hit = idxCache.get(key);
  if (hit) return hit;
  try {
    const j = JSON.parse(fs.readFileSync(idxFile(id, year), 'utf8'));
    if (j?.version === IDX_VERSION && j.terms) {
      idxCache.set(key, j);
      if (idxCache.size > 24) idxCache.delete(idxCache.keys().next().value);
      return j;
    }
  } catch { /* 没索引 */ }
  return null;
}

function writeIdx(id, year, idx) {
  try {
    fs.mkdirSync(yearsDir(id), { recursive: true });
    const tmp = idxFile(id, year) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(idx), 'utf8');
    fs.renameSync(tmp, idxFile(id, year));
    idxCache.set(`${id}:${year}`, idx);
    return true;
  } catch { return false; }
}

/** 构建某一年的索引（幂等；已有且条数没变就复用） */
export function ensureYearIndex(id, year, { force = false } = {}) {
  const y = clampYear(year);
  if (!y) return null;
  const rows = readYear(id, y);
  if (!rows.length) return null;
  const old = readIdx(id, y);
  if (!force && old && Number(old.count) >= rows.length) return old;
  const terms = Object.create(null);
  for (const e of rows) {
    const idText = String(e?.id ?? '');
    if (!idText) continue;
    for (const term of termsOf(`${e?.what ?? ''} ${e?.who ?? ''}`, e?.who ?? '')) {
      if (!terms[term]) terms[term] = [];
      if (terms[term].length < MAX_IDS_PER_TERM) terms[term].push(idText);
    }
  }
  const idx = { version: IDX_VERSION, year: y, count: rows.length, builtAt: Date.now(), terms };
  writeIdx(id, y, idx);
  return idx;
}

function readRowsCached(id, year) {
  const key = `${id}:${year}`;
  if (rowCache.has(key)) {
    const rows = rowCache.get(key);
    rowCache.delete(key);
    rowCache.set(key, rows);
    return rows;
  }
  const rows = readYear(id, year);
  rowCache.set(key, rows);
  if (rowCache.size > 3) rowCache.delete(rowCache.keys().next().value);
  return rows;
}

/**
 * 查窗口外的旧档案。
 * @returns {Array} 命中的经历（最多 maxIds 条，按时间从新到旧）
 */
export function queryArchive(id, cue = {}, { now = Date.now(), maxYears = 3, maxIds = 20, windowDays = episodeWindow() } = {}) {
  try {
    const shards = readShards(id);
    if (!shards) return [];
    const cutoff = now - Math.max(1, Number(windowDays) || 3650) * DAY;
    const years = Object.keys(shards)
      .map((y) => Number(y))
      .filter((y) => Number.isFinite(y) && Number(shards[y]?.to ?? 0) < cutoff);
    if (!years.length) return [];

    const cueText = String(cue?.text ?? cue?.words?.join?.(' ') ?? '');
    const terms = new Set(termsOf(cueText, cue?.who ?? ''));
    if (cue?.words) for (const w of cue.words) for (const t of termsOf(w)) terms.add(t);
    if (!terms.size) return [];

    const yearScore = new Map();
    for (const y of years) {
      const idx = readIdx(id, y) ?? ensureYearIndex(id, y);
      if (!idx) continue;
      let score = 0;
      for (const t of terms) {
        const ids = idx.terms?.[t];
        if (ids?.length) score += Math.min(ids.length, 20);
      }
      if (score > 0) yearScore.set(y, score);
    }
    if (!yearScore.size) return [];

    const pickedYears = [...yearScore.entries()].sort((a, b) => b[1] - a[1]).slice(0, Math.max(1, maxYears)).map(([y]) => y);
    const seen = new Set();
    const out = [];
    for (const y of pickedYears) {
      const rows = readRowsCached(id, y);
      for (const e of rows) {
        const idText = String(e?.id ?? '');
        if (!idText || seen.has(idText)) continue;
        const hay = `${e?.what ?? ''} ${e?.who ?? ''}`.toLowerCase();
        if (![...terms].some((t) => hay.includes(t))) continue;
        seen.add(idText);
        out.push(e);
      }
    }
    out.sort((a, b) => Number(b?.at ?? 0) - Number(a?.at ?? 0));
    return out.slice(0, Math.max(1, maxIds)).map((e) => ({ ...e, _archive: true }));
  } catch { return []; }
}

function readShards(id) {
  try {
    const p = path.join(brainDir(id), 'brain.json');
    const b = JSON.parse(fs.readFileSync(p, 'utf8'));
    const s = b?.memory?.shards;
    return s && typeof s === 'object' ? s : null;
  } catch { return null; }
}

/** 测试/热更新用：清掉索引与旧年档缓存 */
export function clearArchiveCache() {
  idxCache.clear();
  rowCache.clear();
}

/** 只读状态，给 status/体检用 */
export function archiveStatus(id) {
  const shards = readShards(id) ?? {};
  const years = Object.keys(shards).map(Number).filter(Boolean);
  const cut = Date.now() - episodeWindow() * DAY;
  const old = years.filter((y) => Number(shards[y]?.to ?? 0) < cut);
  let indexed = 0;
  for (const y of old) if (readIdx(id, y)) indexed += 1;
  return { years: years.length, oldYears: old.length, indexed };
}

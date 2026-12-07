// memU → feiyu-brain 记忆迁移
//
// memU 当前本地存储（NevaMind-AI/memU）大致是：
//   memu_recall_files(id, name, description, content, track, created_at, updated_at, ...)
//   memu_recall_file_segments(id, recall_file_id, text, track, created_at, updated_at, ...)
//   memu_resources(id, url, local_path, caption, track, ...)
//
// 它和鱼脑不是同一种东西：
//   memU 是“文件/片段”库；鱼脑是 episode + 卡片 + 印象 + 命题权重。
// 所以这里不假装能还原人格权重，只做能确定的事：
//   - 时间、memU id、track、分数/权重、说话人（源里有才留）全部保留
//   - 长内容切成 <=140 字的 episode（鱼脑单条上限），同源多片共享 sourceKey 前缀
//   - 去重按 sourceKey；重复导入不会长两遍
//   - 默认 dry-run，先看报告再写

import fs from 'node:fs';
import path from 'node:path';

const MAX_WHAT = 140;

function clamp01(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0.5;
  return Math.max(0, Math.min(1, x));
}

function parseTime(value, fallback = Date.now()) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number') {
    if (value > 1e15) return Math.floor(value / 1000); // µs
    if (value > 1e12) return Math.floor(value); // ms
    return Math.floor(value * 1000); // s
  }
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return parseTime(Number(s), fallback);
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : fallback;
}

function firstString(...values) {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function chunkText(text, max = MAX_WHAT) {
  const s = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!s) return [];
  if (s.length <= max) return [s];
  const out = [];
  let buf = '';
  for (const para of s.split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    if (p.length > max) {
      if (buf) { out.push(buf); buf = ''; }
      for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
      continue;
    }
    if (buf && (buf + '\n' + p).length > max) { out.push(buf); buf = p; }
    else buf = buf ? `${buf}\n${p}` : p;
  }
  if (buf) out.push(buf);
  return out;
}

function pickSpeaker(row = {}) {
  return firstString(
    row.who, row.speaker, row.sender, row.sender_name,
    row.user_name, row.user,
    // 不把 user_id 当“谁说的”：它通常只是分区/账号，不是对话里的称呼
    row.metadata?.who, row.metadata?.speaker, row.metadata?.sender,
  );
}

function pickWeight(row = {}) {
  const raw = row.weight ?? row.score ?? row.confidence ?? row.importance_score ?? row.metadata?.weight ?? row.metadata?.score;
  return raw === undefined ? 0.5 : clamp01(raw);
}

function pickImportance(row = {}) {
  if (row.important === true || row.importance === true) return true;
  if (String(row.importance ?? '').toLowerCase() === 'high') return true;
  return pickWeight(row) >= 0.75;
}

function pickText(row = {}) {
  if (Array.isArray(row.segments)) {
    const text = row.segments.map((s) => firstString(s?.text, s?.content)).filter(Boolean).join('\n');
    if (text) return text;
  }
  return firstString(
    row.text, row.memory, row.content, row.description, row.what,
    row.caption, row.metadata?.text, row.metadata?.memory,
  );
}

function normalizeRow(row, { index = 0, source = 'memu', fallbackWho = '', fallbackAt = Date.now() } = {}) {
  const text = pickText(row);
  if (!text) return [];
  const at = parseTime(row.created_at ?? row.createdAt ?? row.at ?? row.time ?? row.timestamp ?? row.updated_at ?? row.updatedAt, fallbackAt);
  const weight = pickWeight(row);
  const importance = pickImportance(row);
  const who = pickSpeaker(row) || fallbackWho;
  const originalId = firstString(row.id, row.memory_id, row.file_id, row.uuid) || `row-${index}`;
  const track = firstString(row.track, row.kind, row.type) || 'memory';
  const name = firstString(row.name, row.title, row.caption);
  const chunks = chunkText(text);
  return chunks.map((what, i) => ({
    what,
    who,
    at,
    feel: firstString(row.feel, row.mood, row.emotion_label),
    mood: firstString(row.mood, row.feel),
    weight,
    importance,
    longTerm: Boolean(row.longTerm ?? row.long_term ?? importance),
    sourceKey: `${source}:${originalId}${chunks.length > 1 ? `#${i}` : ''}`,
    via: source,
    memu: {
      id: originalId,
      name,
      track,
      chunk: chunks.length > 1 ? i : undefined,
      chunks: chunks.length > 1 ? chunks.length : undefined,
      weight,
      originalAt: at,
    },
  }));
}

function rowsFromJson(json) {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== 'object') return [];
  for (const key of ['memories', 'results', 'recall_files', 'items', 'data', 'records']) {
    if (Array.isArray(json[key])) return json[key];
  }
  if (json.memory && typeof json.memory === 'object') return rowsFromJson(json.memory);
  return [json];
}

export function collectFromJson(json, opts = {}) {
  const rows = rowsFromJson(json);
  return rows.flatMap((row, i) => normalizeRow(row, { ...opts, index: i }));
}

/** 当前 memU SQLite schema；旧表/泛化表也尽量按列名兜底。 */
export async function collectFromSqlite(dbPath, opts = {}) {
  if (!fs.existsSync(dbPath)) throw new Error(`找不到 memU 数据库：${dbPath}`);
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    throw new Error('当前 Node 不支持 node:sqlite；请用 Node >= 22.5，或从 memU 导出 JSON 后用 --json');
  }
  const db = new sqlite.DatabaseSync(dbPath, { readOnly: true });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    const out = [];
    if (tables.includes('memu_recall_files')) {
      const files = db.prepare('SELECT * FROM memu_recall_files').all();
      const segTable = tables.includes('memu_recall_file_segments') ? 'memu_recall_file_segments' : null;
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        let segments = [];
        if (segTable) {
          try { segments = db.prepare(`SELECT * FROM ${segTable} WHERE recall_file_id = ?`).all(file.id); } catch { segments = []; }
        }
        const joined = segments.length
          ? segments.map((s) => s.text).filter(Boolean).join('\n')
          : '';
        const row = {
          ...file,
          text: joined || file.content || file.description,
          // segments 的 created_at 可能比文件晚；用文件时间作为这一组的锚
          created_at: file.created_at,
          updated_at: file.updated_at,
          track: file.track ?? 'memory',
          segments: segments.map((s) => ({ text: s.text })),
        };
        out.push(...normalizeRow(row, { ...opts, index: i, source: 'memu-sqlite' }));
      }
    } else {
      // 泛化：优先 memories / memory 表，其次任意含 text/content 的表
      const candidate = tables.find((t) => /^(memories|memory|memu_memories|items)$/i.test(t))
        ?? tables.find((t) => {
          try {
            const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
            return cols.some((c) => /^(text|content|memory)$/.test(c));
          } catch { return false; }
        });
      if (!candidate) throw new Error(`memU 库里没有可识别的记忆表；找到：${tables.join(', ')}`);
      const rows = db.prepare(`SELECT * FROM ${candidate}`).all();
      out.push(...rows.flatMap((row, i) => normalizeRow(row, { ...opts, index: i, source: 'memu-sqlite' })));
    }
    return out;
  } finally {
    db.close();
  }
}

export function summarize(episodes = [], sourceInfo = {}) {
  const ats = episodes.map((e) => e.at).filter((t) => t > 0).sort((a, b) => a - b);
  const people = [...new Set(episodes.map((e) => e.who).filter(Boolean))];
  const weighted = episodes.filter((e) => Number.isFinite(e.weight)).length;
  const important = episodes.filter((e) => e.importance).length;
  return {
    ok: true,
    source: sourceInfo,
    episodes: episodes.length,
    people: people.length,
    names: people.slice(0, 20),
    weighted,
    important,
    missingWho: episodes.filter((e) => !e.who).length,
    span: ats.length ? {
      from: new Date(ats[0]).toISOString(),
      to: new Date(ats[ats.length - 1]).toISOString(),
    } : null,
  };
}

export function importMemu(brain, id, episodes, { dryRun = true, source = 'memu' } = {}) {
  const report = summarize(episodes, { source, dryRun });
  if (dryRun) return report;
  const r = brain.importEpisodes(id, episodes, { source: 'import' });
  return { ...report, ...r, dryRun: false };
}

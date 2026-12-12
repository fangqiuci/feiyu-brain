// memoryV2 本地倒排索引：build / status。
// 不发布；索引文件独立于 brain。
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] ?? '') : fallback;
};
const has = (name) => args.includes('--' + name);
const dataDir = flag('data', process.env.FEIYU_DATA_DIR || path.join(process.cwd(), 'state'));
const id = flag('id', 'default');
const cmd = args.find((x) => !x.startsWith('--') && x !== flag('data') && x !== flag('id') && x !== flag('mode')) || 'status';

async function embedTexts(texts) {
  const url = process.env.FEIYU_EMBED_URL || '';
  if (!url) throw new Error('缺 FEIYU_EMBED_URL（OpenAI 兼容 /v1/embeddings）');
  if (!/^https?:\/\//.test(url)) throw new Error('FEIYU_EMBED_URL 必须是 http(s)');
  const model = process.env.FEIYU_EMBED_MODEL || 'text-embedding-3-small';
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(process.env.FEIYU_EMBED_KEY ? { authorization: `Bearer ${process.env.FEIYU_EMBED_KEY}` } : {}),
    },
    body: JSON.stringify({ model, input: texts }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`embedding HTTP ${r.status}: ${text.slice(0, 200)}`);
  const j = JSON.parse(text);
  const rows = Array.isArray(j?.data) ? [...j.data].sort((a, b) => Number(a.index) - Number(b.index)) : [];
  if (rows.length !== texts.length) throw new Error('embedding 返回数量不对');
  return rows.map((x) => x.embedding);
}

const B = await import(pathToFileURL(path.resolve('index.js')).href);
const M = await import(pathToFileURL(path.resolve('core/memory-v2.js')).href);
const I = await import(pathToFileURL(path.resolve('core/memory-v2-index.js')).href);
B.configure({ dataDir });
if (!B.hasBrain(id)) {
  console.error(`没有脑：${id}（${dataDir}）`);
  process.exit(1);
}
const brain = B.ensureBrain(id);

if (cmd === 'build') {
  if (!M.memoryV2Enabled(brain)) {
    console.error('memoryV2 没开；先 enable --mode shadow');
    process.exit(1);
  }
  const index = has('embed')
    ? await I.buildEmbeddingIndex(brain, { embed: embedTexts, model: process.env.FEIYU_EMBED_MODEL || 'external' })
    : I.buildIndex(brain);
  const file = I.saveIndex(index);
  console.log(JSON.stringify({ ok: true, file, docs: index.docs.length, embed: Boolean(index.embedding), builtAt: index.builtAt }, null, 2));
  process.exit(0);
}
if (cmd === 'query') {
  const cue = flag('q', args[args.indexOf('query') + 1] ?? '');
  if (!cue) {
    console.error('用法：query <cue> [--embed]');
    process.exit(1);
  }
  const index = I.loadIndex() || I.buildIndex(brain);
  const rows = has('embed')
    ? await I.searchEmbeddingIndex(index, cue, { embed: embedTexts, limit: 6 })
    : I.searchIndex(index, cue, { limit: 6 });
  console.log(JSON.stringify({ cue, rows: rows.map((x) => ({ score: x.score, kind: x.kind, text: x.text })) }, null, 2));
  process.exit(0);
}
if (cmd === 'status') {
  console.log(JSON.stringify({ id, dataDir, ...I.indexStatus() }, null, 2));
  process.exit(0);
}
console.error('用法：build [--embed] | query <cue> [--embed] | status');
process.exit(1);

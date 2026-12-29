import { mergeThinking } from './core/thinking.js';
import { gzipSync, gunzipSync } from 'node:zlib';
// 落盘：<dataDir>/brains/<id>/ 下的一组 JSON。
//
// 发布成包之后，路径不能写死到仓库里——宿主可能是任意目录。
// 优先级：setDataDir() > 环境变量 FEIYU_DATA_DIR > FEIYU_HOME > 用户目录（装进 node_modules 时）> 仓库 state/

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** 包所在仓库根（老用法：桥接同目录）。发布后可能指向 node_modules，只作兜底。 */
export const ROOT = path.resolve(HERE, '..', '..');

/**
 * 装进 node_modules 时，ROOT 会指到 node_modules 里面——
 * 数据写进去等于：升级/重装就丢，而且常常是只读。
 * 这时改用用户目录。仓库内开发（不在 node_modules 里）保持原行为。
 */
// 判的是"包自己"在不在 node_modules 里（HERE），不是它上面两层的仓库根（ROOT）。
// 之前用 ROOT 判，装进 node_modules/feiyu-brain 时 ROOT 是项目根，永远判不出来，
// 结果数据写到 项目/state 而不是 ~/.feiyu-brain。
const IN_NODE_MODULES = /[\\/]node_modules[\\/]/.test(HERE);
const USER_FALLBACK = path.join(os.homedir(), '.feiyu-brain');

function defaultDataRoot() {
  const userState = path.join(USER_FALLBACK, 'state');
  if (IN_NODE_MODULES) return userState;
  // 仓库内开发：**仓库里已经有脑**才继续用仓库的 state（别搬家）；
  // 否则用用户目录 —— 不能因为"从哪个目录启动 / 路径有没有符号链接"就换一条鱼。
  // 这是真事：qq-bridge 的 plugins 是 junction，同一份代码从 C: 启动和从 D: 启动
  // 会 resolve 出两个 ROOT，于是凭空多出一个空脑，用户看到的就是"记忆没了"。
  const repoState = path.join(ROOT, 'state');
  try {
    const brains = path.join(repoState, 'brains');
    if (fs.existsSync(brains) && fs.readdirSync(brains).length) return repoState;
  } catch { /* 读不到就走用户目录 */ }
  return userState;
}

/** 还有哪些别的数据目录里躺着鱼（多半是路径/符号链接漂出来的第二条） */
function canonicalPath(p) {
  try {
    return fs.realpathSync.native ? fs.realpathSync.native(p) : fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

function samePath(a, b) {
  const A = canonicalPath(a);
  const B = canonicalPath(b);
  return process.platform === 'win32' ? A.toLowerCase() === B.toLowerCase() : A === B;
}

export function otherBrainRoots() {
  const cands = [path.join(USER_FALLBACK, 'state'), path.join(ROOT, 'state')];
  const seen = new Set();
  const out = [];
  for (const c of cands) {
    const r = path.resolve(c);
    // junction / symlink 可能把两个路径指向同一个物理目录（本机就是
    // ~/.feiyu-brain/state -> qq-bridge/state）。只比字符串会把同一条鱼
    // 误报成"另外还有一条鱼"，所以这里必须按真实路径去重。
    if (samePath(r, dataRoot)) continue;
    const key = process.platform === 'win32' ? canonicalPath(r).toLowerCase() : canonicalPath(r);
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const d = path.join(r, 'brains');
      if (!fs.existsSync(d)) continue;
      const ids = fs.readdirSync(d).filter((id) => fs.existsSync(path.join(d, id, 'brain.json')));
      if (ids.length) out.push({ root: r, brains: ids });
    } catch { /* 某个候选读不到就算了 */ }
  }
  return out;
}

function defaultRoleRoot() {
  return IN_NODE_MODULES ? path.join(USER_FALLBACK, 'roles') : path.join(ROOT, 'roles');
}

const ENV_DATA_DIR = process.env.FEIYU_DATA_DIR || process.env.FEIYU_HOME || '';
let dataRoot = ENV_DATA_DIR
  ? path.resolve(ENV_DATA_DIR)
  : defaultDataRoot();
// 数据目录来源：env / explicit / 默认的 repo 或 user-home。
// 以前没有记 explicit，宿主显式传 dataDir 时还会显示成 default:user-home。
let dataSource = process.env.FEIYU_DATA_DIR ? 'env' : process.env.FEIYU_HOME ? 'env:FEIYU_HOME' : 'default';

let roleRoot = process.env.FEIYU_ROLE_DIR
  ? path.resolve(process.env.FEIYU_ROLE_DIR)
  : defaultRoleRoot();

/** 宿主指定数据目录（推荐显式设置，别依赖包位置）。 */
export function setDataDir(dir, source = 'explicit') {
  dataRoot = path.resolve(dir);
  dataSource = source;
}

export function dataDir() {
  return dataRoot;
}

/** 数据目录是从哪来的：env / explicit / default */
export function dataDirSource() {
  if (dataSource === 'explicit') return 'explicit';
  if (process.env.FEIYU_DATA_DIR) return 'env:FEIYU_DATA_DIR';
  if (process.env.FEIYU_HOME) return 'env:FEIYU_HOME';
  if (IN_NODE_MODULES) return 'default:user-home';
  try {
    const brains = path.join(ROOT, 'state', 'brains');
    if (fs.existsSync(brains) && fs.readdirSync(brains).length) return 'default:repo';
  } catch { /* 忽略 */ }
  return 'default:user-home';
}

/** 装进 node_modules 且在写包里——这是要报警的情况 */
export function isDataDirInsidePackage() {
  // "在包里"只能跟包目录（HERE）比。以前跟 ROOT（包上面两层）比，
  // 安装后 ROOT 是项目根，几乎任何路径都算"在包里"，误报。
  const root = HERE;
  return dataRoot === root || dataRoot.startsWith(root + path.sep);
}

/** 宿主指定角色卡目录（roles/<名字>.md）。 */
export function setRoleDir(dir) {
  roleRoot = path.resolve(dir);
}

export function roleDir() {
  return roleRoot;
}

export function brainsDir() {
  return path.join(dataRoot, 'brains');
}

/** 兼容老代码：以前是常量，现在是函数。 */
export const STATE_DIR = dataRoot;
export const BRAINS_DIR = brainsDir();

/** 脑 id：只允许安全字符，禁止路径分隔符 / .. / Windows 保留名 */
export function assertSafeBrainId(id) {
  // 统一去掉首尾空白：否则 "default " 会在磁盘上生出第二个目录，
  // Windows 还会把它当 "default" 打开 —— 看起来像"鱼丢了两天记忆"，其实是两条鱼。
  const v = String(id ?? '').trim();
  if (!v) throw new Error('脑 id 不能为空');
  if (v.length > 80) throw new Error('脑 id 太长（最多 80 字符）');
  if (v === '.' || v === '..' || /[\\/]/.test(v) || v.includes('\0')) {
    throw new Error('脑 id 不能包含路径分隔符或 ..（收到：' + v + '）');
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(v)) {
    throw new Error('脑 id 不能用 Windows 保留名（收到：' + v + '）');
  }
  return v;
}

export function brainDir(id) {
  return path.join(brainsDir(), assertSafeBrainId(id));
}

/** 人设卡指纹：卡变了，冷启动的两难才重生成 */
export function cardHash(text) {
  let h = 5381;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

export function thinkingFile(id) {
  return path.join(brainDir(id), 'thinking.json');
}

export function readThinkingFile(id) {
  const main = thinkingFile(id);
  for (const [i, f] of [main, main + '.bak'].entries()) {
    try {
      const raw = fs.readFileSync(f, 'utf8');
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        // 主档坏了，用备份救回来时顺手写回主档，别让它在磁盘上一直坏着
        if (i === 1) { try { writeJsonAtomic(main, obj); } catch { /* 写不回也不影响这次读 */ } }
        return obj;
      }
    } catch { /* 试下一个 */ }
  }
  return null;
}

/** 写思维库：先备份旧档，再原子写；失败不影响主流程 */
export function writeThinkingFile(id, thinking, { merge = false, before = null } = {}) {
  try {
    const file = thinkingFile(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const doWrite = () => {
      let out = thinking;
      const disk = readJson(file, null);
      if (merge) {
        if (disk && disk.v === 1) out = mergeThinking(disk, thinking);
        // 计数器按"本次增量"合并：10 个进程各学 1 轮，磁盘上应该是 10，不是 1
        if (before && disk && out?.metrics) {
          const pre = before ?? {};
          const now = thinking.metrics ?? {};
          for (const [k, v] of Object.entries(now)) {
            if (typeof v !== 'number') continue;
            const d = v - Number(pre[k] ?? 0);
            if (!d) continue;
            out.metrics[k] = Math.max(0, Number(disk?.metrics?.[k] ?? 0) + d);
          }
        }
      }
      if (fs.existsSync(file)) {
        let good = false;
        try { JSON.parse(fs.readFileSync(file, 'utf8')); good = true; } catch { good = false; }
        // 只有旧档还能解析才覆盖 .bak；坏档不能把最后一版好备份冲掉
        if (good) { try { fs.copyFileSync(file, file + '.bak'); } catch { /* 备份失败继续写 */ } }
      }
      writeJsonAtomic(file, out);
      return out;
    };
    const out = merge ? withLock(id, doWrite) : doWrite();
    if (thinking && typeof thinking === 'object') {
      // 把合并结果回填给调用方（脑内镜像也跟着新）
      thinking.experiences = out.experiences;
      thinking.principles = out.principles;
      thinking.metrics = out.metrics;
      thinking.profile = out.profile;
      thinking.coldStart = out.coldStart;
    }
    return true;
  } catch (e) {
    if (process.env.FEIYU_DEBUG_THINK) console.error('[thinking] 写失败:', e?.message ?? e);
    return false;
  }
}

export function brainFile(id) {
  return path.join(brainDir(id), 'brain.json');
}

export function auditFile(id) {
  return path.join(brainDir(id), 'audit.jsonl');
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function readJson(file, fallback = null) {
  try {
    if (!fs.existsSync(file)) return fallback;
    // Windows 记事本默认写 BOM，JSON.parse 会直接炸——先剥掉
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/* ── 按年分片存 ───────────────────────────────────────────────
 *
 * brain.json 只放"她是谁"（人设/情绪/关系/卡片…），**不放经历**。
 * 经历按年落进 brains/<id>/years/2026.jsonl。
 *
 * 为什么：一条活 16 年的鱼会有 1.7 万条经历，全塞一个 json 里
 * 打开一次要解析几百 KB，越活越慢。分片 + 按窗口懒加载才是长期解。
 */

const DAY = 24 * 60 * 60 * 1000;
let episodeWindowDays = 3650; // 打开时加载最近多少天的经历（10 年档）

export function setEpisodeWindow(days) {
  const n = Number(days);
  if (Number.isFinite(n) && n > 0) episodeWindowDays = Math.floor(n);
}

export function episodeWindow() {
  return episodeWindowDays;
}

export function yearsDir(id) {
  return path.join(brainDir(id), 'years');
}

export function yearFile(id, year) {
  return path.join(yearsDir(id), `${year}.jsonl`);
}

function yearOf(ms) {
  return new Date(Number(ms) || Date.now()).getFullYear();
}

/** 把一个年份的经历写成 jsonl（整年重写：一年最多一千多条，可接受） */
/**
 * 追加一条经历（不重写整个分片）。
 *
 * 以前每次 observe 都要把整年的分片读回来、合并、再整份写出去 —— 一年几千条时，
 * 每条都写 200KB。现在只 append 一行，写入成本跟条数无关。
 */
export function appendYearShard(id, year, episode) {
  ensureDir(yearsDir(id));
  const file = yearFile(id, year);
  const line = JSON.stringify({ ...episode, brainId: id }) + '\n';
  withLock(id, () => {
    try { fs.appendFileSync(file, line, 'utf8'); } catch { /* 追加失败下次补 */ }
  });
  return file;
}

function writeYearShard(id, year, list, { replace = false } = {}) {
  ensureDir(yearsDir(id));
  const file = yearFile(id, year);
  if (!list.length) {
    try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch { /* 删不掉也无所谓 */ }
    return null;
  }
  // 多进程同时写同一个脑：每个进程内存里各有一份，
  // 直接整文件重写 = 后写的把先写的全盖掉（实测 3 进程丢 2/3）。
  // 所以落盘前先把它现在磁盘上的读回来，按 id 合并。
  // 读-合并-写 必须整段进锁：分片以前是裸的，30 进程并发会丢 0.6%
  withLock(id, () => {
    const onDisk = (() => {
      try { return readYearShard(id, year); } catch { return []; }
    })();
    const byId = new Map();
    const key = (e) => e?.id ?? `${e?.at ?? 0}|${String(e?.what ?? e?.text ?? '').slice(0, 24)}`;
    if (!replace) for (const e of onDisk) byId.set(key(e), e);
    for (const e of list) byId.set(key(e), e);
    const merged = [...byId.values()].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));

    const tagged = merged.map((e) => {
      if (!e || typeof e !== 'object') return e;
      const { _sharded, ...rest } = e;
      return { ...rest, brainId: id };
    });
    const body = `${tagged.map((e) => JSON.stringify(e)).join('\n')}\n`;
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body, 'utf8');
    for (let attempt = 0; ; attempt += 1) {
      try { renameWithRetry(tmp, file); break; } catch (e) {
        if (attempt >= 5) throw e;
        const until = Date.now() + 20;
        while (Date.now() < until) { /* 让出一下，等占用释放 */ }
      }
    }
  });
  const ats = list.map((e) => Number(e.at) || 0).filter(Boolean);
  return {
    count: list.length,
    from: ats.length ? Math.min(...ats) : 0,
    to: ats.length ? Math.max(...ats) : 0,
  };
}

function readYearShard(id, year) {
  const file = yearFile(id, year);
  if (!fs.existsSync(file)) return [];
  let out = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const s = line.trim();
    if (!s) continue;
    try { out.push(JSON.parse(s)); } catch { /* 坏行跳过，不整年报废 */ }
  }
  // 分片串台：把 A 的 years/ 拷给 B，B 会想起 A 的事。带 brainId 的只认自己的。
  out = (out).filter((e) => !e || !e.brainId || e.brainId === id);
  return out;
}
export function renameWithRetry(from, to, tries = 8) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try { fs.renameSync(from, to); return true; } catch (e) {
      last = e;
      const until = Date.now() + 15 * (i + 1);
      while (Date.now() < until) { /* 让出 CPU 等占用释放 */ }
    }
  }
  throw last;
}

function writeJsonAtomic(file, data) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameWithRetry(tmp, file);
}

const AUDIT_MAX_BYTES = 2 * 1024 * 1024;

/**
 * 归档只增不减——50 万条鱼会堆到近 1 TB。
 * 所以超过 5 MB 就压成 .gz 换一个新的，旧的不删。
 */
export function rotateArchive(file, limit = 5 * 1024 * 1024, keep = 8) {
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size < limit) return;
    // 带毫秒 + 随机尾巴：同一天同进程压两次不会覆盖（以前 ROUND-4 只剩 1 个包）
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const gz = `${file}.${stamp}.${process.pid}.${Math.random().toString(36).slice(2, 6)}.gz`;
    fs.writeFileSync(gz, gzipSync(fs.readFileSync(file)));
    fs.unlinkSync(file);

    // 只留最近 keep 个包 —— 以前 gz 只增不删，20 年一条鱼能攒出几十 GB
    const dir = path.dirname(file);
    const base = path.basename(file);
    const olds = fs.readdirSync(dir)
      .filter((n) => n.startsWith(base + '.') && n.endsWith('.gz'))
      .sort();
    for (const n of olds.slice(0, Math.max(0, olds.length - keep))) {
      try { fs.unlinkSync(path.join(dir, n)); } catch { /* 删不掉就算了 */ }
    }
  } catch { /* 压不动就算了，别影响主流程 */ }
}

function auditDayFile(id, d = new Date()) {
  return path.join(brainDir(id), 'audit', d.toISOString().slice(0, 10) + '.jsonl');
}

export function appendAudit(id, entry) {
  ensureDir(brainDir(id));
  const dayDir = path.join(brainDir(id), 'audit');
  ensureDir(dayDir);
  const file = auditDayFile(id);
  // 轮转：审计只追加，长期跑会无限长（审查报告 B3）
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > AUDIT_MAX_BYTES) {
      const old = `${file}.1`;
      try { if (fs.existsSync(old)) fs.unlinkSync(old); } catch { /* 忽略 */ }
      fs.renameSync(file, old);
    }
  } catch { /* 转不过去就继续追加 */ }
  fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, 'utf8');

  // 每天一个文件；超过 45 天的压成 .gz 并只留最近 12 个
  try {
    const days = fs.readdirSync(dayDir).filter((n) => n.endsWith('.jsonl')).sort();
    if (days.length > 45) {
      const victim = path.join(dayDir, days[0]);
      const gz = victim + '.gz';
      fs.writeFileSync(gz, gzipSync(fs.readFileSync(victim)));
      fs.unlinkSync(victim);
      const gzs = fs.readdirSync(dayDir).filter((n) => n.endsWith('.jsonl.gz')).sort();
      for (const n of gzs.slice(0, Math.max(0, gzs.length - 12))) {
        try { fs.unlinkSync(path.join(dayDir, n)); } catch { /* 忽略 */ }
      }
    }
  } catch { /* 清理失败不影响写入 */ }
}

export function readAudit(id, limit = 20) {
  const dir = path.join(brainDir(id), 'audit');
  const legacy = auditFile(id);
  const files = [];
  try {
    if (fs.existsSync(dir)) {
      for (const n of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl') || x.endsWith('.jsonl.gz')).sort()) files.push(path.join(dir, n));
    }
  } catch { /* 忽略 */ }
  if (fs.existsSync(legacy)) files.push(legacy); // 老档案还能读
  if (!files.length) return [];
  const all = [];
  for (const f of files) {
    try {
      const raw = f.endsWith('.gz') ? gunzipSync(fs.readFileSync(f)).toString('utf8') : fs.readFileSync(f, 'utf8');
      all.push(...raw.trim().split('\n').filter(Boolean));
    } catch { /* 跳过坏文件 */ }
  }
  const lines = all;
  return lines.slice(-limit).map((l) => {
    try { return JSON.parse(l); } catch { return { raw: l }; }
  });
}

export function listBrains() {
  try {
    return fs.readdirSync(brainsDir()).filter((n) => fs.existsSync(brainFile(n)));
  } catch {
    return [];
  }
}

/** 重启后：把"已落盘到哪儿"对齐到现有经历的最大时间，避免重复追加 */
function syncShardCursor(brain) {
  try {
    const eps = brain?.memory?.episodes ?? [];
    if (!eps.length) return;
    const max = Math.max(...eps.map((e) => Number(e?.at) ?? 0));
    brain.meta = brain.meta ?? {};
    if (!(Number(brain.meta._shardAt ?? 0) >= max)) brain.meta._shardAt = max;
  } catch { /* 忽略 */ }
}

export function loadBrain(id) {
  const __lb = loadBrainInner(id);
  if (__lb) syncShardCursor(__lb);
  return __lb;
}

function loadBrainInner(id) {
  const file = brainFile(id);
  const mainExists = fs.existsSync(file);
  let main = readJson(file, null);
  let recovered = false;

  if (!main) {
    // 主文件坏了就退到备份——单文件损坏不该等于丢档
    const bak = readJson(`${file}.bak`, null);
    if (bak) {
      main = bak;
      recovered = true;
      try { writeJsonAtomic(file, bak); } catch { /* 修不回来也不影响这次读 */ }
    }
  }

  // ── 单坏：主档坏、备份好 → 自动恢复并写回 ──────────────────
  // 以前只在内存里恢复，磁盘上那份坏的一直留着，下次启动又要重来一遍。
  if (!main) {
    try {
      const bakFile = `${file}.bak`;
      if (mainExists && fs.existsSync(bakFile)) {
        const bakRaw = fs.readFileSync(bakFile, 'utf8');
        const bak = bakRaw ? normalizeBrain(JSON.parse(bakRaw)) : null;
        if (bak) {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          try { fs.copyFileSync(file, `${file}.broken-${stamp}`); } catch { /* 留证据失败就算了 */ }
          fs.writeFileSync(file, JSON.stringify(bak, null, 2), 'utf8');
          main = bak;
          recovered = true;
        }
      }
    } catch { /* 恢复不了就走下面的双坏分支 */ }
  }

  // ── 双损坏：绝不静默重生 ────────────────────────────────────
  //
  // 一次磁盘抖动 + 一次写中断，就会让主档和备份同时坏。
  // 如果这时候还照常"找不到就出生"，她会**换一个灵魂**，而且没人知道。
  //
  // 所以：坏档先隔离、留证据，然后**喊出来**。
  if (!main) {
    const hasHistory = mainExists
      || fs.existsSync(`${file}.bak`)
      || (() => { try { return fs.readdirSync(yearsDir(id)).length > 0; } catch { return false; } })();

    if (hasHistory) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const broken = `${file}.broken-${stamp}`;
      try { if (mainExists) fs.renameSync(file, broken); } catch { /* 隔离失败也要继续喊 */ }
      try { if (fs.existsSync(`${file}.bak`)) fs.copyFileSync(`${file}.bak`, `${broken}.bak`); } catch { /* 同上 */ }
      const err = new Error(
        `大脑档案损坏，已隔离到 ${broken}。\n`
        + '她的经历（years/ 分片）还在，但人设和关系读不出来了。\n'
        + '不要急着重开：先看 npx feiyu doctor，或从快照恢复 npx feiyu restore <快照名>。',
      );
      err.code = 'E_BRAIN_CORRUPT';
      err.quarantinedTo = broken;
      throw err;
    }
    return null; // 真·第一次：没有任何历史痕迹，正常出生
  }

  if (recovered) {
    const err = { recovered: true, from: `${file}.bak` };
    // 不抛错，但要让调用方知道这次是"捡回来的"
    main.__recoveredFrom = err.from;
  }

  // ── 把窗口内的年份读回内存（更早的留在磁盘上，不加载）──
  main.memory = main.memory ?? {};
  const shards = main.memory.shards ?? {};
  const cutoff = Date.now() - episodeWindowDays * DAY;
  const eps = [];
  for (const [y, meta] of Object.entries(shards)) {
    const to = Number(meta?.to) || 0;
    // 窗口外的年份不加载；但这一年的 shards 里记着"有重要记忆"就必须加载，
    // 否则 important 的"永不遗忘"会被 10 年窗口直接作废。
    if (to && to < cutoff && !(Number(meta?.important) > 0)) continue;
    eps.push(...readYearShard(id, Number(y)));
  }
  // 防御：万一旧版本留下的 brain.json 里还有 episodes，也并进来
  if (Array.isArray(main.memory.episodes) && main.memory.episodes.length) {
    eps.push(...main.memory.episodes);
  }
  // 年档读不到东西（丢了/坏了）但有兜底：用最近 30 条先顶着，别让她瞬间失忆。
  // ⚠️ 这些是从 brain.json 读回来的"副本"，年档里本来就有；必须标 _sharded，
  //    否则 saveBrain 会以为它们是新经历再追加一遍 —— 历史上 50% 的重复行就是这么来的。
  if (!eps.length && Array.isArray(main.memory.recent) && main.memory.recent.length) {
    eps.push(...main.memory.recent.map((e) => ({ ...e, _sharded: true })));
  }
  main.memory.episodes = eps.sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
    .map((e) => (e && typeof e === 'object' ? { ...e, _sharded: true } : e));

  // 兜底也要"自我修复"：读进来的经历比 recent 新/多时，把 recent 补上并回写。
  // 否则从 .bak 恢复后（旧档、没 recent），一旦年档丢了就真的什么都想不起来。
  try {
    const want = main.memory.episodes.slice(-30);
    const have = Array.isArray(main.memory.recent) ? main.memory.recent : [];
    const haveAt = new Set(have.map((e) => e?.id ?? e?.at));
    const missing = want.some((e) => !haveAt.has(e?.id ?? e?.at));
    if (want.length && (missing || have.length < want.length)) {
      main.memory.recent = want.map((e) => ({
        id: e.id, at: e.at, who: e.who, what: e.what,
        ...(e.important ? { important: true } : {}),
        ...(e.repeat ? { repeat: e.repeat } : {}),
      }));
      try { writeJsonAtomic(file, main); } catch { /* 回写失败不影响这次读 */ }
    }
  } catch { /* 忽略 */ }

  return main;
}

/** 显式读某一年（翻旧账用） */
export function readYear(id, year) {
  return readYearShard(id, Number(year));
}

/** 她有哪些年份的经历 */
export function listYears(id) {
  const main = readJson(brainFile(id), null);
  return Object.entries(main?.memory?.shards ?? {})
    .map(([year, meta]) => ({ year: Number(year), ...meta }))
    .sort((a, b) => a.year - b.year);
}

/**
 * 一把粗糙但有效的文件锁。
 *
 * 三个进程同时写同一个脑时，各自内存里有一份，"读-改-写"必然互相覆盖。
 * 加锁串行化之后，每次写都能看见别人刚写的东西。
 */
// 同一进程里可重入：saveBrain 持有锁时，写分片不该再抢一次（以前会自锁 5 秒）
const HELD_LOCKS = new Set();

export function withLock(id, fn) {
  if (HELD_LOCKS.has(id)) return fn();
  if (!fs.existsSync(brainDir(id))) ensureDir(brainDir(id));
  const lock = path.join(brainDir(id), '.lock');
  const deadline = Date.now() + 5000;
  let fd = null;
  while (Date.now() < deadline) {
    try {
      fd = fs.openSync(lock, 'wx');
      break;
    } catch (e) {
      // Windows 上并发打开同一个锁文件会 EPERM/EBUSY/EACCES —— 以前直接 throw，
      // 30 进程实测能打死 12 个（EPERM: operation not permitted, open '.lock'）
      const retryable = e.code === 'EEXIST' || e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES';
      if (!retryable) throw e;
      // 陈旧锁（进程死了没删）：超过 10 秒就当它没用
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 10000) { fs.unlinkSync(lock); continue; }
      } catch { /* 别人刚删 */ }
      const until = Date.now() + 8;
      while (Date.now() < until) { /* 等一会儿再试 */ }
    }
  }
  if (fd === null) return fn(); // 拿不到锁也别卡死，退回无锁写
  HELD_LOCKS.add(id);
  try {
    return fn();
  } finally {
    HELD_LOCKS.delete(id);
    try { fs.closeSync(fd); } catch { /* 忽略 */ }
    try { fs.unlinkSync(lock); } catch { /* 忽略 */ }
  }
}

const PENDING = new Map();
let FLUSH_TIMER = null;

/** 稍后写：150ms 内的多次改动合并成一次（observe 这种高频路径用） */
export function scheduleSave(brain) {
  try {
    // 这一批的第一条立刻写（保证文件结构/索引随时是对的），
    // 之后 150ms 内的连续改动才合并
    const isFirst = !PENDING.has(brain.id);
    PENDING.set(brain.id, brain);
    if (isFirst) {
      saveBrain(brain);
      PENDING.delete(brain.id);
    }
    if (FLUSH_TIMER) return;
    FLUSH_TIMER = setTimeout(() => { FLUSH_TIMER = null; flushPending(); }, 150);
    if (typeof FLUSH_TIMER.unref === 'function') FLUSH_TIMER.unref();
  } catch { saveBrain(brain); }
}

/** 立刻把挂起的写落盘（读之前、退出前都要调） */
export function flushPending(id = null) {
  const ids = id ? [id] : [...PENDING.keys()];
  for (const k of ids) {
    const b = PENDING.get(k);
    if (!b) continue;
    PENDING.delete(k);
    try { saveBrain(b); } catch { /* 写失败下次再试 */ }
  }
}

try {
  process.on('exit', () => { try { flushPending(); } catch { /* 忽略 */ } });
  process.on('beforeExit', () => { try { flushPending(); } catch { /* 忽略 */ } });
} catch { /* 忽略 */ }

export function saveBrain(brain, { merge = false } = {}) {
  return withLock(brain.id, () => saveBrainUnlocked(brain, { merge }));
}

function saveBrainUnlocked(brain, { merge = false } = {}) {
  const file = brainFile(brain.id);

  // 多进程同时改脑时，后写的会把前一个进程新加的计划/念头覆盖掉。
  // merge=true 的保存（起计划、收尾、记教训）先把磁盘上"我没有的"并进来。
  if (merge) {
    try {
      const disk = readJson(file, null);
      if (disk && typeof disk === 'object') {
        if (disk.plans && typeof disk.plans === 'object') {
          brain.plans = { ...disk.plans, ...(brain.plans ?? {}) };
        }
        const unionById = (a = [], b = []) => {
          const seen = new Set((a ?? []).map((x) => x?.id ?? x?.text ?? JSON.stringify(x)));
          return [...(a ?? []), ...(b ?? []).filter((x) => !seen.has(x?.id ?? x?.text ?? JSON.stringify(x)))];
        };
        brain.meta = brain.meta ?? {};
        const dm = disk.meta ?? {};
        brain.meta.pending = unionById(brain.meta.pending, dm.pending).slice(-200);
        brain.meta.questions = unionById(brain.meta.questions, dm.questions).slice(-200);
        brain.meta.valueLessons = unionById(brain.meta.valueLessons, dm.valueLessons).slice(-50);
        if (dm.retortStats) brain.meta.retortStats = { ...dm.retortStats, ...(brain.meta.retortStats ?? {}) };
        brain.memory = brain.memory ?? {};
        brain.memory.wants = unionById(brain.memory.wants, disk.memory?.wants).slice(0, 99);
        brain.memory.threads = unionById(brain.memory.threads, disk.memory?.threads).slice(0, 200);
      }
    } catch { /* 合并失败就按自己的写 */ }
  }

  // 印象表"只增不减"：即使不 merge，也要跟磁盘取 max。
  // 场景：运行中的插件内存里是"主人 2 次"，磁盘刚被脚本改成"144 次"，
  // 下一次 observe 落盘就会把 144 覆盖回 2。count/lastAt 都是单调量，取大永远安全。
  // 只对"内存里仍然存在的人"取 max：tick 清理掉的人不能被磁盘上的旧条目复活。
  try {
    const disk = readJson(file, null);
    const mineAll = brain.memory?.impressions;
    if (disk?.memory?.impressions && typeof disk.memory.impressions === 'object'
      && mineAll && typeof mineAll === 'object') {
      const merged = { ...mineAll };
      for (const [who, mine] of Object.entries(mineAll)) {
        const theirs = disk.memory.impressions[who] ?? {};
        merged[who] = {
          ...theirs,
          ...mine,
          count: Math.max(Number(mine?.count ?? 0), Number(theirs?.count ?? 0)),
          lastAt: Math.max(Number(mine?.lastAt ?? 0), Number(theirs?.lastAt ?? 0)),
          traits: [...new Set([...(theirs?.traits ?? []), ...(mine?.traits ?? [])])],
        };
      }
      brain.memory.impressions = merged;
    }
  } catch { /* 读不到磁盘就按内存写 */ }
  try {
    // 备份：小档每次写；大档最多 10 分钟一次（不然 5000 万条白占 85TB）。
    // 但绝不能"大档就永远不备份"——单坏恢复全靠它。
    if (fs.existsSync(file)) {
      const size = fs.statSync(file).size;
      const bak = `${file}.bak`;
      const bakAge = fs.existsSync(bak) ? Date.now() - fs.statSync(bak).mtimeMs : Infinity;
      if (size < 512 * 1024 || bakAge > 10 * 60 * 1000) {
        fs.copyFileSync(file, bak);
      }
    }
  } catch { /* 备份失败不影响写入 */ }

  // ── 经历按年分片，不进 brain.json ──
  // 只追加"上次之后新增的"，不再整份重写（原实现每条都要重写整年）
  const eps = Array.isArray(brain.memory?.episodes) ? brain.memory.episodes : [];
  const shardAt = Number(brain.meta?._shardAt ?? 0);
  // 以前用 "at > 上次最大 at" 当天花板：同一毫秒的历史消息（群聊连发、
  // 批量回放、导入）除了第一条之后全被当成“已经分过片”，落盘时静默丢掉。
  // 权威判据只认内存里的 _sharded（load 时统一补 true）。旧历史 at 也能补录。
  const fresh = eps.filter((e) => e && !e._sharded && Number.isFinite(Number(e?.at)));
  if (fresh.length) {
    const byYearFresh = new Map();
    for (const e of fresh) {
      const y = new Date(Number(e?.at) || Date.now()).getFullYear();
      if (!byYearFresh.has(y)) byYearFresh.set(y, []);
      byYearFresh.get(y).push(e);
    }
    for (const [y, list] of byYearFresh) {
      for (const one of list) {
        appendYearShard(brain.id, y, one);
        // 标一下：这条已经落过年档，同一进程里再 save 不要重复追加。
        // （_sharded 只活在内存里，不会被写进 brain.json）
        one._sharded = true;
      }
    }
    brain.meta = brain.meta ?? {};
    brain.meta._shardAt = Math.max(shardAt, ...fresh.map((e) => Number(e?.at) ?? 0));
  }

  // 曲线/三段结算会改写现有 episode（decayR、压缩结果、关键词正文）；年档只追加新条，
  // 以前这些改写只活在内存，重启就被年档原文盖回来。settle 自己标脏年份，这里整年替换。
  const dirtyYears = Array.isArray(brain.meta?._dirtyShardYears)
    ? brain.meta._dirtyShardYears.map(Number).filter(Number.isFinite)
    : [];
  if (dirtyYears.length) {
    for (const y of new Set(dirtyYears)) {
      const list = eps.filter((e) => yearOf(e?.at) === y);
      try {
        writeYearShard(brain.id, y, list, { replace: true });
        for (const e of list) if (e && typeof e === 'object') e._sharded = true;
      } catch { /* 失败下次保存再试 */ }
    }
  }
  
  // ⚠️ 这里**绝不能**按"当前加载进来的年份"去删年档。
  // 加载窗口默认只读最近 forgetDays（730 天），窗口外的年份本来就不在 eps 里；
  // 以前按 `years = eps 里的年份` 清理，会把 2019/2020 整年文件当"空年"删掉——
  // 对一只按 150 年设计的鱼来说，这等于每次保存都在烧她的童年。
  // 现在只清"真的空的（0 字节）"文件，其它一律不动。
  try {
    const dir = yearsDir(brain.id);
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.jsonl')) continue;
        try {
          if (fs.statSync(path.join(dir, f)).size === 0) fs.unlinkSync(path.join(dir, f));
        } catch { /* 单个文件删不掉不影响其它 */ }
      }
    }
  } catch { /* 读不到目录就算了 */ }

  // 索引要保留每一年"最后一条的时间"（to）—— 加载时靠它判断窗口，
  // 只写 count 会让所有年份都被当成"很久以前"，懒加载失效（2019 也被读进来）
  const years = new Set(eps.map((e) => yearOf(e.at)));
  const shards = { ...(brain.memory?.shards ?? {}) };
  for (const y of new Set(dirtyYears)) if (!years.has(y)) delete shards[String(y)];
  for (const y of years) {
    const list = eps.filter((e) => yearOf(e.at) === y);
    const ats = list.map((e) => Number(e.at) || 0).filter(Boolean);
    shards[y] = {
      count: list.length,
      ...(ats.length ? { from: Math.min(...ats), to: Math.max(...ats) } : {}),
      // 这一年年档里有多少"重要记忆"：加载时窗口外的年份靠它决定要不要破例读进来
      ...(list.some((e) => e?.important) ? { important: list.filter((e) => e?.important).length } : {}),
    };
  }

  const out = {
    ...brain,
    memory: { ...(brain.memory ?? {}), shards },
  };
  // 年档是唯一副本，丢了就真没了；留最近 30 条在 brain.json 当保险
  out.memory.recent = eps.slice(-30).map((e) => ({
    id: e.id, at: e.at, who: e.who, what: e.what,
    ...(e.important ? { important: true } : {}),
    ...(e.repeat ? { repeat: e.repeat } : {}),
  }));
  delete out.memory.episodes;         // 经历在 years/*.jsonl
  delete out.memory.shards?.episodes; // 防御

  writeJsonAtomic(file, out);
  if (dirtyYears.length) brain.meta._dirtyShardYears = [];
  brain.memory = brain.memory ?? {};
  brain.memory.shards = shards;       // 内存对象保持一致
  return brain;
}

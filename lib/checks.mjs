// 数据侧体检：不是"装没装上"，是"能不能长期跑"。
//
// 铺到无数条鱼之后，真正出事的是这些：
//   没有 current-role.json / 口令权限太松 / 审计无限长 / 有隔离档没处理

import fs from 'node:fs';
import path from 'node:path';
import { otherBrainRoots } from '../store.js';

const ok = (key, text) => ({ level: 'ok', key, text });
const warn = (key, text, fix) => ({ level: 'warn', key, text, fix });

export function dataChecks({ dataDir, id = 'default' } = {}) {
  const out = [];
  if (!dataDir) return out;

  // ① 角色卡指针
  const cur = path.join(dataDir, 'current-role.json');
  if (!fs.existsSync(cur)) {
    out.push(warn(
      'current-role',
      '没有 current-role.json —— 光把卡放进 roles/ 还不行，她不知道用哪一张',
      `写 {"role":"<卡名>"} 到 ${cur}`,
    ));
  } else {
    out.push(ok('current-role', 'current-role.json 存在'));
  }

  // ② 通道口令
  const ch = path.join(dataDir, 'channels.json');
  if (fs.existsSync(ch)) {
    let mode = 0;
    try { mode = fs.statSync(ch).mode & 0o777; } catch { /* 忽略 */ }
    // Windows 上 chmod 基本无效（只映射成只读属性），别给假警告
    if (process.platform !== 'win32' && mode && mode !== 0o600) {
      out.push(warn('channels-mode', `channels.json 权限 ${mode.toString(8)}，太松`, `chmod 600 ${ch}`));
    } else {
      out.push(ok('channels-mode', process.platform === 'win32' ? 'channels.json 权限（Windows 由 ACL 决定）' : `channels.json 权限 ${mode.toString(8)}`));
    }
    try {
      const raw = fs.readFileSync(ch, 'utf8');
      if (/"(?:token|accessToken)"\s*:\s*"[^"]{8,}"/.test(raw)) {
        out.push(warn('channels-plain', 'channels.json 里还有明文口令', '重跑 npx feiyu mouth detect（会改存引用）'));
      } else {
        out.push(ok('channels-plain', 'channels.json 没有明文口令'));
      }
    } catch { /* 读不了跳过 */ }
  }

  // ②.5 记忆长度：默认只记 2 年，跟"陪 20 年"的承诺对不上，要说出来
  try {
    const brainFile = path.join(dataDir, 'brains', id, 'brain.json');
    const raw = fs.readFileSync(brainFile, 'utf8');
    const j = JSON.parse(raw);
    const years = Object.keys(j?.memory?.shards ?? {});
    const oldest = years.length ? Math.min(...years.map(Number)) : null;
    const thisYear = new Date().getFullYear();
    if (oldest && thisYear - oldest < 10) {
      out.push(warn(
        'memory-window',
        `现在只记得 ${thisYear - oldest} 年（最旧 ${oldest}）——默认 forgetDays=730，两年外的会进归档`,
        '要"陪她一辈子"就设 forgetDays: 3650；已被反复提到的事自动永久（important）',
      ));
    } else {
      out.push(ok('memory-window', `记忆跨度 ${years.length} 年`));
    }
  } catch { /* 没有档就不检查 */ }

  // ③ 审计体积
  const audit = path.join(dataDir, 'brains', id, 'audit.jsonl');
  if (fs.existsSync(audit)) {
    const size = fs.statSync(audit).size;
    const mb = size / 1024 / 1024;
    out.push(mb > 4
      ? warn('audit-size', `audit.jsonl ${mb.toFixed(1)} MB，该轮转了`)
      : ok('audit-size', `audit.jsonl ${mb.toFixed(1)} MB`));
  }

  // ④ 隔离档（坏过）
  try {
    const broken = fs.readdirSync(path.join(dataDir, 'brains', id)).filter((f) => f.includes('.broken-'));
    if (broken.length) {
      out.push(warn('broken', `有 ${broken.length} 个隔离档没处理：${broken.join(', ')}`, 'npx feiyu restore <快照名>，或手工看'));
    } else {
      out.push(ok('broken', '没有隔离档'));
    }
  } catch { /* 没有这个鱼 */ }

  // ⑩ 多脑根：同一台机器上“从不同目录启动”会 resolve 出两个 ROOT，
  //    凭空多出一个空脑 —— 用户看到的现象是“我的记忆没了”。
  try {
    const others = otherBrainRoots();
    if (others.length) {
      out.push(warn(
        'multi-root',
        '另外还有鱼躺在 ' + others.map((o) => o.root + '（' + o.brains.join(',') + '）').join('；') + ' —— 换启动目录/符号链接就会换一条鱼',
        '用 FEIYU_DATA_DIR / FEIYU_HOME（或插件配置 dataDir）固定数据目录，再把另一处移走',
      ));
    } else {
      out.push(ok('multi-root', '只有一个数据目录'));
    }
  } catch { /* 检测失败不影响体检 */ }

  // 角色卡里认不出的手写特质：不要只打在控制台，doctor/面板都要能看见。
  try {
    const bf = path.join(dataDir, 'brains', id, 'brain.json');
    const j = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const hints = Array.isArray(j?.meta?.traitHintsUnknown) ? j.meta.traitHintsUnknown : [];
    if (hints.length) {
      out.push(warn(
        'trait-hints-unknown',
        '卡里这些手写特质认不出，已忽略：' + hints.slice(0, 8).join('、'),
        '写数字 0~1 或 高/中/低；改卡后重导入/出生',
      ));
    } else {
      out.push(ok('trait-hints-unknown', '角色卡手写特质都能识别'));
    }
    const perf = j?.meta?.observePerf;
    if (perf && Number(perf.count ?? 0) > 0) {
      const p95 = Number(perf.p95Ms ?? perf.lastMs ?? 0);
      const detail = `observe 平均 ${Number(perf.avgMs ?? 0)}ms / P95 ${p95}ms（${perf.count} 次，保留最近 ${Math.min(200, (perf.samples ?? []).length)} 个样本）`;
      out.push(p95 >= 20
        ? warn('observe-perf', detail, '记忆越多越慢：可看 observe 分布，必要时压缩/归档旧档')
        : ok('observe-perf', detail));
    } else {
      out.push(ok('observe-perf', '还没有 observe 耗时样本（正常新鱼）'));
    }
    // 记忆真身：经历在 years/，brain.memory 是窗口读模型；memory-v2 只是影子实验层。
    let v2 = null;
    try {
      const v2File = path.join(dataDir, 'memory-v2.json');
      if (fs.existsSync(v2File)) v2 = JSON.parse(fs.readFileSync(v2File, 'utf8'));
    } catch { /* 影子文件坏了不影响主记忆检查 */ }
    const v2On = Boolean(v2?.enabled ?? j?.memoryV2?.enabled);
    const yearCount = Object.keys(j?.memory?.shards ?? {}).length;
    out.push(ok(
      'memory-truth',
      `真身：years/ 年档 ${yearCount} 年（持久） + brain.json 结构档；brain.memory 是窗口读模型；memory-v2 默认影子/关闭（当前${v2On ? '已开启' : '关闭'}）`,
    ));
    if (v2On) {
      out.push(warn('memory-v2-on', 'memory-v2 影子层已开启：会多组装一份实验记忆，但真身仍是 years + brain.memory', '确认在测试/评估；不打算接管就关掉 memory-v2'));
    }
  } catch { /* 没有档就不检查 */ }

  return out;
}

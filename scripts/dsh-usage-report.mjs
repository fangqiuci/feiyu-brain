// DSH 会话 token 账本：从 session.v4.jsonl.zstd 里把"每次请求到底发了多少"算出来。
//
//   node scripts/dsh-usage-report.mjs "<session 目录>"
//
// 不需要联网、不调用模型。只读会话日志。
//
// 说明：DSH 不把 provider 返回的 usage 写进日志，所以这里是**估算**：
//   字符数 ÷ 2.6（中英混排 + JSON 的经验系数）≈ token
// 但"哪一步大、大在哪、每一步是不是都重发一遍"这些结构性结论，估算足够准。

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const CHARS_PER_TOKEN = 2.6;

/** DSH 的会话是"一帧一条"追加写的，Node 的解压器只认第一帧，所以自己按魔数切。 */
function* frames(buf) {
  let pos = 0;
  while (pos < buf.length) {
    if (buf.indexOf(MAGIC, pos) !== pos) {
      pos = buf.indexOf(MAGIC, pos + 1);
      if (pos < 0) return;
    }
    let end = buf.indexOf(MAGIC, pos + 4);
    let done = false;
    while (end !== -1) {
      try {
        yield zlib.zstdDecompressSync(buf.subarray(pos, end));
        done = true;
        pos = end;
        break;
      } catch {
        end = buf.indexOf(MAGIC, end + 4);
      }
    }
    if (!done) {
      if (end === -1) {
        try { yield zlib.zstdDecompressSync(buf.subarray(pos)); } catch { /* 尾巴坏了就算了 */ }
      }
      return;
    }
  }
}

const dir = process.argv[2];
if (!dir) {
  console.error('用法：node scripts/dsh-usage-report.mjs "<session 目录>"');
  process.exit(2);
}
const file = path.join(dir, 'session.v4.jsonl.zstd');
if (!fs.existsSync(file)) {
  console.error(`没有会话文件：${file}`);
  process.exit(1);
}

const buf = fs.readFileSync(file);
const tok = (chars) => Math.round(chars / CHARS_PER_TOKEN);
const fmt = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);

// 每条消息的"体积"：DSH 会把 content 数组整个重发
function messageChars(message) {
  if (!message) return 0;
  let n = 0;
  for (const part of message.content ?? []) {
    if (typeof part === 'string') n += part.length;
    else if (part?.text) n += String(part.text).length;
    else n += JSON.stringify(part ?? '').length;
  }
  return n;
}

let fixedChars = 0;         // system prompt + 工具 schema（每次请求都带）
let systemChars = 0;
let toolsChars = 0;
let visible = 0;            // 当前上下文里还看得见的 token（估算）
let requests = 0;
let turns = 0;
let maxCtx = 0;
let sumCtx = 0;
let outputChars = 0;
let reasoningChars = 0;
let compactions = 0;
let toolResults = 0;
let toolChars = 0;
let shadowed = 0;
const heavy = [];
const perTurn = new Map();

const dirName = path.basename(dir);
console.log(`会话 ${dirName}`);
console.log(`日志 ${(buf.length / 1024 / 1024).toFixed(1)} MB（压缩）\n`);

for (const chunk of frames(buf)) {
  const text = chunk.toString('utf8');
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    const d = rec.data ?? {};

    switch (rec.type) {
      case 'request/header': {
        // 工具 schema 每次请求都发一遍，这是固定成本
        const tools = d?.header?.tools ?? [];
        toolsChars = Math.max(toolsChars, JSON.stringify(tools).length);
        break;
      }
      case 'system/message': {
        systemChars = Math.max(systemChars, messageChars(d.message ?? d));
        break;
      }
      case 'user/message': {
        visible += tok(messageChars(d.message ?? d));
        break;
      }
      case 'assistant/message': {
        const msg = d.message ?? {};
        requests += 1;
        const ctx = (systemChars + toolsChars) / CHARS_PER_TOKEN + visible;
        sumCtx += ctx;
        if (ctx > maxCtx) maxCtx = ctx;
        // 输出侧：正文 + 推理（推理也算 output token，而且 max 档很贵）
        for (const part of msg.content ?? []) {
          if (part?.type === 'reasoning') reasoningChars += String(part.text ?? '').length;
          else if (part?.type === 'text') outputChars += String(part.text ?? '').length;
          else if (part?.type === 'tool-call') outputChars += JSON.stringify(part.arguments ?? '').length;
        }
        visible += tok(messageChars(msg));
        const t = String(d.turn ?? '?');
        const cur = perTurn.get(t) ?? { steps: 0, chars: 0 };
        cur.steps += 1;
        cur.chars += ctx;
        perTurn.set(t, cur);
        break;
      }
      case 'tool/result': {
        const msg = d.message ?? d.result ?? d;
        const n = messageChars(msg) || JSON.stringify(d).length;
        toolResults += 1;
        toolChars += n;
        visible += tok(n);
        const name = String(d.name ?? d.toolName ?? msg?.name ?? '?');
        heavy.push({ name, chars: n, turn: d.turn });
        if (heavy.length > 2000) heavy.sort((a, b) => b.chars - a.chars), heavy.length = 500;
        break;
      }
      case 'turn/end': {
        turns += 1;
        break;
      }
      case 'compaction/prune': {
        // DSH 自己给出了这条消息值多少 token，直接扣
        const n = Number(d.shadowedTokenCount) || 0;
        shadowed += n;
        visible = Math.max(0, visible - n);
        break;
      }
      case 'compaction/end': {
        compactions += 1;
        // 压缩后历史换成摘要：摘要约 1 万字符 ≈ 4k token
        visible = 4000;
        break;
      }
      default:
        break;
    }
  }
}

heavy.sort((a, b) => b.chars - a.chars);
fixedChars = systemChars + toolsChars;

const ctxTokens = Math.round(sumCtx);
const outTokens = tok(outputChars);
const reasonTokens = tok(reasoningChars);

console.log('── 结构 ──');
console.log(`轮次           ${turns}`);
console.log(`模型请求       ${requests}   （每轮平均 ${(requests / Math.max(1, turns)).toFixed(1)} 次）`);
console.log(`工具调用结果   ${toolResults} 条，合计 ${fmt(tok(toolChars))} token 进了上下文`);
console.log(`压缩           ${compactions} 次`);
console.log('');
console.log('── 每次请求固定成本 ──');
console.log(`system prompt  ${fmt(tok(systemChars))} token`);
console.log(`工具 schema    ${fmt(tok(toolsChars))} token`);
console.log(`合计固定       ${fmt(tok(fixedChars))} token / 次`);
console.log('');
console.log('── 上下文 ──');
console.log(`平均           ${fmt(Math.round(ctxTokens / Math.max(1, requests)))} token / 次`);
console.log(`峰值           ${fmt(Math.round(maxCtx))} token`);
console.log(`累计输入       ${fmt(ctxTokens)} token（估算）`);
console.log('');
console.log('── 输出 ──');
console.log(`正文+工具参数  ${fmt(outTokens)} token`);
console.log(`推理           ${fmt(reasonTokens)} token（占输出 ${((reasonTokens / Math.max(1, outTokens + reasonTokens)) * 100).toFixed(0)}%）`);
console.log(`累计输出       ${fmt(outTokens + reasonTokens)} token（估算）`);
console.log('');
console.log('── 最重的 10 条工具结果 ──');
for (const h of heavy.slice(0, 10)) console.log(`  ${fmt(tok(h.chars)).padStart(8)}  ${h.name}  (turn ${h.turn})`);
console.log('');
console.log('── 最重的 5 轮 ──');
const topTurns = [...perTurn.entries()].sort((a, b) => b[1].chars - a[1].chars).slice(0, 5);
for (const [t, v] of topTurns) console.log(`  turn ${t}: ${v.steps} 步，累计 ${fmt(v.chars)} token`);
console.log('');
console.log(`结论：${fmt(ctxTokens + outTokens + reasonTokens)} token ≈ 输入 ${((ctxTokens / Math.max(1, ctxTokens + outTokens + reasonTokens)) * 100).toFixed(0)}% / 输出 ${((outTokens + reasonTokens) / Math.max(1, ctxTokens + outTokens + reasonTokens) * 100).toFixed(0)}%`);

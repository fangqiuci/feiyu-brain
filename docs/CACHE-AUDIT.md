# 缓存 / token 巡检（3.4.1）

`scripts/cache-audit.mjs` 只读 DSH 会话日志，统计 cache hit、最近 300/50 次命中、低命中请求，以及低命中是否紧跟 `compaction/*`。

> 运行环境：读取 zstd 会话需要 Node 22.15+；低版本会给出明确错误。鱼脑包本身仍支持 Node ≥ 20。

```bash
node scripts/cache-audit.mjs
node scripts/cache-audit.mjs --file <session.v4.jsonl.zstd>
```

当前巡检基线（2026-12-18）：

```
requests    8418
all cache   99.38%
last 300    99.62%
last 50     99.88%
low<70      47
low uncached input 18,286,258
afterCompaction    21
```

低命中主要来自：

1. DSH `compaction/prune` / `compaction/start` 改写前缀（一次 compaction 通常冷一拍）；
2. 空闲/跨轮后的缓存 TTL 过期（常发生在 step 1）。

鱼脑注入在 runtime-context 尾部，不写 system；3.2.3/3.3.x 没有改 tool schema 或 system 前缀。不要把动态鱼脑状态搬进 system 前缀来“修缓存”。

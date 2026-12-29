# 记忆契约：时间字段、衰减率与档位

> 适用 3.6.2 起的正式线。旧版没有这一页，外部宿主常把 `expiresAt` 当成当前状态。
> 代码真身：`core/memory.js`（addEpisode / settleCurve / recall）、`core/decay-curve.js`。

## 一条经历的时间字段

episode 会同时有下面几个字段；**不是同一个时间语义**。

| 字段 | 是什么 | 谁改它 |
|---|---|---|
| `at` | **事件发生时间**（毫秒时间戳，不可变）。历史导入用它写对年份。 | 创建时；之后不因 recall 改 |
| `lastRecall` | 上次被想起/续命的时间；老逻辑的续命依据 | recall / import |
| `decayR` | **在 `decayAnchor` 那一刻的保留率 R0**，不是“现在还剩多少” | recall 置 1；压缩时写当时实际 R |
| `decayAnchor` | 当前 R0 的锚点时间（毫秒） | 新建=事件时间；recall=now；压缩/降档写回当前 R 时=now |
| `expiresAt` | **旧 hard 模式的绝对到期时间**；默认 curve 模式不读它 | 新建/续命/important 标记 |

### 权威顺序

1. `ttlPolicy: 'curve'`（默认）：**`decayR` + `decayAnchor` 是唯一权威**。`at` 只表示事情什么时候发生；`expiresAt` 是 legacy 字段，settleCurve 不看它。
2. `ttlPolicy: 'hard' | 'summarize' | 'archive'`：看 `expiresAt`（完整期）与 `TIMING` 常量。
3. `important` / `longTerm`：不参与 curve 老化；“反复交代 3 次 / 连续被提 15 天”才会进入。
4. `ttlPolicy: 'off'`：永不老化。

> 因此历史导入（`observe` 带旧 `at`）后 `expiresAt` 可能在过去——这不代表当前有效 R 是满的。
> 当前保留率必须用下面的公式算；`decayR=1` 只说明“在旧事件的锚点上满值”。

## 当前 R 的算法

`runtimeOptions().curve` 给出 `{ halfLifeDays, graveDays, graceDays }`，默认
`{730, 3650, 14}`（2 年半衰、10 年墓地、前 14 天保鲜）。

```js
import { fitCurve, retentionWithGrace, tierOf, TIER_NAMES } from 'feiyu-brain'; // 3.6.2 起入 API 表

const curve = fitCurve({ halfLifeDays: 730, graveDays: 3650 });
const ageMinutes = Math.max(0, now - episode.decayAnchor) / 60000;
const r0 = episode.decayR ?? 1;
const R = Math.max(0, Math.min(1, r0 - (1 - retentionWithGrace(ageMinutes, curve, 14))));
const tier = tierOf(R);          // 0..3
const label = TIER_NAMES[tier];  // 本体 / 概要 / 关键词 / 已遗忘
```

`retentionWithGrace` 在锚点后的前 `graceDays` 天保持 1，之后才开始掉。
`recall` 会把 `decayR=1, decayAnchor=now` 并重新给保鲜期；这是“被想起来就续命”。

## 档位（tier）

| tier | 名称 | 当前 R | settleCurve 的动作 |
|---:|---|---|---|
| 0 | 本体 | R ≥ 0.50 | 原文保留 |
| 1 | 概要 | 0.30 ≤ R < 0.50 | 同人同天压成一条概要；保存当时真实 R 作为新起点 |
| 2 | 关键词 | 0.22 ≤ R < 0.30 | `what` 截到 30 字，标 `compressed/keywords`；**不重置 R/anchors**，继续往下掉 |
| 3 | 已遗忘 | R < 0.22 | 移入 `forgotten`，原文留 `archive.jsonl` |

边界由 `TIER_EDGES = { bodyToSummary: 0.5, summaryToKeywords: 0.3, keywordsToForgotten: 0.22 }` 定义。
`tier` 是**计算派生值**，不写进 episode；要看它请用 `tierOf(R)` / `tierAtAge(ageMinutes, curve)` / `decayPlan(state, now)`（对外 API 的 `decay` 组，3.6.2 起）。

## 生命周期（settle）

- `settleBrain(id, now)`：距 `meta.lastSettle` ≥1 天才结算；`ttlPolicy=curve` 时调用 `settleCurve`。
- 每次结算按上面的公式算**当前 R**，逐档迁移；切到概要时保存当时实际 R（不是 0.5）；切到关键词不再回写 0.3/now，因此不会卡在 0.30。
- 结算后的 `compressed / keywords / what / decayR / decayAnchor` 会回写该年份的 `years/YYYY.jsonl`（只改已加载年份），重启不会把旧原文盖回来。
- 遗忘的 episode 从年档移除（原文仍在 `archive.jsonl`）；`cards` 只会由归档≥8条 / manual compactNow 生成。
- `recall` 的续命也走同一份年档回写。

## 读档后状态

```js
const b = B.exportBrain('x'); // 或 B.ensureBrain('x')
const e = b.memory.episodes.find(e => e.id === id);
// 权威：e.decayR, e.decayAnchor, runtimeOptions().curve
// 不要用 e.expiresAt 判断在 curve 模式下是否过期。
```

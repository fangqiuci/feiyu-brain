# 鱼脑记忆系统 · 全链路说明

> 版本 3.6.2
> **2026-12-09 起默认 10 年档**：完整期 90 天 / 卡片与长期 3650 天 / 加载窗口 3650 天；
> 重要记忆所在年份会破例加载。下文常量为出厂值，实际值看 `runtimeOptions().timing`。
> 代码位置：`core/memory.js`、`store.js`、`index.js`、`core/memory-v2.js`
> 本文只写代码里真有的；数字都来自当前真实鱼（`C:\Users\Admin\qq-bridge\state`）。
> **字段权威/衰减公式/四档阈值**见 [`MEMORY-CONTRACT.md`](MEMORY-CONTRACT.md)。

---

## 0.1 哪条才是真身（3.3.2 明确）

| 层 | 角色 | 是否真身 / 怎么用 |
|---|---|---|
| `brains/<id>/years/YYYY.jsonl` | 全部经历，追加只写 | **经历真身**。备份、迁移、判断“她经历过什么”以它为准；丢了就真没了 |
| `brain.memory.episodes` | 当前窗口读模型（启动时由 years 拼回，超过窗口的年份不加载） | 运行期主读模型，**不是全量备份** |
| `brains/<id>/brain.json` | 人设、关系、情绪、印象、memory.facts、recent 30、shards 索引 | 结构档；不含全量 episodes |
| `<dataDir>/memory-v2.json` | 实验性影子层（默认 `enabled:false`；shadow 只写不接管，active 才接管） | **不是真身**，不能拿它判断“她记得什么” |

一句话：**经历的真身是 `years/*.jsonl`；运行时的主对象是 `brain.memory`；`memory-v2` 是实验层，默认不要当真。**
要完整搬家/备份，复制整个 `brains/<id>/`（至少 brain.json + years/），不是只复制 brain.json。

---

## 0. 一页结论

```
写：observe → 归一化 → 噪声过滤 → 严重度/重复判定 → addEpisode（去重）
    → 分片追加 years/*.jsonl（brain.json 只留 recent 30）
读：cue（谁/词/心情）→ retrieve 五条车道 → 900 字预算 → 截断/去重
    → 命中即续命 → 拼进 wake（总预算 700 字，记忆段最多 220 字；另加一行“记得 N 条 · N 年”）
老：90 天没提 → 压成"记不清了" → 3650 天 → 遗忘（原文进 archive）
久：连续 15 天被提 → 长期记忆；反复交代 3 次 → 重要记忆，永不老化
```

**一句话：记忆不是"存下来"，是"被线索勾出来、被想起续命、想不起来就慢慢忘记"。**

---

## 1. 全景图

```
                     ┌──────────────── 写入 ────────────────┐
 宿主消息 ──► observe │ 归一化 → 噪声拒绝 → 严重度 → 重复检测 │
                     │ → addEpisode(去重) → 分片追加 → 索引  │
                     └───────────────┬──────────────────────┘
                                     │ 150ms 合并写 / 文件锁
                                     ▼
   ┌──────────────────────────────────────────────────────────┐
   │ brains/<id>/                                             │
   │   brain.json      人设/关系/情绪/印象/纲/伞/recent 30     │
   │   years/2026.jsonl   全部经历（唯一副本）                  │
   │   audit/2026-12-09.jsonl  操作审计                        │
   │   snapshots/      整档快照（自动保留 2/族、≤12）           │
   │   backups/        回填/清理前的备份                        │
   │   thinking.json   思维经验（另一套）                       │
   └──────────────────────────────────────────────────────────┘
                                     │ 加载（读年档拼回 episodes）
                                     ▼
                     ┌──────────── 读取 ─────────────┐
 线索 cue ──► wakeLine │ retrieve 五条车道 → 900 字 → 去重 │──► 【想到的】
                     │ 命中续命（touchByIds）              │
                     │ memoryV2 shadow/active 二选一       │
                     └────────────────────────────────────┘
```

---

## 2. 磁盘布局

| 路径 | 内容 | 谁写 | 说明 |
|---|---|---|---|
| `brains/<id>/brain.json` | 人设、关系、情绪、印象、纲、伞、概念、`memory.recent` 30 条、`memory.shards` 索引 | saveBrain | **不含 episodes**（3.1 起外置） |
| `brains/<id>/years/YYYY.jsonl` | 全部经历，一行一条 | appendYearShard | **唯一副本**，丢了就真没了 |
| `brains/<id>/audit/YYYY-MM-DD.jsonl` | 每次操作（birth/snapshot/important/observe-rejected…） | appendAudit | 按天分文件 |
| `brains/<id>/snapshots/*.json` | 整档快照（只含 brain.json，不含年档） | snapshotBrain | 自动保留策略见 §10 |
| `brains/<id>/backups/<原因>-<时间>/` | 回填/去重/清快照前的备份 | 各运维脚本 | 带 MANIFEST 的才可追溯 |
| `brains/<id>/thinking.json` | 思维经验/原则/观点（另一套系统） | index.js | 与 memory 独立 |
| `<dataDir>/memory-v2.json` | memoryV2 全部状态（claims/people/audit） | memory-v2.js | **按 dataDir 共享，不按脑分**（见 §11） |
| `<dataDir>/roles/` | 人格卡文件 | 用户 | 不是记忆 |

### 2.1 为什么 episodes 不进 brain.json

- 一条经历 ~1.4 KB（含索引/审计），一年 50 条/天就是 25 MB；全塞 brain.json 会让每次保存都重写整份。
- 外置后：年档是**只追加**的，brain.json 恒定 80 KB 左右。
- 代价：brain.json 不再是"全量备份"，完整搬家必须复制整个 `brains/<id>/`。

---

## 3. 内存模型

```js
brain.memory = {
  facts:        {},   // 词 → 事实（永久，不老化）
  taste:        {},   // 词 → -1~1 喜好（永久）
  impressions:  {},   // 人 → { traits[], count, lastAt }（人味记忆）
  apps:         {},   // 平台 → 刷过什么/爱看什么/停在哪
  interactions: [],   // 回过谁、评论过谁（最多 200 条；唤醒取最近 2 条）
  imagination:  [],   // 幻想，永不进 episodes，但会老化
  cards:        [],   // 压扁后的"大意"，最多 30 张
  gists:        [],   // 纲：人物/主题的长期判断（"问题出现过 N 次"）
  umbrellas:    [],   // 伞：横跨半年的结构（"我上过学"）
  concepts:     {},   // 教过的概念 → 定义/为什么
  bonds:        {},   // 跟谁的关系深浅
  formerSelves: [],   // 蜕掉的旧人格
  forgotten:    [],   // 真正忘掉的（摘要）
  pending:      [],   // 想说没说的
  expectations: [],   // 期待：谁答应了什么
  threads:      [],   // 惦记：心里挂着的事
  strategies:   {},   // 她会什么（归因用）
  absences:     [],   // 谁多久没来
  shards:       {},   // 年档索引 { '2026': { count, from, to } }
  recent:       [],   // recent 30 摘要（brain.json 里的兜底副本）
}
```

`emptyMemory()` 在 `core/memory.js:382`，所有字段都有默认值，老档由 `normalizeBrain()` 补齐。

---

## 4. 写入链路：一条消息怎么变成记忆

入口：`observe(id, event, opts)`（`index.js:1096`）。宿主每收到一条用户消息调一次。

### 4.1 归一化

```
event.who / sender / text / feel / mood / app / platform / reaction
→ normalizeEvent()：只认聊天字段
→ KEEP 白名单把 app/category/title/reaction/minutes/duration/valence/intensity/care/what/facts 留下
```

`what = text.slice(0, 80)`（超长消息截断；导入路径是 140）。

### 4.2 噪声拒绝（prompt-noise）

```js
NOISE_BRAIN  = /^\s*【脑内状态[｜|]/            // 我们自己注入的块：直接丢
NOISE_TIME   = /^\s*【当前时间】\s*\d{4}[\/\-年]/  // 宿主注入的时间块：丢
NOISE_MARKER = /^\s*【(当前角色|会话令牌|当前状态|系统提示|角色卡)】/
               → 只有整段 >24 字才当系统块
NOISE_PHRASE = /^\s*(好，你已经了解了|现在再看我给你的问题截图|你把修复这块)/
               → 只有整段 >30 字才当系统块
```

命中就只记审计 `observe-rejected`，不写记忆。

**3.2.2 修正（评审指出的坑）**：以前只要以 `【当前时间】…` 开头就丢掉，
用户引用一句「【当前时间】这个词是什么意思」会被吞掉。现在**精度优先**——
宁可放过一条噪音，也不误杀用户真话：只有带日期的时间块、或够长的系统标记段才算噪音。

### 4.3 影子模式（shadow）

`brain.meta.shadow` 或全局 shadow 时：算"本来会改什么"，写 `shadow.jsonl`，**人设和记忆一个字不动**。用来先看她会长成什么样。

### 4.4 情绪与严重度

- `assessSeverity()` 给一个 0~1 的严重度；
- 严重度 ≥ 0.25 时，这条经历的 `expiresAt` 会从 90 天延长到 `90 + severity×180` 天（最长约 201 天）——**越严重的事，完整期越久**；
- 同时跑记仇/道歉逻辑：`fileGrievance` / `noteApology` / `forgivePerson`。

### 4.5 重复检测（两套）

| 判定 | 条件 | 结果 |
|---|---|---|
| 同一句话连发 | 同一人、同一 `what`、**5 分钟内** | 不新开条目，原条目 `repeat+1`、`recallCount+1`、更新 `at` |
| 反复交代同一件事 | 近 21 天、近 60 条里，同一人 + 话题相似（`sameTopic`，相似度 ≥0.3）**≥3 次** | 标记 `important: true, longTerm: true`，并**追溯**把前两次也标重要 |

第二套是"重要性"的来源：不是打分，是**反复被交代**。防刷屏：同人 60 秒内一字不差只算一次；换说法（"该上学了/快去上学"）要算。

### 4.6 addEpisode

```js
{
  id: `ep_${now}_${pid}_${rand}`,  // 进程级唯一，多进程合并不撞
  at, lastRecall: at,
  expiresAt: at + 90 天,
  who, what, feel, mood, emotion,
  outcome, context, strategy,
  evidence: via ?? 'chat',   // 来源，I6 不变量要求
  source: 'live',
  important?, longTerm?, importantCount?, importantSample?
}
```

**去重（3.2.1 加）**：同 id，或同人+同话且时间差 ≤10 秒，直接返回已有那条，不再 push。

### 4.7 memoryV2 摄入（影子层）

`ingestObservation()`：写人物事件 + 显式 facts（没有 facts 才用高精度第一人称抽取）。
**只写独立 store，不改 `brain.memory`、不改唤醒**——除非手动 promote 到 active。

### 4.8 自动结算

`episodes >= 240` 且距上次自动结算 >6 小时 → 自动跑一次 `settleBrain()`。
宿主忘了调 `feiyu_tick` 也不会无限膨胀。

---

## 5. 落盘：saveBrain 的七个步骤

`store.js`，`observe` 走 `scheduleSave`（150 ms 合并写）；关键操作走 `saveBrain`。

```
1. 加文件锁 .lock（重试 5 秒，>10 秒的陈旧锁直接删，拿不到就退回无锁写）
2. merge=true 时先跟磁盘合并：
     plans / pending / questions / valueLessons / retortStats / wants / threads
     （别人进程新加的，不覆盖）
3. 印象表永远跟磁盘取 max（count/lastAt 只增不减；tick 清理掉的人不复活）
4. 备份：brain.json → brain.json.bak
     小档（<512KB）每次都备；大档最多 10 分钟备一次
5. 分片：新经历（! _sharded 且 at > _shardAt）按年 append 到 years/YYYY.jsonl
     写完把内存里的对象标 _sharded，避免同进程重复追加
     更新 _shardAt = max(at)
6. 重算 shards 索引（count/from/to per 年），清掉"已经没有经历"的年档文件
7. 写 brain.json：episodes 删除，recent = 最后 30 条摘要
```

### 5.1 分片游标 `_shardAt`

- 只追加"上次之后新增的"；游标存在 `brain.meta._shardAt`。
- 历史教训：游标丢失或倒退时会把同一批经历再追加一遍（3.2.1 前出现过 3 份）。
- 兜底恢复的 `recent` 副本现在会标 `_sharded`，不再被当成新经历重抄（§6.2）。

### 5.2 锁的行为

`withLock`：`open(lock,'wx')` 抢锁；Windows 并发可能 EPERM/EBUSY，这些都可重试；同一进程内可重入（避免 save 里写分片再抢锁自锁 5 秒）。

---

## 6. 加载：loadBrain

`store.js:431`。

```
1. 读 brain.json
2. 读不到 → 读 brain.json.bak，恢复并写回（记 recovered）
3. 主备都坏 → 不静默重生：
     有历史（主档/备份/年档任一存在）→ 隔离成 .broken-<时间>，抛 E_BRAIN_CORRUPT
     没有任何历史 → 返回 null（真·第一次，正常出生）
4. 按 memory.shards 索引，读回**最近 3650 天窗口内**的年档（更早的跳过）
5. brain.json 里若还残留 episodes（旧版本）→ 也并进来
6. episodes 为空但 recent 有 → 用 recent 顶上，并标 _sharded（防止再抄进年档）
7. 排序、normalizeBrain 补形状
8. reconcileImpressions：按经历重算每个人的 count/lastAt（只增不减）
```

### 6.1 加载窗口：不是全部年档

```
默认只加载最近 3650 天（windowDays）所在的年份：
  shards[年的].to < now-3650d → 跳过，留在磁盘（有 important 的年份例外）
更早的年份要用 readYear(id, year) 显式读（翻旧账/归档分析用）
```

所以内存里的 `episodes` 是"近两年的经历"，不是全部历史；`memory.shards` 里仍然记着每一年的 count/from/to。
当前真实鱼只有 2026 一年，等价于全量加载（152 条）。

### 6.2 recent 兜底的自愈

年档丢了时 recent 顶上；正文行以外只有 `id/at/who/what`。
3.2.1 起这批副本标记 `_sharded`，下一次保存不会把它们再追加成年档。

---

## 7. 读取链路：线索怎么勾出记忆

### 7.1 cue 从哪来

唤醒时构造：

```
who     = 当前说话的人
words   = 从文本里抽的词（bigram/关键词）
mood    = 当前情绪
app     = 平台（抖音/B站…）
audience= 群聊/私聊；isAtMe
```

### 7.2 retrieve 五条车道（`core/memory.js:721`）

按顺序推入，**共享一个 900 字预算**（`RETRIEVE_BUDGET_CHARS`）：

| # | 车道 | 取什么 | 条数/上限 |
|---|---|---|---|
| ① | app | 平台偏好、上次停在哪、最近刷到的 | 1+1+2 |
| ② | card | 最近两张卡片（"（之前）…"） | 2 |
| ② | umbrella | 伞：先本人相关，再其它 | 3 |
| ② | gist | 纲：人物纲优先，再按次数 | 4 |
| ③ | person | 这人的印象 + 最近三条该人经历 | 1+3 |
| ④ | keyword | 事实/喜好 | 命中词数 |
| ④b | episode-keyword | 正文命中的经历（按命中词数+时间排序） | 2 |
| ⑤ | mood | 同情绪的旧事 | 2 |
| ⑥ | recent | 近 7 天 |emotion| 最高的 | 3 |
| ⑦ | weight | important 或 weight≥0.75 的旧事 | 2 |

### 7.3 三道闸（预算之内还要过）

```js
clip(text, 64)    // 念出来最多 64 字 + "…"（3.2.1 加，防止长句挤满"想到的"）
seen id           // 同一 id 不在多条车道重复
seenText(norm)    // 去掉标点/空格后同文只念一次
budget 900 字      // 超了就丢后面的
```

### 7.4 命中即续命

`touchByIds(hit.items.map(i => i.id))` → 每条命中调 `recall()`：

- 完整期：`lastRecall` 归零，`expiresAt = now + 90 天`；连续天数 ≥15 → 升长期；
- 卡片期：`expiresAt += 30 × 1.55^recallCount` 天（3~365 封顶）；
- 长期：`expiresAt = now + 3650 天`。

**没被想起来的记忆不会续命，才会老。**

### 7.5 唤醒拼装

`wakeLine()` 产出 `【想到的】` 段：`retrieve().text` 截 **320 字**。

整段唤醒（默认 budget 700 字）：

```
优先级（越前越保）：
persona → install → self → elsewhere → thinking → time → today → ask → emotionAsk
→ desire → thought → hunger → voice → wants → expect → threads → relation
→ concept → bond → memory → recent → mood → flow → exchange → body → search → stuck

保底不砍：persona / thinking / stuck
其余：超预算就整段跳过（不截半句）
```

记忆相关段在预算里大约占：

```
memory 320 字（硬上限）+ recent 一句 + mood 一句 + concept 命中
```

### 7.6 memoryV2 的两种模式

- `shadow`（默认）：照常算一份 v2 记忆，只记 `meta.memoryV2Shadow` 对比，**不进 prompt**；
- `active`：`claims >= 2` 且（`promote` 时）评估召回 ≥ 旧 memory，才用 v2 的 relevant 替换【想到的】。

---

## 8. 生命周期：三段遗忘

### 8.1 时间常数（`core/memory.js` 顶部）

| 常量 | 值 | 含义 |
|---|---|---|
| `FULL_DAYS` | 90 | 完整期：90 天没被提 → 压扁（10 年档） |
| `CARD_DAYS` | 3650 | 卡片/长期：10 年（10 年档） |
| `LONG_DAYS` | 3650 | 长期记忆（10 年档） |
| `EXTEND_DAYS` | 30 | 卡片被提一次的基础续命 |
| `REVIEW_GAIN` | 1.55 | 每多提一次，续命 ×1.55 |
| `EXTEND_MAX_DAYS` | 365 | 单次续命封顶 |
| `EXTEND_MIN_DAYS` | 3 | 兜底下限 |
| `PROMOTE_DAYS` | 15 | 连续被提 15 天 → 长期 |
| `NAME_FADE_DAYS` | 1095 | 3 年没提 → 名字想不起来 |
| `IMPORTANT_REPEAT` | 3 | 同话题 21 天内出现 3 次 → 重要 |

> 8.1 的常量用于 `hard` 模式；`curve` 模式用 `halfLifeDays / graveDays` 两个锚点（见 8.2）。

### 8.2 两套流程：曲线（默认）与三段（兼容）

**曲线模式（`ttlPolicy: 'curve'`，10 年档默认）**

不按"到期时间"一刀切，按 R(t) 平滑降级：

```
R(t) = 1 − A·atan(t/k)      A/k 由两个寿命锚点拟合
锚点：730 天（2 年）半衰（R=0.5）· 10 年墓地（R=0.218，< 0.22 阈值）· 极限 0.132
保鲜期：前 14 天 R=1，第 15 天开始衰减（curveGraceDays）
合起来：2 年 R≈0.5（本体边界）；约 2.1 年概要；约 5 年关键词；第 3650 天进墓地

年龄      14 天   90 天   180 天   1 年    2 年    3 年    5 年    7 年    10 年
R         1.00    0.927   0.844    0.697   0.505   0.402   0.301   0.255   0.218
档位      原文    原文    原文    原文    原文→概要 概要   概要→关键词 关键词 墓地
```

- 每条经历记 `{decayR, decayAnchor}`：上次强化后的 R + 从什么时候算
- 被检索命中（`recall`）→ `decayR=1, decayAnchor=now`，重新从满值衰减
- 老数据没有这两个字段：按 `r=1, anchor=lastRecall||at` 反推，不会一上来团灭
- `important` / `longTerm` 照旧不参与老化
- 人物印象也走曲线：R < 0.22 才清

**三段模式（`ttlPolicy: 'hard'`，兼容旧配置）**

```
完整期（默认 90 天；严重事件按 expiresAt 延长）
   │ 到期：同人同天压成一条「（记不清了）谁：前 18 字…前后还有 N 件」
   ▼
卡片期（10 年）
   │ 每被提一次：+30 × 1.55^n 天（3~365）
   │ 连续 15 天被提 → 升长期
   ▼
长期（10 年）
   │ 到期：降回卡片，重新走一圈（不是遗忘）
   ▼
遗忘 → forgotten + archive.jsonl（原文留档，brain 里只留摘要）
```

### 8.3 谁不老化

```
important === true       反复交代过的事 / 蜕壳卡
facts / taste            永久（TTL = Infinity）
longTerm                 到期降级，不遗忘
```

### 8.4 蜕变（两次）

**第一次蜕皮（3.2.2）**：每条鱼按 id 定一个 7~14 天之间的日子；到点后的第一次结算，
把最弱的一条「性格/偏好」蜕成「我以前……」，只此一次。身份和规矩不参与。
之后就回到正常慢衰减（`DAILY_DECAY=0.9975`，约 1.5 年才掉到底），不会两周换一次人。

**年度蜕壳**：跨自然年时，把这一年"掉出去的人设命题"收成一张永久卡（`important: true`），
`formerSelves` 记录旧我；同时重写"我是谁"。这是"我以前……"的另一个来源。

### 8.5 压扁示例

```
2026-12-05 三条：
  主人：今天在群里聊到猫
  主人：橘猫很胖
  主人：猫粮涨价了
        ↓ 90 天后
一条： （记不清了）主人：今天在群里聊到猫…前后还有 2 件
```

### 8.6 档案层（10 年窗口外）

```
10 年外年份不常驻内存，但可检索：
  years/<年>.idx.json   词 → 该年 id（第一次查时构建）
  queryArchive(cue)     只读命中索引的年份 → 候选经历
  retrieve 的 archive 车道  最多 3 条进【想到的】
```

边界：只读（不续命）、关键词级（非语义）、每年首次查要建索引。
详见 `MEMORY-ARCHIVE-LAYER.md`。

---

## 9. 提炼层：从细节里长出来的东西

### 9.1 卡片 card

- 触发：压扁的东西攒够 8 条 → `makeCard(archived.slice(0,24))`；
- 内容：时间/在场的人/聊了什么/感受/没说完的，≤160 字；
- 上限：30 张（`addCard` 同名去重，超了删最老）。

### 9.2 纲 gist（`distillGists`）

两种：

| 类型 | 条件 | 文案 |
|---|---|---|
| 人物纲 | 印象 count ≥3 | `某人：认识，聊过 N 次，最近一次 YYYY-MM-DD`（3 年没提 → "名字有点想不起来了"） |
| 主题纲 | 汉字二元组出现 ≥3 次、跨 ≥2 天，且**至少 2 个人提过，或同一个人跨 3 天** | `「XX」这件事，N 次、跨 D 天、M 个人提过`；只取 top 2 |

3.2.1 修正：二元组必须是纯汉字（英文碎片 "ke" 不再成纲）；已经出现的主题如果不满足条件会被删掉。

**3.2.2 修正（小云指出的"词频废话"）**：
- 高频泛词进停用词表（问题/事情/东西/感觉/可能/应该/需要/看到…），「问题」出现 50 次也不再成纲；
- 同一个人只跨 2 天刷屏不算主题；两个人跨 2 天算；同一个人跨 3 天算；
- 文案不再只写"前后出现过 N 次"，而是带"跨几天、几个人"，能看出是不是真主题。
- 旧数据里的 2 条废纲（问题 / ke）已快照后清掉。

### 9.3 伞 umbrella

```
主题横跨 ≥180 天 或 某人聊过 ≥10 次 → 长成"伞"（结构记忆，不记次数）
最多 24 把
```

### 9.4 概念 / 关系 / 期待 / 惦记

| 结构 | 谁写 | 进唤醒吗 |
|---|---|---|
| concepts | `feiyu_learn term=...` / 教概念 | 命中才进（【她懂的】） |
| bonds | 关系模块 | 有 bond 时进【关系】 |
| expectations | `feiyu_mind expect` | 进【期待】（到期没兑现=落空） |
| threads | `feiyu_mind open` | 进【惦记】 |
| interactions | 说话/评论后回写 | 进【回过谁】 |

---

## 10. memoryV2：新一代记忆（默认影子）

### 10.1 存储

`<dataDir>/memory-v2.json`（**按 dataDir 共享，不按脑分**）：

```js
{
  version, enabled, mode: 'shadow'|'active',
  claims: { <id>: { id, key, subject, predicate, value, text,
                    status: 'active'|..., validFrom, validTo,
                    confidence, source } },
  people: { <name>: { name, aliases, facts, events: [{at,text}], firstSeen, lastSeen } },
  audit: [...最多 500],
  stats
}
```

注意：这是**已知设计取舍**——文件按 dataDir 共享，同一个 dataDir 下多条鱼会共用一份 v2。
当前实现依赖这一点来躲开"旧 DSH 进程写回 brain 把 v2 抹掉"。

### 10.2 claim 模型

```
key = subject \0 predicate
写入时自动判定：
  同值            → NOOP
  异值            → 旧 claim 的 validTo = now（SUPERSEDE），新 claim validFrom = now
  无旧值          → ADD
  显式 action     → add / update / delete / noop
```

### 10.3 抽取规则（不乱编）

```
必须有 who（没 subject 不抽）
排除猜测/疑问/没把握的句子（HEDGE_RE）
只认第一人称明确句式：
  「我(很|挺|比较|最|特别|有点)?(喜欢|爱|讨厌|怕|想要|想去|准备|计划|要|会|不会|不能|不吃|不喝|住在|叫|是|有) X」
  「I (like|love|hate|live in|am|have|want) X」
置信度 0.55~0.58，source='auto-extract'
显式 facts 优先：有 facts 就不做自动抽取
```

**别和主题纲搞混**：claims 是"某人有某个明确属性"（正则抽、带 validFrom/validTo）；
「问题出现过 50 次」那种是 §9.2 的**主题纲**（二元组词频）。两者不是一个层。
claims 少（现在 1 条）是设计取舍：宁缺毋滥，够 2 条再走 promote。

### 10.4 组装（assembleMemoryContext）

分区独立预算，避免一区吃光：

```
fixed 220 / core 200 / relevant 260 / recent 180 / summary 100（字）
relevant = 命中的 claim（最多 6）+ 命中的人物事件（最多 4）
```

当前只给测试/预览和 shadow 对比用；active 时才替换唤醒里的记忆段。

### 10.5 影子 → 激活的门

```
默认 shadow：只写不接管
active 需要：
  ① claims ≥ 2
  ② promote 时跑 30 条评估，v2 召回 ≥ 旧 memory
过不了就拒绝并打印差在哪（scripts/memory-v2-ctl.mjs promote）
```

现状：claims 1、people 4（她 135 事件 / 主人 7 / 访秋辞 2 / 睡不醒 1）→ 进不了 active。

---

## 11. 并发与一致性

| 问题 | 处理 |
|---|---|
| 多进程同时写同一只鱼 | `.lock` 文件锁；拿不到锁退回无锁写（不卡死） |
| 后写覆盖别人新加的计划/念头 | `merge=true` 的保存先跟磁盘合并 plans/pending/questions/lessons/wants/threads |
| 印象次数被旧内存写回 | 保存时取 max；加载时按年档对账 |
| 同一经历追加多次 | `_shardAt` 游标 + `_sharded` 标记 + `addEpisode` 去重 |
| 脑 id 尾空格生成第二条鱼 | `createBrain` / `assertSafeBrainId` 统一 trim |
| 主档损坏 | 先读 .bak；主备都坏 → 隔离 + 抛 `E_BRAIN_CORRUPT`，不静默重生 |
| 30 进程并发写 | 实测 300 条不丢（`scripts/bench-concurrency.mjs`） |

---

## 12. Token 账：记忆到底占多少

| 项 | 量 | 说明 |
|---|---|---|
| 检索预算 | 900 字 ≈ 800 token | 上限，不是每次都满 |
| 【想到的】硬截断 | 320 字 | wakeLine 里再次截 |
| 唤醒总预算 | 700 字 | 超出砍低优先级段 |
| 「此刻的她」 | 300 字（briefChars） | 人设摘要，不参与砍 |
| 年档 | 不直接进 prompt | 只有命中的几条进 |

对比：DSH 一次请求固定开销 33.4k token（工具表 30.6k），**记忆段通常不到 300 token**。
也就是说：**记忆不是 token 大头，工具表和历史才是。**

---

## 13. 真实鱼现状（2026-12-09 13:40）

```
经历          152 条（years/2026.jsonl，唯一副本）
归属          主人 149 · 访秋辞 2 · 睡不醒 1 · 空 0
来源          api 142（DSH 桌面）· dsh 7 · qq-window 2 · onebot 1
重要          31 条（important + longTerm）
压扁          0 条（90 天完整期还没走完，或已标重要）
卡片          0 张
纲            2 条（「问题」50 次、「ke」50 次）——存量旧数据，下次 tick 会按新规则重算
伞            0 把
印象          3 人（主人 149 次 / 访秋辞 2 / 睡不醒 1）
shards        2026: count 152, from 11-21, to 12-09
recent        30 条
brain.json    84.4 KB
brain 目录    2.74 MB（其中快照 6 个）
memoryV2      shadow · claims 1 · people 4
```

---

## 14. 运维命令

```powershell
# 看记忆现状
npx feiyu status

# 每日结算（压扁/遗忘/纲/伞/蜕壳）
npx feiyu tick

# 看 memoryV2 状态 / 试 promote（有门，会拒绝）
node scripts\memory-v2-ctl.mjs status --data <dataDir> --id default
node scripts\memory-v2-ctl.mjs promote --data <dataDir> --id default

# 旧记忆补 who（默认 dry-run，会顺带重算印象）
node scripts\memory-backfill-who.mjs --data <dataDir> --id default --apply

# 年档去重（默认只报告）
node scripts\memory-dedupe.mjs --data <dataDir> --id default --apply

# 快照清理（默认只报告）
node scripts\snapshot-prune.mjs --data <dataDir> --id default --apply

# 体检
node scripts\selfcheck-brain.mjs
node scripts\test-edge-cases.mjs
node scripts\test-memory-hygiene.mjs
```

---

## 15. 已知边界与未解

```
1. 卡片层现在是 0：她 11-21 才开始记事，90 天完整期还没走完；大约 2027-02 之后才会出现第一批压扁。
2. memoryV2 active 进不去：claims 只从显式 facts / 严格第一人称句来，聊天里几乎不产生。
   已定：不自动从 episode 硬抽（会编），要 active 就走 promote 的门。
3. traits 一直是空：印象只记"聊过几次/最近一次"，没有从经历里归纳"这人什么性格"。
4. 主题纲是词频逻辑，会出「问题」这种工作词；只修了英文碎片，没换抽取方式。
5. 开发期记忆：本机 142 条 api 经历基本是"和开发者调插件"，不是她的生活。
6. snapshot 只含 brain.json，不含年档/思维/日记；完整搬家要复制整个目录。
7. memoryV2 的 store 按 dataDir 共享；同一个 dataDir 下多条鱼的 claims 会混在一起。
```

---

## 16. 一条消息的完整时序

```
宿主收到消息
  │
  ├─► observe(who, text)
  │     归一化 → 噪声？ → 影子？ → 严重度/记仇 → 重复检测
  │     → addEpisode（去重）→ memoryV2 摄入 → scheduleSave
  │
  ├─► wakeLine(cue)
  │     cue(who, words, mood) → retrieve
  │       五条车道 → 900 字 → clip64/去重
  │     → touchByIds（命中续命）
  │     → memoryV2 shadow 对比（可选 active 替换）
  │     → 按 WAKE_PRIORITY 拼 → budget 700
  │
  └─► 生成回复（这之后记忆不再变，除非回复本身触发 observe/learn）
        150ms 后：saveBrain
          锁 → 合并 → 备份 → 分片追加 → shards 索引 → recent 30 → 写 brain.json
```

---

## 17. 速查：什么会进 prompt，什么不会

| 数据 | 进 prompt？ | 怎么进 |
|---|---|---|
| `persona` | 总是 | 保底段，不砍 |
| `memory.impressions[who]` | 有 who 时 | 【想到的】人物车道 |
| 命中经历 | 命中时 | 【想到的】，最多 64 字/条 |
| 卡片 | 最近 2 张 | 【想到的】 |
| 纲/伞 | 有条目时 | 【想到的】（最多 4+3） |
| `facts`/`taste` | 词命中时 | 【想到的】 |
| 未命中的 99% 经历 | **不会** | 留在年档里 |
| memoryV2（shadow） | **不会** | 只写对比 |
| memoryV2（active） | 会 | 替换【想到的】 |
| 审计/备份/快照 | **不会** | 只落盘 |

---

**一句话收束：她把"经历"存成只追加的年档，把"印象"熬成纲和伞，把"想起"当成续命，把"想不起"当成遗忘。记忆系统的全部设计，都是围绕"下一次被提到时还能不能想起来"。**

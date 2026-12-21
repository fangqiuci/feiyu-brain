# 思维层逻辑（2026-12-16 更新）

> 当前版本：3.4.1（含 3.2.3 的思维逻辑）。
> 代码：`core/thinking.js`、`index.js`（注入/唤醒）；数据：`thinking.json` + `brain.json.thinking`。

---

## 0. 先回答：这次“思维修复”修的是什么

**修的不是“再多加规则”，是三条选择逻辑：**

```
① 观点命中后，组成它的原则不再重复注入
   之前：观点（两条原则的合并）+ 两条原则一起出来
         → 占用 THINK_LIMITS.standard=2 的全部名额
         → 别的经验一条都挤不进来
   现在：观点 basis 里的原则直接跳过

② 规则去重改为“归一化文本”
   之前：只比较原文，换标点/空格就算两条
   现在：去空白、去常见标点、转小写后再去重
        （观点 / 原则 / 经验共用）

③ 给“经验”至少留一格预算
   standard=2 且存在命中经验时：
     最多 1 条观点/原则 + 1 条经验
   compact=1 时仍优先规则（预算太紧）
   没有经验时才让规则填满
```

测试在 `scripts/test-opinions.mjs`：
- 观点命中不再带出 basis 原则；
- 观点/原则不能吃光经验预算。

## 0.1 2026-12-16 后的反馈升级

```
learnTurn（有 draft/final）
  → 上一轮注入规则撞没撞
  → wins/losses 写回经验/原则/观点：
       win  +0.02 confidence
       loss -0.05 confidence
       累计 >=3 loss 且 confidence <0.35 → stale

noteThinkingOutcome（没有 draft 的宿主）
  → 只核对 final 是否撞上一轮规则
  → 不伪造经验，只写结果置信度
  → DSH 插件用 assistant-stream + turn-stopping 自动调用

检索：
  → 把 brain.meta.lastTurn.scene 和当前 cue 拼成 contextCue
  → wins/losses 参与排序（最多 ±0.2）
  → reviewDraft 也包含观点
```

DSH 没有独立 draft 时只能做“结果反馈”，不能凭空造经验；
真正的经验仍来自 `feiyu_learn(draft, final)` / 宿主 learn-queue。

## 0.2 2026-12-16 补齐的剩余项

```
冷启动提醒：
  wake 有未答的 coldStart 题 → 【冷启动】未答 N 题（不再带题面/长命令）
  用 feiyu_coldstart submit 交回答复；答完就不再提醒

反例 antiCases：
  规则 loss 时记下触发 cue（最多 4 条）
  同一个 cue 再来 → 只降分，不永久屏蔽（避免越撞越空）
  win 且 cue 命中 → 清掉同 cue 的反例
  优先级：观点 +0.05 > 原则 +0.03 > 经验 0

自动回放计划：
  recordModel 发现模型变化 → profile.replay 自动抽最多 12 条旧案例
  唤醒提示“已自动抽出 N 条旧案例，等宿主用 feiyu_migrate submit 校准”
  判定仍由新模型/主人给，不自动清 stale
```

---

## 1. 三层结构

```
经验 experience  = 一个具体情境 + 一条做法（来自草稿 vs 终稿）
原则 principle   = 同类经验 >= 2 条，压成一条更快的判断
观点 opinion     = 同轴原则 >= 2 条，压成“她怎么看世界”
```

不是“攒流水账”：经验 `move` 以 `moves[]` 保存，原则按 `move` 分组，
观点按 `OPINION_AXES`（restraint / contact / boundary）分组，再按 scope 细分。

---

## 2. 从哪来

### 2.1 冷启动

```
卡里的矛盾（嘴硬/心软、好奇/社恐、要强/怕丢脸…）
  → coldStartDilemmas() 出题
  → 宿主让模型回答
  → absorbColdStart() 写进 experiences，features.coldStart=true
  → 之后按经验/原则/观点继续长
```

卡变了：`coldStartFor(brain, cardHash)` 会重新出题，并把旧卡的冷启动经验降 stale。

### 2.2 每一轮：草稿 vs 终稿

```
draft = 模型按人设先写的
final = 真正发出去的（可能被主人改过）

diffToExperience(draft, final, scene):
  结尾总结/升华、列点、客服腔、没接情绪、太长、硬答/编、不抛回问题
  → 只抽“机器能判”的行为差，不猜语义
  → 经验：scene / keys / move / moves / anti / evidence
  → confidence 初始 0.35
```

同场景同做法：合并证据、涨 confidence；
同场景但说法明显不同：存 variants，保留第二种说法，不一刀切。

### 2.3 原则 / 观点

```
经验 >= 2 条同 move  → 原则
   scope = 经验 keys 里出现最多的 6 个
   confidence = 0.5 + 0.08×min(6, N)，上限 0.9
   证据只剩 <2 条 active → 原则 stale

原则 >= 2 条同轴 → 观点
   规则 = “在「scope」这类情境里，她更愿意 + moves 排序”
   confidence = 原则均值 + 0.06，上限 0.92
   证据 <2 条 → 观点 stale
```

### 2.4 每日演化

```
evolveThinking():
  年龄 >= 30 天的经验/原则/观点：慢降 confidence
    每次最多降 0.15（按 age/365 × 0.1）
  低于 0.35 的原则/观点 → stale
```

`settleBrain`（每日结算）调用它；不靠换模型、也不靠再训练。

### 2.5 换模型

```
recordModel(): model 变化 → profile.stale=true
migratePlan(): 拿她自己的旧案例
migrateSubmit(): 主人抽检 same / not-her / better
   same    → 旧经验退役（新模型本来就会）
   not-her → 保留、涨 confidence
   better  → observed 观察
   unjudged → 不进指标
弱信号只在没有人工判罚时用；没判据不清 stale
```

---

## 3. 怎么选出来（当前算法）

`retrieveThinking(brain, cue, k)`：

```
cue 文本 → bigrams

观点：
  要求 scope 命中
  score = confidence × 0.9 + 命中数 × 0.35
  阈值 0.75，最多取 1 条

原则：
  先排除被选中观点的 basis 里的原则
  要求 scope 命中
  score = confidence × 0.8 + 命中数 × 0.3
  阈值 0.6，最多 min(3, k) 条

合并：
  观点 + 原则 → 归一化文本去重
  若 k >= 2 且捞到经验：规则最多 k-1 条，给经验留 1 格
  若 k = 1：优先规则
  若不存在经验命中：规则可填满 k
  再和 retrieveExperiences() 合并，按归一化文本去重
```

### 没有命中时

```
有 cue 但完全没命中：
  → 不伪造判断
  → 回退：只有 coldStart 经验（confidence >=0.25）时给 1 条
  → 否则动态为空（静态协议仍在）

没有 cue：
  → 取 confidence 最高的 2 条经验
```

---

## 4. 怎么注入

### 4.1 静态协议

```
【她的思维】这是你此刻思考的一部分（和模型 1:1 同级）：
判断不是参考，先按判断决定怎么说；冲突时按身份优先，不照搬；不要复述。
```

每轮都在，短。

### 4.2 动态规则

```
compact   1 条
standard  2 条（默认）
deep      3 条
```

前缀 `【她的思维】` + 动态行；`clipThinking` 硬上限 **180 字**，超了截断动态部分。
没有动态规则时只给静态协议，不塞“空窗提示”。

### 4.3 放进哪里

- `wakeLine` 的 `thinking` 段：静态协议 + 动态规则；
- `wakeParts`：身份 / 判断分开（判断单独交给宿主）；
- `wakeLayers` 的 stable 段包含 persona/virtue/thinking；volatile 放其余；
- DSH 插件默认通过 `systemPrompt.context` 注入；`feiyu_wake` 也可单独取。

> 注意：thinking 的 stable 段包含动态规则，学到新经验/规则命中变化时它会变；
> 这是“极少变”的可接受变化，不是每轮都变。

---

## 5. 学完怎么知道有没有用（采纳）

`learnTurn` 会拿 `brain.meta.lastThinking.rules` 对 `final` 复核：

```
没有动态规则                → adherenceEmpty
距上次注入 >10 分钟          → adherenceStale
命中规则但 final 撞规则       → adherenceLosses
没撞                        → adherenceWins
```

最近 20 条在 `thinkingOf().adherenceLog`；
`thinkingMetrics` 给 coverage / editRate / reuseRate / adherenceRate；
`turns >= 10` 且覆盖率 < 50% 时给降级警告（宿主没给草稿）。

---

## 6. 当前这条鱼的数据

```
经验        0
原则        0
观点        0
冷启动题    2 道（answers 0）
model       未登记
```

所以现在实际注入的动态思维规则是空的，只有静态协议。
要让思维层长起来，宿主需要：

```
feiyu_learn(draft, final, scene)
冷启动 feiyu_coldstart → submit
每天 feiyu_tick（evolveThinking）
```

---

## 7. 为什么这样修

原来的问题是“观点和原则重复”，但根源是**规则之间没有去重和预算分配**：

```
观点 = 两条原则的合并
观点 + 两条原则 → 3 条（标准只给 2 条）
→ 观点把其他经验挤掉了
```

所以这次不是简单删一条文本，而是：

```
规则去重（归一化）
+ 观点 basis 不重复
+ 经验预算保留
```

这三条一起保证：
- 观点仍然在（她怎么看世界）；
- 原则不重复（不把观点拆开再背一遍）；
- 经验有机会进来（真正的情境做法不被观点挤没）。

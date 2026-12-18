# 情绪 + 记忆系统现状（2026-12-12）

> 这条鱼：`default`（测试数据）
> 数据目录：`C:\Users\Admin\qq-bridge\state`
> 这份是“现在长什么样”的快照；规范看 `MEMORY-SYSTEM.md`、`EMOTION-EXPRESSION.md`。

---

## 0. 一张总图

```
用户/事件
   │
   ├─ observe() ──► 记忆
   │     ├─ 噪声/去重/who 兜底
   │     ├─ emotionalWeight / 严重度
   │     ├─ important（反复交代）
   │     ▼
   │   episodes ──► 曲线老化（14 天保鲜 / 166 天半衰 / 10 年墓地）
   │     │              │
   │     │              ├─ 半年：摘要
   │     │              ├─ 1.6 年：关键词
   │     │              └─ 10 年：墓地
   │     │
   │     └─ 被检索命中 → recall：R 重置、续命
   │
   └─ feel() ──► 情绪
         ├─ OCC 评价（relevance / stake / coping / attribution）
         ├─ 五激素（DA / SER / OXY / CORT / MEL）
         ├─ PAD（愉悦 / 唤醒 / 掌控）
         ├─ 找词（10 个基础词 + 学过的词）
         └─ 表达层（脸 / 语气 / 动作，7 种输出）

检索时两边会碰面：
  心情 → 情绪车道（mood lane）
  记忆 →【想到的】/【在别处看到的】/【惦记】
```

---

## 1. 情绪系统

### 1.1 三层结构

| 层 | 做什么 | 文件 |
|---|---|---|
| **① 实例层** | 每次 `feel()` 记一条“当时什么感受” | `core/emotion.js` |
| **② 词层** | 10 个基础词 + 学来的词 + 变体/分裂/归纳 | `core/emotion.js` + `vocab` |
| **③ 表达层** | PAD/心情 → 脸、语气、动作；只读投影 | `core/expression.js` |

### 1.2 `feel()` 怎么算

```
输入：
  valence（-1~1）/ intensity（0~1）
  或 kind（显式语义）：
    praised / insulted / apology / ignored / reunion / comforted / blamed

计算：
  OCC 评价 → relevance / stake / coping / attribution
  五激素   → DA / SER / OXY / CORT / MEL
  PAD      → p 愉悦 / a 唤醒 / d 掌控
  找词     → 离 PAD 最近的那个词（10 个基础词 + 学过的词）

输出：
  word、pad、intensity、hint（脸/语气/动作）
```

`kind` 是宿主给的**显式语义**，不用文本猜情感；B7 就是让 QQ 桥接在明确场景下传 kind。

### 1.3 词库怎么长

```
基础 10 词（每个都有 pad / cause / body / action）：
  委屈 生气 高兴 失落 烦 慌 得意 无聊 累 暖

实例：
  同一个词 5 分钟内不重复记，每词最多 20 条

变体：
  落在原型半径外的感受，按坐标聚成 variants

分裂：
  变体 ≥3 且离原型 ≥0.8×半径 → splitCandidates
  只给候选，不自动命名；命名要走 propose / confirm

归纳：
  同一个词攒够 3 条实例 → induce 出她自己的定义
```

### 1.4 校验（E1~E4）

```
E1 有触发
E2 有身体反应
E3 有行为倾向
E4 能解释“这次和上次哪里不同”
   —— 会比较最近两条实例的 PAD；差得不够（距离 <0.1）就不算解释得清
```

### 1.5 表达层（第③层）

```
PAD/mood → 六张脸 + nuance + 动作 + 强度
        → 7 种输出：
          generic / live2d / vrm / emotivoice / elevenlabs / gpt-sovits / sillytavern
只读投影：外部永远不能反向写情绪
```

### 1.6 她现在的情绪（实测）

```
PAD          p=-0.063  a=0.099  d=0.488
mood         "烦"
moodSource   brain
carryover    0.05
五激素       DA 42.7 / SER 51.3 / OXY 40 / CORT 33.3 / MEL 25
OCC          relevance 0.50 / stake -0.035 / coping 0.381 / attribution internal
表达投影     face=angry / nuance=annoyed / gesture=turnAway / intensity 0.229
声音         style=annoyed / rate 1.032 / pitch 0.034 / energy 0.346
词库         10 个基础词
实例         1 条（烦：cause=“闲得慌”）
变体/候选    0 / 0
```

**结论：她现在是真的“有点烦”，但情绪数据很薄——只有 1 条实例。**
B7 接上后，明确夸奖/辱骂/道歉等场景会开始喂 `feel`，实例才会长起来。

---

## 2. 记忆系统

### 2.1 写入链路

```
observe()
  ├─ 噪声拒绝：黑话学习/群聊系统/报错/系统提示词（B2）
  ├─ 去重：同 id / 同人同话 10 秒
  ├─ who 兜底：没有 sender → 主人
  ├─ 严重度：生气/羞辱类延长 expiresAt（hard 模式用）
  ├─ important：近 21 天同话题 ≥3 次 → 重要 + 长期
  └─ memoryV2 影子写入（不接管）
```

### 2.2 老化：曲线模式

```
0–14 天     R=1.000   原文
90 天       R=0.693   原文
180 天      R=0.500   → 摘要（同人同天合一条）
1.6 年      R=0.300   → 关键词（正文 ≤30 字）
10 年       R=0.220   → 墓地
```

- 命中一次：`decayR=1, decayAnchor=now`，保鲜期重新算
- `important` / `longTerm` 不参与老化
- 人物印象也走曲线，R<0.22 才清

### 2.3 第一次蜕皮

```
每条鱼按 id 定在 7~14 天里的某一天
到点后第一次结算：蜕掉最弱的性格/偏好 →「我以前……」
只此一次；身份和规矩不动
```

她：`firstShedAt` 已记录（2026-12-10 左右），说明第一次蜕皮已经发生。

### 2.4 检索

```
一次 retrieve：
  900 字预算 / 最多 10 条

车道：
  app / card / umbrella / gist / person
  keyword / keyword-episode / mood / recent / weight

命中后：
  去重（id + 文本）
  长经历截 64 字
  touchByIds：R 重置
```

唤醒里再截到 **320 字**，进【想到的】。

### 2.5 存储

```
<data>/brains/<id>/
  brain.json          人设/情绪/近况/索引
  years/YYYY.jsonl    原文年档（只追加，永久）
  archive.jsonl       压扁/遗忘归档
  snapshots/          快照
  shadow.jsonl        影子模式
  days/               日记素材

加载窗口：3650 天（10 年）
窗口外年份：默认不加载；有 important 的年份破例加载
保存清理：只删 0 字节年档（以前会误删窗口外年份）
```

### 2.6 派生层

```
人物纲：每个聊过的人（count ≥3）
主题纲：汉字二元组，跨 ≥2 天，且 2 人提过 / 同一人跨 3 天
伞：人物聊够 10 次，或主题横跨 180 天
卡片：压扁到一定数量才结；蜕壳卡永久
facts / taste：长期
```

### 2.7 她现在的记忆（实测）

```
活跃经历     192 条（2026 年档）
重要        39 条
卡片        0
纲          3 条：
              主人：认识，聊过 189 次，最近一次 2026-12-10
              「插件」23 次、跨 5 天、2 个人提过
              「记忆」21 次、跨 4 天
伞          1 把：主人：一直在的人
人物印象     3 个：主人 189 / 访秋辞 2 / 睡不醒 1
facts       0
墓地        0
memoryV2    shadow：claims 1 / people 4 / events 0
```

**结论：她的长期结构是“主人 + 插件/记忆两个主题 + 一把人物伞”，细节层还没开始压扁（卡片 0）。**

---

## 3. 两套系统怎么互相影响

### 3.1 情绪 → 记忆

```
feel() 的情绪强度 → 这条经历的 emotionalWeight
observe 的严重度  → expiresAt 延长（hard 模式）
mood             → 检索的 mood lane（同心情的旧事更容易浮上来）
```

### 3.2 记忆 → 情绪

```
回忆到旧事 → 可能再次 feel
重要记忆/反复出现 → 人设漂移（drift）
长期关系 → 好感/依恋（bond/affinity）
```

### 3.3 共享出口：唤醒

```
【心情】    ← 情绪系统
【想到的】  ← 记忆检索
【在别处】  ← 平台记忆
【惦记】    ← mind/threads
【等着】    ← expectations
```

唤醒总预算 700 字；记忆段 320 字；超了按优先级砍。

---

## 4. 现在能做什么 / 不能做什么

### 能

```
✓ 记经历、去重、重要标记、10 年曲线老化
✓ 检索（多车道、900 字/10 条、命中续命）
✓ 情绪：PAD + 10 词 + 实例 + 表达层
✓ 第一次蜕皮（7~14 天）
✓ 人物纲/主题纲/伞
✓ 快照/回滚/坏档恢复
✓ memoryV2 影子写入（不接管）
```

### 不能 / 还没做

```
✗ 150 年：档案索引 + 懒加载
✗ 墓地原文默认不检索（10 年后）
✗ memoryV2 还没 active（claims 1，门没过）
✗ 主题纲只做门槛，没做语义聚类
✗ 情绪实例还很少（只有 1 条）
✗ 情绪变体/分裂/归纳还没真正跑起来（数据不够）
```

---

## 5. 运维命令

```powershell
# 看状态
node -e "import('./index.js').then(async B=>{B.configure({dataDir:'C:/Users/Admin/qq-bridge/state'});console.log(B.exportBrain('default').affect)})"

# 看情绪投影
curl http://127.0.0.1:<端口>/expression

# 看唤醒
node -e "import('./index.js').then(async B=>{B.configure({dataDir:'C:/Users/Admin/qq-bridge/state'});console.log(B.wakeLine('default',{text:'在吗'}))})"

# 看记忆体检
node scripts/selfcheck-brain.mjs

# 看工单回归
node scripts/test-workorder-20261212.mjs
```

---

## 6. 一句话总结

```
情绪：10 个基础词 + PAD + 五激素 + 实例/变体/表达层；
      她现在“烦”，但只有 1 条实例，B7 接上后才会长。

记忆：192 条经历、39 条重要、3 条纲、1 把伞；
      半年转摘要、十年进墓地；细节还没开始压扁。
```

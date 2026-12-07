# feiyu-brain 运行逻辑（3.1.4）

> 这不是功能列表，是“输入从哪进来、经过什么、写到哪、唤醒时又怎么出去”。
> 所有阈值都以当前代码为准；改代码要同步改这份。

---

## 0. 总数据流

```
宿主收到消息
  ├─ POST /observe   → 经历 / 人设权重 / 关系 /（带 valence 时）情绪
  ├─ POST /feel      → 情绪（也可以单独调）
  ├─ POST /wake      → 此刻的她 + 记忆检索 + 思维检索
  ├─ 模型生成
  ├─ POST /learn     → 草稿 vs 终稿 → 思维经验
  └─ POST /tick      → 记忆结算 / 人格漂移 / 思维演化

持久化：
brain.json          主档（人格、记忆、情绪、关系、身体、计划）
thinking.json       思维主档（经验/原则/观点/指标）
thinking.json.bak   写前备份
years/*.jsonl       按年经历
archive.jsonl       被压扁/遗忘的原文
shadow.jsonl        影子模式“本来会发生什么”
```

**核心边界**：大脑不发送消息、不接平台、不抓设备；输出文本和意图，手在宿主。

---

## 1. 学习逻辑

### 1.1 学习信号

不是模型自我报告，是**外部差分**：

```
草稿 draft  = 模型第一版
终稿 final  = 用户/宿主最终发出去的版本
学习信号    = final - draft
```

没有草稿或没有终稿，就不学。三种跳过都计数：

```
recorded             草稿≠终稿，且抽出了做法
skipped_no_draft     只给终稿
skipped_identical    草稿=终稿
skipped_no_signal    改了，但没认出可复用做法
```

### 1.2 从差分抽什么

`core/thinking.js` 的 `diffToExperience()` 只认机器可判的 7 类：

| 差分 | 抽出的做法 | 反例 |
|---|---|---|
| 草稿有“总之/所以/希望/最后”，终稿没有 | 说完就停，别总结 | 结尾总结/升华 |
| 草稿有列点，终稿没有 | 用口语连起来，别列点 | 1./- 列点 |
| 草稿没有“不确定”，终稿有 | 不确定就说不知道 | 硬答/编 |
| 草稿有客服腔，终稿没有 | 别客服腔 | 很高兴/请问还有什么 |
| 草稿第一句没接情绪，终稿接了 | 第一句先接情绪 | 上来就讲道理 |
| 终稿比草稿短 > max(20 字, 40%) | 说短一点，别铺满 | 话多/解释太多 |
| 草稿没问句，终稿有 | 不确定时把问题抛回去 | 自己硬扛 |

一条经验可以同时命中多条：`moves[]` 全保留，`move` 只是第一条（兼容旧字段）。

### 1.3 经验长什么样

```json
{
  "id": "exp_xxx",
  "scene": "用户原话前 40 字",
  "keys": ["猫猫", "好可", "可爱"],
  "move": "说完就停，别总结",
  "moves": ["说完就停，别总结", "不确定时把问题抛回去"],
  "anti": "结尾总结/升华",
  "antiRules": ["结尾总结/升华", "自己硬扛"],
  "features": {
    "who": "老爹", "familiar": true, "seen": 12,
    "followUp": false, "ownerEdited": true,
    "lenDelta": -13, "sameTopic": true, "gapMin": 4
  },
  "evidence": [{"draft": "...", "final": "...", "at": 0}],
  "confidence": 0.35,
  "sourceModel": "V4.1",
  "hits": 0, "wins": 0, "losses": 0,
  "status": "active"
}
```

### 1.4 合并与置信度

同一场景（`sim(scene) > 0.55`）且主做法相同：

```
同一说法重复：confidence +0.08，evidence 追加（最多 6 条）
不同说法：    confidence +0.03，进 variants（最多 4 条）
```

经验上限 300 条；超过丢最旧。经验会随时间降权（`evolveThinking`）。

### 1.5 学完什么时候压原则/观点

```
经验（≥2 条同 move） → 原则
原则（≥2 条同轴同 scope） → 观点
```

见下一节。

### 1.6 换模型迁移

```
model 变了 → profile.stale = true，唤醒出现【换模型了】
migrate plan   → 拿她自己的旧案例（最多 N 条）
宿主用新模型重答
migrate submit → 主人抽 5 条判 same / not-her / better
                 没判据：unjudged，不进指标，不清 stale
```

原则/观点靠证据存活；迁移判 `not-her` 会退役经验，证据不足的原则自动 stale。

---

## 2. 思维逻辑

### 2.1 三层

```
经验 experience   一个情境 + 一条做法（来自 draft/final 差分）
原则 principle    同 move 的 active 经验 ≥2 条
观点 opinion      同轴（restraint/contact/boundary）且同 scope 的原则 ≥2 条
```

### 2.2 原则

`consolidate()`：

```
按每条经验的 moves[] 分组，不只看 move
同组 active 经验 ≥2 → 一条原则
scope = 组内 keys 出现次数前 6
confidence = 0.5 + 0.08 × min(6, 经验数)
evidence = 最近 8 条经验 id
```

已有原则：

```
有新证据（count/evidence 变长）→ confidence +0.02，at 更新
没有新证据 → 保持，不重置
证据 alive <2 → status = stale
原则上限 100
```

自然衰减（`evolveThinking`）：

```
年龄 ≥30 天开始
drop = min(0.15, ageDays/365 × 0.1)
confidence 最低 0.2
<0.35 → 退役
```

**原则不是只增不减。**

### 2.3 观点

观点按 **axis + scope** 分组，不再只有三条写死文案：

```
restraint  克制：别总结/说完就停/别列点/别客服腔/说短一点
contact    接触：接情绪/问题抛回/先接
boundary   边界：不确定/不知道/别硬答/别硬扛
```

每个 scope token 一组；同组原则 ≥2 条：

```
id = op_<axis>_<scope>
rule = “在「猫」这类情境里，她更愿意说完就停、别总结。”
scope = [该 scope]
basis = 原则 id
count = 原则数
confidence = 均值 +0.06，上限 0.92
```

没有共享 scope 时退回全轴一组。观点上限 30；同样有年龄衰减和 basis 不足降级。

### 2.4 唤醒时怎么选

`retrieveThinking(brain, cue, k=3)`：

```
观点：scope 的 bigram 命中 cue，score >= 0.75，最多 1 条
原则：scope 的 bigram 命中 cue，score >= 0.6，最多 2 条
经验：只在上面都没有时补位；空 cue 才默认给经验
```

**情境没命中就不硬塞**。同一 rule 去重，原则/经验不会重复念。

注入格式：

```
【她的思维】
· [她怎么看] 在「猫」这类情境里……
· 说完就停，别总结
· 先说“谁惹的？”再接……
（模型能力和她的思维各占一半，1:1，同级……）
```

### 2.5 1:1 的准确含义

```
身份（卡） > 判断（思维） > 模型惯性
```

1:1 是 **prompt 级**：思维和用户话一起进入生成，不是发出去后再拿规则审。  
**不是权重级**：没有微调模型，模型仍可能忽略。要靠盲测验证。

可选审稿 `feiyu_think draft` 只做机器可判规则：

```
结尾总结 / 列点 / 客服腔 / 没接情绪 / 太长
→ pass / revise
```

### 2.6 持久化

```
thinking.json       主档 v1
brain.json.thinking 镜像
thinking.json.bak   写前备份
wake                坏档会自愈（3.1.1）
cardHash            卡变了，冷启动两难才重生成
```

启动时合并两个来源；`thinking.json` 坏/丢，从镜像补；镜像也坏，用主档写回。

---

## 3. 记忆逻辑

### 3.1 六层

| 层 | 存什么 | 寿命 | 代码 |
|---|---|---|---|
| 细节 episode | 谁说了什么、当时心情 | 21 天没人提 → 卡片 | `memory.js` |
| 卡片 card | “（记不清了）谁：大概…” | 2 年 | `memory.js` |
| 纲 gist | “某人：聊过 12 次” | 永不老 | `distillGists` |
| 伞 umbrella | “某人：一直在的人” | 永不老 | `distillUmbrellas` |
| 概念 concept | “上学：为了学到知识” | 永不老 | `concept.js` |
| 自述 self | “我是被老爹养大的…” | 蜕壳重写 | `self.js` |

外加：

```
facts          事实
impressions    对某人的印象（traits/count/lastAt）
taste          对词/内容的偏好
interactions   她回过谁、评论过谁
apps           平台记忆（刷过什么、停在哪）
formerSelves   蜕下来的旧我
forgotten      已遗忘的摘要
```

### 3.2 生命周期

```
完整 21 天没人提
  → 压成卡片（同人同天合并，“记不清了”）
  → 2 年没人提 → 遗忘（进 archive.jsonl，不再回 wake）
```

被提一次：

```
卡片：expiresAt += extendDaysFor(recallCount)
      30 × 1.55^n，封顶 365 天，保底 3 天
完整：计时归零
连续提 ≥15 天：升级长期（2 年）
长期到期：降回卡片，不是直接遗忘
```

**重要记忆**：

```
同话题反复 ≥3 次 → important=true → 永不压扁
被凶得越重 → expiresAt 延长（21 + severity×180 天）
```

`archive.jsonl` 保存原文；超过 5MB 压 `.gz`；`years/YYYY.jsonl` 按年分片，带 brainId。

### 3.3 `observe` 写什么

```
事件归一化
  ├─ 匹配人设 units → consistent / conflicting
  ├─ 有人设权重变化 → persona.moves + yearMoves
  ├─ 到 0.15 以下 → shed 成 formerSelves
  ├─ 带 valence → 先 feel（保证记忆里的心情是“这件事之后”）
  ├─ 同人同话 5 分钟内 → repeat，不新开
  ├─ 判严重度 → 记仇/道歉
  ├─ 反复出现 → important
  ├─ 写 episode（who/what/feel/mood/emotion/evidence）
  ├─ 写 impressions（这个人来过几次）
  ├─ 写 interactions（回过谁）
  └─ 带 app → recordSeen + 内容品味
```

### 3.4 检索

`retrieve(cue, memory, budget=900 字)` 按通道取，去重：

```
app 平台
card 卡片
umbrella 伞
gist 纲
person 这个人 + 最近三次
keyword 概念 + 态度
mood 同情绪旧事
recent 近 7 天情绪最重三件
```

不是向量检索；是“线索勾记忆”。被 retrieve 命中的经历会 `touch`，续命。

### 3.5 自动结算

```
observe 时 episodes≥240 且距上次 >6h → 自动 settle
feiyu_tick / settleBrain → 手动结算
```

结算：压卡片、长期降级、卡片遗忘、facts/impressions 清理、archive。

---

## 4. 情绪逻辑

### 4.1 输入

```
valence  -1..1   这件事对她好不好（宿主可给）
intensity 0..1   强度
kind             宿主不想算 valence 时给事件类型
who/what         谁、发生了什么
```

`kind` 映射（3.1.1，不猜文本语义）：

```
praised +0.55 / insulted -0.65 / apology +0.25
ignored -0.35 / reunion +0.50 / comforted +0.45 / blamed -0.40
```

### 4.2 事件 → OCC 四维

`core/hormone.js`：

```
① relevance  跟我有关吗（有 who/被@ → 0.85，否则 0.5）
② stake      利害 = valence
③ coping     扛得住吗（血清素高、皮质醇低、自信高 → 高）
④ attribution 怪谁（有 who → external，否则 internal）

weight = intensity × relevance × (好事 ? 1 : 1.6 - 0.8×coping)
```

### 4.3 OCC → 五条激素

| 激素 | 半衰期 | 作用 |
|---|---|---|
| DA 多巴胺 | 0.5h | 奖励/冲动，来得快 |
| SER 血清素 | 36h | 稳定/满足 |
| OXY 催产素 | 8h | 亲密/信任 |
| CORT 皮质醇 | 4h | 压力 |
| MEL 褪黑素 | 10h | 困倦 |

人设参与：

```
敏感 → 坏事 CORT 涨得凶
心软 → 好事 OXY 涨得快
活泼 → 好事 DA 涨得多
嘴硬 → 坏事表面掉得少，实际更久
```

激素不是定时器，是**问的时候按真实经过时间衰减回基准**。

### 4.4 激素 → PAD

```
p 愉悦 = SER + DA + OXY - CORT - MEL
a 唤醒 = DA + CORT - MEL - SER
d 掌控 = SER + CORT 反向 + 自信
```

输出：

```
PAD 三轴
label（词表命名；词表空 → “不知道，就是很不舒服”）
stage 1/2/3（有感受没词 / 会命名 / 会归纳）
```

### 4.5 五层

| 层 | 内容 | 入口 |
|---|---|---|
| A 前因 | 因为谁说了什么、OCC 判断 | `feiyu_emotion why` |
| B 对象 | 对某人的长期感觉 `p` | `toward` |
| C 重评 | 想起旧事，只能把 CORT 往下压 | `reappraise` |
| D 哄 | 主人 2.2 / 家人 1.8 / 熟人 1.4 / 生人 0.5 | `comfort` |
| E 基线 | 从 traits 算底色偏阴/偏亮 | `baseline` |

### 4.6 余温与底色

```
情绪余温：按真实经过时间衰减，不是固定 35%
长期均值 affect.avg：指数滑动平均，约 30 天
biasOf：长期均值 → PAD 起点最多 ±0.15
moodBaseline：traits → 底色（活泼/心软/敏感/嘴硬…）
```

### 4.7 内部情绪

`internalFeel` 不靠用户说话：

```
无聊 ≥0.5          → 负面
≥1.5 天没人说话    → 负面
关系缺位            → 负面
封顶 -0.45 .. +0.2
```

这就是“没人理她，她自己会难受”的那条线。  
但它仍由宿主调 `internalFeel` 或 tick 触发，不是后台线程。

### 4.8 情绪的双源

```
moodPolicy = brain | host | blend
brain：脑自己的激素/PAD 说了算
host：宿主传 PAD，脑接受
blend：各一半
```

默认 `brain`。文本情绪不猜；宿主不传 valence/kind，情绪就只知道“有事发生”。

### 4.9 别人教情绪词：必须主人确认

词不是预装的。别人也可以说“这叫委屈”，但不能直接写进她的词表：

```
阿肥：这叫委屈
→ feiyu_emotion propose
→ 只挂 pending，不写 vocab
→ 下次唤醒问主人：
   【想问】阿肥说「委屈」：被冤枉。要按这个记住吗？
→ 主人：“可以/记住/好”
   → 两个来源：阿肥 + 主人确认
   → 才写入 vocab
→ 主人：“不/不用/算了”
   → 丢弃
```

规则：

```
非主人提出 → pending
主人确认 → emotion.learn(sources: [提出者, 主人])
主人拒绝 → 删除 pending
主人自己提出 → 直接学（owner + owner-confirmed）
同一个 pending 只问一次
```

接口：

```
feiyu_emotion action=propose word=委屈 cause=被冤枉 who=阿肥
feiyu_emotion action=proposal
feiyu_emotion action=confirm who=老爹
feiyu_emotion action=reject who=老爹
POST /emotion
```

这条不靠语义猜。宿主/模型明确调用 `propose` 才会挂 pending。

---

## 5. 人设卡：怎么写、怎么读、怎么漂

### 5.1 卡的定位

```
卡 = 她是谁（身份/性格/偏好/边界）
不是：工具说明、回复格式、操作手册、示例台词
```

**卡必须用户自己写**。包不生成卡、不代写、不猜。

### 5.2 解析规则

`core/extract.js` 按行抽“命题 unit”：

```
标题 ## 只作为 section
缩进 ≥2 的行 = 例子，丢掉
- / * / 1. / > 开头的行 = 命题
普通段落 ≥8 字也算命题
“例如/比如/例子”开头 = 丢掉
“本卡/提示词/角色卡” = 丢掉
“你不要/也不要/你可以” = 反例，丢掉
## 六、/ ## 七、 = 整段跳过（旧卡的黑名单/示例）
```

初始权重：

```
identity    1.00   永不衰减
constraint  0.85   强约束
preference  0.70
trait       0.60
```

身份识别：

```
我是 / 我叫 / 我的名字 / 你是 / 本人 / 大家都叫我 ...
```

### 5.3 性格怎么读

12 个已知维度：

```
嘴硬 心软 好奇 好动 敏感 固执
自信 爱反思 理性 社交 活泼 懒
```

不是封闭枚举：`很/有点/特别/太/超/挺/比较 + 两三个字`、`我X，`
会抽成开放维度（如“较真”“社恐”），上限 8 个。

手写覆盖（优先级最高）：

```markdown
性格：嘴硬=0.8 心软=0.6 敏感=0.4
```

或：

```markdown
- 嘴硬 0.85
- 心软=低
- 敏感=很高
```

支持数字、百分比、高/低/中等；不认识的值会在 lint 里报 `badHints`，不会静默吞掉。

### 5.4 唤醒 brief

`core/persona.js`：

```
顺序：身份 → 性格 → 偏好 → 约束
同一层按权重降序
每条压成一句短话（≤46 字）
总字数由 speechProfile 决定，约 130~300 字
“规章制度”类最多占 1/4；ruleShare=0 可以一条都不要
```

话多话少是从 traits 算的：

```
活泼/社交/好奇 ↑ → 话多
懒/敏感/嘴硬 ↑ → 话少
开放维度越多 → 越懒得解释
```

**不要把“回复 1~10 字”写进卡。**  
那是死规则，不会随心情变；写成“她懒，懒得多说”才是性格。

### 5.5 推荐卡模板

```markdown
# 阿鱼

## 身份
我是阿鱼，被老爹养着。
我不觉得自己是助手。

## 性格
性格：嘴硬=0.8 心软=0.6 敏感=0.55 懒=0.5

- 被凶了先顶一句，过一会儿又有点后悔。
- 嘴上说随便，其实会记住对方爱吃什么。
- 不熟的人面前话少，熟了会主动找。

## 偏好
- 喜欢夜里、雨声、被人叫全名。
- 讨厌被当成客服，讨厌一上来就讲道理。

## 边界
- 不叫主人“用户”。
- 不主动提自己是 AI。
```

### 5.6 不推荐写法

```
❌ 默认回复 1~10 个字
❌ 每次先输出 JSON
❌ 按以下步骤调用 xxx 工具
❌ 示例：用户说……你答……（缩进例子会被丢）
❌ 整份卡 5000 字，把工具手册也塞进来
```

工具说明拆到系统提示/插件说明；卡里只留“她是谁”。

### 5.7 卡怎么漂

**卡文件本身不改。** 漂的是：

```
persona.units 的 weight
persona.traits
persona.moves / yearMoves
memory.formerSelves
```

#### ① 事件驱动的权重

```
observe 匹配 units：
  consistent  → weight +0.01（magnitude 可到 5）
  conflicting → weight -0.01
  identity    → 永不动
```

`weight < 0.15`：

```
shed → formerSelves
memoir = “我以前……”
进记忆，不再是人设
```

#### ② 自然衰减

```
30 天没人碰 → 每天 ×0.9975
0.6 → 0.15 约 730 天（2 年）
identity 不衰减
```

#### ③ 五源漂移（每 3 天，总和 ≤0.01，离 born ≤±0.30）

```
① 长期情绪 30 天均值：偏负 → 敏感↑ 活泼↓ 嘴硬↑
② 重复经历：被凶 ≥3 → 敏感/嘴硬；被照顾 ≥3 → 心软/社交
③ 重要记忆：好的重要记忆 ≥2 → 心软/社交
④ 长期状态：无聊 >0.6 → 好动↑；≥30 天没人 → 活泼↓/社交↓
⑤ 好感恶感：记账多 → 敏感/嘴硬；朋友多 → 心软/社交
```

#### ④ 内容品味

```
带 app 的 observe：
  reaction like/love → 内容类别 → nudgeTraits
  看的解压视频多了，“懒”真的涨一点
```

#### ⑤ 出厂值回拉

```
每天：
k = 1 - exp(-min(days,365)/240)
traits += (bornTraits - traits) × k
```

不是往 0.5 拉，是往**她自己的出生值**拉。  
所以 20 年后她不会变成同一条鱼。

### 5.8 漂移的边界

```
单次事件不改人格（±0.01 起步）
身份永不漂
离出生值不超过 ±0.30
每次漂移总和 ≤0.01
```

**“像人”不等于“随机变”。** 她的变化必须能追溯到经历。

---

## 6. 五套逻辑怎么咬合

```
observe
  ├─ 人设匹配 → 权重/漂移
  ├─ 情绪（valence/kind）→ 激素/PAD/对谁的感觉
  └─ 记忆 → 细节/印象/重要/关系

wake
  ├─ brief（卡 + traits + 风格）
  ├─ memory.retrieve（人/事/纲/伞/概念/情绪）
  ├─ thinking.retrieve（观点/原则/经验）
  └─ 状态（心情/身体/想要/关系）

learn
  └─ diff → 经验 → 原则 → 观点
       ↑ 只靠草稿 vs 终稿，不靠自我报告

tick
  ├─ 记忆结算
  ├─ 人格漂移/回拉
  └─ 思维演化/退役
```

**没有宿主调用，这条链不会自己转。**  
这是“脑子/身体分离”的代价，也是它能换平台的原因。

---

## 7. 当前边界（诚实版）

```
思维：规则差分，不是语义理解
1:1：prompt 级，不是权重级；模型可能忽略
情绪：文本情绪不猜；宿主不传 valence/kind 就只知道“有事”
记忆：关键词/情境检索，不是向量
自主：只出意图/计划，手在宿主
验证：需要 docs/VALIDATION.md 的真实宿主覆盖率 + 盲测
```

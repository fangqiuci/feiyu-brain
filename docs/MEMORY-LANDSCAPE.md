# 记忆系统星图：市面方案拆解 + 鱼脑对照

> 这里的“记忆星图”指市面上的 AI 记忆/上下文产品版图，不是 feiyu-brain 的星图彩蛋。
> 目标不是评“谁最强”，而是拆清楚：**它们怎么写入、怎么存、怎么取、怎么塞进上下文、怎么忘**。
> 最后落到鱼脑：哪些已经做了，哪些不能照抄。

---

## 0. 先给结论

市面上的“记忆”大概分四种东西，经常被混在一起说：

| 类型 | 例子 | 本质 |
|---|---|---|
| **会话上下文管理** | DSH compaction、Claude/OpenAI 长对话 | 把旧对话压成摘要，保住同一个 session |
| **长期记忆层** | Mem0、Zep、Letta、LangMem | 把经历抽成事实/实体/关系，下一轮按需召回 |
| **知识库/RAG** | Cognee、GraphRAG | 文档/图谱检索，不等于“她经历过” |
| **用户画像** | Memobase、产品 memory | 稳定偏好、身份、关系，不是流水账 |

**真正难的不是“存”，是四件事：**

```
写什么（write policy）
怎么更新/冲突（update & conflict）
取什么（retrieval & rerank）
怎么塞进有限上下文（context assembly）
```

大多数产品死在 2 和 4，不是死在向量库。

---

## 1. 统一拆解框架：五层

不管产品叫什么，都可以按这五层拆：

```
① 写入 Write
   从对话/事件里抽什么？原始记录还是原子事实？

② 存储 Store
   向量 / 图 / KV / 事件日志 / 分层文件？

③ 检索 Retrieve
   语义 / 关键词 / 实体 / 时间 / 图遍历 / 多路召回？

④ 组装 Assemble
   取多少？按什么预算？哪些必须钉住？摘要放哪？

⑤ 遗忘 Forget
   TTL / 衰减 / 去重 / 冲突覆盖 / 归档？
```

后面所有产品都按这五层看。

---

## 2. 市面方案速览

| 方案 | 写入 | 存储 | 检索 | 上下文策略 | 适合 |
|---|---|---|---|---|---|
| **Mem0** | LLM 抽取事实，ADD/UPDATE/DELETE | 向量 + 图/实体 | 语义 + 关键词 + 实体 | 只返回下一轮需要的记忆 | 通用 Agent 记忆层 |
| **Zep / Graphiti** | 对话 episode → 实体/关系/事实 | 时序知识图谱 | 图遍历 + 语义 + 时间 | 按实体/时间组装上下文 | 关系多、时间敏感 |
| **Letta / MemGPT** | Agent 自己编辑记忆 | core memory + archival + recall | 分页/工具调用 | 虚拟上下文，核心记忆常驻 | 有状态 Agent |
| **LangMem** | 热路径/后台抽取 | 语义/情景/程序性记忆 | 命名空间 + 语义 | 按 namespace 取 | LangGraph 生态 |
| **Cognee** | ECL：抽取/认知/加载 | 图 + 向量 | 图 + 向量混合 | 知识库式召回 | 文档/组织知识 |
| **MemoryOS** | 对话分段、热度 | 短/中/长三层 | 热度 + 语义 | 分层页式上下文 | 长对话陪伴 |
| **A-MEM** | 原子笔记 + 动态链接 | Zettelkasten 式记忆网络 | 链接 + 语义 | 相关笔记网络 | 研究型 Agent |
| **Memobase** | 用户画像抽取 | 结构化用户记忆 | 按用户/主题 | 画像注入 | 个性化产品 |
| **DSH compaction** | 不改写记忆，只压历史 | session 事件日志 | 无检索 | 同 session 摘要 + 最近原文 | 宿主上下文管理 |

---

## 3. 逐个拆

### 3.1 Mem0：把“聊天”抽成“可更新的事实”

核心不是向量库，是 **memory operations**：

```
新对话
→ LLM 抽取候选事实
→ 和已有记忆比对
→ ADD / UPDATE / DELETE / NOOP
→ 存向量 + 实体/图关系
→ 下一轮按 query 召回 top-k
```

它解决的是：

```
同一件事说了三遍 → 不存三遍，更新同一条
用户改口 → 旧事实失效，新事实覆盖
跨会话 → 不靠原始聊天记录，靠事实
```

**可抄的：**

- 写入时做 ADD/UPDATE/DELETE，不是无脑 append
- 事实比原文更适合长期记忆
- 多路召回：语义 + 关键词 + 实体

**不能照抄的：**

- 它偏“用户事实”，不负责“她当时什么感受”
- 抽取依赖 LLM，成本和错抽都要接受
- 关系/人格不是它的核心

参考：[Mem0 GitHub](https://github.com/mem0ai/mem0) · [Mem0 paper](https://arxiv.org/abs/2504.19413)

---

### 3.2 Zep / Graphiti：时间知识图谱

Zep 的核心是 Graphiti：

```
episode（发生的事）
→ 实体（人/地点/东西）
→ 关系边（谁对谁做了什么）
→ 事实带时间有效性
```

它比普通向量强在：

```
“上周他说要搬走” 和 “今天他搬回来了”
不是两条互相打架的向量，而是两条带时间的事实
```

上下文组装：

```
按实体找关系
按时间找当前有效事实
按语义找相关 episode
```

**可抄的：**

- 人物/关系/事件应该是图，不是散装文本
- 时间有效性：旧事实不是删除，是失效
- 关系和事件分开存

**不能照抄的：**

- 图和 LLM 抽取都重
- 对“零依赖、离线、单文件脑”太重
- 鱼脑现在的关系/恩情/期待已经有自己的结构，不需要整张图替换

参考：[Zep GitHub](https://github.com/getzep/zep) · [Graphiti](https://github.com/getzep/graphiti)

---

### 3.3 Letta / MemGPT：虚拟上下文 + 自编辑记忆

MemGPT 的核心不是“记忆库”，是 **把上下文当操作系统**：

```
core memory     常驻上下文，Agent 自己改
archival memory 外部长期存储，按需检索
recall memory   最近对话/事件
```

Agent 通过工具：

```
往 archival 写
从 archival 搜
改 core memory
```

**可抄的：**

- 记忆分“常驻/可检索/最近”
- 核心身份和临时事实分开
- Agent 可以主动整理记忆，不是只被动接收

**不能照抄的：**

- 它把“记忆管理”交给模型，错一次就写坏
- 鱼脑的核心身份必须由人设卡约束，不能让模型自己改
- 分页工具调用会增加轮次和延迟

参考：[Letta GitHub](https://github.com/letta-ai/letta) · [MemGPT paper](https://arxiv.org/abs/2310.08560)

---

### 3.4 LangMem：按“记忆类型”分层

LangMem 把记忆分成：

```
semantic    事实/偏好
episodic    经历过的事
procedural  怎么做/行为规则
```

写入分：

```
hot path    对话中同步抽
background  事后异步整理
```

**可抄的：**

- 事实、经历、程序性规则不要混在一个池子
- 热路径只做轻量写入，重整理放后台
- namespace 隔离用户/Agent

**不能照抄的：**

- 它偏 LangGraph 生态
- 鱼脑的“思维原则/观点”比 procedural 更细，不能直接映射

参考：[LangMem](https://github.com/langchain-ai/langmem)

---

### 3.5 Cognee / GraphRAG：知识图谱 + 向量

它们解决的是“文档知识怎么被检索”，不是“她经历过什么”。

典型链路：

```
文档/数据
→ 抽取实体和关系
→ 建图
→ 向量索引
→ 图 + 向量混合召回
```

**可抄的：**

- 图和向量可以互补
- 实体链接能减少“同一个人叫三个名字”
- 图谱适合解释“为什么召回这条”

**不能照抄的：**

- 知识库记忆 ≠ 情景记忆
- 鱼脑现在没有文档知识库需求
- 引入图数据库会破坏零依赖

参考：[Cognee](https://github.com/topoteretes/cognee)

---

### 3.6 MemoryOS：短/中/长三层 + 热度

MemoryOS 的思路很直白：

```
短期：最近对话
中期：按主题/热度聚合
长期：人物/画像/长期事实
```

用“热度”决定什么时候从短升中、从中升长。

**可抄的：**

- 三层比“一个向量池”更接近人
- 热度迁移比固定 TTL 更灵活
- 分层能控制上下文预算

**不能照抄的：**

- 热度需要额外打分和调参
- 鱼脑的 21 天/2 年已经有明确寿命，不需要再叠一层热度

参考：[MemoryOS paper](https://arxiv.org/abs/2506.06326)

---

### 3.7 A-MEM：原子笔记 + 动态链接

A-MEM 把记忆做成 Zettelkasten：

```
一条记忆 = 原子笔记
笔记之间有链接
新笔记会更新旧笔记的上下文
```

**可抄的：**

- 记忆之间要有关系，不是孤立条目
- 新经历可以反过来解释旧经历
- 笔记式结构适合“想起来”

**不能照抄的：**

- 链接维护成本高
- 容易越连越乱，需要强淘汰
- 鱼脑的卡/纲/伞已经是轻量版

参考：[A-MEM paper](https://arxiv.org/abs/2502.12110)

---

### 3.8 Memobase：用户画像记忆

它不追求“记住所有对话”，而是维护：

```
用户是谁
喜欢什么
关系/偏好/长期状态
```

**可抄的：**

- 画像和流水账分开
- 画像要稳定，不要被一次情绪带跑
- 注入时只给当前任务需要的画像

**不能照抄的：**

- 鱼脑要的是“她自己的记忆”，不只是用户画像

参考：[Memobase](https://github.com/memodb-io/memobase)

---

### 3.9 DSH compaction：宿主上下文，不是记忆系统

DSH 的 `compaction-basic` 做的是：

```
旧对话 → 摘要
最近一段 → 原文
同一个 session id 继续
```

它不判断“什么值得记”，只解决上下文超限。

**边界：**

```
记忆系统：决定什么值得长期留
compaction：决定这一轮怎么把历史压进窗口
```

不要把两者混成一个工单。

参考：本机 DSH 文档 `docs/subsystems/compaction.md`

---

## 4. 他们怎么解决上下文

### 4.1 不把原始聊天全塞进去

成熟方案基本都做：

```
原始对话 → 抽取 → 事实/事件/摘要
```

下一轮只带：

```
当前任务相关的事实
最近几轮原文
人物/关系摘要
```

### 4.2 分层预算

常见分法：

```
固定区：system / 人设 / 工具
核心区：用户画像 / 当前目标
相关区：检索到的记忆
最近区：最近 N 轮原文
摘要区：旧历史压缩
```

### 4.3 多路召回

不是只做向量：

```
语义相似
关键词
实体
时间
关系图
最近使用
重要性
```

最后 rerank，按预算截断。

### 4.4 摘要/压缩

两种：

```
会话压缩：旧对话 → 摘要（不改长期记忆）
记忆压缩：多条经历 → 卡片/原则（改长期结构）
```

### 4.5 后台整理

```
热路径：只记，不重写
后台：去重、合并、失效、升层、遗忘
```

### 4.6 上下文缓存

稳定前缀（system/persona/tools）放前面，动态记忆放后面；  
能利用 provider 的 prefix cache，但不能靠缓存解决容量。

---

## 5. 横向对比：谁解决什么

| 问题 | 代表方案 | 关键动作 |
|---|---|---|
| 跨会话记住用户 | Mem0 / Memobase | 抽事实/画像 |
| 记住人和关系 | Zep / Graphiti | 实体图 + 时间 |
| 长对话不爆 | DSH compaction / MemoryOS | 摘要 + 分层 |
| Agent 自管理 | Letta / MemGPT | core/archival/recall |
| 行为规则学习 | LangMem / 鱼脑思维层 | 草稿→终稿差分 |
| 知识库检索 | Cognee / GraphRAG | 图 + 向量 |
| 可解释召回 | 鱼脑 / 图方案 | 线索通道，不是黑盒 top-k |

---

## 6. 鱼脑现在在哪

### 6.1 已有

```
① 写入：observe
   人设匹配 / 情绪 / 严重度 / 重复 / 重要 / app

② 存储：六层
   episode / card / gist / umbrella / concept / self
   + facts / impressions / taste / apps / bonds / expectations / threads

③ 检索：线索通道
   app / card / umbrella / gist / person / keyword / mood / recent

④ 组装：wakeLine
   预算 700 字，persona 保底，thinking 180 字上限

⑤ 遗忘：
   21 天压卡片，2 年遗忘，archive，年档分片
```

### 6.2 优势

```
零依赖、离线、可解释
记忆和人格/情绪/关系在同一个脑里
不是“向量 top-k 黑盒”
年档分片，不会越读越慢
经历能改人格，不是死档案
```

### 6.3 短板

| 短板 | 现状 | 后果 |
|---|---|---|
| **没有语义索引** | bigram/关键词/人物 | 换个说法就想不起来 |
| **没有实体图** | 印象/关系是轻量结构 | 多人多关系会乱 |
| **写入没有冲突解决** | append 为主 | 旧事实和新事实并存 |
| **历史噪音** | 新噪音已拒收，旧噪音还在 | 检索被 prompt 挤掉 |
| **没有记忆评估集** | 只有单测 | 不知道召回好坏 |
| **上下文预算粗** | 700 字 + 优先级 | 重要记忆可能被截 |
| **跨平台 app** | 已有 app 桶，但当前空 | 抖音/QQ 不自动浮上来 |
| **轻量话题隔离** | 桥接按会话 key | 私聊/群聊不互通 |

---

## 7. 鱼脑该抄什么，不该抄什么

### 该抄

```
1. Mem0 的写入操作：ADD / UPDATE / DELETE / NOOP
   → 记忆不是只 append

2. Zep 的时间有效性
   → 旧事实不是删，是失效

3. Letta 的分层
   → 常驻身份 / 可检索经历 / 最近上下文

4. LangMem 的后台整理
   → 热路径轻，后台重

5. MemoryOS 的分层预算
   → 固定区 / 核心区 / 相关区 / 最近区
```

### 不该抄

```
1. 不要为了“像 Mem0”引入向量库依赖
2. 不要让模型自己改 core identity
3. 不要把知识库 RAG 当情景记忆
4. 不要把 compaction 当记忆系统
5. 不要把所有记忆塞进一个 top-k 池
```

---

## 8. 鱼脑下一步建议

### P0：先做“可评估”

没有评估集，所有记忆改造都是拍脑袋。

```
30 个真实问题
→ 期望想起的记忆
→ 实际 retrieve 结果
→ recall@k / 是否被噪音挤掉
```

### P1：写入策略

```
同人同事实：
  新事实覆盖旧事实（保留历史版本）
冲突：
  不静默合并，记 audit
重复：
  5 分钟内合，跨天不合并
```

### P1：上下文组装器

把 wakeLine 从“按优先级砍”升级成：

```
固定区：persona / self
核心区：当前目标 / 关系
相关区：retrieve top-k
最近区：最近 N 轮
摘要区：旧卡片
```

每区独立预算，避免一个区吃光。

### P2：可选语义索引

不破坏零依赖：

```
默认关键词/人物/时间
可选 SQLite/本地 embedding 索引
没有索引也能跑
```

### P2：实体图轻量版

不引图数据库：

```
people/{who}.json
  facts / events / relations / lastSeen
```

先做“人物页”，不做全图。

---

## 9. 一句话

**市面记忆系统的真正分水岭，不是向量库，是“写什么、怎么更新、取什么、怎么塞进上下文”。**

鱼脑已经有一个很罕见的组合：

```
身份 + 六层记忆 + 情绪 + 关系 + 思维 + 遗忘
```

它不需要变成 Mem0。  
它需要的是：**写入策略、评估集、上下文组装器**，以及可选的语义索引。

---

## 10. 参考

- [Mem0 GitHub](https://github.com/mem0ai/mem0)
- [Mem0 paper](https://arxiv.org/abs/2504.19413)
- [Zep GitHub](https://github.com/getzep/zep)
- [Graphiti](https://github.com/getzep/graphiti)
- [Letta GitHub](https://github.com/letta-ai/letta)
- [MemGPT paper](https://arxiv.org/abs/2310.08560)
- [LangMem](https://github.com/langchain-ai/langmem)
- [Cognee](https://github.com/topoteretes/cognee)
- [MemoryOS paper](https://arxiv.org/abs/2506.06326)
- [A-MEM paper](https://arxiv.org/abs/2502.12110)
- [Memobase](https://github.com/memodb-io/memobase)
- 本机 DSH 文档：`docs/subsystems/compaction.md`

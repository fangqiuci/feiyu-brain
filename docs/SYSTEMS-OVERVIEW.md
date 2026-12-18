# 鱼脑 · 系统总览（2026-12-15）

> 这条鱼现在身上有哪些"系统"，各自负责什么、现在是什么状态、从哪进、怎么验。
> 状态数字来自真实鱼 `default`（`C:\Users\Admin\qq-bridge\state`），不是合成数据。

---

## 〇、最近新增 / 升级（12-08 → 12-12）

| 日期 | 板块 | 一句话 |
|---|---|---|
| **12-15** | **A14 德行（新）** | 六轴 + 账本 + 7 天漂移，进唤醒与推演评分 |
| **12-15** | **A15 幻想推演（新）** | 六手、拿不准就说不准、挂起对账、白日梦只进想象池 |
| **12-15** | **A16 自我想象（新）** | 自己虚构/走神/胡思乱想；2 小时冷却、6 小时唤醒淡出；只进想象池 |
| 12-15 | 注入分档 + 数据目录修复 | 私聊/@全量、群里没点名可精简（默认 full）；junction 不误报 |
| **12-12** | **记忆档案层（A13，新）** | 10 年窗口外的旧年份，年度索引 + 懒加载，能召回但不常驻内存 |
| 12-12 | 工单 B1~B9 | 经历过滤、念头限温、令牌 48 位、favorite 修复、模型检测、情绪上报、节日教学、会话轮换 |
| 12-09 | 记忆曲线（A2） | 14 天保鲜 / 166 天半衰 / 180 天摘要 / 1.6 年关键词 / 10 年墓地 |
| 12-09 | 第一次蜕皮（B6） | 7~14 天蜕最弱一条性格，只一次 |
| 12-09 | 重要记忆跨窗口 | 窗口外年份有 important 就破例加载 |
| 12-08 | 情绪表达层（A4，新） | PAD/mood → 脸/声音，7 种输出，只读投影 |
| 12-08 | memoryV2 影子层（A12，新） | claims/people/events，默认 shadow 不接管 |
| 12-08 | 缓存保护 | 老宿主不再默认把注入写进 system 前缀 |

---

## 一、三层总表

### A. 认知内核（她"是谁、记得什么、怎么想"）

| # | 系统 | 职责 | 现在状态 | 入口 |
|---|---|---|---|---|
| A1 | **人格 persona** | 人设卡 → 命题/特质/风格/口头禅 | 辞辞 · 77 条命题 · 风格 denial | `feiyu_status`、`importRoleCard`、`lintCard` |
| A2 | **记忆 memory** | 经历存/取/老化/提炼 | 192 条经历 · 39 重要 · 印象 3 人 · 纲 3 · 伞 1 · 卡片 0 | `feiyu_observe`、`feiyu_tick`、`docs/MEMORY-SYSTEM.md` |
| A3 | **情绪 emotion** | PAD 三维 → 叫得出词的感受 | 10 个词 · 1 条实例 · 变体 0 · 当前“烦” | `feiyu_feel`、`feiyu_emotion` |
| A4 | **情绪表达 expression** | 情绪 → 脸/声音投影（只读） | 7 种输出可用 | `GET /expression`、`docs/EMOTION-EXPRESSION.md` |
| A5 | **思维 thinking** | 从"草稿 vs 终稿"里学经验、长原则/观点 | 经验 0 · 原则 0 · 观点 0 · 空窗 545 次 | `feiyu_learn`、`feiyu_think`、`feiyu_migrate` |
| A6 | **关系 relation** | 跟谁什么关系、记仇/道歉/期待/失约 | 父女（老爹）· bond 2 人 · 无记仇 · 期待/惦记空 | `feiyu_mind`、`why/comfort` |
| A7 | **心智 mind** | 念头、冲动、计划、意图、回法 | 1 个念头（想找主人）· 计划 0 · wants 0 | `feiyu_pulse`、`feiyu_plan`、`feiyu_intent` |
| A8 | **身体 body** | 她在什么设备上、能做什么动作 | 手机（竖屏/owned）· 5 个 App · 3 种驱动 | `feiyu_act`、`feiyu_app` |
| A9 | **应用内容 apps** | 刷过什么、爱看什么、停在哪 | 空（还没真刷过） | `recordAppSeen`、`appTaste` |
| A10 | **日历 calendar** | 知道几号周几、节日（只知名字） | 知道 2026-12-09 周三 · 节日意义未教 | `feiyu_calendar` |
| A11 | **自我叙事 self/flow** | "我是谁"的叙事、意识流档位 | 意识流 1（正常） | `narrativeOf`、`refreshNarrative` |
| A12 | **记忆影子层 memoryV2** | claims 时间有效性、人物页、事件 | shadow · claims 1 · people 4 · events 0 | `memory-v2-ctl.mjs`、`promote` |
| A13 | **记忆档案层 archive（新）** | 10 年外年份：年度索引 + 懒加载 | 索引按需建 · 最多读 3 年 · 只读 | `core/archive-index.js`、`docs/MEMORY-ARCHIVE-LAYER.md` |
| A14 | **德行 virtue（新）** | 六轴底线 + 德行账 + 7 天漂移 | 当前无账；进唤醒与推演评分 | `feiyu_virtue`、`docs/VIRTUE-FANTASY.md` |
| A15 | **幻想推演 fantasy（新）** | 六手预演、拿不准就说不准、对账、白日梦 | 推演 0 次；只进想象池 | `feiyu_fantasy`、`docs/VIRTUE-FANTASY.md` |
| A16 | **自我想象 self-imagination（新）** | 心跳时自己编一段，唤醒里短暂显示 | 只进 imagination，不进真实记忆 | `selfImagine`、`docs/SELF-IMAGINATION.md` |

### B. 运行机制（让她"活着"的那部分）

| # | 系统 | 职责 | 现在状态 | 入口 |
|---|---|---|---|---|
| B1 | **心跳 / 冲动** heartbeat·pulse·initiative | 定期冒念头、想找谁说话 | 念头在冒（强度 1.0，想 109 次） | `feiyu_pulse`、`lib/auto-loop.mjs` |
| B2 | **耐心 / 情绪基线** patience·hormone | 被烦到什么程度会炸、基线心情 | 正常 | 内部 |
| B3 | **价值判断 / 归因** value·attribution | 这事好坏、是谁导致的 | 待定项 0 | `judgeValue`、`pendingOf` |
| B4 | **记仇 / 道歉** grievance·apology | 谁惹了她、道歉了没 | 账本空 | `feiyu_emotion grudge` |
| B5 | **试错** trial | 做了什么、成没成、花多少 | 0 条 | `feiyu_app` 后回写 |
| B6 | **漂移 / 蜕壳** drift·shed | 人格长期漂移、跨年收旧我 | 0 次蜕壳 | `feiyu_tick`、星图 |

### C. 接口与集成（她"怎么被接出去"）

| # | 系统 | 职责 | 现在状态 | 入口 |
|---|---|---|---|---|
| C1 | **DSH 插件** | 25 个工具 + 自动注入/观察/出生 | 在跑 | `feiyu_*` 工具 |
| C2 | **边车 serve** | 35 条 HTTP 路由 + 面板/星图 | 可用 | `npx feiyu serve` |
| C3 | **CLI** | 终端管理 | 可用 | `npx feiyu status/tick/doctor` |
| C4 | **OpenAI 兼容代理** | Coopani on / pet 类前端接进来 | 可用 | `npx feiyu proxy` |
| C5 | **适配器 ×4** | QQ 桥/腾讯官方/universal/AstrBot·MaiBot | 代码在，本机未接 | `adapters/` |
| C6 | **MCP / QQ 桥** | 群聊外接 | 本机已停（不养 QQ 鱼） | 另行部署 |
| C7 | **星图 UI** | 彩蛋：记忆星图 | 还能开 2 次 | `feiyu_starmap` |
| C8 | **快照 / 迁移** | 存档、回滚、老鱼导入 | 6 个快照 | `feiyu_snapshot`、`importPack` |

---

## 二、每个系统再细一层

### A1 人格 persona

```
输入：一张卡（人设卡正文）
产出：命题 units（身份/性格/偏好/说话方式/禁令）+ 特质 traits + 风格向量 + 叙事
数据：brain.persona（units/traits/cardText/brief/narrative/formerSelves）
现况：77 条命题，身份 3 条，总权重 56.85；风格 denial（嘴硬）
```

### A2 记忆 memory

全链路见 `docs/MEMORY-SYSTEM.md`。这里只列它管的东西：

```
经历 episodes（192，年档唯一副本）→ 印象 impressions（3 人）→ 卡片 cards（0）
→ 纲 gists（3）→ 伞 umbrellas（1）→ 档案 archive（10 年外，按需读）
→ 概念 concepts / 关系 bonds / 期待 / 惦记
```

### A3 情绪 emotion

```
三层：
  ① 身体反应：PAD 三维（愉悦/唤醒/掌控），由人设 + 当前状态算
  ② 词：10 个原型词，半径 0.42，落在半径内叫得出词，外面进变体池
  ③ 表达：见 A4
阶段：stage 2（有词，还没自己归纳出定义；当前实例 1 条，情绪“烦”）
校验：E1 触发 / E2 身体 / E3 行为 / E4 能解释和上次不同
```

### A4 情绪表达 expression

```
输入：PAD + mood
输出：语义层（face/nuance/gesture/energy/pace/pitch）
    + 7 种映射：generic / live2d / vrm / emotivoice / elevenlabs / gpt-sovits / sillytavern
只读：外部永远不能反向写情绪
```

### A5 思维 thinking

```
学习闭环：draft（模型按人设写的）vs final（真发出去的）→ 抽一条经验
经验 → 原则（同类 ≥2 条）→ 观点（按 scope 分组）
换模型：拿她自己 30 条旧案例回放，判 same / not-her / better
现况：经验 0 条 → 所以唤醒里【她的思维】只有静态协议，没有动态规则（空窗 545）
```

### A6 关系 relation

```
关系类型/称呼/边界（能不能甩脸、多久必须回）
bond：跟每个人的亲密度（访秋辞 0.12 / 睡不醒 …）
记仇：grievances（空）；道歉：apology；期待：expectations（空）；惦记：threads（空）
缺位：absences（谁多久没来）
```

### A7 心智 mind

```
念头 thoughts（想做什么、为什么、多强）
冲动 want（想要一个能力，比如"想有搜索"）
计划 plans（start/next/finish，危险动作会标）
意图 intent（她想调哪个工具、带什么参数）
回法 retort（被怼怎么回：顶回去/冷回/装傻/记账）
现况：1 念头（找主人）· 0 计划 · 0 want
```

### A8 身体 body

```
设备：phone / tablet / desktop；现在 phone 竖屏 owned
驱动：ADB（真机）/ DesktopDriver（PowerShell）/ DryDriver（演练）
动作：open_app / open_url / focus / click / type / key / scroll / screenshot
闸门：卸载要过临界点+三问；shell 不开放
```

### A9 应用内容 apps

```
per-app：seen 记录、taste 偏好、lastLeft 停在哪、interactions
现况：空（本机没真刷过抖音/ B 站）
```

### A10 日历 calendar

```
知道：几号、周几、几点、时区、节日名字
不知道：节日意义（要用户教，教了落盘）
```

### A11 自我叙事

```
narrative：她怎么讲"我是谁"（换卡/蜕壳时重写）
flow：意识流档位（1 正常 / 2 飘 / 3 断）
```

### A12 memoryV2

```
claims：subject+predicate → value，带 validFrom/validTo，冲突自动 supersede
people：人物页（facts + events，每 200 条）
模式：shadow（只写）→ active（要 claims≥2 且评估召回不输旧 memory）
现况：shadow，claims 1，people 4（她 135 事件/主人 7/访秋辞 2/睡不醒 1）
```

### A13 记忆档案层 archive

```
解决：10 年窗口外的旧年份，默认不加载，但 query 命中索引时能读出来

  years/<年>.idx.json   词（中文二元组/英文词/人名）→ 该年 id
  queryArchive(cue)     只读命中的年份（最多 3 年，LRU 3）
  retrieve archive 车道 最多 3 条进【想到的】

边界：只读（不续命）、关键词级（非语义）、首次查某年要建索引
文档：docs/MEMORY-ARCHIVE-LAYER.md
```

---

## 三、一条消息会经过哪些系统

```
宿主收到消息
 → C1 DSH 插件：注入/观察开关
 → A2 记忆.observe：写经历（顺带 A6 记仇/道歉、B3 价值判断、B5 试错）
 → A3 情绪：按文本+关系算 PAD、叫词
 → A6 关系：更新 bond、期待、缺位
 → A7 心智：更新念头/意愿（想不想回）
 → A11 自我：叙事/意识流
 → A2 记忆.retrieve：勾出相关经历（A12 影子对比）
 → A1 人格：定"她是谁"，决定语气
 → A5 思维：这一轮带哪几条经验（没有就不带）
 → A4 表达：算出脸/声音（如果前端要）
 → 生成回复 → A5 用 draft/final 学一条
```

---

## 四、现在"还没长出来"的系统（空状态）

```
A2 卡片             0（180 天完整期还没走完；伞 1、纲 3 已经有了）
A3 情绪实例         1 条（B7 刚接上，还在等真实数据）
A3 变体 / 候选      0（实例不够，还没聚出来）
A5 思维经验/原则/观点  0（还没有真实草稿-终稿对比）
A9 应用内容         空（没真刷过）
A7 计划 / wants     0
A6 期待 / 惦记 / 记仇  0
A10 节日意义        0（没教过）
A13 档案命中        有旧年份才会触发；当前鱼只有 2026 年档
```

这不是坏了，是**她还没经历到**。系统在，数据没喂进去。

---

## 五、验证入口

```powershell
npx feiyu status                 # A1/A2/A3/A6/A8/A11 一屏看
npx feiyu tick                   # A2 老化 / A6 失约 / A5 演化 / B6 蜕壳
npx feiyu doctor                 # 环境/接线
npx feiyu lint <卡>              # A1 卡体检
node scripts\selfcheck-brain.mjs # 19 项认知自检
node scripts\test-contract.mjs   # 85 项宿主验收
node scripts\test-workorder-20261212.mjs # B1~B9 工单
node scripts\acceptance-new-user.mjs     # 87 项新用户安装验收
```

---

## 六、文档索引

| 文档 | 讲什么 |
|---|---|
| `docs/MEMORY-SYSTEM.md` | 记忆全链路（17 节） |
| `docs/MEMORY-ARCHIVE-LAYER.md` | 10 年外档案层：年度索引 + 懒加载 |
| `docs/EMOTION-MEMORY-CURRENT-20261212.md` | 情绪+记忆现状快照 |
| `docs/FEATURES-20261209.md` | 功能全表（含边界） |
| `docs/EMOTION-EXPRESSION.md` | 情绪 → 脸/声音怎么接 |
| `docs/EMOTION-PLUGIN-LANDSCAPE.md` | 市面情绪插件对比 |
| `docs/OLD-FISH-MIGRATION.md` | 老鱼 = 新鱼、换卡、导记忆 |
| `docs/INSTALL-DSH-TOKEN.md` | 宿主省 token 配置 |
| `docs/API.md` | 243 个导出的边界 |
| `notes/CHECKUP-20261209.md` | 今天的检修与事故记录 |
| `notes/MEMORY-AUDIT-20261209.md` | 记忆专项自检 |

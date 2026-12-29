# 更新日志

从 1.6.0 到 3.0.0。

> 版本说明：**3.2.0** 是内部预测号，未发布 npm / GitHub；内容已并入 **3.2.1**。**3.2.1** 是上一公开版。**3.2.2** 是 3.2.1 的修复补丁（已发布，不含德行/幻想推演）。**3.2.3** 是思维逻辑补丁（已发布）。**3.3.1** 加入德行/幻想推演/自我想象；**3.3.2** 是内疚/推演/边车接线补丁；**3.3.3** 与 3.3.2 内容相同；**3.4.1** 在 3.3.3 上做行为/适配/优化。

**3.2.0 为什么没发**：3.2.0 只是内部预测号，没有形成独立可发布包；它的改动直接并入 3.2.1。因此 npm/GitHub 上没有 3.2.0 tag/tarball，3.2.1 是这批改动第一次公开的版本；不是漏发，也没有单独回滚。

---

## 3.6.2（2026-12-29）

> 3.6.1 发布后审计补丁：遗忘曲线真的裁剪、同一毫秒的历史消息不再丢、结算状态重启不倒退。
>
> - `settleCurve`：进入关键词档不再把 `decayR` 重置为 0.3 / `decayAnchor` 挪到现在（15 天结算 + 14 天保鲜会无限续命，旧版永远卡在 0.30 到不了墓地）；压缩成概要时保留当时真实 R（不再抬到 0.5）。现在连续 settle 会从本体→概要→关键词→遗忘。
> - 年档分片：`fresh` 判据从 `at > _shardAt` 改为 `!_sharded`，load 时给已读回的 episode 统一标 `_sharded`。同一毫秒的 30 条不同 who/text 不再只落盘 1 条，重启重载 30 条；历史 at 也能补录。
> - 曲线状态持久化：settle 后的 decayR/decayAnchor/compressed/what 与 recall 续命回写该年份的 `years/YYYY.jsonl`（`_dirtyShardYears` → 整年替换，不再被年档原文盖回）。遗忘/概要重启后仍保持。
> - 契约：新增 `docs/MEMORY-CONTRACT.md`（时间字段权威、R 公式、tier 0~3、halfLife/grace/grave），并在公开 API 增加 `decay` 组（tierOf / tierAtAge / curveRetention / retentionWithGrace / retentionAt / fitCurve / decayPlan / TIER*）。
> - 测试：test-361-audit 增加 73 次 15 天 settle 必须遗忘、同一毫秒 30 条落盘+重载、settle 状态重启保持且继续衰减。

---

## 3.6.1（2026-12-27）

> L3-② 判断动作；发布前检修：把 3.5.1 之后审计确认的记忆/时间/自检修复合入正式线。
>
> - 新增 `core/decision.js`：把 `desireToReply`、德行偏置、幻想推演收成一个可解释的选择：`action / move / confidence / reasons`；每次有 cue 的唤醒记录 `brain.decision.last` 与最近 20 条日志。
> - 唤醒新增 `【判断】这句我想……；……，把握 N%，因为……`；小预算（<240）仍计算并落盘，只是不塞判断段。公开 `decide` / `decisionOf`，宿主可直接读取最近判断。
> - 判断不再只有一档：文本温度进 `desireToReply`（被骂 hold、被谢 reply、求助偏讲道理、打招呼不撒娇）；幻想推演加入 cueBias 与无撒娇线索时的先验惩罚。
> - 出厂德行有可读理由，能进 `decision.reasons`；`decide()` 对冻结对象/模块入参返回 E_ARGS，不炸栈。
> - 记忆/时间：默认曲线半衰 166→730 天，墓地拟合 0.218，3650 天带 14 天保鲜也进墓地；`observe` 的 at/time 作为事件时间（3.5.1 已有），同批 important 的 expiresAt 统一；中文关键词分词、重要旧事优先召回、跨车道去重；人物纲实时计数与假话题词修复。
> - 自检：`checkup-tools` 不再把 feiyu_act 的 E_NO_THOUGHT / E_THOUGHT_WEAK 当失败；test-361-audit 与 3 条 selftest 语义门禁上线。
> - 版本线：保留 3.5.1 自我连续性、3.4.2 情绪脾气、3.4.3 可执行意图修复；本版不含 3.7.1 主动目标 / 3.8.1 学习动作。

---

## 3.5.1（2026-12-25）

> L3-① 自我连续性。3.5.1 正式版以 3.4.3 为基线，保留 3.4.2 情绪脾气与 3.4.3 可执行意图修复。
>
> - 新增 `core/self-continuity.js`：最近 12 条连续事件、最近 8 次变化、最后和谁说到哪。
> - `observe` / `learnTurn` / `refreshNarrative` 维护连续状态；`saveBrain` 落盘。
> - 唤醒新增 `【延续】`：上次和谁说到哪；重启/清缓存后仍接得上。
> - 连续线会带出前两条不同文本的近期事件；间隔超过 1 小时明说隔了多久，不再伪装成刚说完。
> - `observe(id, null)` 返回 E_ARGS，不炸；`observe` 的 `at`/`time` 作为事件时间，历史导入不再全算今天。
> - selftest 新增“重启后还接得上”门禁，199/199。
> - 只做 L3 自我连续性，不声称 L4/L5。

---

## 3.4.3（2026-12-24）

> 可执行意图接口修复（供“活闹钟”/宿主在每次触发前查询当前念头）：
>
> - `canActNow` / `actOnThought` 的门槛改读 `thought.intensity`（旧代码读不存在的 `top.weight`，门槛形同虚设）；返回值补 `intensity`（并保留数字 `weight` 别名）、`thoughtId`、`expiresAt`、`remainingMs`、`tool`、`hasHand`、`threshold`、`code`。
> - 新增 `actionableThought(id, {now})`：稳定的当前可执行意图快照；没有念头 → `E_NO_THOUGHT`，强度低于 0.55 → `E_THOUGHT_WEAK`。
> - `pulse().dispatch` 不再只在 `pulsed` 时出现：每次 pulse 都返回当前 top thought 的 dispatch，包含 thoughtId/intensity/expiresAt/remainingMs/hasHand/actionable。
> - `thoughts().all` 过滤已过期念头。
> - `feiyu_act action=now` 与 `feiyu_pulse` 工具返回新字段。
> - 心跳 thought 保存 `dim`；同念头续热时更新 `dim`。

---

## 3.4.2（2026-12-24）

> 正式版：包含下方 3.4.2-dev.2 的情绪脾气、3.4.2-dev.1 的彩蛋修复以及 3.4.1 的全部行为/适配内容。
> 已发布 npm / GitHub；本段是正式版入口，dev 细项保留在下面方便追溯。

---

## 3.4.2-dev.2（2026-12-24）

> 情绪脾气（temperament）：长期存在、慢慢漂移的慢参数层。
>
> - 新增 `core/temperament.js`，保存 `reactivity` / `recovery` 两个参数，默认都是 0。
> - 只在 `feelInner` 入口缩放 OCC 强度、乘激素半衰期；不改 OCC/五激素/PAD 公式、词表、情绪模板、唤醒模板。
> - 每次 `feel` 只记录原始事件证据；`settleBrain` 每 7 天最多结算一次，每次每个参数最多 0.005，硬限 ±0.2；证据偏向负向 → 更容易点着、回温更慢，正向则相反。
> - 不碰 `persona.traits` / `bornTraits` / 德行；新鱼和老鱼默认参数 0，行为不变。
> - `feiyu_emotion action=temperament` 与 `POST /emotion action=temperament` 只读查询。
> - 新增 `scripts/test-temperament.mjs`。

---

## 3.4.2-dev.1（2026-12-23）

> 彩蛋（星图）崩溃修复：
>
> - 打开浏览器用的 `spawn` 增加异步 `error` 监听；`cmd/xdg-open/open` 启动失败不再抛未捕获异常把宿主带崩。
> - CLI `starmap-easter.mjs` 同样补 `error` 监听，失败时给出手动打开路径。
> - 星图生成时 `sidebarHtml` 加 try/catch；旧脑的 `imagination` 形状异常时不再连带打不开星图。
> - 彩蛋页 canvas 拿不到 2D context 时降级，不再让整页脚本崩。
> - 暗号打开从“只认 used===0”改为“剩余次数 > 0”，用完三次前再次念暗号也能打开。

---

## 3.4.1（2026-12-21）

> 3.4.1 以修复、适配、优化为主，不新增大系统。
>
> - 德行偏置接入 `desireToReply`（意愿）和 `expressiveness`（表达）：`loyalty/pride/restraint` 会改变得分与理由。
> - 面板新增德行六轴、推演挂起、最近胡思乱想卡片。
> - DSH 自动路径：`wakeLine(..., autoFantasy:true)` 给一句短推演预览；DSH 插件自动调用 `imagineSelf`，不再只依赖手动工具/外部定时器。
> - `test-341.mjs` 覆盖以上行为；verify 53/53。
> - 成本巡检：新增 `scripts/cache-audit.mjs` 与 `docs/CACHE-AUDIT.md`，只读 DSH 会话统计 cache hit / compaction 关联；Node <22.15 会明确报错（包本身仍支持 Node ≥20）。
> - DSH 的自动经验生产者仍受宿主事件限制（无 draft/final 对）；继续保留手工 `feiyu_learn` / QQ bridge learn-queue。
> - **观感门禁**：selftest 增加“自动亏心后读出来是心虚，不是说不上好不好”，防 3.3.1 那种“数值方向对、观感没变”仍全绿漏过。selftest 198/198。
> - 面板德行卡补齐六轴（诚信/护短/体面/记恩/克制/底线）。

---

## 3.3.3（2026-12-20）

> 内容与 3.3.2 相同；按主人确认，用 3.3.3 版本号发布。

---

## 3.3.2（2026-12-18）

> 3.3.1 发布后的行为接线补丁。
>
> - 自动亏心：没有 valence 的 `observe` 识别到失信/越界也会走 `feel`，`guiltOf` 真正落到 PAD 与 `affect.mood='心虚'`。
> - 推演：被呛（“你怎么这么烦”）不再总返回 unsure；好话/冷话继续分开。
> - 边车：`POST /virtue` 返回 `bias`；`POST /fantasy` 支持 run/imagine/commit/settle/dream/report；`/feel` 转发 `who`/`deedKind`。
> - 省 token：安装提示再缩成一句。

---

## 3.3.1（2026-12-17）

> 自检轮：新增两套系统 + 修数据目录漂移。
> **3.3.1 收口**：同步 3.2.3 健康诊断（traitHintsUnknown 进 doctor/面板、observePerf/P95、test-health）；`FEIYU_HOME` 兼容；明确记忆真身（years/ = 经历真身，brain.memory = 窗口读模型，memory-v2 = 默认关闭影子层）并新增 doctor `memory-truth`；`【想到的】` 加“记得 N 条 · N 年”可见行；selftest 194→197；正式版本文档清掉发布状态标记。
> **3.3.1 细节**：幻想推演区分好话/冷话（谢谢 → 软下来，随便你/不管了 → 顶回去）；README 记忆口径改为默认 10 年档（forgetDays/windowDays=3650，归档压缩不删除）；API 文档标题更新为 3.3.1；发布文案日期改为 2026-12-17。
> **3.3.1 token 细节**：静态思维指令缩短（仍保留“判断不是参考”），冷启动提醒从 30 字缩成约 12 字；不改变判断逻辑。
> **3.3.1 行为接线**：`guiltOf` 接进 `feel`（失信/越界 1 小时内 PAD 偏负）；`detectDeed` 区分主语（含 `isSelf`，鱼自己说“你答应过”不算她失信）并补反问句；HTTP 边车新增 `POST /virtue` 和 `POST /fantasy`。
> **beta.11 修复**：① 德行结算窗口从 `lastDriftAt` 起算，宿主晚结算不再吞上一周账；② 幻想推演把 `text` 纳入轻量情境偏置，并下调拿不准阈值（gap 0.02→0.015、confidence 0.42→0.385），默认不再恒“我说不好”；③ 自我想象不再拿 persona.units 原文填模板，唤醒去掉重复的“我胡思乱想：”前缀；④ 安装提示不再要求 budget≥300，且只有真的显示才写 installNoticeSeen。**3.3.1 包含 3.2.3 的思维逻辑调整。**
> **beta.10 修复**：① 发布门禁包内路径修复（`verify-package.mjs` 进 files；包内 `run-suite release` 可跑）；② 字符串 cue 不再走空 cue 兜底（`toCue` 保留 text，且无情境命中的经验不硬塞）；③ antiCases 从硬屏蔽改成降分，win 清反例，不再越撞越空；④ `noteThinkingOutcome` 保留已记录标记，重复 stream 返回 `already-recorded`；无注入/无规则明确 `ok:false`。**3.3.1 包含 3.2.3 的思维逻辑调整。**
> **beta.9 省 token**：① memory 注入段整行裁剪 320→220 字符（实测 272→171，不改 memory 本体）；② 冷启动提醒去掉长题面（80→38 字符）；③ 安装提示缩成短句（128→约55 字符）；④ DSH 默认工具白名单去掉冗余 `wake`（autoInject 已注入）；⑤ 诊断类工具描述缩短，减少 schema 与误调。没有改 fish 核心记忆/行为，也没有强制降低 reasoning effort。
> **beta.8 修复**：① DSH 自动注入的 cue 现在带 `who` + 原始 `text`，不会再退化成 `words` 数组导致思维动态永远为空；② 观点命中后，同名经验/basis 原则的证据经验也压掉；③ `【安装提示】` 移到 `【她的思维】` 之后，不再挤占思维预算；④ 修复 CHANGELOG/MEMORY 的控制字符吃首字母；⑤ 补 `docs/MARKET.md`；⑥ `test-memu-import` 在无 `node:sqlite` 时跳过 SQLite 用例。**3.3.1 包含 3.2.3 的思维逻辑调整。**
> **beta.7 新增**：① 冷启动未答完时在唤醒里提醒（`【冷启动】`）；② 反例 `antiCases`（规则 loss 记触发 cue，同 cue **降分不硬屏蔽**，win 清反例）+ 显式优先级（观点 > 原则 > 经验）；③ 模型变化时自动生成回放计划（`profile.replay`，最多 12 条旧案例），唤醒提示等宿主校准。**3.3.1 包含 3.2.3 的思维逻辑调整。**
> **beta.6 新增**：思维反馈升级 —— ① `learnTurn` / `noteThinkingOutcome` 把 adherence wins/losses 真正写回 confidence（+0.02 / -0.05；累计 loss 且 confidence <0.35 会 stale）；② 检索把上一轮话题纳入 contextCue，并让 wins/losses 参与排序；③ `reviewDraft` 纳入观点；④ DSH `assistant-stream` + `turn-stopping` 自动做无 draft 的结果反馈（不伪造经验）；⑤ `noteThinkingOutcome` 接入 API。**3.3.1 包含 3.2.3 的思维逻辑调整。**
> **beta.5 新增**：自我想象 `core/self-imagination.js` —— 自己虚构/走神/胡思乱想，只进 `memory.imagination`（`isReal:false`、`source:'self-imagination'`），2 小时冷却、6 小时唤醒淡出；`pulse` 自动触发，唤醒段 `【胡思乱想】`。**3.3.1 包含 3.2.3 的思维逻辑调整**（归一化去重、给经验留预算）。
> **beta.4 修复**：TTL 默认改为 curve；插件 API 的 autoBirth 默认改为 false（DSH bundle 仍显式 true，新装用户仍自动出生；直接调用 API 不再被 observe 被动出生）；test-persona-card / test-features / test-update-notice / test-dsh-multi-agent 等旧断言对齐；thinking 观点不再重复注入组成原则；更新提醒不再对 3.1.5+ 弹旧公告；market / ARCHITECTURE / OVERVIEW 版本对齐；verify 与发布门禁共用 run-suite 清单。
> **beta.3 修复**：安装配置补 `feiyu_virtue/feiyu_fantasy` 工具白名单；junction 不再误报“另有鱼”；推演非法 moves 不崩、中性反应不计入猜中率；历史 token 脱敏；验收脚本版本/工具数改为动态并接入发布门禁。

**新：德行系统（core/virtue.js）**

- 六轴：诚信 / 护短 / 体面 / 记恩 / 克制 / 底线，各带出生值、橡皮筋 ±0.25。
- 德行账：守信 / 失信 / 护短 / 记恩 / 认错 / 越界 / 冷落，记账**当场不改六轴**。
- 漂移：7 天一次、一次总和 ≤0.02（人格是 3 天/≤0.01，底线比脾气慢）。
- 唤醒新增 【德行】（进 stable 前缀，7 天才变一次，不破缓存）。
- 自动识别只认两种明确说法，其余走 feiyu_virtue action=deed。

**新：幻想推演（core/fantasy.js）**

- 六手：顶回去 / 软下来 / 装傻 / 讲道理 / 撒娇 / 沉默；按对方好感、欠账、她的体面/克制/嘴硬算分。
- 拿不准（分差 <0.02 或把握 <0.42）→ 不选，输出我说不好。
- 挂起 → 下条消息用 judgeValue 对账 → 猜中率进校准，猜错唤醒里会说刚才想岔了。
- 白日梦只进 memory.imagination（isReal:false），永不混进真实经历。
- 新工具：feiyu_virtue、feiyu_fantasy（工具数 23→25）。

**修：数据目录漂移（P1）**

- 现象：同一台机器上，从仓库目录跑 CLI 会 resolve 出另一个 ROOT，凭空多出一个空脑；用户看到的是记忆没了。
- 现在：仓库里**已经有脑**才用仓库 state，否则一律用 ~/.feiyu-brain/state。
- 新增 store.otherBrainRoots()：体检会报另外还有鱼躺在…，feiyu_status 也会提示。

**修：文档/接线漂移**

- README 工具数 22→24/25，补 feiyu_virtue/feiyu_fantasy；audit 的最小参数样例补齐。
- lib/api.mjs 新增 virtue / fantasy 两组，导出总数 258 全部归组。

**测试**

- 新增 test-virtue(11)、test-fantasy(14)、test-virtue-fantasy-wake(11)、test-memory-integrity(9)，全部进 npm run verify。

---

## 3.2.1（2026-12-12）

> 3.2.1 已发布到 npm。本段里的每一条都已经在源码里跑通并有回归测试。
> 上一版公开版是 3.1.10。
> 10 年档曲线的对照参考：洄游的遗忘曲线（半衰期 34 分钟 / 19.3 天进墓地）只占 150 年的 0.035%，原样不可用；我们重标定为 14 天保鲜 + 166 天半衰期 + 10 年墓地。对照结论和算式见 `docs/MEMORY-150Y.md`（R(34分钟)=0.5、R(19.3天)=0.22、R(150年)=0.2090；原曲线不可直接沿用）。

**12-12 记忆档案层（10 年窗口外）**

- 新增 `core/archive-index.js`：`years/<年>.idx.json` 年度关键词索引 + 按需加载旧年档。
- 唤醒检索新增 archive 车道：10 年外的普通旧事，cue 命中索引才读对应年份，最多 3 条进【想到的】。
- 不常驻内存、不改年档、不改老化；只读（档案命中暂不续命）。
- 回归：`test-long-life` 10 项（2006 年“橘猫”可召回、不塞常驻内存、生成 idx）。
- 说明：`docs/MEMORY-ARCHIVE-LAYER.md`。

**12-12 实测工单 B1~B9**

- **B2 经历污染**：`dsh-plugin` 的 observe 钩子先过滤「黑话学习器/群聊系统/报错/系统提示词」，并支持 `observeSkipSessions`（默认 `internal:`）。
- **B3 念头只加温**：同一念头最多 3 次；超过 6 小时自动 `dropped`，不再出现「100% 想了 113 次」。
- **B4 令牌长度**：桥接创建/加载统一 48 位；旧 32 位加载时升级、旧 token 留在脱敏集合。
- **B5 `[object Object]`**：`【在别处看到的】` 的 favorite 对象取 `key/kind/name`，不再 `String(对象)`。
- **B6 换模型检测**：从 `context.agent.model` 取 ≤64 字短名，写进 `profile.model`。
- **B7 情绪上报**：QQ 预设要求明确夸奖/辱骂/道歉/重逢/安慰/责怪时调 `feiyu_feel`（显式 kind，不猜）。
- **B8 节日**：新增 `scripts/teach-calendar.mjs`；意义只由人教。
- **B9 会话轮换**：桥接按 `sessionRotateHours: 24` / `sessionRotateTurns: 200` 退役重建。
- **B1 学习队列**：桥接工具发送路径已有 `queueLearnPairs`（本次核过，无需重复加）。

**新用户验收修复（12-10）**

- `POST /chat` 空 body 立即返回 `E_ARGS`（以前会进模型调用，没配模型时卡到网络超时）。
- 同一进程 `configure({dataDir})` 换目录时清空脑缓存（以前会串到上一条鱼；单用户单目录不受影响）。
- 新增 `scripts/acceptance-new-user.mjs`：模拟新用户完整第一天，87 项检查；`test-serve` 38 项、35/35 路由。

**记忆寿命：10 年档（12-09）**

- **第一次蜕皮提前到 7~14 天**：每条鱼按 id 定一个 7~14 天之间的日子，到点后的第一次结算，
  把最弱的一条性格/偏好蜕成「我以前……」，只此一次；身份和规矩不动。之后回到慢衰减。
- 默认从「21 天完整 / 2 年遗忘」调到「90 天完整 / 10 年遗忘 / 10 年加载窗口」。
- **主题纲加质量门槛（小云反馈）**：高频泛词进停用词表（问题/事情/东西/感觉…）；
  至少 2 个人提过，或同一个人跨 3 天，才算主题；文案改成「N 次、跨 D 天、M 个人提过」。
  旧数据里的「问题」50 次 /「ke」50 次两条废纲，新代码会在下次结算时自愈清掉。
- **曲线模式（`ttlPolicy: curve`，10 年档默认）**：不再 90 天一刀切，按 R(t) 平滑降级。
  14 天保鲜 + 166 天半衰 = 第 180 天（半年）原文转摘要；约 1.6 年关键词；10 年墓地。90 天时 R=0.69，仍是原文。
  前 14 天为保鲜期（R=1），第 15 天才开始下降（`curveGraceDays: 14`）。
  被检索命中一次 → `decayR=1` 重新衰减；老数据没状态就按 `lastRecall` 反推。
- 时长不再写死：`setMemoryTiming()` 跟着 `configure({compressDays, forgetDays, windowDays})` 走；
  人物印象、卡片、长期记忆的 TTL 也一起跟 `forgetDays`。
- `windowDays` 与 `forgetDays` 解耦：可以只加载 3 年省内存，但记得更久；默认两者都是 3650。
- **重要记忆跨窗口**：年档索引记 `important` 数量，窗口外的年份只要有重要记忆就破例加载，不再被 10 年窗口作废。
- **修掉一个会烧童年的 bug**：保存时曾按「当前加载的年份」清理年档，窗口外的 2019/2020 会被当空年删掉；现在只删 0 字节文件。
- 回归：`scripts/test-long-life.mjs`（9 项，21 年年档）；`test-memory-hygiene`（19 项，含 10 年档印象、曲线、纲门槛、首蜕）。

**今天（12-09）修掉的问题**（逐条细节见下）

- 老宿主注入退化成 system 前缀 → 每轮整段前缀缓存失效（费用大头，约 5~10 倍价）。
- 情绪自检三处：`recordVariant` 偷改调用方 vocab / 假变体计数 / `stageOf` 写死 10 词门槛。
- 新增 13 个导出没进 API 分组，`check-api` 直接失败。
- 边车测试只覆盖 31 条路由却对外报"31 条可用"；现在按 `ROUTE_LIST` 对账，35 条里实测 34 条（`/chat` 要真模型，显式跳过），漏测直接失败。
- 老账重新实测（`scripts/bench-memory.mjs` / `bench-concurrency.mjs`）：30 进程并发 300 条不丢；observe 3.9 ms/条；唤醒预算 700、实际约 509 字；单条经历约 1.4 KB（旧文档"100 年 8.7MB"按低频率估的，改成分密度说）。
- **一键配置真的能用了**：`scripts/apply-dsh-token-profile.mjs` 重写——profile 里已有 `compaction-basic` / `spill-policy` / `tool-result-pruner` 时就地改脚本管的键，其它字段与注释原样保留；写前备份、写后回读校验，对不上自动还原；没有 entry 才追加托管块。新增 `scripts/test-token-profile.mjs`（7 项）。
- 文档：`integrations/dafeiyu/README.md`、`docs/ANSHUN.md` 不再写死 `feiyu-brain-3.1.10.tgz`，改成 `feiyu-brain-<版本>.tgz`；工具数从过时的 19/21 改成 22（kernel）/23（full）。
- `qq-bridge/scripts/verify-agent-presets-017.mjs` 不再写死 3080，改读 `config.json` 的 `dsh.baseUrl`（DSH 每次重启都换端口）。
- **新装即用：默认卡自动出生**。没有脑时第一次唤醒 / 第一条消息 / 第一次 `feiyu_status` 就出生「小鲸鱼」，不用先记得跑 `feiyu_init`；老鱼有 `brain.json` 永远加载自己的卡，不会被覆盖。**还没经历过任何事的新生儿，第一次 `feiyu_init` 带卡会直接把默认卡换掉**（`replaced: true`）；已经有过经历的鱼只能走 `POST /role`。不想要自动出生配 `autoBirth: false`（回到 3.1.10 的"必须显式初始化"）。`docs/OLD-FISH-MIGRATION.md` 重写：老鱼 = 新鱼，搬卡覆盖人设、搬目录连记忆一起走。
- **memoryV2 的 active 加了门**：新增 `memory-v2-ctl.mjs promote`——claims 必须 ≥2，且 30 条评估召回不低于旧 memory 才允许切 active；过不了就打印差多少并拒绝。**不从 episode 自动抽 claim**（自由文本抽事实会编，记忆宁缺毋滥），默认继续 shadow。
- **唤醒间隔也进一键配置**：`qq-bridge/scripts/apply-wake-profile.mjs`（status / apply --dry / apply --yes / revert），管 `sleepMinMs / sleepMaxMs / maxWakePerHour / maxWakePerMinute / batchWindowMs`，写前备份、写后回读校验；和 compaction 一起构成"频次 × 单次体积"两半。
- **记忆卫生（12-09 自检）**：① 桌面宿主没有 sender 时 `who` 归到 `ownerName`（默认「主人」），不再写成无主记忆；② `addEpisode` 写入去重（同 id / 同人同话 10 秒内）；③ 年档兜底恢复的 `recent` 标 `_sharded`，不再被当成新经历重复追加；④ 检索时长经历截到 64 字、只差标点的去重；⑤ 主题纲只认汉字二元组，不再出现「ke」这种英文碎片；⑥ `agent` 是字符串时不再让 WeakMap 抛错打断 inbox 监听。新增 `scripts/test-memory-hygiene.mjs`（8 项）、`scripts/memory-dedupe.mjs`、`scripts/memory-backfill-who.mjs`（旧记忆补归属，默认 dry-run）。
- **脑 id 归一**：`createBrain` / `assertSafeBrainId` 统一 trim，`"default "` 不会再在磁盘上生出第二条鱼（真实数据里确实有一条 11-28 留下的影子鱼）。
- **`POST /chat` 不再 500**：没配模型时返回 `E_CHAT` + 可照做的提示（以前是 500 + "fetch failed"）；`test-serve` 补了这项，35 条路由全部本地打到。
- **快照保留策略**：自动快照同 family 只留最近 2 个、总数 ≤12，手动命名的永远保留；`snapshotBrain` 打完自动收，存量用 `scripts/snapshot-prune.mjs` 清（先备份）。真实鱼 14 → 6 个。不传名字的纯时间戳快照也算自动（以前被当成手动命名，永远不清）。
- **印象表只增不减**：保存时对 `memory.impressions` 的 count/lastAt 取 max（tick 清理掉的人不复活），运行中进程的旧内存不会把回填后的次数覆盖回去。`memory-backfill-who.mjs` 顺带按年档重算印象。
- **加载时对账**：`ensureBrain` 从磁盘加载后按年档重算每个人的 `count/lastAt`（只增不减）。这样即使运行中的旧进程把印象覆盖回 2，下次重启加载就自动回到 144，不用再手工跑回填脚本。
- 新增 `scripts/test-edge-cases.mjs`（10 项）：坏档、丢年档、10 进程并发、200KB 文本、emoji/零宽/RTL、1970/2099 时间跳变、路径遍历 id、正则线索、边车乱参、印象合并。

**今天下午补的（12-09 16:00 后）**

- 检索条数硬上限：900 字预算之外再加“最多 10 条”（`RETRIEVE_MAX_ITEMS`），防三条长经历吃光名额。
- 唤醒分层：`wakeLayers()` 把稳定前缀（人设+思维）和易变尾部（心情/记忆）分开；`hysteresisWindow()` 滞回历史窗口，缓存友好。说明 `docs/PROMPT-LAYERS.md`，回归 5 项。
- prompt 噪音精度优先：以前以「【当前时间】」开头就丢，用户引用会被吞；现在只认带日期的时间块/脑内状态块/够长的系统标记。回归加两条误杀用例。
- 主题纲质量门槛：停用词 + 至少 2 人 / 同一人跨 3 天；文案带“跨几天、几个人”。
- 第一次蜕皮：7~14 天之间只蜕一次，蜕最弱的一条性格/偏好；身份和规矩不动。回归 5 项。

**今天补上的能力**

- 情绪实例 → 自动归纳（`instances` 此前从无代码写入，`induce()` 永远凑不够）。
- 变体按坐标聚合、分裂候选、命名回填（`variant:<母词>`），母词摘支。
- E1~E4 校验 + E4 比较最近两条实例的身体反应。
- 情绪表达层 `core/expression.js`（七种输出，只读投影）。
- memoryV2 影子层（claims 时间有效性、人物页、事件，默认 shadow 不接管）。
- `GET /expression`、`GET /expression/providers`、`feiyu_emotion action=check`。

**细节**

- **缓存保护：老宿主不再默认把注入写进 system 前缀**。DSH 的 `systemPrompt.context()` 会把脑内状态做成历史尾部的 user-role 快照（缓存友好）；没有这个 API 的老宿主原来会退回 `systemPrompt.section()`，而 section 写在 system 开头——每轮唤醒内容一变，整段前缀缓存全断，未命中按原价计费（约 5~10 倍）。现在默认**不退回**、只告警；老宿主确实要注入就显式配 `allowSectionInject: true`。回归：`scripts/test-dsh-message-shapes.mjs`。

- **记忆影子层 memoryV2**：新增 `core/memory-v2.js`（独立 `memory-v2.json`：claims 带 validFrom/validTo 的冲突消解、人物页、事件、审计、统计）、`core/memory-v2-index.js`（零依赖倒排索引，可选 embedding）；`scripts/memory-v2-ctl.mjs`（status/enable/migrate/disable/drop/rollback）、`scripts/memory-v2-index.mjs`（build/query/status）、`scripts/eval-memory-v2.mjs`、`scripts/test-memory-v2.mjs`。默认 **shadow**：只写不接管，旧 `brain.memory` 仍是唯一唤醒来源；`active` 要 `claims>=2` 才替换。真实鱼写入时：claims 1 / people 3 / events 117（events 仍在涨，claims 不动——见 `notes/OPEN-ISSUES-20261209.md`）。
- **情绪表达层（第③层）**：新增 `core/expression.js`——把 PAD/mood 投影成"脸/声音怎么摆"，纯函数、只读、不联网；七种输出 `generic / live2d / vrm / emotivoice / elevenlabs / gpt-sovits / sillytavern`；自定义映射可覆盖；`GET /expression`、`GET /expression/providers`；`scripts/expression.mjs`；接入说明 `docs/EMOTION-EXPRESSION.md`；回归 `scripts/test-expression.mjs`（17 项）。
- **情绪自研补完（阶段三真的跑得到）**：`core/emotion.js` 新增 `addInstance` / `recordVariant` / `splitCandidates` / `validity`；`feel()` 每次叫得出词就把这一轮记成实例（同词 5 分钟内不重复记，最多 20 条），攒够 3 条自动 `induce` 出她自己的定义并写审计。此前 `instances` 从来没有代码写入，`induce()` 永远凑不够——"她自己归纳情绪"是纸面功能。
- **变体不再只是字符串**：落在原型半径外的感受按坐标聚成 `variants`；变体积够（≥3）且离原型够远（≥0.8×半径）时进 `splitCandidates`。**只给候选、不自动命名**——词要外来（propose/confirm），她自己编词就是乱编。
- **变体命名（分裂成新词）**：`propose` 支持 `parent`，把某个候选变体收成正式的词；群友提的要主人确认，主人自己提的直接学。坐标取自那个变体，来源里带一条 `variant:<母词>`（人给的名字 + 她自己的实证）；收下之后把母词里那一支摘掉，避免同一坐标既是"变体"又是"独立词"。
- **E4 加强**：`validity()` 现在会比较最近两条实例的身体反应（`comparePads`/`compareLine`），起因不同、或三轴差出一截（距离 ≥0.1），才算"解释得清这次和上次不同"；只有一条实例时没有"上次"，E4 不成立。`check` 会连"这次比上次更没辙"一起说出来。
- **E1~E4 校验**：`validity()` 按《规范》§4.5 判"这一轮情绪成不成立"（有触发 / 有身体反应 / 有行为倾向 / 能解释差别），`feiyu_emotion` 新增 `check` 动作；`vocabOf()` 返回 `variants` 与 `candidates`。
- **自检修掉的三处**：① `recordVariant` 原来浅拷贝后就地改变体对象，等于偷偷改了调用方传进来的 vocab；改成复制再改。② 变体计数没跟"五分钟内不重复记实例"联动，一次对话能刷出三支假变体；现在只在"这一轮算新感受"时计。③ `stageOf` 写死"少于 10 个词算阶段一"，学会第一个词、甚至归纳出定义还显示"只会说说不清"；改成按能力判：0 词阶段一 / 有词阶段二 / 有自己归纳的定义阶段三。
- **回归**：`scripts/test-emotion-core.mjs`（25 项）。
- **DSH 注入形状修复**：`lib/dsh-plugin.mjs` 的 `dshMessageText()` 现在接受字符串 `content`、数组 `{type:'text'}`、`{type:'input_text'}`；遇到 `input_image` 不抛错，不再中断 `agent/inbox/inserted` 后续监听。
- **只发图不再沿用旧 cue**：图片消息无文本时清空当前 agent 的 cue，避免继续拿上一条文本做检索。
- **apply 幂等**：同一 `ctx` 第二次 `apply()` 直接返回，不再重复注册 44 次工具/context。
- **context 注册失败回退**：`systemPrompt.context()` 抛 duplicate/拒绝时回退 `systemPrompt.section()`，不再让插件半加载。
- **空注入诊断**：`hasBrain=false` / 人设为空 / wake 为空时写一次日志，说明当前 dataDir 和先 `feiyu_init`。
- **sender 归一**：从 `source.name` / `source.userId` 等元数据取 `who`，不再总是空。
- 回归：`scripts/test-dsh-message-shapes.mjs`。
- **安装后提示**：首次唤醒带一次【安装提示】，指向 `docs/INSTALL-DSH-TOKEN.md`；之后不再重复。提示只存在于 DSH 注入，不发群通知。
- **安装文档**：新增 `docs/INSTALL-DSH-TOKEN.md`，含 profile 状态、apply/revert、手工合并、备份和“交给安装助手”的说明。
- **profile 工具**：新增 `scripts/apply-dsh-token-profile.mjs`（status / apply / revert）；已有 compaction 配置时拒绝覆盖，避免整块替换丢字段。
- **API 边界补齐**：新增的 13 个导出（expression 组 6 个 + emotion 组 7 个）原先没有进 `lib/api.mjs` 分组表，`check-api` 直接失败；已分组并重新生成 `docs/API.md`（导出 243 个，全部有归属）。
- **状态行与词表**：`feiyu_status` 的「情绪」行现在会显示"自己归纳 N 个"和"待命名变体 M"；`vocabOf()` 返回 `variants` / `candidates`；`snapshot.emotion` 增加 `induced` / `variants` / `candidates`。
- **观察里的显式事实**：`feiyu_observe` 的 `facts` 现在接受 JSON 字符串并解析成显式事实（以前只收对象，字符串会被丢掉）；KEEP 列表补 `facts` / `fact`。
- **回归补充**：`scripts/test-regressions-20261208.mjs`（今日修复回归）、`scripts/test-dsh-message-shapes.mjs`（DSH 消息形状/幂等/回退）。

## 3.1.10（2026-12-08）

- 修复 `core/invariants.js`：`units` 不是数组时，先记录 I1 违规，不再直接 `for...of` 抛 TypeError 把整个体检打崩。
- 修复 `core/memory.js` TTL：`facts` 真正永久；`impressions` 按 `lastAt + 730 天` 清理，不再每次结算都像刚存进去；卡片/长期记忆仍按 `expiresAt` 走生命周期。
- 修复 `feiyu_observe`：被 prompt 噪音过滤时返回 `E_OBSERVE_REJECTED` / “没记下”，不再骗宿主说“记下了”。
- 修复 `feiyu_init`：一句话人设可用（最低 4 字）；不传 `cardName` 时从正文猜名字，不再把 `default` 写进唤醒。
- 修复 `thinkingOf`：`principles` / `opinions` 返回 `scope` 与 `scopeText`；观点规则不再把 bigram「程太」当情境词，`流程/程太/太绕` 会还原成「流程太绕」。
- 修复 `lib/capabilities.mjs`：`unregisterCapability` / `clearCapabilities` 现在落盘；`clear` 后不会在重启时从 legacy 文件重新搬回来。
- 修复 `lib/auto-loop.mjs` 的 learn-queue：未传 `dataDir` 时回退到脑自己的目录，并返回实际 `queue` 路径，不再静默 `consumed:0`。
- 修复 `lib/plan.mjs`：`DANGER_RE` 不再是永远匹配不到的空正则；发送/删除/支付等动作能被标记（仍由宿主权限系统执行拦截）。
- 修复 `lib/say.mjs` 环境变量拼写：`FEISHU_ALLOW_DIRECT` → `FEIYU_ALLOW_DIRECT`。
- 修复安装器：`integrations/dafeiyu/install.mjs` 不再写死 `feiyu-brain-3.0.0.tgz`；没有 tgz 时明确报错。
- 补 `lib/dsh-plugin.min.mjs` 兼容入口，避免旧版 jsDelivr 默认入口 404。
- 修复 `lib/doctor.mjs` 工具数提示：不再说“9 个都在 / 16 个 exact”，按实际 `TOOLS.length`。
- 发布门禁：`scripts/release.mjs` 现在先跑 `selftest`、`smoke`、`test-contract`、`test-thinking-deep`、`test-dsh-plugin`、`test-regressions`，再打包；`test-schema-rc5` 不再硬编码 22。
- 文档：`OVERVIEW` 工具数改为 23（kernel 22 / full 23）；补 `docs/TOKEN-AUDIT.md` 的 DSH profile 调参片段，明确 npm 包不自动改宿主 profile。

## 3.1.9（2026-12-07）

- **降 token：DSH 自动注入从 system 段挪到历史尾部。**
  - 以前每轮用 `ctx.systemPrompt.section()` 注入脑内状态，状态一变，system 前缀从第一个字开始失效，后面十几万上下文全部重付。
  - 现在优先用 `ctx.systemPrompt.context()`，DSH 会把它作为 user-role runtime context 放到历史尾部；system 前缀保持稳定。
  - 老宿主没有 `context` API 时自动回退 `section`，不破坏兼容。
  - 测试：`scripts/test-dsh-autoinject.mjs` 改为检查 runtime context 注册；DSH 插件形态 32/32。
- DSH profile 同步调参：`compaction-basic.thresholdRatio` 0.25 → 0.6，`retainRatio` 0.06 → 0.1；`spill-policy.maxInlineTokens` 降到 8000；`tool-result-pruner` 收紧到 8000/4000/1200。
- 修复 prompt 噪音漏判：`好，你已经了解了 / 现在再看我给你的问题截图 / 你把修复这块` 这类 DSH 包装文本不再当经历；同时清理历史年档里的噪音与 `importantSample` 残留。
- 新用户保护：启动诊断、自动循环、status、auto-inject、inbox observe 以及所有非 init 工具在“还没有脑”时不再 `ensureBrain` 出生默认卡；只有 `feiyu_init` 能创建。
- 能力表按 brainId 切表：`feiyu_capability add/preset/remove/list` 不再写到 default，`feiyu_plan` 能查到。
- 说明：profile 调参不属于 npm 包内容，需要按机器单独应用；本机已写入 `C:\Users\Admin\.dsh\profiles\desktop\cordis.patch.yml`。

## 3.1.8（2026-12-07）

- 修复旧鱼情绪词迁移：年档分片后 `memory.episodes` 为空时，按 `recent` / `shards.count` / observations 判断老鱼；当前 default 已补 10 个基础词并落盘。
- 新增 `scripts/clean-noise.mjs`：历史 prompt 噪音 dry-run / apply，自动备份年档。
- 新增 `scripts/eval-memory.mjs`：按 cases 检查唤醒召回。
- 新增 `scripts/audit-personality.mjs`：bornTraits vs 当前特质漂移审计。
- 新增 `docs/TOKEN-AUDIT.md`：鱼脑固定注入实测、token 热点与降耗开关。

## 3.1.7（2026-12-07）

- 新增 OpenAI 兼容层 `npx feiyu proxy`：Coopanion / pet 把 base_url 指过来，鱼脑负责 observe、wakeParts 注入、转发上游、回复回写；支持 JSON 与 SSE。
- `lib/openai-proxy.mjs`：`/v1/chat/completions`、`/v1/models`、`/health`；支持 token、上游 key、默认模型别名 `feiyu-brain`。
- 文档：`docs/COOPANION-PET.md`；测试：`scripts/test-openai-proxy.mjs`。
- 3.1.6 的一次性更新提醒保留。

## 3.1.6（2026-12-07）

- 一次性更新提醒：`feiyu_status` 第一次显示 3.1.5 更新说明，写 `update-notice.json` 后不再重复；不联网、不轮询、不影响唤醒。
- 3.1.5 的发布内容不变；这是提醒补丁（npm 3.1.5 已发布，不可覆盖）。

## 3.1.5（2026-12-07）

- 新用户默认卡边界：`roles/README.md` 不再被当成角色卡；没有可用卡时仍生成 `小鲸鱼.md`。
- 情绪词提案：别人教“这叫委屈”只挂 pending，唤醒里问主人；主人确认后才写入词表（两个来源），拒绝则丢弃；主人自己提出直接学。
- 老鱼保护：已有 `brain.json` 时，`createBrain` 传新卡不再重新出生；`POST /init` 带卡不覆盖；新增 `POST /role` 只换人格、不动记忆；新增 `hasBrain`。
- memU 记忆迁移：新增 `scripts/import-memu.mjs`，支持 memU SQLite / JSON，保留原始时间、来源 id、track、分数/权重、说话人（源里有才保留），按 sourceKey 去重，默认 dry-run；`importEpisodes` 保存 `weight` / `important` / `sourceKey` / `memu`，高权重旧事进入检索的 `weight` 通道。
- 手机端：`npx feiyu serve --lan` 绑 `0.0.0.0`、自动生成 token、打印局域网 URL；手机同源 Origin 放行，面板/星图补窄屏 CSS；API 支持 `x-feiyu-token`，面板支持 `?token=`；`POST /migrate` 可直接接收 memU JSON 或本地 `memuDb`。
- 3.1.4 的默认卡、冷启动、prompt 噪音、跨平台、lint、思维回退、auto-loop / learn-queue 保持不变。

## 3.1.4（2026-12-07）

**新用户默认卡 + 2026-12-06 实测问题修复。**

- **新下载没有 `roles/*.md` 时自动生成默认角色卡**（小鲸鱼），`ensureBrain` / DSH `feiyu_init` / `POST /init` 空卡都可用；已有用户的卡绝不覆盖。
- 冷启动提交同时写 `thinking.coldStart` 和 `meta.coldstart`，重载后不再“返回成功但库里 null”。
- 旧鱼（≥50 条经历或 ≥100 次观察）且情绪词表为空时，一次性补基础词表；新鱼仍从“说不清”开始学。
- `observe` 拒收整段 system prompt 噪音（`【当前时间】/【当前角色】…`），计 `observeRejected`，不再把提示词当经历。
- 经历落库带 `app` / `platform`；QQ 适配器打 `app: qq`；唤醒新增 `【在别处看到的】`，跨平台记忆能浮上来。
- `lintCard` 返回被忽略行的原文+原因；短约束（如「不删记忆。」）不再因太短被丢；「不是谁的工具」不再误判成操作手册。
- 有冷启动经验但 cue 没命中时，动态思维回退到一条冷启动经验，不再 1000+ 次全空窗。
- 新增 `lib/auto-loop.mjs`：60 秒 pulse / settle / 22:00 日记素材 / 能力预设 / `learn-queue.jsonl` 消费。
- `learn-queue` 支持宿主把“模型原文 vs 实际发出”写到数据目录，插件消费后 `learnTurn`；坏行保留不丢。

## 3.1.3（2026-12-05）

**观点层/思维注入/打包自检修复。**

- 观点按「原则集合」合并，不再因为 scope 是 bigram 而把「戊说」拆成成说/说流/流程/程太/太线，复制出五条只换情境标签的同文案观点。
- 观点 id 改成稳定 ASCII hash，不再 `encodeURIComponent` 中文；30 条上限不会再被同义复制占满。
- `thinking` 加 180 字硬上限，固定静态协议 + 动态规则，不再和 persona 无限抢预算。
- `thinkingPolicy` 默认 `standard`（2 条）写进文档；compact/deep 仍可配。
- `/think` 空窗也返回静态 1:1 协议，不再返回“还没有长出自己的经验”丢掉设定。
- 采纳日志分开记 `conflict`（撞规则）/ `clean`（没撞）/ `empty`（没动态规则）/ `stale`（超过核对窗口）；指标加空窗/过期。
- `test-schema-rc5` 的 kernel 工具数从 21 修成 22（3.1.2 加了 feiyu_calendar）。
- `release` 预检加 schema/verify-package，打包后跑 verify-tarball；不再只跑 audit + check-api。
- release 排除 `__pycache__` / `*.pyc`，并清理仓库里回潮的 pycache。
- 修正 CHANGELOG 里“空窗保留提示”和“没命中不塞空窗”的自相矛盾；代码以无空窗为准。
- MaiBot README 明确“只做假宿主测试，未真机验证”。

## 3.1.2（2026-12-05）

**补录落盘修复。**

- `importEpisodes` 使用历史时间戳时，以前只进内存：`saveBrain` 的 `_shardAt` 过滤会把它从 `brain.json` 删掉，却没写进 `years/*.jsonl`；审计显示“导入 N”，实际 recovery 条目为 0。
- 现在导入时直接 `appendYearShard`，并标记 `_sharded`；重启后从年档读回，真正可检索。
- 新增回归测试：历史 `at` 补录 → 年档有内容 → `forgetCache` 重载还在。
- 3.1.1 的 DSH 自动注入/CLI/universal 修复不变。
- 新增 MaiBot（麦麦）原生适配：`chat.receive.before_process` → observe，`maisaka.replyer.before_request` → wake/extra_prompt；含假宿主测试、manifest 检查、打包脚本。
- 新增 `docs/HOSTS.md` 宿主矩阵：说明“所有平台”用 HTTP 边车兜底，原生只做已验证宿主。
- 思维层注入强化：`wakeLine` 顺序改为 persona → self → thinking → 当前状态；thinking 与 persona/stuck 一样不参与预算裁剪；新增强指令“先按判断再开口，不要先想一版再用它审”。
- 思维改为静态协议 + 动态判断：静态短协议每轮都在；动态最多 1/2/3 条，由 `thinkingPolicy` 控制；没命中不再塞空窗提示。
- 思维采纳核对：记录上一轮实际注入的规则，用 `reviewDraft` 的机器可判规则核对 final；日志分开记 `conflict`（撞规则）/ `clean`（没撞）/ `empty`（没动态规则）/ `stale`（超过核对窗口），指标增加注入/撞规则/空窗/过期。
- 鱼脑时间/节日：知道几点、几号、周几、今天什么节日（只名字）；意义问用户、教了落盘、重启还在；不访问外部日历。新增 `feiyu_calendar` 工具与 `POST /calendar`。

## 3.1.1（2026-12-05）

**星图点击修复 + 观点层/旧账收口。**

- 星图：按下时记住最近的星，松开就用它开层；不再因为自转导致“按在球上、松手时球转走了”。
- 人设面板：只保留中间大球可进，点名字/统计/空白不再误触。
- DSH：新增自动注入适配——用户消息进 inbox 时记 cue，system prompt 动态 section 调 `wakeLine`；不再要求模型自己记得调 `feiyu_wake`，也不污染用户消息历史。
- 一条经验保留多条命中规则（不再只留 `moves[0]`）；原则门槛降到 2 条同类经验。
- 观点按 scope 分组，规则从原则文本长出来，不再只有三句写死文案；上限 30 条。
- 唤醒按 rule 去重，原则/经验同一条规则不再重复出现。
- `wake` 遇到运行中损坏的 `thinking.json` 也会回写，不只等下一次 learn。
- `thinkingOf` 返回观点状态 + stale 列表，宿主能看出降级项。
- `feiyu-brain/lib` 改为真正门面，`import { chat } from 'feiyu-brain/lib'` 现在可用。
- 情绪：宿主可只给 `kind`（praised / insulted / apology / ignored / reunion / comforted / blamed），不必手算 valence；不猜文本语义。
- 宿主覆盖率：`coverageOf(id)` + `feiyu_status` 显示观察/唤醒/学习/情绪信号/思维注入比例；`stuckOf` 的旧变量错误已修。
- 新增 `docs/VALIDATION.md`、`scripts/blind-eval.mjs`、`scripts/blind-report.mjs`：真实闭环覆盖 + 100 轮 A/B 盲测。
- 新增 `docs/LOGIC.md`：学习/思维/记忆/情绪/人设卡漂移五套逻辑的代码级说明。
- 新增 `docs/RECOVERY.md` + `scripts/recover-dsh.mjs`：DSH 旧适配漏记时，从会话日志预览/补录真实用户消息；只补记忆，可选补人格权重方向，不伪造思维/情绪。
- 修复 `test-contract` 30 天断言的时间抖动。
- AstrBot：新增假宿主测试，真实 main.py 走一遍草稿→终稿→/learn；接进 `check-astrbot`。
- 观点层：补多进程/合并/淘汰/上限压力测试。

## 3.1.0（2026-12-05）

**观点层：原则之间形成“她怎么看世界”。**

- 同类原则 ≥2 条压成观点；原则门槛降到 2 条经验，观点按 scope 分组，不再只有三句写死文案。
- 唤醒只注入情境命中的观点，格式 `[她怎么看]`；不再无条件塞。
- 观点参与 `thinkingOf` / 指标 / 状态 / 跨进程合并 / 每日演化；近 30 条自动压缩。
- **AstrBot 学习闭环补上**：`on_llm_response` 留草稿，`on_decorating_result` 拿终稿，回调 `/learn`；宿主不暴露终稿时仍诚实跳过。
- 修复检索结果中原则重复出现的去重问题。
- 3.1 发布：22 工具 / 31 端点 / 37 core。

## 3.0.2（2026-12-04）

**情绪模块：从“等宿主打分”到“自己也会有一点情绪”。**

- `feiyu_emotion action=learn`：教情绪词（word / sources / pad / cause），至少两个来源。
- `feiyu_emotion action=induce`：从 ≥3 个实例里自己归纳词义。
- `feiyu_emotion action=internal` / `internalFeel()`：无聊、被冷落、关系缺位会自己产生负情绪，不必等宿主传 valence。
- 每日结算会自动跑一次内部情绪；情绪不再是“只有外部打分才动”。
- `settle` / `grudge` 文案补清楚：settle 是给 pending 定性，不是消化情绪；grudge 需要先有冒犯账。
- **DSH 0.2.2-rc.5 兼容**：宿主 `defineTool` 要平铺参数时自动拆包，联合 `type: [..]` 自动改 `oneOf`；旧宿主保持整包 schema。
- **`feiyu_init`**：没有 `roles/*.md` 也能在对话里用一段 cardText 出生；已有卡拒绝覆盖。
- **UI 重做**：人设面板与深海星图合成同一个 UI，默认人设面板；点中间的 ✦ 进入星图；左上角「人设面板」回退；点发光节点进入下一层记忆层；层里旋转球继续下潜成记忆碎片；左上角回退到星图/面板；开场遮罩可点掉；开场暗号、呼吸核心、分组筛选、手机底部抽屉。
- **暗号直达**：feiyu_observe 听见「超级大肥鱼星图」时自动开图并打开默认浏览器；feiyu_starmap action=open 也支持。
- 工具数 22（kernel 21 / full 22）。

## 3.0.1（2026-12-04）

**发布后修复：清单逐条清。**

- **非法 verdict 不再被“重复提交”吞掉**：先验判罚，再判重复；`invalidVerdicts` 正常计数并告警。
- **测试退出码**：`test-dsh-plugin` 失败时真的 `exit 1`；`verify` 不再绿着放行。
- **`feiyu_migrate` 描述对齐**：不再说“自动决定”，明确主人抽检 / 弱信号；plan 返回 `judge` 提示。
- **`thinking.json` 损坏可修**：主档坏且无备份时，用脑内镜像回写；下次不再一直坏着。
- **原则不再无条件注入**：必须有 scope 命中；没命中只给经验兜底。
- **复用率按轮计**：`reuse += 1 / turn`，不再出现 300%。
- **追问率真正计数**：`followUp` 信号会累加 `followUps`。
- **`chat` 默认路径显式报 `skipped_no_final`**：不再静默 `null`，宿主知道没给终稿。
- **打包卫生**：`__pycache__` / `.pyc` 不再进 npm 包；`make-poster.mjs` 恢复进包，`npm run poster` 不再挂。

## 3.0.0（2026-12-04）

**思维层：她怎么想，从真实交互里长出来。**

公式落地：

```
最新思维 = 当前模型 + 之前的经验 + 新模型评估 − 重复 − 冲突 + 持续学习
```

### ① 学习闭环：草稿 → 终稿的差

宿主每轮交回两样东西：

```
draft  模型按人设先写的
final  真正发出去的（可能被主人改过）
```

脑子只做一件事：对比这两个。**一样就不产生经验；不一样才抽一条。**

抽出来的经验长这样：

```
情境：对方说累
做法：说完就停，别总结
反例：结尾升华 / 客服腔
置信：0.35（同类再出现会升）
```

这意味着：**经验只能从真实交互里长，不是预设题库。**

### ② 冷启动：从人设卡的矛盾点出题

新鱼没有历史，但不给固定题。
从卡里的矛盾（嘴硬×心软 / 好奇×社恐 / 直接×怕伤人）生成两难：

```
「嘴上不认，心里已经软了」→ 让她以本人身份回一句 → 记下倾向（置信 0.3）
```

**换一张卡，题就全变。**

### ③ 唤醒里多一节【她的思维】

```
【她的思维】
· 第一句先接情绪（别上来就讲道理）
· 说完就停，别总结
```

场景对得上就优先给场景；对不上给置信度最高的两条（默认原则）。
有经验才出现，没有时与 2.9.9 完全一致。

### ④ 换模型：回放她自己的历史，不是考试

```
model 名变了 → 剖面标记 stale，唤醒出现【换模型了】
feiyu_migrate action=plan   → 拿她自己的 30 条旧案例
宿主用新模型重答这些案例
action=submit               → 自动判定：
   新模型本来就会 → 退役（去掉重复）
   新模型不会     → 保留并加权（她的资产）
   不确定         → 观察
```

### ⑤ 六个智力指标（可以画曲线）

```
轮次 / 改写率 / 复用率 / 追问率 / 经验数 / 退役数
```

### 新增接口

```
feiyu_think    这一轮该带哪几条经验（只读）
feiyu_learn    草稿 + 终稿 → 抽经验
feiyu_migrate  换模型：plan / submit / status
POST /think  POST /learn  POST /think/migrate
```

### 3.1 再做

```
经验合并成原则、原则长出观点、自动压缩
```

### ⑧ 模型适配层（3.0.0）

脑子不绑定任何一家模型。新增 `lib/llm/` 与 `lib/chat.mjs`：

```
openai   ChatGPT / 任意 OpenAI 兼容端点（vLLM、Ollama、LocalAI、自建网关）
claude   Anthropic Messages
gemini   Google generateContent
qwen     通义千问（DashScope 兼容模式）
anshun   安顺自研（OpenAI 兼容预设，baseUrl 必填）
generic  自定义 JSON 模板 + 响应路径
```

**三种入口**：`npx feiyu ask`、`POST /chat`、`import { chat } from feiyu-brain/lib`。
`chat()` 自动注入唤醒（含【她的思维】），模型名变化自动标 stale；宿主改过原话时传 `final` 触发学习。

### ⑨ 市场清单

- DSH 市场 PR 已提（`market/fangqiuci__feiyu-brain.yml`）
- 通用市场清单：`market/feiyu-brain.market.json`（安顺市场按字段映射即可）

### ⑩ 安顺（大肥鱼桌面版）

下载页是桌面程序（含本地视觉 Qwen3-VL-4B，端口 8201），不是接口文档。
`anshun` 适配器按 OpenAI 兼容预设，**baseUrl 必须显式填**（8201 是视觉服务，聊天接口以他们给的为准）；
若他们给自定义 JSON，用 `generic` 模板接。需要他们提供三样：聊天 URL、请求体格式、响应文字位置。


### ⑪ AstrBot 适配器

**评论区的报错是装错了包**：AstrBot 只认 `metadata.yaml + main.py`，不认 Node 的 `feiyu-brain-main.zip`。

新增 `integrations/astrbot/`：

```
metadata.yaml / main.py / _conf_schema.json / README.md
npm run pack:astrbot → dist/astrbot_plugin_feiyu_brain.zip
```

行为：每轮调用前 `POST /observe` + `POST /wake`，把【此刻的她】+【她的思维】追加进 `req.system_prompt`；
提供 `/feiyu`、`/feiyu think` 和 `feiyu_remember` 工具。脑子本体仍是独立进程（`npx feiyu serve`）。

**校验**：metadata 字段、Python 语法、AstrBot 接口、zip 根目录结构（`npm run check:astrbot`）。


### ⑫ 安顺「大肥鱼」源码级对接

读了他们的代码包（`大肥鱼-除模型-代码.zip`）后确认：

```
他们 = DSH 运行时 + dafeiyu 插件（id: fish-soul）+ 本地 medium-engine 回复模型
本地模型：http://127.0.0.1:8200/v1 · model: mai_replier_9b_v3 · apiKey 可空
8201 是视觉服务，不是聊天接口
```

- `provider=anshun` 的默认地址改成 `http://127.0.0.1:8200/v1`，默认模型 `mai_replier_9b_v3`
- 新增 `docs/ANSHUN.md`：三种接法（插件旁挂 / 模型层 / 深度注入）与风险清单
- 新增 `integrations/dafeiyu/`：profile bundles 配置、cordis 挂载示例

**插件旁挂**：把 tgz 放进 `data/profiles/work/`，bundles 加 `feiyu-brain`，重启即多 20 个工具。
**深度注入**：要在他们 prompt 组装处加一行 `wakeLine(...)`，需他们同意（旁挂不会自动改主链）。


### ⑭ 预发布测试修复（12-04）

- **P1** `feiyu_status` 的思维行作用域写错（`b.id`，该作用域只有 `id`）→ 六指标被 catch 吞掉；改回 `id`，并加回归断言。
- **P1** 冷启动没有入口 → 新增 `feiyu_coldstart`（questions / submit），`feiyu_think` 无经验时也直接给冷启动题；边车新增 `POST /coldstart`。
- **P2** `migrate submit` 的非法 verdict / 未知 id / 非法 answer 现在会计数并写进返回文案；`answers/verdicts/signals` 非数组直接报错给样例。
- **P2** 冷启动 `answers` 传字符串数组会明确报错，并给出 `[{"scene":"...","answer":"..."}]` 样例。
- **P3** 坏档自愈回写主档已有测试覆盖（`单坏档：wake 之后磁盘已修复`）；这次重新确认通过。

工具 21（kernel 20 / full 21）· 协议路由 29 + 面板。


### ⑮ 软件活动预设（3.0.0）

宿主只注册抖音时，motivation 只会产出"刷抖音"念头。新增 `core/activities.js` 与 `feiyu_capability action=preset`：

```
preset apps=leisure → bilibili / xiaohongshu / zhihu / weibo / music / book / game
preset apps=all     → 加 douyin / kuaishou / browser / tieba
preset apps=bilibili,zhihu,music → 点名
```

**只注册念头，不冒充手**：宿主必须真能打开对应软件，否则她只会想、做不了。


### ⑯ 思维与模型同级（架构修正）

**思维不写进人设卡。**卡给模型身份；模型提供生成；思维是独立判断层，和模型同级、相互制衡。

```
冲突规则：身份 > 判断 > 模型惯性
```

- 新增 `wakeParts()`：身份块和判断块分开返回；`/chat` 把判断作为**并排 system 块**放在最后，而不是塞进人设段。
- 新增 `reviewDraft()` / `feiyu_think draft=...` / `POST /think {draft}`：模型草稿先过她的判断，返回 pass / revise + 冲突；只提示，不替宿主改。
- 模型的反制沿用 learn（草稿≠终稿）与 migrate（换模型回放）——判断不是不可挑战的。


### ⑰ 思维是思考本身，不是审稿闸（修正）

上一版把思维做成"模型写完再检查"的判断层，仍然在模型外面。改成：

```
身份块 + 思考块 一起进入生成
思考块明确写：这不是发出去之后再检查的规则，而是你此刻思考的一部分
→ 最终输出 = 带着思维一起想出来的那句话
```

- `thinkingSection(..., { framing: true })`：唤醒/think 都带这句。
- `/chat` 不再默认 review；`review` 改成可选自检（宿主明确要才调）。
- `feiyu_think draft` / `POST /think {draft}` 保留，但降级为"可选自检"，不是架构主路径。


### ⑱ 思维 1:1，且自己升级

- 注入文案明确：模型能力和她的思维各占一半（1:1），同级，不是外挂检查。
- 新增 `evolveThinking()`：每日结算时旧经验降权、同类重压原则、弱原则淘汰——思维不换模型也能持续升级。
- 文档补"思维从哪来"闭环：出生种子 → 每轮差分 → 压原则 → 每日演化 → 换模型回放。


### ⑲ 主动发起 + 交互记忆

- 新增 `core/initiative.js`：从主人/恩情/印象/最近聊过的人里挑一个，产生"想找谁说话"的念头；
  有 `send_message` 才有手，没有也照样想（`feiyu_pulse action=initiate` / `POST /pulse {action:"initiate"}`）。
- 新增交互记忆：`memory.interactions`，回复/评论/私聊记下"回了谁、说了什么"，唤醒里出现【回过谁】；
  `execAction` 成功执行 reply/comment/send 时自动记，宿主也可调 `recordAppAction`。


### ⑳ 并发学习与分支

- **并发学习不再丢**：learnTurn 写 thinking.json 时按本次增量合并 counters，并按 id 并集合并经验；10 进程 ×20 轮实测 200/200。
- **同场景相反做法保留**：同一规则、不同说法存进 variants，唤醒显示「两种都行」；不再被合并抹平。
- **自愈回写**：坏主档 + 好备份后，wake 即写回可解析主档（新增断言）。


### ㉑ API 边界与维护闸门

- 新增 `lib/api.mjs`：217 个导出按 13 个域分组，`feiyu-brain/api` 可用 `api.thinking.*`。
- 新增 `scripts/check-api.mjs`：未分组 / 重复 / 不存在 / undefined 直接失败；`--write` 生成 `docs/API.md`。
- `npm run audit`、`npm run verify`、`scripts/release.mjs` 都会跑 API 边界检查。
- 新增 `docs/ARCHITECTURE.md`：五层结构、数据流、存储布局、测试与发版地图。


## 2.9.9（2026-12-03）

**发布后深度自检（拿 npm 上真实的包装进干净 HOME）跑出来的两条。**

- **从 `.bak` 恢复后 `memory.recent` 是旧的**：年档一旦丢，兜底只有 0~1 条。
  现在读档时会把"读进来的最近 30 条"补进 `recent` 并回写 —— 兜底自己会修复。
- **星图原文转义没有被真正验证**：深度自检补上了"先记一句带 `< > &` 的话，再开图查 HTML 实体"这一步。

### 深度自检做了什么（`scripts/deep-check.mjs`，不进包）

```
星图：别名 / preview 不计次 / 转义 / 三次后拒绝 / 详情面板
计划：planId 走通 / 不建 plan_ 空鱼
坏档：wake 之后磁盘已修复
记忆：删掉年档还能想起最近的事
吞吐：2000 条 3.9ms/条
并发：10 进程 × 50 → 500/500
```

### 这批（2.9.9 第二轮，小云 6 条）

- **`id` 别名是死的，还会长空鱼**：`idOf` 把 `plan_` 偷偷换成默认鱼，于是 `next({id: planId})` 换了一条没计划的鱼。
  现在：**不做任何偷换**，传错字段就明确报「这是计划 id，不是脑 id」；默认鱼也不会被换掉。
- **默认鱼 id 是空串**：老存档里默认鱼 `id` 是 `""`，`ensureBrain("default")` 与它成了两本账。
  现在读档时把空串补成 `default`，只有一个默认鱼。
- **星图转义只做一半**：节点标签转义了，但细节（title/lines）和整段 JSON 没有；昵称里一个 `</script>` 能截断页面。
  现在 JSON 进 `<script>` 前把 `<` 转成 `\u003c`，细节走 `textContent`，注入实测无效。
- **`verify` 红着发版**：audit 认为 `brainId` 没读过（其实走 `idOf`），豁免集合补上 `brainId`；
  并且 **`release` 打包前现在会先跑 audit**，红的直接停。
- **`mentionsGoal` 大小写**：`g.includes(w)` 用原大小写，英文标签大写就漏；现在两边都小写。
- **`all.length === 1 && !platform` 死条件**：外层已经 return 过 platform 分支，去掉。


### 这批（3.0.0 前的清账）

- **边车补 `/starmap`**：工具有了、HTTP 没有，Python 宿主还是开不了彩蛋。路由 23 → 24（23 协议 + 面板）。
- **FEATURES 数字还是 2.6 的**：29 core / 16 工具 / 140 自测 / 20 协议 → 34 core / 17 工具 / 180 自测 / 23 协议。
- **OVERVIEW 安装段 22 → 23**；已知限制表按最新实测改写（并发 0 丢失、20 年 2.1MB、observe 4ms）。
- **深度自检扩到 9 项**：双坏档不崩、删鱼后销毁标记仍然生效、边车 /starmap + /emotion ask + /stuck。

- **计划里最后一点审批残渣**：`needsApproval` / `approved` 字段和"默认要 approved"的工具描述全删 —— 审批闸早就取消了，留着只会让宿主以为要等确认。

### 最后一波自检又抓到三条（都已修）

- **`GET /` 面板被当成 JSON 发**：路由返回 `{ __html }`，但 `json()` 不认识它，浏览器打开是一串 JSON。
  现在识别 `__html` 按 `text/html` 发，并加了断言（content-type + `<!doctype html>`）。
- **`demo.mjs` 直接崩**：`self.style` 多出未知字段时 `name.padEnd` 读到 undefined。
  现在未知字段按原 key 显示，demo 能完整跑完。
- **边车 `/plan start` 丢掉 `steps`**：HTTP 宿主给了步骤也不生效（只剩能力表路径）。
  现在认数组和 JSON 字符串，并加了两条边车测试。

- **`demo.mjs` 在没角色卡的新机器上必崩**：`birth()` 找不到卡。现在会退到内置示例卡（"阿鱼"），
  并提示"本机还没有角色卡，demo 用内置示例卡先跑"。包内实测可跑完（exit 0）。
### 最终自检口径

```
selftest 180 · selfcheck 19 · contract 85 · serve 25 · plugin 20
audit 17 schema · adapters 12 · smoke ✔ · deep-check 9 项
所有 core/lib 模块可单独加载 · package exports 子路径可用
版本三处一致（package / OVERVIEW / CHANGELOG）
```


### 严格深度自检又抓到一条（并发）

- **星图 6 个进程同时开，6 次全成功**：名额靠"读-加一-写"加文件锁，而 Windows 上锁冲突会降级成无锁写。
  现在改用 **独占创建令牌文件（O_EXCL）**：`starmap/uses/<id>-<n>.token`，同名创建第二次必然失败，
  天然跨进程互斥，不依赖锁。实测 6 进程 → **3 成功 / 3 拒绝**，名额用尽立刻写全局标记。

### 压力自检（额外跑的）

```
三年生命周期：卡片 1 · 纲 4 · wake 362 字
时钟 ±50 年：特质不越界
坏分片（JSONL 混坏行）：能读好行，wake 正常
怪 id（中文 + 空格）：observe / wake / starmap 全通
巨型状态（2 万命题 + 5 千经历）：冷 wake 283ms，热 wake 0.3ms
只读数据目录：apply 自检留痕
并行两个计划：各自推进，不串能力
经历窗口 30 天：只加载窗口内，旧年份仍可翻
唤醒预算 120：实际 93 字
```


### 超级严格自检抓到的三条（安全 / 部署 / 参数）

- **脑 id 可路径穿越**：`createBrain({ id: "../evil" })` 会把文件写到数据目录外。
  现在统一校验：禁止 `/` `\\` `..`、Windows 保留名（CON/NUL/COM1…）、NUL 字符、超长 id。
- **装进 node_modules 后数据写在项目/state，不是 ~/.feiyu-brain**：`IN_NODE_MODULES` 判的是仓库根（ROOT），
  而 ROOT 在真实安装里是项目根，永远判不出来。改成判包自己（HERE）——实测安装包默认落到 `~/.feiyu-brain/state`。
- **工具忽略配置里的 brainId**：`pickStr(a, b, c)` 只收两个参数，第三个 `conf.brainId` 被丢掉，
  所以不带 id 一律落到 default。现在优先级：`brainId` → `id` → 配置的 brainId → `default`。

### 安全/边界自检（额外跑的）

```
路径穿越 id：全部拒绝，数据目录外无文件
只读档：observe 抛错但进程活着，wake 正常
边车鉴权：无 token 401 / 错 token 401 / 对 token 200
emoji / 超长 id：能跑
30 次写之后：没有 .lock 残留
5 万条经历：加载 318ms / wake 6ms
强杀 12 次（写入中 SIGKILL）：读档 OK、无 .tmp 残留
面板 XSS：昵称里的 <script> 被转义，无裸标签
工具错误：非法 id 返回人话，不带堆栈
```

- **边车收到坏 JSON 直接 500**：`readBody` 的解析错误被当成服务器错误。现在返回 **400 + `E_BAD_JSON`**，
  并在提示里带解析原因（客户端问题不该甩 500）。
- **两个进程各起一个计划，只剩一个**：后写的进程用自己缓存的脑整份覆盖，把对方刚加的计划吃掉。
  现在 `saveBrain(..., { merge: true })` 会先把磁盘上自己没有的计划 / 念头 / 教训 / 想要 / 惦记并进来；
  起计划、收尾、记教训都走 merge。实测两个进程并发起计划 → 落盘 2 个。
- **超大请求体把连接掐断**：`readBody` 超限直接 `req.destroy()`，客户端看到的是 `fetch failed`。
  现在回 **413**，并把剩余流排掉，服务继续活（实测 413 之后 health 正常、20 并发不丢）。
- **`grudges()` 加可选 `now`**：宿主可以"看某一天的账"，衰减也能被测试固定下来（90 天应淡一半以上）。
- **未知 CLI 命令退出码是 0**：只打印用法、退出 0，脚本里 `feiyu nonsense && ...` 会被当成成功。
  现在打印用法并 **exit 1**（无堆栈）。

### 检修 5 额外验证（无改动，确认没坏）

```
CLI 矩阵：13 个子命令无堆栈；未知命令 exit 1
工具坏参数：17 个工具全都不把堆栈丢给模型
五年五鱼：5 种不同人格（没收敛），平均 43KB/鱼
压缩链路：300 条 → 卡片 1 / 纲 4 / 伞 4，300 条全部压缩或长期
```

## 2.9.8（2026-12-03）

**小云 2.9.7 报的四条。**

- **`id` 传计划 id 会建出一条空鱼**：`ensureBrain` 现在直接拒绝 `plan_` 开头的 id，并提示「这是计划 id，不是脑 id」。
- **能力动作只认字符串**：`{tool: open}` / `{action: open}` / `{name: open}` 都认，生成工具名不再是 `douyin_[object Object]`。
- **只写 steps 的能力不能兜底**：泛目标（随便看看）现在 actions 和 steps 两种声明都能用。
- **`scripts/sim-host.mjs` 不设 SIM_HOME 就崩**：给了默认临时目录，并加了 `npm run sim`。

### 20 年结论没变

不收敛、身份保住、约 2.1MB/鱼 —— 这轮不碰人格，只修接口层。

### 2.9.8 这批的第二轮（小云 6 条）

- **星图把原文吃了**：`esc` 从"删掉 < > &"改成 HTML 转义，面板也一起改了 —— 记忆里的原文才能"翻出来"。
- **`renderHtml(preview)` 是死参数**：删掉。
- **CLI 三次后往包目录写 STARMAP-DESTROYED.txt**：删掉，只写数据目录里的标记。
- **暗号「星图」太泛**：任何人提一句"星图"都会触发；现在必须带"大肥鱼"。
- **README 三处数字打架**：kernel 16 / full 17，表里 11/12 也改了。
- **OVERVIEW 里"22 项（19 协议 + 面板）"自相矛盾**：改成"22 项（22 协议 + 面板）"。


## 2.9.7（2026-12-03）

**星图彩蛋修好了：有工具入口、节点可点开看细节、三次用完永久销毁且不再改写源码。**

### ① 暗号能开图了（以前只有 CLI 能开）

新增工具 `feiyu_starmap`：

```
feiyu_starmap({ action: "open" })    → 生成 html，返回路径 / 节点数 / 第几次
feiyu_starmap({ action: "status" })  → { used, left, destroyed }
feiyu_starmap({ action: "open", preview: true }) → 预览不计次
```

暗号匹配放宽为别名：`超级大肥鱼星图` / `大肥鱼星图` / `星图`（忽略空格标点）。
宿主也可以直接 `feiyu_observe({ flags: ["starmap"] })`，不依赖模型逐字复述。

### ② 星图节点能点开看细节

每个节点现在带一份细节（类型 / 数值 / 原话摘录 / 时间 / 次数）：

```
人 · 阿肥        打过 12 次交道 · 最近一次 2026-12-02 15:10
话题 · 猫        提过 7 次 · 例如：「今天见到猫了」
性格 · 嘴硬      强度 0.82
```

点击右侧弹出详情卡，再点空白处收起。

### ③ 三次用完 = 永久销毁（连重装也回不来）

旧版会**把 scripts/starmap-easter.mjs 覆写成一行注释** —— 升级/重装都得踩。
现在只写软标记：

```
brain.meta.starMap.destroyed = true
<dataDir>/.starmap-destroyed      ← 删鱼、重装插件都带不走
```

脚本文件一字不动（实测 1862 字节，跑三次前后一样）。

### ④ 顺手删掉双源残留

`scripts/starmap-easter.mjs` 里的 `STATE = starmap-uses.json` 死代码删了，计数只有 `brain.meta.starMap` 一处。

### ⑤ 插件市场元数据

市场条目是**另一个仓库**（`awesome-dsh-plugin/awesome-dsh-plugin` 的 `data/plugins/fangqiuci__feiyu-brain.yml`），
它显示的版本来自那边的索引，不会跟着 npm 自动变。

这次补齐了两件能自动生效的事：

```
① package.json 加 keywords: dsh / dsh-plugin / deepseek-harness
   （npm 的 keyword 搜索按这个找插件，之前我们搜不到）
② market/fangqiuci__feiyu-brain.yml 更新到 17 工具的现状
```

**还差一步**：把这份 yml 提交到 awesome-dsh-plugin（PR），或者等它的索引重跑。
不提交的话，市场上那条永远是旧描述 + 旧版本号。


### ⑥ 2.9.6 测试报告的三条

- **P2 `feiyu_plan` 的 `id` 被当成脑 id**：schema 里 `id` 明明写着"计划 id"，但 `idOf()` 拿它去找鱼，传 plan id 就报"找不到角色卡"。
  现在：`id` / `brainId` 都是脑 id，`planId` 才是计划 id；另外 `id` 以 `plan_` 开头时自动当 planId 用（容错旧写法）。
- **P3 坏档自愈"不回写"**：本地实测 wake 之后磁盘就修好了（新增测试）。报告里的现象可能是主档和备份同时坏 —— 那种情况按设计拒绝重生，不自动修。
- **P3 20 年归档 1.57 MB**：暂不压。归档是"原文还能翻出来"的底线，压了就要额外解压路径；等真有 5000 万条的场景再上 gz 分卷。

### ⑦ 顺带修好的测试脆弱点

「没有角色卡时给人话」这条测试原来在同一个进程里调 `apply` 切 dataDir，
但 store 不会中途搬家，测到的其实是上一个场景的鱼（2.9.6 起一直假通过）。
现在改成**独立子进程**跑，才是真的"全新环境、没有卡"。


## 2.9.6（2026-12-02）

**宿主模拟自检抓到的真 bug：`feiyu_plan` 的计划 id 两头名字不一样。**

```
start 返回：{ planId: "plan_xxx" }
next  只认：{ id: "plan_xxx" }        ← 宿主照着 start 的返回值传，必然 E_NO_PLAN
```

**这就是"自检跑出来的问题"的典型：单测只调 API，不会踩工具层的参数名。**

### 修法

- `next` / `finish` 同时认 `id` 和 `planId`
- `start` 同时回 `planId` 和 `id`（老宿主不受影响）
- schema 补 `planId`

### 自检结果（从 npm 干净安装 + 模拟 DSH 加载）

```
✔ 包加载：name / inject / apply 都在
✔ apply：注册 15 个工具（kernel）
✔ status / observe / feel
✔ emotion 5/5（why / toward / baseline / grudge / inbox）
✔ 道歉进收件箱 → 主人判假 → 记教训
✔ 计划拆 3 步 → 下一步（修好后）
✔ 还嘴策略：顶回去 + 记结果
✔ 心跳 / 唤醒 153 字（含心情）
✔ 落盘：audit / brain.json / .bak / years
```

### ② 连续对话 O(n²)（报告 D）

报告实测 2.9.3：1600 条时 **0.55 秒/条**。

**根因**：`detectRepeat` 每来一条消息都扫**全部**历史经历做相似度比对 —— 累计 O(n²)。
（分片早已改成追加写，真正拖慢的不是写盘。）

**修法**：只看最近 **60** 条 —— 重复是"最近发生的事"，不需要全历史比对。

**实测曲线（同一台机、连续灌消息）：**

```
累计    修前        修后
 100    2.13ms      2.18ms
 400    3.85ms      2.68ms
 800    7.22ms      2.50ms
1600   16.88ms      2.79ms   （报告是 550ms）
3200   ——           3.58ms
5000   ——           6.67ms（含每 500 条结算一次）
```

**从"每条 0.5 秒"降到"每条 3 毫秒"，1600 条不再塌陷。**

### ③ 坏档自愈（报告 F）

我这边复现：**主档坏、备份好时，读进来会写回修好的主档**（实测磁盘已修复）。
报告说"不回写"可能是主档和备份同时坏了 —— 那种情况按设计是**拒绝重生**，不自动修。
这条先记为"待确认"，需要他那边的复现脚本。


### ④ OVERVIEW 数字改为自动生成（第四次停旧版，改成不再手写）

`scripts/sync-docs.mjs`：真的去跑五个测试套件、拿它们的结算行，回填 OVERVIEW 的版本 / 自测数 / 契约数 / 路由数 / 模块数。
`scripts/release.mjs` 打包前自动调用 —— 手写永远差一版，这次就不手写了。

### ⑤ 海报从包里拿掉

`docs/feiyu-brain-poster.svg`（35KB）+ `scripts/make-poster.mjs` 不再进 npm 包（`files` 里加排除），
但仓库里保留，`npm run poster` 仍可重新生成。

### ⑥ 记忆加了"单副本"兜底

经历只在年档里，年档丢了就是真失忆。现在 `brain.json` 里额外留**最近 30 条**（`memory.recent`），
年档读不到时用它顶着（实测：删掉 years 目录，仍能想起 5 条）。

### ⑦ apply() 加了运行时自检

装上不代表能用。现在 apply 结束会自检：Node 版本、数据目录可写、工具是不是一个都没注册、她是不是卡着。
有问题写进 `ctx.contractWarnings` 并打 warning，**不再静默**。


### ⑧ 计划不再"硬塞第一个能力"（2.4.x 遗留）

goal 写「听会儿歌」、宿主只注册了刷视频能力，以前会把刷视频计划塞给她。
根因是 `?? (all.length === 1 && !platform ? all[0] : null)` —— 只挡了"指定平台"，没挡"没点名"。

现在：

```
刷会儿抖音 → 用 douyin（tags 点名）→ 2 步
听会儿歌   → E_NO_STEPS（手里没有这能力，不拿别的凑）
随便看看   → 用唯一的能力（目标本来就是泛泛的）
```

顺带：`feiyu_capability` 现在保留 `tags`（宿主用它标"这是抖音"），文档同步。

### ⑨ 文档/注释残留清理

- OVERVIEW 里 19 / 22 混用 → 统一 22 协议 + 面板
- `plan.mjs` 里"需要宿主批准"的注释 → 审批早已取消，改成"她自己说，不需要批准"
- CHANGELOG 2.9.5 重复标题 → 删


## 2.9.5（2026-12-02）

**修「插件在 DSH 里显示异常」：engine 约束把预发布版挡住了。**

DSH 桌面版是 `0.2.1-rc.2`。semver 的规则是：**预发布版默认不满足不带预发布的比较范围** ——
`0.2.1-rc.2` 对 `>=0.2.0` 判定为 false。

所以插件本身能加载（本地 `apply()` 15 个工具正常），但宿主在版本门槛这一步就把它判成不兼容。

```
engines.dsh: ">=0.2.0"   →   （删掉）
```

**为什么不是改成 `>=0.2.0-0`**：semver 还要求范围里出现"同 tuple 的预发布"，
`0.2.1-rc.2` 对 `>=0.2.0-0` 依旧不算满足。与其猜版本，不如不锁。

**验证方式**：装到 DSH 0.2.1-rc.2 上，插件状态应恢复为正常。

## 2.9.4（2026-12-02）

**小云 2.9.3 报的问题：两条我核过包，不成立；其余六条都修了。**

### 先说两条不成立的（附证据）

他说「整个包里搜不到 jokeCounts」「plan.mjs 和 2.9.2 一字节不差」。
我从 registry 拆了 2.9.3 的包核对：

```
index.js L730-731  brain.meta.jokeCounts = ...; brain.meta.jokeCounts[obs.who] = ... + 1;
lib/plan.mjs L158  id: `plan_${Date.now()}...${Math.random()...}`
plan.mjs 大小 8690 字节（不是他说的 8648）
```

**他大概搜的是 2.9.2 的旧包。**

### 真修的六条

- **还嘴的学习张冠李戴**：以前"任意一种回法赢过 ≥2 次"就给所有策略加权。现在只认"选中的这一种"自己的战绩，样本少时权重打折。
- **道歉教训不过期**：超过 180 天罚减半、超过 1 年不再压人。
- **教过的匹配太宽**：`前 4 字相同` → 改成 2-gram 相似度 ≥0.6 且两边都 ≥6 字（"穿得挺好看"不会再被判成"穿得挺奇怪"）。
- **脏话道歉前后不一**：`judgeValue` 现在也直接判恶意（-0.8），不再一边记账一边问主人。
- **漂移只兜"怎么漂"不兜"漂不漂"**：加了「出去玩/聚会/旅游」→ 好动，「宅/不出门」→ 安静 这两个信号。
- **born 锚点顺序**：先把现有维度补进 `bornTraits` 再算 delta，锚点回到"漂之前"。

### 边车与文档

- `/emotion` 补上 `ask`（工具 14 个动作，边车之前只有 13 个）
- README 工具表里的 `feiyu_emotion` 从"五个动作"补全到 14 个
- OVERVIEW 数字统一：16 工具 / 22 协议 + 面板 / 165 自测 / 85 契约 / 22 路由测试
- 日志标题改回"2.9.2 报的"；2.9.1 标注"未发布 npm，改动并入 2.9.2"

## 2.9.3（2026-12-02）

**小云 2.9.2 报的八条，逐条对源码核过，改的是真地方。**

- **drift.js 头注释还写"四源"**：改成五源，常量注释 ±0.02 → ≤0.01
- **模板计划 id 还是撞**：第三处漏了随机后缀，补上
- **`valueLessons` 只写不读**：现在 `judgeValue` 先查主人教过的同类，命中直接沿用判断（不再重复挂起）
- **「对不起，你算什么东西」被当成道歉**：带脏字的道歉按骂人算（严重度 0.45）
- **新维度锚点会场**：born 里没有的维度（好动/懒/理性…）第一次漂移时写进出厂值，否则橡皮筋把它钉死在"现在"，只能单向漂
- **OVERVIEW 还有旧段**：删掉重复的「已知未修」，版本/数字对齐 2.9.3
- **test-serve 首尾打架**：首行 21 条 → 23 条

### 核过但没动的（说明理由）

- `DANGER_RE = /$^/`：审批闸是按你的决定取消的，不是漏改
- `declared` 的单能力兜底：已经带 `!platform` 条件（指定平台就不会乱用）
- 教训库同人一律 −0.3：这是"这个人不可信"的固定折扣，不按次数加码（避免一次误判永久封死）

## 2.9.2（2026-12-02）

**小云 2.9.1 报的六条：三条旧账没真清，三条新发现。**

- **OVERVIEW 又停在旧版本**（第三次）：逐项替换到 2.9.1 / 34 模块 / 160 项
- **注释写着"四源 / 7 天"**：改成"五源 / 3 天"
- **`feiyu_emotion` 兜底清单还是 5 个动作**：13 个全列上
- **【卡住】只接了一半**：`actOnThought` 在"没有能力"时提前 return，没记卡住。现在补上，`stuckOf` 立刻有值
- **`feiyu_status` 看不到卡了几天**：状态文本里加【卡住的】，返回体带 `stuck` 字段
- **2.7–2.9 的能力没进 HTTP 边车**：新增 `POST /emotion`（13 个动作）和 `GET /stuck`，路由 21 → 23

### 顺带修两个语义错

- **带脏字的"玩笑"第一次就记 0.45**：玩笑折扣被 `max(0.45)` 抹平。现在前三次玩笑一律按玩笑处理（不记账），第三次起才按贬低记。
- **还嘴的 why 会编理由**：只有"选中的这一种回法"确实赢过 ≥2 次，才说"上次这样回有效"；凭别的策略的战绩不算。

## 2.9.1（未发布 npm，改动并入 2.9.2）（2026-12-02）

**清历史遗留：一套收件箱、契约测试补到位、文档对齐。**

### ① 两套"问主人"合并成一套

以前分两个入口：道歉真假（`meta.questions` / ask·answer）和好坏待定（`meta.pending` / pending·settle）。
宿主得记两套，用户在两处回答。

现在只有一套：

```
feiyu_emotion action=inbox   → 所有要问的事，一条一条列出来（带 id 和 kind）
feiyu_emotion action=answer  → 按 id 回答，自动分辨是道歉还是好坏
```

旧的 `ask` / `pending` / `settle` 还在，指向同一张表，不破坏现有接入。

### ② 契约测试补上人格级的 6 条

记仇、玩笑、道歉教训、好坏待定、还嘴、卡住 —— 之前只有单测，现在有契约级（真实宿主场景）：

```
契约 78 → 84 条
```

### ③ 价值判断提速 + 置信度修正

- 只扫最近 60 条经历（原 200）：`observe` 从 12.3ms → 10.2ms/条
- 词表命中现在给置信度（以前"你就是个废物"也会被挂起待定，明显不对）

### ④ 文档对齐

- `OVERVIEW` 2.6.0 / 29 模块 / 140 项 → 2.9.0 / 34 模块 / 159 项，并补「已知限制」表
- `FEATURES.md`（1.8.3）标记为旧版，指向新文档
- `TROUBLESHOOT` 里的 `^1.6.0` → `^2.9.0`
- `REVIEW-2.3.2` 标记为历史文档

### ⑤ 旧能力表自动迁移

2.4.2 之前是单文件 `capabilities.json`，升级后读不到 → 用户白注册。现在首次读取会自动搬到新位置。

### 仍然遗留（已知，不假装修好）

```
① 30 进程并发仍丢 0.07%（2.6 前是 21%）
② 100 年单鱼约 8.7MB（audit 已按天拆分）
③ observe 约 10ms/条，批量灌会慢
④ 唤醒默认 700 字（可传 budget 解除）
```

### ⑥ observe 提速：分片追加 + 写盘合并

两处都改了：

```
① 分片从"每次重写整年"改成"追加一行"（写盘成本与条数无关）
② brain.json 从"每条都写"改成 150ms 合并写（读之前/退出前自动 flush）
```

**实测（800 条连续 observe）：**

```
改前  12.5 ms/条
改后   6.0 ms/条   （约 2 倍）
```

**多进程验证：5 进程 × 20 条 → 落盘 100/100，一条没丢**（退出前会 flush）。

代价：进程被强杀时，最后 150ms 的写入可能丢一条 —— 这是合并写的固有取舍。

## 2.9.0（2026-12-02）

**好坏判断（拿不准就挂起）+ 还嘴策略（会学哪种有效）。**

### ① 好坏判断：三种依据，置信度不同（`core/value.js`）

```
经历过（高）  —— 类似的事我遇过，记得结果
对人（中）    —— 这个人我认识，账上记着
猜的（低）    —— 只有词表：骂=坏、谢=好
```

**置信度 < 0.4 不硬判**，挂成"待定"：

```
feiyu_emotion action=pending  → 「陌生人说「你今天穿得挺奇怪」，我拿不准这是好意还是恶意」
feiyu_emotion action=settle   → 主人定性（-1 恶意 / 0 中性 / 1 好意），记成经验
```

### ② 还嘴策略（`core/retort.js`）

脑子不写台词，只决定"这一下怎么回"：

```
顶回去 / 冷回 / 装傻 / 不理 / 委屈 / 记账后再算
```

依据：嘴硬/心软/社交 + 对这个人记着的账 + 是不是主人 + 场合。

```
feiyu_emotion action=retort   → 「回法：顶回去（硬、一句）—— 对阿肥还记着账」
feiyu_emotion action=outcome  → 记这次管不管用（worked / backfired）
```

**学以致用**：同一种回法有效过 ≥2 次，下次同类情形权重更高。

### 实测

```
陌生人一句怪话     → 挂起 → 主人定性"恶意" → 变成经验
被阿肥骂           → 回法：顶回去（硬、一句）
冷回有效 3 次       → 下次优先冷回（learned）
```

## 2.8.0（2026-12-01）

**卡住要说出来 + 玩笑不再是免死金牌。**

### ① 卡住会说（新）

以前没能力就一句 `E_NO_CAPABILITY`，然后没有然后了。

现在她会记一条"卡住的"，并在唤醒里说出来：

```
【卡住的】想刷会儿我弄不了（手里没这本事），你能帮我吗
```

```
feiyu_status / wake   → 能看到卡在哪、几天了
办成功之后            → 自动清掉（不一直挂着）
```

### ② 长期"开玩笑"按贬低处理

以前只要带「哈哈/逗你玩/开玩笑」，严重度就打八折，
**连续三个月被"开玩笑"贬低，一笔账都记不下**。

现在：同一个人的玩笑从第 3 次起，不再算玩笑 ——
带侮辱词保底 0.45，不带也按 0.30 记一笔。

```
第一次「哈哈逗你玩的」        → 不记账（真的是玩笑）
同一人第三次                  → 账 0.30
第三次 + 侮辱词               → 账 0.45
```

### 顺带修的两个坑

- 严重度判断被"同一句合并"跳过：同一个人反复说同一句 → 账一条都记不上。现在先判严重度、先记账，再合并。
- 【卡住的】被唤醒白名单过滤掉了：已加进 `WAKE_SECTIONS`，且在预算不够时也不砍（只占一行）。

### ③ 道歉教训库（新增）

主人说"这不算真心"之后，她会记住这个人的道歉风格：

```
教训 = { 话术关键词（可空）, 是谁, 罚多少, 次数, 来源: 主人指正 }
```

**下次判断时：**

```
同样的话术         → 诚意 −0.35（"这种说法主人说过是假的"）
同一个人、不同话术 → 诚意 −0.30（"他上次的道歉被主人指正过"）
别人说"对不起"     → 不受影响（不跨人）
真诚的道歉         → 仍判真诚（不一票否决）
```

**为什么"只认人"也算教训**：一句"对不起"没有特征话术，
不能拿去惩罚所有人；但同一个人说过一次不可信，她该记住。

### 实测

```
主人判"不算真心"后
阿肥再一句「对不起」 → 诚意 0.55 → 0.25（敷衍，账不降）
小云说同一句         → 0.55（说不准，正常）
小云真诚道歉         → 0.60（真诚，没被牵连）
```

## 2.7.0（2026-12-01）

**人格漂移五源 + 记仇 / 道歉 / 消退。**

### 之前只有两源

只有「初始人格」+「刷内容」改 traits；情绪、经历、记忆、状态只影响行为，不写回人格。

### 现在五源

| 来源 | 判据 | 影响 |
|---|---|---|
| 初始人格 | 出生时 `bornTraits` | 锚点（所有漂移都往它拉） |
| **内容偏好** | 看了什么 + 什么反应（`nudgeTraits`） | 喜欢什么 → 对应特质（这条本来就算人格） |
| **长期情绪** | 30 天 PAD 滚动均值 | 偏负 → 敏感↑/活泼↓/嘴硬↑；偏正 → 心软↑/社交↑ |
| **重复经历** | 同类事件 ≥3 次 | 被凶 → 敏感/嘴硬；被照顾 → 心软/社交；问为什么 → 理性/好奇 |
| **重要记忆** | 被标重要且有意义的**正向**记忆 | 心软↑、社交↑ |
| **长期状态** | 无聊 >0.6；闲置 ≥30 天 | 好动↑/安静↓；活泼↓/社交↓ |

### 节奏与上限

```
每 3 天最多结算一次（原 7 天）
一次总和 ≤ ±0.01（原 0.02）
离出生值始终 ≤ ±0.30（橡皮筋）
单次情绪不改人格——只有"长期"才写回
```

### 情绪的两层作用

```
当下   → 影响这一次的心情、意愿、语气（PAD 直接算）
久了   → ① 变成状态底色（biasOf，最多 ±0.15，PAD 起点偏移）
         ② 渗进人格（drift，走 traits，3 天一次）
```

### 实测（13 周，每周 6 条同类经历 + 1 次情绪）

```
出生        嘴硬=0.36 活泼=0.56 敏感=0.15 心软=0.15 社交=0.15
被凶 13 周   嘴硬=0.41 活泼=0.54 敏感=0.22 心软=0.15 社交=0.14
被照顾 13 周 嘴硬=0.36 活泼=0.54 敏感=0.15 心软=0.26 社交=0.20
```

**被凶的人不会变心软** —— 重要记忆要区分正负（这条修过一次）。

### 明确没做的

- 思维/念头不改人格（涉及 harness，先不动）

**记仇、道歉、消退 —— 情绪第一次真正写进记忆权重和人格。**

### ① 先判断有多严重（`core/grievance.js`）

```
强度 = |valence|×0.6 + intensity×0.4
      + 侮辱/威胁词 +0.25（且保底 0.45）
      − 玩笑/调侃 −0.2
      × 亲密度（主人 1.35 / 熟人 1.2 / 生人 1.0）
```

**玩笑不记账；「你就是个废物」这种，光凭字面也算一笔。**

### ② 严重的 → 记忆更牢

```js
expiresAt: at + (21 + severity × 180) 天
```

**同样一件事，一句玩笑 21 天就模糊，一次羞辱能记大半年。**

### ③ 记着的账 → 见到他就偏

```
grudgeLevel = 峰值 × 0.5^(天数 / 半衰期)
半衰期：小事 3 天 / 不爽 10 天 / 很过分 30 天 / 羞辱 90 天
见到他：P −= level×0.35，A += level×0.2（这就是"失控感"）
```

### ④ 消退只有两条路

```
对方道歉      → 先降 55%（一句对不起不会立刻好）
道歉 + 三次好来往 → 她自己愿意重新深交 → 和解（剩 0.06，还在淡）
```

### ⑤ 好感/恶感进人格

```
记着 1 个人的账   → 敏感↑ 嘴硬↑（人会更硬）
有 2 个处得来的人 → 心软↑ 社交↑
```

### 接口

```
feiyu_emotion action=grudge   → 她记着谁的账
feiyu_emotion action=forgive  → 放下（她愿意重新深交时）
```

### 实测

```
「你就是个废物」        → 账 0.45，记忆权重 0.45
「哈哈逗你玩的」        → 不记账
道歉之后                → 0.45 → 0.20
道歉 + 三次好来往       → 0.06（已和解，还在淡）
```

### ⑥ 道歉要判真假（新增 `core/apology.js`）

```
真诚（≥0.6）  「真的对不起，我不该那样说你」  → 账降 55%
敷衍（<0.3）   「行行行，都是我错行了吧」      → 不降反升 10%
说不准（中间） 「对不起」                     → 几乎不动，记一条问题问主人
```

**判据：**有道歉词 +0.55；「行行行/随便/你要这么想」−0.45；提到具体那件事 +0.15；
「如果/要是」这种虚的 −0.2；带保证 +0.15；语气冲 −0.15。

**拿不准的时候她会问**：

```
feiyu_emotion action=ask      → 「阿肥 说「对不起」，她拿不准是不是真心的 —— 你觉得呢？」
feiyu_emotion action=answer   → 主人拍板（accept），再按拍板结果处理这笔账
```

### 实测

```
「对不起」                        → 账 0.45→0.41，生成一个问题
主人回答"算真心"                  → 0.41→0.18
「行行行，都是我错行了吧」        → 0.45→0.49（反升）
```


## 2.6.1（2026-12-01）

**小云 2.6.0 报的五条 + 一个新发现，全修。**

### ① `feiyu_plan` 声明了 `steps` 却从没读过

2.5.0 是"读了没声明"，2.6.0 是"声明了没读"——同一个坑换了个方向，第四次。
现在 `startPlan` / `makePlan` / 插件三层都接上了，实测传 `steps:['a_open','b_close']` 就按这个走。

### ② 30 进程：Windows 上 12 个进程直接死（EPERM）

锁竞争时 `catch (e) { if (e.code !== 'EEXIST') throw e }` 把 `EPERM/EBUSY/EACCES` 当致命错误。
现在这四种都当"重试"处理。

实测（30 进程 × 100 条）：

```
存活 30 / 死亡 0        （修前：12 个进程直接死）
落盘 2999 / 3000 条     （丢 1 条，0.03%；修前丢 21%）
```

### ③ 归档同名覆盖：压 4 轮只剩 1 个包

文件名原来是 `${file}.${日期}.${pid}.gz` —— 同一天同进程压两次就互相覆盖。
现在带毫秒 + 随机尾巴，实测保留 8 个包。

### ④ 插件层配置透传是死代码

我 2.5.0 写的透传读的是 `conf`（只有 brainId/dataDir/roleDir/tools），字段永远是 undefined。
改成读 `entryConfig` 并带上 `id`。实测：`shadow=true / ttlPolicy=summarize / compressDays=3` 全部生效。

### ⑤ 文档两处

- CHANGELOG 里 `## 2.5.0` 重复两遍 → 删掉后面那段
- OVERVIEW 头部还写"截至 2.4.8 / 135 项" → 改成 2.6.0 / 140 项 / 29 个 core 模块

### ⑥ 新发现：只要心情时拿不到内容

`wakeLine(id, cue, { sections:['mood'] })` 在平静时返回 **0 字** —— README 写着"只要心情不要人设"可用。
现在平静也会给一句：`【心情】心里挺静，没什么起伏。`

### ⑦ 小云 2.6.0 报的其余几条

- **死的 `plans` Map**：工具层顶部那个 `new Map()` 没人用了，删掉
- **计划 id 撞号**：`plan_ + Date.now()` 加随机后缀；同时把审计扫描面扩到 `lib/*.mjs`（以前只扫 core/store/index，自己造的坑自己看不见）
- **`withLock` 拿不到锁就无锁写**：那是 2.6.0 说"归零"的真机制；改成 10 分钟一次备份 + 更长的重试窗口
- **`readAudit` 读不到压缩的天**：压成 `.jsonl.gz` 之后被过滤掉了，等于物理删；现在会解压读
- **大档不备份 → 单坏救不回来**：改成"小档每次写、大档 10 分钟一次"，不再直接跳过
- **`approveStep` 死函数**：闸取消后没人调用，删掉（连同导出）
- **单能力兜底**：`all.length === 1 ? all[0]` 加了 `!platform` 条件，指定了平台就不再无脑用
- **能力表切鱼会清别人的表**：`registry` 改成按大脑 id 分表（`BY_BRAIN`），并发两条鱼不再互相清空（实测 A=douyinA / B=weiboB 同时存在）
- **橡皮筋的 born 兜底**：老鱼没有 `bornTraits` 时用当前特质当基准，不会整段跳过
- **顶部注释**：「注册 15 个工具」改成 16 / kernel 15

## 2.6.0（2026-12-01）

**按《100 年 × 5000 万条》报告修 P0/P1/P2。**

### ① P0：100 年后所有鱼变成同一条

根因不是"回拉没生效"，是**刷内容时的特质漂移没有边界**：`nudgeTraits` 只有软边界（到 0.85/0.15 才减半），
4.6 万条内容刷下来，每条鱼都会跑到 0 或 1 —— 25 年后就同质化了。

现在加了**橡皮筋**：每次漂移后按 3% 往 `bornTraits` 拉回，且不许离出厂值超过 ±0.30。

```
出厂 0.30，连续 500 条正反馈 → 稳定在 0.43（不是 1.00）
两条出厂 0.2 / 0.8 的鱼刷同样内容 → 仍差 0.34
```

### ② P0：438 TB / 3 亿文件

- **audit 按天分文件**：`audit/YYYY-MM-DD.jsonl`，超过 45 天压 `.gz`，只留最近 12 个包
- **大档不再复制备份**：`brain.json` ≥512KB 时不写 `.bak`（5000 万条时它白占 85TB）
- 归档包保留 8 个（2.5.0 已有）

### ③ P2：唤醒无限变长

100 年时旧版拼到 900 字。默认预算 700 字，记忆段封顶 320 字（宿主仍可自己传 `budget`）。

### ④ P2：`feiyu_plan` schema 缺 `steps` / `maxSteps`

execute 早支持，但 schema 是 `additionalProperties:false` —— 真机宿主会直接拒掉。已补。

### ⑤ P1：30 进程仍丢 0.07%

分片写入已进锁（2.5.0），这次把审计也按天分文件、减少单文件争用；剩余丢包与文件系统重命名竞争有关，未归零。

## 2.5.1（2026-12-01）

**查了报告里那条"20 年特质收敛"，结论和报告猜的不一样。**

### 诊断

不是漂移，是**出生就饱和**：`extractTraits` 以前只数次数，再拿"出现最多的那个"归一成 1。
卡里写一句「有点嘴硬」→ 嘴硬 = 1.00；写「我很活泼」→ 活泼 = 1.00。
之后「出厂值回拉」又把这些 1.00 当成本性锁死，所以 20 年看下来就是"好奇=1、嘴硬=1"。

（报告看到的"嘴硬/活泼→0"是另一条路径：卡里没写、靠事件长出来的维度停在 0.15 下限。）

### 修法

按**程度副词**取强度，不再归一：

```
我有点嘴硬   → 嘴硬 0.36
我嘴硬       → 嘴硬 0.50
我很活泼     → 活泼 0.56
我非常好奇   → 好奇 0.63
```

出现一次只是"提过"（0.5 基数），四次以上才算"这就是她"（0.92）；
「有点/比较/稍微」压到 0.7 左右，「很/特别/非常/极其」抬到 1.1~1.3。

### 验证

20 年模拟（每月 6 条对话 + 每月结算）：特质全程稳在出厂值 ±0.25 内，没有漂到 0 或 1。
`selftest` 加了「有点嘴硬 < 0.5」「非常嘴硬 > 0.55」两条断言。

## 2.5.0（2026-12-01）

**大版本：按《2000 万条鱼验收报告》修 P0/P1，并让脑子自己收拾记忆。**

### ① 自动结算（新）

以前必须宿主主动调 `feiyu_tick`，忘了调记忆就永远不压扁。
现在攒到 240 条、且距上次 ≥6 小时，`observe` 里自己结算一次。

### ② P1：`feiyu_plan start` 100% 崩

`startPlan` 返回 `{ ok, planId, step }`，没有 `r.plan`；插件却读 `r.plan.id` ——
建了计划、工具报错、留下孤儿计划。已改成直接用 `planId` / `step`。

### ③ P1：`capability` 的 steps/actions 传数组被静默丢

schema 写 `type: string`，代码 `pickStr()` —— 数组变空串。现在 string / array 都收。

### ④ P0：归档包只增不删

每次压一个 `.gz` 从不删；20 年一条鱼 1.5 MB × 2000 万 = 30 TB。现在每个归档只留最近 8 个包。

### ⑤ P0：30 进程并发丢 0.6%

分片的"读-合并-写"是裸的，锁只保护 `brain.json`。现在整段进 `withLock`，
并把锁改成**可重入**（否则 `saveBrain` 持锁时写分片会自锁 5 秒）。

### ⑥ P2：`feiyu_plan` 缺 `maxSteps` / `steps`

工具层补上，宿主可以直接给步骤。

### ⑦ `force` 的边界定下来

```
force=false + 没念头  → E_THOUGHT_WEAK   「这会儿没有非干不可的念头」
force=true  + 没能力  → E_NO_CAPABILITY  「宿主还没注册能力」
force=true  + 有手    → 开计划，正常拆步
```

**`force` 跳过的是"她不想动"，跳不过"她没手"** —— 没手硬开只会得到执行不了的步骤。

## 2.4.10（2026-12-01）

**一次全身自检：跑完整生命周期，找漏洞。**

新增 `scripts/selfcheck-brain.mjs`（`npm run selfcheck`）：建卡 → 400 条对话 → 情绪 → 意愿 → 念头 → 计划 → 结算 → 落盘，
逐项检查不变量（特质 0~1、风格向量 Σ=1、激素 0~100、PAD -1~1、意愿不恒定、记忆不超限、卡片/纲/伞真的长出来）。

自检抓到两个真问题，已修：

### ① 同一句话连说三遍，记三条

以前每条都吃一份记忆预算，一个月能白攒几千条。现在 5 分钟内同一人同一句 → 合并成一条，`repeat` 计数。

```
3 次 → 条数 1 | repeat 3
```

### ② 「卡片」这一层默认永远是空的

`makeCard` 只在 `ttlPolicy=summarize/archive` 时调用；默认配置下记忆压扁了却没有卡片 ——
文档写的"2 年记忆"等于不存在。现在压扁 ≥8 条就先结一张卡片，与 ttlPolicy 无关。

```
结算：经历 91→32｜卡片 1｜纲 2｜伞 1
```

`npm run verify` 里加了 selfcheck 这一步。

## 2.4.9（2026-12-01）

**小云 2.4.8 报的五条：一条 500、一条假接口、三条数字。**

- **① `/act` 参数源接错**：分发器是 `handler(q, body)`，我写成了 `async (body)` —— 拿到的是 query。
  于是 `id/action/force` 全无效：id 落 default 找不到卡 → 500；`force` 是字符串 `"true"`，`=== true` 永远不成立。
  已改成 `async (_q, body)`，并做 `force === true || force === 'true'`。实测 `do` 能进分支。
- **⑤ `/plan` 不收 maxSteps**：只有 `/act` 传，HTTP 侧永远吃默认 8。已接。
- **② verify 转红**：audit 拿 `{action:"now"}` 当最小样例，空脑子必然 `ok:false` 被判失败。
  新增 `EXPECT_MAYFAIL`（`feiyu_act` 允许老实返回 false，只要不抛错）。
- **③ `approve` 是假接口**：`approvePlanStep` / `/plan action=approve` / `feiyu_plan approve` 都还在，
  但 `stepPlan` 已经不看 `approved` —— 回执是真的，作用是零。已改成明确拒绝（`E_NO_APPROVAL`），并删掉 schema 里的死参数。
- **④ 数字打架**：selftest 实际 135、日志写 134；test-serve 说"19 协议+面板"，实际 20 协议 + 面板。已统一。

## 2.4.8（2026-12-01）

**小云 2.4.7 报的七条：两条"接口没通"，四条"逻辑是假的"，一条文档。**

- **① `actions` 在两层接口里全丢**：`/capability` 没转发、工具 schema 没字段、execute 没传 —— 现在路由、schema、`parseActions` 都补上，实测 `["open","scroll","like"]` 落库
- **② `actOnThought / canActNow` 没有出口**：新增工具 `feiyu_act`（now / do）与路由 `POST /act`
- **③ 阈值形同虚设**：`actOnThought` 现在先问 `canActNow`，不够强就 `E_THOUGHT_WEAK`（要强行开传 `force`）
- **④ `maxSteps` 不生效**：`startPlan` 签名收 `maxSteps`，不再被丢掉
- **⑤ 挑能力永远挑第一个**：平分（尤其 offers 全空）时随机挑
- **⑥ 审批是死代码**：`needsApproval` 永远 false 会被宿主误当护栏 —— 整段删掉，注释写明"要拦请在宿主工具里拦"
- **⑦ 文档**：CHANGELOG 重复的 2.4.6 段删掉；OVERVIEW 更新到 2.4.8 / 16 工具 / 134 项

工具数：kernel 15 / full 16。路由：20 协议 + 面板。

## 2.4.7（2026-12-01）

**A 决定完就干 + B 心情带上原因。**

### A 念头 → 计划

以前心跳冒出的念头只是"说出来"；现在能直接开成计划：

`actOnThought(id, { dim })` 按六轴挑最贴的能力，再用她的挑动作逻辑拆步：

```
{"text":"拆成 3 步（宿主给的）：1. douyin_open 2. douyin_scroll 3. douyin_like",
 "step":{"tool":"douyin_open"}}
```

配套 `canActNow(id)`：念头不够强（<0.55）就老实说"这会儿没有非干不可的念头"。

### B 心情带原因

```
【心情】我不知道这是什么感觉…（刚刚阿肥说「你嘴真硬」）
```

只有真有事的时候才跟这一句，平静时不加。

## 2.4.6（2026-12-01）

**两件积压 + 她开始自己挑动作。**

### ① 模板真的能用了（积压一）

能力仍只注册一条，动作写进 `steps`：

```js
registerCapability({ name: 'douyin', steps: ['open', 'scroll'] })
```

拆步时拼前缀 → `douyin_open` / `douyin_scroll`。写全名也兼容。
**能力表不膨胀**，`capabilityPrompt()` 不会被撑大。

拆不出步 → `E_NO_STEPS`（以前返回 `ok:true` +「拆成 0 步」，宿主会误以为真做完了）。

### ② 暗号只解锁，打开才计次（积压二，选 A）

面板文案改成：`还剩 3 次（对她说「超级大肥鱼星图」解锁；打开星图才计次）`

### ③ 她自己挑动作

```js
registerCapability({ name: 'douyin', actions: ['open','scroll','like','comment','share'] })
```

```
烦    → open scroll search        对外动作自动取消
高兴  → open comment like scroll  想说两句
无聊  → open scroll like search   手停不下来
```

### ④ 审批闸取消

`DANGER_RE` 置空：点赞 / 评论 / 分享 / 关注 / 下单 / 删除都由她自己决定。
要人盯的交给宿主的权限系统，不由脑来判。

## 2.4.5（2026-12-01）

**补丁包那三条 + 补丁说明里的两条建议，一起做进源码。**

### ① `styleVector` 的 Σ 不是 1

开放特质直接挂上去 → `Σ = 1 + custom`，`feiyu_status` 天天报「Σ4 归一」违规。
改成：开放特质最多占 15%，其余四维按比例让出。**实测 Σ=1.000**。

### ② 插件层不转发配置

以前只传 `dataDir / roleDir`，`shadow / ttlPolicy / moodPolicy` 配了等于没配。
现在全部透传（含 compressDays / forgetDays / briefChars / maxEpisodes）。

### ③ 变量名遮蔽（真正的坑）

`configure()` 的形参叫 `ttlPolicy`，和模块级变量同名 —— `ttlPolicy = ttl` 写的是形参，模块变量没变。
**所以"补了签名也白补"。** 改成别名 `ttlPolicyIn / moodPolicyIn`，并让 `ttl / mood` 与 `ttlPolicy / moodPolicy` 两个名字都认。

实测：`shadow: true | ttlPolicy: summarize | moodPolicy: host`

### ④ 开放特质白名单

以前「我有点不好意思」会被抽成 `{ 不好意思: 1 }`，当成她的性格。
黑名单补了 30 个高频误判词（客套话、当下情绪、泛称），碎片改用前缀正则。

```
我有点洁癖       → { 洁癖: 1 }   ✔ 真特质还在
我比较内向       → { 内向: 1 }   ✔
我有点不好意思   → {}           ✔ 不再误判
```

### ⑤ 注释写明两个名字都认

`ttl / mood` 与 `ttlPolicy / moodPolicy` 都收，不再只写一种。

## 2.4.4（2026-11-30）

**小云 2.4.3 报的四条：三条是"修了一半"，一条是假成功。**

- `steps` 里混 `null`：只给 `s.tool` 加了 `?.`，`s.args/s.note/s.expect` 还会崩 → 改成**先 filter 再 map**
- `E_EMPTY_STEPS` 永远走不到（filter 在 map 之后）→ 现在能走到了
- **模板拆不出步时不再"假装成功"**：以前返回 `ok:true / 拆成 0 步 / step:null`，宿主以为这轮做完了；现在是 `E_NO_TEMPLATE`，明确说"请给 steps"
- 契约测试的白名单断言写死 `!== 9`，doctor 实际补 15 个 → 改成 `< 15`

**假成功比报错难查** —— 报错至少会有人看，`ok:true` 会一路顺畅地错下去。

## 2.4.3（2026-11-30）

**2.4.2 引入的一个引用作用域错误，把模板拆步整条打死了。**

- `pickCap` 里引用了 `all`，而 `all` 只存在于下面的 IIFE → `ReferenceError`；只注册名字、不声明步骤的能力一拆步就抛
- `platform` 认不到时不再硬挑第一个（交给模板）
- `steps` 里混进 `null` 会被 filter 掉，不再崩在 `s.tool`
- `offers` 未声明 = `undefined`（旧代码默认写 `{}`，跟"没填"混了，动机算成空 → 【想做】不出来）
- `/capability list` 不带 id 不再 500
- README 工具数 13→14/15；audit 补 `feiyu_emotion` 最小参数；删掉日志里自相矛盾的"还没修"

## 2.4.2（2026-11-30）

**彩蛋和面板，重新接回同一个状态源。**

小云抓到的最狠一条：2.4.0 把星图次数从 `brain.meta.starMap` 挪到脚本私有 json 后，
面板根本读不到"还剩几次"——**"彩蛋"和"脸"之间唯一的共享通道被拆了**，
结果是脚本死了一半、面板永远活着。

### ① 状态收归脑子

`starMapUse(id, { peek })` 把次数记在 `brain.meta.starMap`，脚本和面板读同一个源。
面板新增「星图道具」卡片：`还剩 N 次` / `已销毁`。

实测：`peek {used:0,left:3}` → 三次后 `{used:3,left:0,destroyed:true}`。

### ② 计划不再"拿第一个能力"

指定 platform 只认那一个，认不到就交给模板；目标里点名才用声明步骤。
`steps` 为空时明确报 `E_EMPTY_STEPS`。

实测：`platform=weibo` → 拆成 1 步（weibo）；不提平台 → 走模板。

### ③ 小云 2.4.0 报的四条

- **plans 从工具模块的 Map 挪进脑里**：重建边车也能查到计划
- **能力表按鱼分开**：capabilities-<id>.json，A 注册的工具 B 看不见（实测 A=douyin / B=空 / A 再=douyin）
- **未指定 platform 且只有一家声明步骤时直接用那一家**，不再猜错
- 「注册 14 个工具」旧注释改成 15/14

## 2.4.1（2026-11-28）

**小云抓的三条：一个真 bug，两个"没收干净"。**

### ① TDZ：`cue` 在声明前被用，跨三版

`wakeLine` 里 `scene: cue?.scene || …` 写在 `const cue = …` 之前，
运行时抛 `Cannot access 'cue' before initialization`，**被 try/catch 静默吞掉** ——
所以【想做】这一节从 2.3.5 起就没了，没人发现。

已把整块挪到 `cue` 声明之后，实测 `【想做】在吗: true`。

### ② 面板路由没进测试

`GET /` 恢复后，`test-serve` 还是 19 条。已补断言（必须是 text/html 且含「旁白」）。

### ③ 彩蛋的"死法"不对

- 计数从 `scripts/.starmap-uses.json` 挪到 `~/.feiyu-brain/`（重装包不再复位）
- 第三次不再 `unlinkSync` 自己（之后会报 Cannot find module），改成**立墓碑**：
  把自己覆写成 `（星图道具已销毁，三次用完了）`
- 暗号两条路都认：**她听见**（observe）或命令行带上

实测：`她听见暗号: true`

## 2.4.0（2026-11-28）

**情绪链补齐五层：从"只能算"到"能说清"。**

| 层 | 做什么 | 接口 |
|---|---|---|
| A 前因 | 记下"谁说了什么、她怎么判断、结果如何"，只留最近 5 条 | `whyFeel()` |
| B 对象 | 情绪挂到人身上，不是一团整体心情 | `moodToward(who)` |
| C 重评 | 想起旧事会重新评一次，**只能往下压不能往上加** | `reappraise()` |
| D 哄 | 谁哄得动，按关系远近给系数（主人 2.2 / 生人 0.5） | `comfort()` |
| E 基线 | 从性格算性情底色（敏感→偏阴，活泼→偏亮） | `moodBaseline()` |

实测：

```
why        刚刚，阿肥说「你嘴真硬」；她判断：跟她有关 0.85、有点扎 0.80
toward     对阿肥很烦（你嘴真硬）/ 对妈妈挺喜欢（吃饭了吗）
reappraise 又想起「你嘴真硬」，这次没那么难受了（皮质醇 70.3 → 59.7）
comfort    主人哄 48.7→29.4 / 生人哄 48.7→44.3
baseline   底色偏阴（基线 P -0.10 / A 0.03 / D -0.07）
```

新增工具 `feiyu_emotion`（why / toward / reappraise / comfort / baseline）。
工具数：kernel 14 / full 15。

**五层都是加函数，没动原来的 OCC / 激素 / PAD 公式** —— 所以 120 项回归没红。

## 2.3.5（2026-11-28）

**只修一件事：CHANGELOG 丢了 2.3.x 三节，补回来并排好序。**

`2.3.2`、`2.3.3`、`2.3.4` 三节内容在上一轮合并时被覆盖掉了，
而 2.3.4 又已经发了包——所以补一版，让 README 里的日志对得上实际历史。

---

## 2.3.4（2026-11-28）

**修 2.3.3 自己修出来的 bug，外加砍掉两张"脸"。**

### ① 声明了步骤的计划，一出生就宣告完蛋

`makePlan` 的"宿主声明步骤"分支没带 `status: 'running'`，而 `stepPlan` 第一句就是
`if (plan.status !== 'running') return E_PLAN_DONE`。

**越是认真配了步骤的宿主，拿到的计划越短命。**

已加 `status`；`steps` 为空时明确报 `E_EMPTY_STEPS`，不再假装"这一轮做完了"。

### ② 审批那个分支永远走不进去

```js
function stepPlan(plan, feedback = {}, { requireApproval = false } = {}) {
  const needApproval = requireApproval === true || (requireApproval === undefined && plan?.autonomous !== true);
```

**形参默认 `false` → 永远不可能是 `undefined`** → "默认要批"一次都没生效。已去掉默认值。

### ③ 场合传进去了，没人消费

`/wake` 透传 `scene` 了，但 `wakeLine` 里的动机算的还是 `brain.drive.scene`——
四种场合意愿全是 0.39，只有点名变 0.42。已改成 `cue.scene || drive.scene || 'idle'`。

### ④ 契约测试断点换了一行

上一版崩在 961 行 `level`，这一版崩在 962 行 `fixable`——同一个 `undefined`。
已整段判空，78/78 正常，并挂进 `npm run verify`。

### ⑤ 能力表落盘

能力只活在进程 Map 里 → 边车重启 = 失忆，宿主每次都得重报。
已落 `state/capabilities.json`。

### ⑥ 星图收缩成"暗号彩蛋"

- 对她说「超级大肥鱼星图」→ 解锁
- `npm run map` 打开，**一共只能开三次**
- 第三次用完，五个星图脚本自动删除

### ⑦ 砍掉两张"脸"

```
删掉 GET /      面板
删掉 GET /map   星图页
路由 21 → 19 条，全是协议，没有一处像素
```

**小云那句"脑子长了身体"，从这版起收回来了。**

---

## 2.3.3（2026-11-28）

**把"接线类"问题做成可回归的检查。**

- 新增 `scripts/test-serve.mjs`：边车路由全打一遍，挂进 `npm run verify`
- 启动横幅改成从 `ROUTE_LIST` 自动生成（不再手写 11 条）
- `test-contract.mjs` 挂进 verify（之前崩了没人发现）
- 修 `steps` 断在入口：工具 schema / `/capability` / 注册三处都收
- 修面板 `id` 带空格读不到状态

---

## 2.3.2（2026-11-28）

**星图能看出"她脑子里是什么"了。**

- **人节点按聊过次数变大**（342 次的比 8 次的大一圈）
- **主题星尘**：经历里反复出现的词（猫、上学、加班）挂在最外圈
- **点节点看记忆**：右侧弹出最近 12 条对话
- 面板 `/`：左边状态卡 + 右边星图（2.3.4 已删）

---

## 2.2.0（2026-11-28）

**接第二个宿主。结论：以前接不了，现在能了。**

这不是加功能，是**验证一句承诺**：README 第一句写着"换一个身体，大脑一行不动"。

### 怎么验的

写了一个纯 PowerShell 的宿主（`examples/host-powershell.ps1`）：
不 import 插件、不用 DSH 工具，**只走 HTTP**。

### 验出四个问题（三个已修）

#### ① 边车根本没有"建鱼"的入口 ❌→✅

新宿主拿到的是空目录，每个接口都回 `E_NO_CARD`——
**它没法开始养鱼，只能先去手工摆文件。** 已加 `POST /init`（cardText 由人给）。

#### ② 2.x 的心智，边车一个都没有 ❌→✅

边车只有 12 个路由，全是 2.0 之前的：

```
pulse / mind / capability / trial / intent / plan  ← 全缺
```

**等于"换个宿主，就只剩 2.0 之前的功能"。** 现在补到 21 个路由（连 `GET /` 面板和 `GET /version` 一起）。

#### ③ 计划和意图只在工具模块里 ❌→✅

`plans` 是 `dsh-plugin.mjs` 里的一个 Map: 边车碰不到，**进程一重启还全丢**。

已挪进脑里（`brain.plans`），`startPlan / nextPlan / finishPlanFor / listPlans / intentOf` 都从 `index.js` 出。

#### ④ 能力太"薄"，计划拆不出步 ⚠️ 仍未修

```
POST /plan { goal: '刷会儿抖音' }
→ 拆成 0 步：这一轮做完了。
```

因为计划模板要靠能力带 `steps`，而宿主只报了名字和画像。
**这是真缺口，下一版补（让能力能声明"做这件事分几步"）。**

### 实测（全程不经过 DSH）

```
建鱼        ✔
唤醒        ✔【此刻的她】【我是谁】【意愿】【手上的东西】
注册能力    ✔ douyin / browser
心跳        ✔ pulsed=false（不闲，也没特别想要——合理）
试错        ✔ video:douyin 记了一笔
记经历      ✔ evolved: true
意图        ✔ 有 cue / state / capabilities，intent null（工具对不上，合理）
计划        ⚠️ 0 步
心里事      ✔ 惦记「那只橘猫后来怎么样」0.7
```

### 一句结论

**"可搬运"从文案变成了事实**——但也只有这一次是事实。
第二个宿主真的接上了，第三个才有底气说"任何宿主"。

---

## 2.1.2（2026-11-28）

**收尾版：小云报的接线问题、修复同学验收的遗留问题，一起清掉。**

---

### ① `npm run smoke` 在新装环境里必挂

`files` 里没有 `roles/`，但 smoke 直接调 `wakeLine` 用默认 id——
**新装的人跑，卡在「找不到角色卡」。**

selftest 和 test-adapters 都能过，只有 smoke 挂。跟 1.4.0 那个"自测通过但新用户跑不通"是同一个病。

现在 smoke 自己造一张卡，任何目录下都能跑。

### ② 念头语义不自洽

之前会出「想安静，去听搞笑段子」——加权抽签抽到哪就是哪，读起来像闹鬼。

两条约束：

```
轴和内容不能打架：想安静 → 不给搞笑/鬼畜/摇滚/说唱；想热闹 → 不给纯音乐/散文
候选不能差太多：比最好那档低 25% 以上，不参与抽签
```

### ③ 两处"新酒装旧瓶"

- `feiyu_mind` 里读了 `ok / price / kind / app`，但**这四个字段不在它的参数里**，外面还是 `additionalProperties:false` —— 等于白写。已挪到 `feiyu_observe`。
- `feiyu_capability` 的 list 分支挂了死代码（前面已 return），已删。

### ④ 把接线问题做成可回归的检查

小云报过的那类 bug 有个共同点：**不是功能不对，是线和线没接上。**

`npm run audit` 查六项：

```
① execute 读了 args.X，但参数没声明
② 声明了参数，但 execute 从没读
③ id 用 length/seq 拼，没有随机后缀
④ ALL_TOOLS / doctor / README 名单不一致
⑤ 文档里写死的工具数跟实际对不上
⑥ 每个工具真调一次，看有没有运行时炸的
```

`npm run verify` = selftest → smoke → audit → DSH 形态。

### ⑤ P1：`archive.jsonl` 只增不减

1.6.6 的 changelog 写了"超 5MB 压 gz"，但**只接在 audit 上，archive 从来没接过**。
20 年单条：脑 537 KB + 归档 1.52 MB，50 万条 ≈ 760 GB。

现在：

```js
rotateArchive 导出
appendArchive(id, rows)   // 写 archive 就检查，超 5 MB 压 .gz
```

**实测 6 MB 的 archive 会被压走，原文件清掉。**

### ⑥ P2：20 年特质收敛到极值

```
Y1   嘴硬 0.13 / 活泼 0.86 / 好奇 0.86
Y20  嘴硬 0.00 / 活泼 0.00 / 好奇 1.00   ← 五条鱼长得一模一样
```

**往 0.5 拉是错的（所有人变成同一种人）；往她自己的出厂值拉才对。**

出生时记 `bornTraits`，每日按 240 天时间常数回拉。

**实测：把嘴硬强推到 0，30 天后回到 0.63，出厂值 0.80。**

老档没有 `bornTraits` 的，用当时的已知特质补上。

### ⑦ P3：主人地板死值 0.72

改成 `0.68 ± 0.04`，跟着心情浮动——面板上能看出"心情对主人的影响"了。

### ⑧ 清单里的 P3：五条一起清

| # | 问题 | 修法 |
|---|---|---|
| 4 | **1MB 单行卡被整行丢弃**（命题 0 条） | 先截到 4000 字再抽；身份行超长截到 140 字**保留**，不再整条扔 |
| 5 | **years 分片不带 brainId**（A 的经历串给 B） | 写入每行带 `brainId`，加载时只认自己的 |
| 6 | 双坏后磁盘上仍是坏文件 | 主档坏、备份好 → **自动从 `.bak` 恢复并写回磁盘**（旧的那份留成 `.broken-<时间>`） |
| 7 | 空机器 `snapshot` 直接抛错 | 改成返回引导：先 `npx feiyu init` 或放一张卡 |
| 10 | kernel 模式默认不给手（文档没说清） | README 加「三件要知道的事」：kernel/full、只记 2 年、归档要清 |

### 测试

117 → 120 项（新增：超长身份行保留、分片带 brainId、备份自动恢复）。

### 测试

111 → 120 项（新增：出厂值存在、能往回拉、归档会压包、想法自洽、不抽太差的）。
新装环境也验过：把 tarball 解到空目录，`smoke` 能跑、`doctor` 能跑。

---

## 2.1.1（2026-11-28）

**小云抓的五条，都是"接线没接上"。**

### ① `feiyu_mind` / `feiyu_pulse` 没进 `ALL_TOOLS`

白名单里还是 12 个老名字——**注册了也会被 DSH 挡掉**，跟 1.8.3 修过的那类问题一样又长回来了。

现在 14 个，**而且加了断言**：`ALL_TOOLS` 和 `doctor` 名单对不上就红。

### ② `feiyu_app` 收不到 `approved`

schema 里没有 `x` / `y` / `delta` / `approved`，还写着 `additionalProperties:false`——
**所以 `approved:true` 传不进来，点击/输入/按键/滚动永远只干跑**。1.6.5 那道闸门是死的。

现在四个参数都在。

### ③ 同一毫秒撞 id

```
exp_${at}_${length}      → 同一毫秒、同样条数 → 撞号 → 被当成同一条合并
th_${at}_${length}
t_${now}_${length}
```

**全加了随机后缀**（跟 1.6.4 那次 episode id 一个毛病）。

### ④ `feiyu_capability` 的 `why` 声明了没用

代码取的是 `description`。现在先取 `why`，没有才退回 `description`。

### ⑤ 意愿权重加起来是 1.10

```
0.35 + 0.20 + 0.20 + 0.25 + 0.10 = 1.10
```

**等于悄悄放大了一成。** 现在是 1.00：

```
0.32 / 0.18 / 0.18 / 0.23 / 0.09
```

### ⑥ 文档里的旧数字

`dsh-plugin.mjs` 头注释写"注册 6 个工具"，测试文件写"注册 4 个工具"——都改成 14。

### 测试

111 项；DSH 形态 19 项（新增 2 条不变量）。

---

## 2.1.0（2026-11-28）

**她开始有自己的想法、自己的判断、自己的经验。**

---

### ① 会自己冒出念头（心跳）

```
💭 想热闹，去看搞笑段子（74%）（冒出一个念头（闲得慌、这会儿特别想））
```

四条规矩，不然念头会变噪音：

| | |
|---|---|
| 门槛 | 四路任一够强就冒：闲得慌 / 这会儿特别想 / 某根想法很强 / **手里正缺东西** |
| 冷却 | 刚做过的 40 分钟内不会又想起 |
| 会散 | 冒出念头没做，每次心跳淡 0.1 |
| 会攒 | 一直想没做，每次又想到 +0.08 |

```js
feiyu_pulse({ scene: 'idle' })     // 宿主每 10 分钟调一次
```

### ② 认"类"，不认名字

```
高德地图 / 百度地图 / 腾讯地图  →  都是 map（查路线）
```

**十五个类**：刷短视频 / 看视频 / 逛购物 / 看直播 / 逛小红书 / 听歌 / 看书 / 玩游戏 / 查东西 / 聊天 / 查路线 / 写东西 / 开浏览器 / 翻相册 / 整理文件。

**同类只算一个位置**，再按"她更习惯哪个"挑：

```js
want.tool = 'baidu_map'                      // 平时用百度多
want.sameKind = ['gaode_map', 'baidu_map']   // 同类候选都在
```

### ③ 会试错、会比价、会换

闪购 13 块、京东 15 块、美团 10 块：

| 软件 | 均价 | 期望值 |
|---|---|---|
| **美团** | 10 | **0.90** ← 挑它 |
| 闪购 | 13 | 0.69 |
| 京东 | 15 | 0.55 |

**京东缺货两次后：**

```
美团 0.90 ＞ 闪购 0.69 ＞ 京东 0.00
```

```js
trialResult(id, { kind: 'shop', app: 'meituan', ok: true, price: 10 })
```

**只在同类里比价；没试过的有探索加成，老店不会被永远压死。**

### ④ 娱乐是"去"，工具是"选"

```
娱乐（抖音/B站/音乐/游戏/小说/直播）  →  想去就去，不列方案
工具（地图/购物/文档/文件/浏览器）    →  有目标，出几条解法
```

地图给路线：

```
💭 想新鲜事，去查附近
可选：1. 走最快的那条  2. 走少收费的  3. 避开堵的那段
```

**路线本来就没有唯一答案。抖音也没有"方案"——她就是想去刷一会儿。**

### ⑤ 口味归一到一处

2.1.2 里我一度另写了一个 `core/taste.js`，**但它跟 `core/apps.js` 重复且更弱**——已删除。

现在口味只有一套：

```
AFFINITY       谁爱看什么（人设 → 先验）
NUDGE          看多了会变成什么样
APP_AFFINITY   先爱摸哪个 App
effectiveTaste 先验 0.7 + 经历 0.3
```

### ⑥ 工具层

```js
feiyu_capability({ action:'add', name:'douyin', label:'刷短视频',
                   offers:'stimulation:0.9,consume:0.5', tags:'猫,搞笑' })

feiyu_wake({ scene: 'working' })        // 上班摸鱼
feiyu_observe({ app:'jd', kind:'shop', ok:true, price:15 })   // 顺带记试错
```

工具数：kernel 13 / full 14。

### 测试

88 → 111 项。

---

## 2.0.0（2026-11-28）

**这一版是"她自己的判断"：理不理、说多少，都由她当下的状态决定。**

---

### ① 第一层：这条消息她想不想回

之前只做"说什么"，没做"理不理"。**人可以看见消息但不想回——这不是 bug，是选择。**

```
意愿 = 0.35×人设底子 + 0.20×当前心情 + 0.20×话题契合
     + 0.25×这个人是谁 + 0.10×场合
     ≥0.55 回 ｜ 0.36~0.55 可能回 ｜ <0.36 不理
```

```js
willSheReply(id, { who: '路人', text: '在吗', audience: 'group' })
→ { score: 0.34, reply: 'no', reason: '她本来就懒' }
```

**实测（一条懒、嘴硬的鱼）**

| 情况 | 结果 |
|---|---|
| 陌生人在群里 | **no 0.34**（她本来就懒） |
| 陌生人点了她的名 | maybe 0.38 |
| 熟人聊她惦记的事 | maybe 0.44 |
| 主人说话 | **yes 0.72**（地板） |
| 心情差 + 陌生人 | no 0.33 |
| 心情差 + 主人 | **yes 0.72**（地板仍然成立） |

**主人不因为心情差就不理。**

---

### ② 第二层：这会儿愿意说多少

**场合只是输入之一，不是结论。**

```
她的底子（人格）× 这会儿的情绪 × 场合 × 这事跟她有没有关系
```

| 场合 | 情绪 | 话题 | verbosity |
|---|---|---|---|
| 私聊 | 还行 | 聊别的 | 0.74 |
| 私聊 | 还行 | **她惦记的猫** | **0.86**（愿意说） |
| 群聊 | 还行 | 她惦记的猫 | 0.66（人多了会收） |
| 私聊 | **很差** | 她惦记的猫 | **0.53**（心情差，再对也收着） |

> 之前写成"群里克制、私聊放开"——那是规则，不是她。已改。

**scope 只管事实性差异（我在群里不说家里的事），不管说话风格。**

---

### ③ 会等、会凉：期待与落空

以前只处理「发生了什么」。最难受的那类情绪，是**什么都没发生**：

```
「他说周三陪我去看海。」（周三过去了）
「他说一会儿回我。」（三天了）
```

```js
expectFrom(id, { who: '主人', what: '陪我看海', dueAt })
→ 到期没兑现 → settle 时算「落空」
```

**落空是慢烧，不是剧痛**：强度 `0.15 + 0.1×等了几天`，封顶。

```
【等着】主人说过「周三陪我看海」，后来没下文（等了 3 天）
```

---

### ④ 惦记：主动开口的理由

主动开口最容易穿帮的地方是「没来由」。

```js
thinkAbout(id, { topic: '那只猫后来怎么样了', weight: 0.7 })
```

```
【惦记】还惦记着「那只猫后来怎么样了」（主人）
```

**越想越重，想了会淡，了结就放下。**
她开口时能从惦记里挑一条——**"她突然找你"就有来由了。**

---

### ⑤ 人格分层

```js
{ text: '我在群里不说家里的事', scope: 'project:qq' }
brief(units, { scope: 'project:qq' })
```

同一个脑，不同场景知道哪些事该提、哪些不该提。

---

### ⑥ 新增工具 feiyu_mind

```
expect 记期待 / fulfill 兑现 / open 挂一件事 / close 了结 / list 看心里有什么
```

工具数：kernel 12 / full 13。

### 三层决策链

```
① 想不想回    willSheReply
② 说多少      howWouldSheSpeak
③ 说什么      交给模型
```

### 测试

自测 58 → 72 项。

---

## 1.9.1（2026-11-23）

**1.9.0 的两个问题，都是"加了功能但没接上"。**

### ① 工具描述没跟着改 → 模型根本不知道能要

`feiyu_capability` 的 `action` 描述还写着 `list / add / remove`，
实际已经支持 `detect / want / approve`。

**模型看的是描述**——所以新增的三个动作大概率永远不会被调用。

现在：

```
action: add 注册 / remove 注销 / list 看清单 /
        detect 看机器上有什么 / want 她开口要 / approve 宿主批准
```

### ② 新功能零断言 → 现在 58 项

补了 11 条测试：

```
want 记次数 / wake 带【想要的】 / 批准后不催 /
没要过的批不了 / listWants 排序 / discover 返回数组
四种卡写法 / 高不再是 1 / 认不出的值会报出来
```

### ③ 顺便补全：卡里四种写法都认

| 写法 | 之前 | 现在 |
|---|---|---|
| `## 性格：嘴硬=0.9` | 0.9 ✅ | 0.9 |
| `## 性格：\n 嘴硬 = 0.85` | 1.0 ❌ | 0.85 |
| `- 嘴硬 0.85`（列表） | 静默 1.0 ❌ | 0.85 |
| `## 性格：换行 嘴硬=0.85` | 警告但忽略 | 0.85 |

---

## 1.9.0（2026-11-23）

**她可以看、可以要，但不会自己装。**

### 三种情况

| 情况 | 她怎么做 |
|---|---|
| 机器上有，但没接上 | **主动说"我看到你有这个"** |
| 机器上没有，但能装 | **开口要，不自己装** |
| 要了没给 | **记着，下次再要** |

### ① 看：`action: 'detect'`

```
feiyu_capability({ action: 'detect' })
→ - ffmpeg：处理音视频
  - python：跑脚本
  - SnowLuma：本机装了 SnowLuma（端口 3000），接上就能发消息
```

**看 ≠ 动。** 她只是知道家里有什么。

### ② 要：`action: 'want'`

```
feiyu_capability({ action: 'want', name: 'send_message', why: '想回群里那句' })
→ 她记下了：想要「send_message」（第 1 次）
```

**要过的会出现在唤醒段里：**

```
【想要的】send_message（要了 2 次：想回群里那句）
```

**要不到，她会一直挂着。** 不是提醒你，是她真的还想要。

### ③ 批：`action: 'approve'`

```
feiyu_capability({ action: 'approve', name: 'send_message' })
→ ✔ 批准了「send_message」——接下来怎么接上，是你代码的事
```

批准 = 你同意了。**真正接上仍然是你代码的事。**

### 为什么她不自己装

```
npm i <包>  =  执行陌生人的 postinstall 脚本
               ↓
          以她的名义，在你的系统上跑代码
```

**她的自由不该以"在你机器上执行未知代码"为代价。**

> **自由在于"想要"，不在于"拿到"。**

---

## 1.8.5（2026-11-23）

**两条：一条措辞，一条真 bug。**

### ① 手写特质：写「低」不再变成「很高」

之前 `性格：嘴硬=低` 里的 `低` 被 `continue` 静默丢掉，
然后自动抽取把嘴硬填成 1 —— **用户以为写了"低"，实际得到"很高"，而且没有任何提示。**

现在：

```
嘴硬=0.2      → 0.2
嘴硬=高        → 0.8
嘴硬=低        → 0.25
嘴硬=很高      → 0.75
嘴硬=中等      → 0.5
嘴硬=80%      → 0.8
嘴硬=莫名其妙   → 认不出 → 写进 audit + 控制台提示
```

**认不出的值不再默默吞掉。**

### ② 措辞：不是"调动工具"，是"开条件清单"

能力表默认是空的，这时候她什么都做不了。给她接上什么，她就能做什么。

准确说法：**她决定想做什么；能不能做，取决于你给了她什么。**

README 补了「她有多少自主权」一节。

---

## 1.8.3（2026-11-23）

**文档收回承诺。**

- `docs/DESIGN-FREEDOM.md`（1.9 的设计稿，代码没跟上）**移出发布包**，改成作废声明放 `notes/`
- `FEATURES.md` 还写着「对外叫 1.4」→ 改成 1.8.x
- README 写「注册 8 个工具」→ 改成 11（kernel）/ 12（full），并补上 `capability` / `intent` / `plan`
- README 补「两种模式」一节（kernel / full）
- README 开头「只做两件事」→ 三件事（加了"决定"）
- `doctor` 的工具白名单从 9 个补到 12 个

---

## 1.8.2（2026-11-23）

**把「可调」变成「可调、可查、记得住」。**

小云指出一个真问题：

> 哄不动是正常，我担心的不是有人难哄，是难哄的时候分不清是「她本来就这脾气」还是「谁把系数拧了」。

### 三处修

**① 默认映射只读**
`DEFAULT_PAD_MAP` 连同每个轴都 `Object.freeze`。
默认值就是默认值，想改必须走 `configure`，留下记录。

**② 改动落盘到每条鱼身上**

之前 `configure({ hormoneMap })` 只改内存，进程一重启就没了：

```
用户改了 → 觉得"这鱼好哄了" → 重启 → 又变回默认
```

现在写到 `brain.persona.hormoneMap`，跟着她一起存。

```js
configure({ id: 'default', hormoneMap: { p: { CORT: -0.9 } } })
```

**③ audit 里记一笔**

```json
{ "kind": "tune", "hormoneMap": {"p":{"CORT":-0.9}}, "hormoneHalfLife": null }
```

谁在什么时候拧了哪一项，翻 audit 就能看到。

### 能看到"她用哪套"

```js
snapshot().hormoneTuning
→ { mapSource: 'user', map: {...}, halfLife: null }
```

### 实测

```
默认          p = -0.43   source: default
改成更记仇    重启后仍在   source: user
改回不敏感    同一句话 p -0.50 → -0.37
```

---

## 1.8.1（2026-11-23）

**三条来自评审的修正，第一条是真缺陷。**

### ① 激素 → PAD 的映射，从公式里搬出来变成配置

之前系数是写死在 `hormonesToPad` 里的：

```js
p = 0.5*SER + 0.35*DA + 0.35*OXY - 0.4*CORT
```

想让她"更容易烦"或者"更好哄"，只能改代码。

现在是 `DEFAULT_PAD_MAP`，可以覆盖：

```js
configure({
  hormoneMap: { p: { CORT: -0.8 } },   // 皮质醇对她的心情影响加倍
  hormoneHalfLife: { CORT: 1 },        // 一小时就退，变好哄
})
```

实测：同一组激素，默认 p = -0.47，改过映射后 p = -0.79。

### ② 半衰期也能配

```js
hormoneHalfLife: { CORT: 1, OXY: 24 }
```

### ③ 解释分三层

**「能解释自己的东西也更难糊弄」——评审这句说对了。**

所以默认只说人话，要细节再往下挖：

```
depth 0   说不上来（还有点烦）
depth 1   说不上来（还有点烦），主要是皮质醇偏高（大概 4 小时才退）
depth 2   {"mood":..., "hormones":{...}, "occ":{...}}
```

---

## 1.8.0（2026-11-23）

**情绪换了个底：五条激素在下面，PAD 在上面，OCC 在前面把闸。**

```
事件
 ↓ OCC 四维评价（相关 / 利害 / 应对 / 归因）
 ↓ 推五条激素（多巴胺 / 血清素 / 催产素 / 皮质醇 / 褪黑素）
 ↓ 激素派生 PAD（愉悦 / 唤醒 / 掌控）
 ↓ PAD 命名（说不清 / 能命名 / 自己归纳）
```

```
DA   多巴胺  0.5 小时   来得快去得快
SER  血清素  36 小时    稳
OXY  催产素  8 小时     亲密
CORT 皮质醇  4 小时     压力，几小时才退
MEL  褪黑素  10 小时    困
```

**全部解析式回落，没有定时器。**

实测：

```
被骂  → p -0.39  CORT 67  标签：烦
被夸  → p -0.16  CORT 60  OXY 57  标签：暖/烦
```

**夸了一句还是有点烦——皮质醇 4 小时才退。这就是"回不去那么快"。**

> ⚠️ **用的人要知道**：因为她要"哄"得比较久，别以为没反应。
> 嫌慢就调 `hormoneHalfLife: { CORT: 1 }`。

---

## 1.7.1（2026-11-23）

**两个机制，来自"群友 Bot"那条路线——但没抄它的平台。**

### ① 情绪余温按真实时间算，不再是固定 35%

之前：每次 `feel` 都固定"新 65% + 旧 35%"，不管隔了 1 秒还是 3 天。

现在：`residue = e^(-Δt/τ)`，半衰期 3 小时。

```
刚被骂完，马上有人夸   → p 只从 -0.46 拉到 -0.26（还在气头上）
隔 4 小时再夸         → p 到 -0.08（已经缓过来了）
```

**不再需要定时任务去"清情绪"——浓度自己会降。**

### ② 复习增益自适应：用得越多，记得越久

之前：卡片被提一次，固定 +30 天。

现在：每次 ×1.55，单次封顶 365 天。

```
第 1 次被提  +30 天
第 2 次      +47 天
第 3 次      +72 天
第 4 次      +112 天
第 5 次      +173 天
```

**反复被提起的事，本来就该越记越牢。**

### 新增 `core/clock.js`

`decayFactor(Δt, 半衰期)` / `timeToFloor` / `moodResidue`——
以后所有"随时间衰减"都走这一处，不再各写各的常数。

---

## 1.7.0（2026-11-23）

**方向纠偏：只做脑子，不做鱼的机器人。**

### 默认改成 kernel

```
kernel（默认）  status wake observe tick feel capability intent plan lint snapshot diary
full           + app（开程序、截屏那只手）
```

**装上不会碰你的 QQ、不会点你的屏幕。**

### 两个新工具

```js
feiyu_capability({ action:'add', name:'send_message', description:'往会话发一条消息' })
→ 宿主有什么工具，她就知道自己能干什么

feiyu_intent({ who:'张三', text:'在吗' })
→ { action:'send_message', why:'她在意张三说了什么；此刻情绪是「烦」' }
```

### 多步计划

```js
feiyu_plan({ action:'start', goal:'刷一会儿抖音' })
→ 拆成 7 步：douyin_open → scroll×5 → douyin_comment

feiyu_plan({ action:'next', id, result:'一只橘猫在打哈欠' })
→ 下一步：douyin_scroll（划第 1 条）

→ 到评论那步：needsApproval: true（对外说话要宿主同意）
```

**这是"具象化"：她不再只说"想刷抖音"，而是能一路刷下去，只在动手那步停下来等人点头。**

---

## 1.6.0 到 1.6.6

一共六版。**没有新增大功能，主要是给"嘴"和"手"装闸、给数据装保险。**

---

## 1.6.6（2026-11-21）

**修的是"活 20 年"才会暴露的问题。**

| 修了什么 | 之前 | 现在 |
|---|---|---|
| **身份识别** | 只认「我叫X」，「我是阿鱼」被判成普通特质 → 20 年褪光 | 「我是/我叫/你是/我是一名」都算身份，**不褪色** |
| 存储膨胀 | 归档只增不减，50 万条约 975 GB | 超 5 MB 自动压 `.gz` 轮转 |
| app 记忆 | 无限堆（20 年 85 KB） | 每平台上限 120 条 |
| 特质收敛 | 5 条鱼 20 年后全变成「好奇 1.00」 | **软边界**：>0.85 / <0.15 时增益只剩 35% |
| 自述标点 | 「我变过。2。次」 | 「我变过 2 次」 |
| 空命题 | 输出空段落标题 | 给兜底文案 |
| 「只记 2 年」 | 藏在默认值里 | **doctor 里明说**，并给出改法 |

**关于记忆长度**：默认仍是 730 天（2 年），没改。原因——
机制是对的，"记多久"是产品承诺，该由用的人定：

```js
configure({ forgetDays: 3650 })   // 要陪一辈子就写这个
```

---

## 1.6.5（2026-11-21）

**给"手"装闸，给平台映射装刹车。**

### 🔒 危险动作默认干跑

```js
feiyu_app({ action: 'click', x: 10, y: 10 })
→ ⚠️ 这是干跑：click {"type":"click","x":10,"y":10,"capability":2}
   它会真的作用到你现在的焦点窗口。确认要做，就再调一次并传 approved: true。
```

`click / type / key / scroll` 从 `capability: 1`（看）升到 **2（操作）**。
不打 `approved: true` 就永远只是预览。

### 🔒 借来的设备只读

```
borrowed  → [OBSERVE]        只能看
owned     → 全权限（自己的设备）
emulator  → 全权限
```

借别人的手机打字，会打到别人的窗口里。**这件事不该默认允许。**

### 🎯 开 App 不再瞎猜路径

```
PATH 找 → 注册表 App Paths 找 → 都没有就明说
```

```
open notepad → ✔ C:\Windows\System32\notepad.exe
open douyin  → ❌ 这台电脑上没找到「抖音」。
                现在能直接开的：notepad / calc / mspaint / explorer / cmd / msedge。
```

**不编路径。没装就是没装。**

### 🌐 跨平台记忆可以分区

```js
wakeLine(id, cue, { scope: 'platform' })   // 只想起当前平台的事
```

---

## 1.6.4（2026-11-21）

**修两个"静默失效"的 P0。**

### P0-1：「会变的鱼」在接口层不会变

```
工具层只传 app / kind，代码查的是 category
→ NUDGE 表永远查不到 → 特质一动不动
```

改成 `category → kind → app` 三级回退。

**实测：嘴硬 0.50→0.66，活泼 0.50→0.90。**

### P0-2：并发写丢 2/3 记忆

```
3 进程 × 200 次 → 落盘 246 条（丢 59%）
```

修了三处：写前合并磁盘内容、每脑一把文件锁、rename 重试。
**后来发现真正的根因是 episode id 会撞**（见 1.6.6 附注）。

---

## 1.6.3（2026-11-21）

**修八条，其中最重要的一条是"我拍脑袋定的数"。**

| 修了什么 | 之前 | 现在 |
|---|---|---|
| **蜕皮** | 0.999/天 → 3.8 年才触发（等于没有） | 0.9975/天 → **1.5 年** |
| 特质漂移 | 字段被吞 | 通了三层 |
| `## 性格：` | 手写覆盖失效 | 生效 |
| 噪音 `是鱼` | 每条鱼都白得一个维度 | 过滤掉 |
| 开放维度 | 存了但不参与行为 | 影响风格和说话量 |
| `defineTrait` | 没有入口 | `npx feiyu trait 洁癖 0.8` |
| PC 上手废 | body=phone 就全拒 | 用手的那一刻自动纠正 |
| lint 读不到卡 | 只认 current-role.json | 只有一张卡也认它 |

**关于 3.8 年**：`0.999` 是我凭感觉写的，没算过 `0.999^n = 0.25` 要几天。
**一个"温和"的数配一个"看不见"的阈值 = 一个永远不会发生的功能。**

---

## 1.6.1（2026-11-21）

**四件事，都是"铺开到几十万条鱼会不会出事"。**

### 🔐 人设指纹

```js
fingerprint(units, traits) → "78a119796706b0ed"   // sha256 前 16 位
```

出生和蜕壳时写进 audit。**升级、回滚、恢复之后一比，就知道卡有没有被动过。**

### 🩺 数据体检

```bash
npx feiyu doctor
```

```
✔ current-role.json 存在
✔ channels.json 没有明文口令
✔ audit.jsonl 0.0 MB
✔ 没有隔离档
⚠️ 现在只记得 2 年
```

### 🗺️ 平台映射

`core/platforms.js` + `core/findapp.js`：

```
抖音 → com.ss.android.ugc.aweme
微信 → com.tencent.mm
QQ   → com.tencent.mobileqq
```

### 📦 市场 yml

`market/` 目录，上沙发市场用。

---

## 附注：1.6.4 并发残留 0.17% 的真根因

1.6.4 加锁后是 599/600，1.6.6 才到 600/600。

**不是竞态，是 ID 会撞：**

```js
id: `ep_${now}_${memory.episodes.length}`
//  两个进程同一毫秒、内存里条数又相同 → 同一个 id → 合并时被当成同一条
```

改成 `ep_<时间>_<进程号>_<随机>` 后一条不丢。

**教训：加锁只能解决"同时写"，解决不了"两条记录长得一样"。**

---

## 一句话总结这六版

```
1.6.0  长了嘴和手
1.6.1  给数据装保险（指纹 / 体检 / 坏档隔离）
1.6.3  让她真的会变（特质 / 蜕皮）
1.6.4  让接口也能让她变（工具层 / 并发）
1.6.5  给手装闸（批准 / 只读 / 不猜路径）
1.6.6  让"活 20 年"也成立（身份 / 存储 / 收敛）
```

**能力没加多少，可靠性翻了几倍。**

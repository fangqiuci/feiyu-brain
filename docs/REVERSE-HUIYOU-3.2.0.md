# 洄游 3.2.0 · 逆向拆解报告

> 对象：`C:\Users\Admin\Downloads\洄游-3.2.0.exe`（128,472,659 字节，SHA256 `CA67C392…A045B`，未签名）
> 方法：NSIS 解包 → Electron payload → 读明文 JS（无混淆、无 asar 加密）→ 静态分析
> 结论先说：**它不是"AI 记忆黑科技"，是一套把记忆算在本地、每轮只发一次小请求的桌面壳。**
> 版权提醒：包内**没有 LICENSE 文件**，代码没混淆 ≠ 开源；可以读、可以学，不能直接当开源项目再分发。

---

## 一、它到底是什么

```
NSIS 安装包（LZMA，128 MB）
└── Electron 应用（Huiyou.exe，189 MB）
    └── resources/app/  ← 508 MB 解包后，20,049 行明文 JS/HTML/CSS
        ├── electron/    主进程 + 业务核心（10,001 行）
        ├── engines/     记忆核 / 检索 / 向量 / 语言（5,584 行）
        ├── console/     11 张卡的控制台 + 星图（4,464 行）
        ├── vendor/       ffmpeg.exe（64 MB）+ QQ silk 语音编解码
        └── node_modules/ 116 MB（sharp / docx / exceljs / pptxgenjs / transformers / ws）
```

身份线索：

```
package.json   name: dafeiyu   productName: 洄游   version: 3.2.0
描述           洄游 1.4.0 —— 独立桌面版：人格 / 记忆 / 检索 / 语言 / 外接
数据目录        <安装目录>\data（可用 DAFEIYU_HOME / data-dir.json 改）
引擎数据        $DSH_HOME/fish-freestyle/  ← 就是 DSH 的目录结构
旧名            大肥鱼（userData 从 %APPDATA%\大肥鱼 迁到 \洄游）
```

**这是"大肥鱼"改名"洄游"后的桌面版**，数据层沿用 `fish-freestyle`，和我们鱼脑里的 `integrations/dafeiyu` 是同一套宿主。

---

## 二、进程与目录结构

```
main.cjs（526 行，CommonJS）
 ├─ 单实例锁 / 启动日志 %TEMP%\dafeiyu-launch.log
 ├─ 数据目录解析：DAFEIYU_HOME > data-dir.json > <exe>\..\data
 ├─ 旧数据迁移：大肥鱼 → 洄游（rename 优先，失败再 copy）
 ├─ 启动画面（splash，纯 data URL）
 ├─ 主窗口：loadFile(console/index.html)  ← 界面就是 console，不是 dist/renderer
 ├─ 托盘 / 快捷键 / 开机自启
 └─ IPC 注册：services = { settings, memory, llm, chat, media, docs, affinity, pressure, rhythm, qq, feishu, openaiApi, journal }

preload.cjs（7 KB）  contextBridge 暴露 window.dfy
```

线上层（services）：

| 服务 | 文件 | 干什么 |
|---|---|---|
| settings | `electron/core/settings.js` | app-settings.json；API Key 用 Electron safeStorage 加密 |
| memory | `electron/core/memory.js` + `engines/memory-store.js` | 事件库读写（memory.json / .jsonl） |
| memcore | `electron/core/memcore.js` + `engines/memcore-store.js` | 记忆率状态机（memcore.json + 墓地 jsonl） |
| llm | `electron/core/llm.js` | OpenAI 兼容流式调用 + 缓存命中统计 |
| chat | `electron/core/chat.js`（1,700+ 行） | 提示词组装、检索、重排、桥、外部通道 |
| qq / feishu | `electron/core/qq.js` / `feishu.js` | QQ 官方机器人 WS / 飞书长连接 |
| openai-api | `electron/core/openai-api.js` | 本机 127.0.0.1:9413 的 OpenAI 兼容接口 |
| media | `electron/core/media.js` | MiniMax 生图 / TTS / ASR；ffmpeg 转码；silk 语音 |
| docs | `electron/core/docs.js` | docx/xlsx/pptx 读取与生成 |
| bridge | `electron/core/bridge.js` | 执行模型写的 `#sh / #read / #write / #docx` 命令（限定工作区） |
| affinity | `electron/core/affinity.js` | 好感度/称呼/自称 |
| pressure | `electron/core/pressure.js` + `engines/self-pressure.js` | 存续压力（久不互动会"想你"） |
| rhythm | `electron/core/rhythm.js` | 主动说话的节奏/概率 |
| journal | `electron/core/journal.js` | 日记/周记 |

---

## 三、核心：记忆核 2.0（engines/）

这是全套东西里唯一"有数学"的部分。

### 3.1 遗忘曲线（`engines/memcore.js`）

```
R(t) = 1 − 0.4016·arctan(t/11.6928) − 0.10195·arctan(t/2951.27)
t = 分钟；R(0)=1；t→∞ 趋近 0.209（低于 0.22，所以最终必然掉进墓地）
反解：minutesForRetention(target) 二分
起点：startAnchor(targetR) 把 anchor 往前推，而不是硬压 R
```

### 3.2 四档降级

```
R ≥ 0.5   本体（原文，最多 160 字）
R ≥ 0.3   概要（summarizeText 60 字）
R ≥ 0.22  关键词（展示时也改给 60 字摘要，碎词只用于检索）
R < 0.22  墓地（graveyard，不参与召回）
```

### 3.3 强化（被想起就记牢）

```
R' = clamp01(R + 0.8 · Q(b) · (1−R) · a · exp(−K(b,c,d)·dt))
Q(b) = b/5.7 + 1                情绪系数
K(b,c,d) = 0.0005 + 0.0003b² + 0.03(1−d)(c−0.01)²   精力系数
a = 事件向量夹角余弦（这次和这条像不像）
b = 情绪向量夹角余弦
c = 情绪向量模长（情绪强度）
d = 精力：Y(x)=1.3013[e^(−(x−230)²/39200)+e^(−(x−610)²/39200)]−0.3377
    x = 距开机分钟数；开机 0 点、14 小时归零，峰在 3.8h / 10.2h
```

多事件命中时 **Σ 叠加**：第一条按旧值，之后每条以上一次结果为基底。

### 3.4 六类事件 × 六种情绪（三维）

```
事件轴：x 身份事实 / 身心状态； y 事务工作 / 兴趣审美； z 意向计划 / 社交关系
情绪：  开心(+) 难过(−) · 踏实(+) 担心(−) · 心疼(+) 吃醋(−)（各带倍率）
每轴按「正−负」做差，三轴全平手才退回"取高分一头"
```

### 3.5 本地分类（不花 API）

`engines/memcore-classify.js`：

```
scoreText(text)
  ├─ 关键词词典计数（六类，命中上限 6 次）
  ├─ 本地向量：bge-small-zh-v1.5 编码 → 与六个"类别原型向量"算余弦
  │   余弦挤在 0.4~0.8 → 用 min-max 拉开，0.8×向量 + 0.2×关键词
  └─ 失败 → 纯关键词兜底
```

### 3.6 向量检索（本地 ONNX，零 API）

`engines/embedding.js`：

```
模型：Xenova/bge-small-zh-v1.5（quantized onnx，随安装包附带，禁联网）
缓存：$DSH_HOME/fish-freestyle/vectors.json（text sha1 → 512 维，round 到 0.001）
```

### 3.7 两段式召回（`electron/core/memcore-rank.js`）

```
① 全库未遗忘事件（level<3，过滤 noise）→ 用 512 维语义相似度取前 20
② 这 20 条里，用三维事件向量夹角排最终 top-k（闲聊 6 / 深交 20）
③ 命中即强化（reinforcePicked），并把 level 升回来
④ 向量不可用 → 纯关键词兜底（重合数 → R → 时间），不回退老链路
```

### 3.8 进提示词的记忆块（`engines/memcore-prompt.js`）

```
最多 14 条（核心记忆另算，永不遗忘）
每条：按层级给原文(≤160字)/摘要(≤60字)
排序：0.45×语义相似度排名百分位 + 0.55×记忆率排名百分位
去重：本轮检索块已给的事件不再抄一遍
情绪块：最近 20 条未遗忘事件 → 六情绪打分 → 三维情绪向量 → "踏实 +0.16 · 心疼 +0.15"
来源标注：主人说 / 你自己猜的 / 你自己开口 / 别人的消息
噪声过滤：在吗、晚安、抱抱 不进 14 条名额
```

### 3.9 存储文件

```
<data>\fish-freestyle\
  memory.json        事件数组（正文、peer、channel、at、reply…）
  memory.jsonl       追加日志（崩溃恢复/审计）
  memcore.json       每条事件的 R / anchor / level / 三维向量 / boosts
  memcore-grave.jsonl 墓地（遗忘事件）
  vectors.json       本地向量缓存
  settings.json      记忆/检索/人格/语言参数
  persona\           人格状态与快照
```

事件数**无上限**（`MAX_EVENTS = Infinity`），遗忘只发生在"记忆率"层，原文仍在 memory.json。

---

## 四、行为层（不是记忆，但影响"像不像人"）

| 模块 | 机制 | 花不花 API |
|---|---|---|
| 人格 persona-model | positivity/obedience 两条曲线，六档人格（灵珠/理智/抑郁/魔丸/傲娇/忧郁） | 不花 |
| 好感度 affinity | 互动频率+深度累积，长期不互动缓慢回落，不算进记忆客观性 | 不花 |
| 存续压力 self-pressure | 久不互动压力上升，>0.6 注入一句"想你"（24h 冷却） | 不花，只在提示词多一行 |
| 幻想推演 fantasy | 用便宜模型写"这一轮可能发生什么"，只进提示词、不写记忆 | 花一次（≤400 tokens） |
| 节奏 rhythm | 主动说话的概率/间隔/切换 | 不花 |
| 语言 language | 口吻/梗库/同音词归一/追问概率 | 小模型仲裁（≤300 tokens，按需） |

---

## 五、Token 为什么少（这是重点）

### 5.1 每次回复只有一条主请求

```
外部通道（QQ/飞书/本地 API）：
  主请求  max_tokens 2048（QQ）/4096（飞书）
  可选：LLM 重排（deepseek-flash，输出 ≤24 tokens，3 秒超时）
  可选：幻想推演（≤400 tokens）
  可选：语言仲裁（≤300 tokens）
  主模型：deepseek-flash，reasoningEffort low

面板对话：固定 office 档
  WORK_SYSTEM + 纯对话历史，max_tokens 4096，reasoningEffort high
  **不接人格 / 记忆 / 语言 / 好感度**（2026-12-07 的产品决定）
```

### 5.2 上下文目标写在代码里

```
contextMode: 'retrieval'   // 注释：检索摘要（默认，稳定 4~5k token）| full 完整历史
外部历史：8–16 轮（默认 8）× 每条 ≤600 字
窗口滞回：攒到 16 轮才裁到 8 轮（stableTail，代码在 chat.js:379），让前缀缓存吃满
办公上下文超过 14000 token → 压到约 4000（保留最近 + 较早摘要）
```

### 5.3 固定前缀 / 动态尾部分离（缓存优化）

```
stableSystem  = 最高优先级固定设定 + IDENTITY + SYSTEM + 语言稳定段
dynamic       = 时间 / 间隔 / 人格 / 记忆块(14) / 主人 / 检索块(6) / 情绪坐标
                → 作为一条 system 消息插在历史尾部

注释原文："时间块以前排在系统提示第 3 段，它一变整个前缀全废，缓存命中只有 12~16%"
```

### 5.4 记忆本身不花 API

```
分类：本地词典 + 本地向量
遗忘/强化：纯数学
检索：本地 512 维向量 + 三维夹角
重排：只有开了才花（≤24 tokens）
```

### 5.5 结论

```
它便宜 = 单次调用 + 4~5k 上下文 + 无工具表 + 本地记忆 + 低推理档 + 可选本地模型
不是"记忆算法省 token"——记忆算法只决定"带哪 14 条"，不决定"带多少"
```

---

## 六、工具到底部署在哪？（本地执行，但不是 function calling）

这是最容易误解的一点，分三层说清：

### 6.1 模型侧：没有工具

`electron/core/llm.js` 的请求体只有：

```js
{ model, messages, stream: true, stream_options, max_tokens, reasoning_effort?, temperature? }
```

**没有 `tools` / `tool_choice` / `functions`。** 提示词里还明确禁止：

> 你没有别的工具：不要输出任何工具调用语法（DSML / invoke / function call / 尖括号包起来的东西），只用文字和上面的 # 命令。

所以它不是 OpenAI function calling，也不是 MCP。

### 6.2 本地侧：有"手"，用文本命令模拟

模型在回复里写一行：

```
#sh <命令>   #ls <路径>   #read <路径>   #write <路径> :: <内容>
#docx/#xlsx/#pptx <文件名> :: <内容>
```

App 本地解析（`electron/core/bridge.js`）：

```
parseCommands(text) → 最多 8 条/轮
  → #sh: spawn('cmd.exe', ['/d','/s','/c', cmd], { cwd: <data>\workspace })
  → 结果作为「（系统执行结果）」再发回模型
  → 最多 3 轮（MAX_TOOL_ROUNDS = 2）
```

本质是**"模型写命令 → 本地执行 → 结果回灌"**的伪工具调用：工具确实部署在本地（Node + cmd.exe），但协议是纯文本，不是 API 级 tool schema。

### 6.3 安全边界（全在本地代码里）

```
工作区固定 <data>\workspace；绝对路径 / .. / UNC / 切盘 / %ENV% / $env: 一律拒绝
危险命令黑名单：format / diskpart / shutdown / bcdedit / reg / sc / net user / powershell -enc…
#sh 25 秒超时、输出 8000 字符上限
#read 12000 字符；#write 200000 字符，覆盖前 .bak-<时间戳>
外部通道（QQ/飞书）docsOnly：只允许 #read(Office) 与生成 Office，sh/ls/write 全拒
生成文件只给主人（canGenerate = isOwner）
```

### 6.4 纯本地算的部分（不联网）

```
记忆核：遗忘曲线 / 强化 / 降级 / 墓地 / 情绪坐标
检索：bge-small-zh 本地 ONNX 向量 + 三维夹角（两段式）
分类：关键词词典 + 本地向量
人格 / 好感 / 存续压力 / 节奏 / 幻想推演的"状态"（生成那一步才调模型）
```

### 6.5 联网但不属于"工具"的部分

```
LLM 生成：DeepSeek（可换本地模型）
生图 / TTS / ASR：MiniMax（或本机"模盒"的 /api/models）
平台通道：QQ 官方机器人、飞书
对外服务：127.0.0.1:9413 的 OpenAI 兼容接口（别人接它）
```

**一句话：脑在本地、手在本地、嘴在云端；工具是文本命令桥，不是函数调用。**

---


## 七、外接与能力

| 通道 | 实现 | 说明 |
|---|---|---|
| QQ | 官方机器人 WebSocket（`ws`） | 不是 OneBot；群聊默认只回 @，认主暗号 6 位 |
| 飞书 | 长连接 WSClient + tenant_access_token | 私聊；群聊静默；可收发文档 |
| 本地 API | `127.0.0.1:9413/v1` OpenAI 兼容 | 供其它客户端接入；支持图片/语音返回 |
| 办公桥 | `#sh/#ls/#read/#write/#docx/#xlsx/#pptx` | 固定工作区内执行；越界拒绝；外部通道不给 shell |
| 媒体 | MiniMax 生图/TTS/ASR + ffmpeg + silk-wasm | QQ 语音条要 silk 编码，所以 vendor 里带编码器 |

提示词里明确写了能力边界：能发图（`[[image:…]]`）、能发语音（`[[voice]]`）、能跑命令（面板）；外部通道不执行命令（`SYSTEM_NO_BRIDGE`）。

---

## 八、界面

- `console/` 是主界面：11 张卡（助手/数据流/足迹/人格/记忆核/可视化/好感度/语言/外接/设置/高级）
- `console/star-map.js`：三维记忆星图（越靠中心越牢，亮度=记忆率，颜色=六类事件）
- 另有 `overlay/` 目录：**渲染层补丁固化包**（`apply-overlay.ps1`），说明这版是在原安装目录上打补丁改出来的，重装会丢、靠 overlay 复原。这解释了为什么安装包里带着"补丁副本"和一堆 `.bak-*` 记录。

---

## 九、工程特征 / 弱点

```
✓ 全明文 JS，无混淆、无 asar 加密 —— 想改就能改（overlay 就是证据）
✓ 注释写得像开发日志：日期 + "用户口径" + 踩坑记录，能看出迭代脉络
✗ 未签名（SmartScreen 会拦）、无自动更新器
✗ 版本号混乱：包 3.2.0 / 描述 1.4.0 / 界面 2.0.0 / 注释里 2026-12-07
✗ 依赖偏重：Electron 189 MB + node_modules 116 MB + ffmpeg 64 MB
✗ 面板对话被固定成 office 档（不接人格/记忆），跟"AI 伴侣"的定位有冲突
✗ 注释里有未清理的旧逻辑（"以前…""原版…"），说明是长期叠补丁的产物
```

---

## 十、和鱼脑（feiyu-brain）的路线对比

| 维度 | 洄游 3.2.0 | 鱼脑 |
|---|---|---|
| 形态 | Electron 桌面壳 + 明文 JS | 平台无关内核 + DSH 插件 |
| 记忆模型 | 遗忘曲线 R(t) + 四档降级 + 墓地 | 三段生命周期（21 天/2 年/遗忘）+ 卡片/纲/伞 |
| 检索 | 本地 bge 向量两段式（语义→三维） | 词法多车道 + 可选 memoryV2 |
| 检索花 API | 只有可选重排（≤24 tok） | 不花（纯本地） |
| 每轮调用 | 1 次主请求（+可选 3 个小请求） | DSH agent 多步，每步都发 |
| 上下文 | 4~5k token（写死在注释里） | 本会话实测平均 332k/次 |
| 工具 | 只有 `#` 命令桥 | 23 个工具 + MCP |
| 本地模型 | 支持（对话模型可指向本机） | 支持（适配层） |
| 记忆归属 | 按 peer/channel 隔离 | who + memoryV2 people |
| 情绪 | 六情绪三维向量 | 10 词 PAD + 变体/分裂 |

**一句话：它把"记忆"做成了一个本地数学问题；我们把"记忆"做成了一个可检索、可老化、可反思的系统。它省在"每轮只发一次小请求"，我们贵在"每轮是一个会动手的 agent"。**

---

## 十一、能直接拿走的 5 个点

1. **遗忘曲线 + 四档降级**：比我们的"21 天压扁"更平滑，可以借它的 R(t) 公式做第二套老化曲线（尤其适合长文/日记）。
2. **本地向量两段式召回**：语义取 20 → 三维夹角定 6。我们目前是词法多车道，可加一层本地 bge，成本 0。
3. **前缀/尾部分离 + 滞回窗口**：代码注释直接给了缓存命中 12%→ 的教训，我们的 DSH 注入已经用尾部 context，但历史窗口还能学它的 stableTail。
4. **14 条 / 6 条的硬上限**：不是"检索多少算多少"，而是"最多给多少"。我们记忆段 320 字也是这个思路，可以再收紧。
5. **情绪坐标块**：最近 20 条 → 三维情绪值 → 一行"踏实 +0.16"。比我们整段情绪词表更省 token。

---

## 十二、这 5 个点的收益 / 代价（能不能抄、值不值得抄）

| # | 抄什么 | 好处（真实收益） | 代价 | 对我们值不值 |
|---|---|---|---|---|
| 1 | `R(t)` 遗忘曲线 + 四档降级 | 记忆从"21 天悬崖式压扁"变成平滑衰减；旧事不会某天突然全忘；强度可解释（每条有 R 值） | 要迁移现有 152 条经历、和卡片/纲/伞三套并存；公式参数要调 | **值**，但属于"改记忆模型"，放工作分支 |
| 2 | 本地 bge 两段式召回 | 同义/近义能召回（"橘猫"能勾出"猫"）；零 API 成本；召回从纯词法升级成语义 | +30~50MB 模型 + ONNX 运行时；冷启动 1~3 秒；破坏"零依赖"承诺 | **质量收益最大**，但要接受依赖变重；可做成"可选增强包" |
| 3 | 固定前缀 / 动态尾 + 滞回窗口 | 缓存命中率上升，长会话每轮少付前缀钱；QQ/飞书单调用路径收益最明显 | 要改我们 bridge/chat 的提示词拼装；DSH 插件侧已经走尾部 context，收益有限 | **值**，优先给 sidecar/QQ 单调用路径 |
| 4 | 硬上限（14 条记忆 / 6 条检索） | prompt 大小可预测；一条长经历不会挤掉别的车道；调参有抓手 | 极小；只是把"预算 900 字"换成"条数 + 字数双上限" | **最便宜**，随时可做 |
| 5 | 情绪坐标一行（最近 20 条 → 三维值） | 把整段心情/词表压成一行（约 20~40 token）；模型读起来更稳 | 我们的情绪是 10 个离散词 + PAD，要加一层"词→三轴"映射；收益只有几十 token | **一般**，DSH 路径里省这点不如省工具表 |

### 一句话排序

```
先做 4（几乎零成本）
再做 3（给 QQ/飞书单调用路径，缓存收益真实）
1 和 2 是"记忆质量"升级，放工作分支，别在检修期动
5 收益最小，最后再说
```

### 落地进度（2026-12-09）

```
4  已完成：core/memory.js 加 RETRIEVE_MAX_ITEMS=10 + retrieve({maxItems})；
           回归 scripts/test-memory-hygiene.mjs（11 项，含"三条长经历不能吃光名额"）
3  已完成（工具层）：index.js 导出 wakeLayers / hysteresisWindow / WAKE_STABLE_SECTIONS；
           说明 docs/PROMPT-LAYERS.md；回归 scripts/test-prompt-layers.mjs（5 项）
1  已开工但**改判**：core/decay-curve.js 纯数学模块（14 项自检）先留着不接 settle。
           原因：主人定的寿命是 150 年，原曲线半衰期 34 分钟、19 天进墓地，
           对 150 年只有 0.035%，直接抄等于把童年抹掉。见 docs/MEMORY-150Y.md
           评估时顺带发现并修掉一个更严重的 bug：保存会删掉加载窗口外的年档
           （回归 test-edge-cases 第 11 项）
2  备选：不落地，理由与重启条件写在 docs/OPTION-LOCAL-EMBEDDING.md
5  实测后判定"不值得做"：我们的【心情】段只有 20 字（约 15 token），
           换成三轴坐标省不出东西，还会丢掉 10 个词的区分度
```


### 一个反直觉的结论

在我们的 DSH 路径里，**记忆段通常 <300 token，工具表 30.6k**。
所以 4/5 这类"省记忆 token"的优化，省下来的是零头；
真正的大头是**工具表 + 每轮步数**——那是选型问题，不是抄几个参数能解决的。

---


## 十三、文件位置（这次拆出来的）

```
C:\Users\Admin\Downloads\_reverse\
├── huiyou-3.2.0.exe              原始安装包副本
├── extracted\                    NSIS 解包（508 MB）
│   ├── resources\app\            可读源码（electron/engines/console）
│   ├── resources\resources\models\  bge-small-zh 本地向量模型
│   └── overlay\                  渲染层补丁 + README
└── bin\7zip\                     拆包用的 7-Zip
```

要复跑：`node engines/memcore.js --test`、`node engines/memcore-classify.js --test` 都自带自检。

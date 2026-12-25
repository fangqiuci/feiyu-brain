# feiyu-brain 架构与维护地图

> 3.5.1（上一公开版 3.4.3）· 给自己复习用。先看结构，再看数据流，最后看测试和发版。

## 一、一句话定位

**平台无关的认知内核。**
脑子只产出状态和意图，不替宿主说话、不替宿主动手；模型、平台、UI 都可以换。

```
宿主（QQ / 桌面 / AstrBot / 大肥鱼 / HTTP）
        │
        ▼
入口层：DSH 插件 / 边车 / CLI / 适配器
        │
        ▼
组合根：index.js（217 个导出，把 core 拼起来）
        │
        ▼
领域层：37 个 core 模块
        │
        ▼
存储：store.js（文件 + 年分片 + 锁 + 双写）
```

---

## 二、代码地图

### 1. 根目录

| 文件 | 作用 |
|---|---|
| `index.js` 3633 行 | 组合根：出生、唤醒、观察、情绪、记忆、思维、身体、快照、迁移、主动发起…… |
| `store.js` 739 行 | 数据目录、`brain.json` 原子写、年分片、锁、`thinking.json` 双写、坏档恢复 |
| `cli.mjs` | `npx feiyu status/brief/observe/settle/ask/providers/...` |
| `demo.mjs` | 不接宿主也能跑的最小演示 |
| `smoke.mjs` | 秒级冒烟 |
| `selftest.mjs` 2014 行 | 主自检（194 项） |
| `test-adapters.mjs` | 三个平台适配器测试（12 项） |
| `verify-package.mjs` | 发布物干净检查 |
| `cordis.patch.yml` | DSH 插件装配 |

### 2. `lib/`：宿主适配与外围能力

| 模块 | 作用 |
|---|---|
| `dsh-plugin.mjs` 1370 行 | DSH 插件入口：22 个 `feiyu_*` 工具 |
| `serve.mjs` 482 行 | HTTP 边车：31 个端点（30 协议 + 面板） |
| `capabilities.mjs` | 宿主能力注册 / 预设 / 清单 |
| `chat.mjs` | 脑 + 模型一轮：身份/思维注入、调模型、可选学习 |
| `llm/index.mjs` | 6 家模型适配：openai / claude / gemini / qwen / anshun / generic |
| `plan.mjs` | 多步计划：start / step / finish |
| `starmap.mjs` | 星图彩蛋：三次、预览不计、永久销毁 |
| `panel.mjs` | 边车面板 |
| `doctor.mjs` / `checks.mjs` | 体检与修复 |
| `channels.mjs` / `onebot.mjs` / `say.mjs` | 通道、QQ 发送、桌宠嘴 |
| `discover.mjs` | 扫描机器上有什么可执行程序 |
| `intent.mjs` | 意图结构校验 |
| `fingerprint.mjs` / `hostdeps.mjs` | 宿主指纹、依赖探测 |

### 3. `core/`：37 个领域模块，按职责分组

**人格与出生**

```
extract.js    卡 → 特质 / 命题 / 卡体检
persona.js    命题权重、日常衰减、蜕壳、说话风格
derive.js     风格向量、意识流、耐心、任性
self.js       「我是谁」叙事（会长）
invariants.js 十二条不变量 + 派生检验
```

**记忆与关系**

```
memory.js      六层记忆、TTL、卡片/纲、检索预算
apps.js        平台记忆：看过什么、回过谁、口味
concept.js     概念：什么是什么，为什么要这么做
expectation.js 期待：谁答应了什么
threads.js     惦记：心里挂着的事
bond.js        恩情：谁对她好
relation.js    关系契约、冷战、缺位
grievance.js   恩怨、道歉、 unforgive
```

**情绪与身体**

```
emotion.js   OCC 评价 → 心情标签 / 身体感觉
hormone.js   激素 → PAD
temperament.js  情绪脾气：长期漂移的慢参数（只调反应强度 / 回温，不改模板）
clock.js     衰减半衰期
body.js      身体能力、权限、动作准入
need.js      六轴需求 + 软件画像 + 动机
desire.js    想不想回
```

**决策与行为**

```
event.js       事件归一化
attribution.js 归因：这事为什么发生
retort.js      回怼策略
apology.js     道歉判定
value.js       价值判断（低置信挂起）
trial.js       试错记录：哪家便宜、哪家老失败
audience.js    场合感
driver.js      Adb / Desktop / Dry 执行器
act.js         一次动作里挑哪几手
```

**时间与主动**

```
heartbeat.js  心跳：念头会冒、会散、会攒
drift.js      人格漂移（三天一次，±0.30）
diary.js      日记
initiative.js 主动发起：想找谁说话
activities.js 常见软件预设（B站/小红书/知乎/音乐/游戏…）
```

**思维层（3.0.0 的核心）**

```
thinking.js   经验 / 原则 / 冷启动 / 迁移 / 审稿 / 每日演化
```

### 4. `adapters/`：把脑接到平台

```
qq-bridge.js       旧 QQ 桥
tencent-official.js 腾讯官方机器人
universal.js        任意宿主的通用适配
```

### 5. `integrations/`：两个现成宿主

```
astrbot/   Python 插件：metadata.yaml + main.py，调 /observe + /wake
dafeiyu/   安顺桌面版：install.mjs / install.ps1 / cordis 示例
```

### 6. `market/`

```
fangqiuci__feiyu-brain.yml   DSH 市场条目
feiyu-brain.market.json      通用市场清单
```

---

## 三、一次完整的数据流

### 出生

```
卡（人写的文字）
 → extract：特质 / 命题 / 风格
 → brain.json：persona、bornTraits、relation、空记忆
 → 冷启动：卡里的矛盾 → 两难问题（只读卡，不写卡）
```

### 一轮聊天

```
1. 宿主调 wake
   → 人设 + 心情 + 关系 + 记忆检索 + 念头 + 思维
   → 预算 700 字，低优先级先砍
2. 模型生成
   → 身份块 + 思考块一起进 system（思维与模型 1:1，不是审稿）
3. 宿主发出去
4. 宿主调 observe
   → 经历进年分片、印象、关系、情绪
5. 宿主调 learn（可选）
   → 草稿 vs 终稿的差 → 经验 → 攒 3 条压原则
```

### 主动发起

```
pulse（心跳）
 → 需求六轴 + 心情 + 已注册能力
 → 没有能力也能想：initiative 从主人/恩情/印象/最近的人里挑
 → 念头进 mind.thoughts
 → 有 send_message：hasHand true；没有：hasHand false，只是"想"
```

### 刷软件

```
feiyu_capability 注册 actions（open/scroll/like/comment/save）
 → chooseActions：按心情挑动作
 → taste / APP_AFFINITY：按口味选内容
 → recordSeen：看过什么
 → recordInteraction：回过谁、评论了什么
```

### 每日结算

```
settleBrain（一天一次）
 → 人格命题衰减、蜕壳
 → 记忆 TTL / 压缩成卡片 / 归档
 → 情绪衰减
 → 思维演化：旧经验降权、同类重压原则、弱原则淘汰
```

---

## 四、存储布局

```
<dataDir>/
├── brains/<id>/
│   ├── brain.json              主档（人设/情绪/关系/记忆/镜像 thinking）
│   ├── brain.json.bak          写前备份
│   ├── brain.json.broken-*     坏档隔离证据
│   ├── thinking.json           思维主档（经验/原则/指标/冷启动）
│   ├── thinking.json.bak
│   ├── years/YYYY.jsonl        经历按年分片
│   ├── archive.jsonl           被压扁/遗忘的原文
│   ├── audit.jsonl             审计
│   ├── snapshots/              快照
│   └── starmap/uses/           星图次数令牌
├── roles/                      人设卡
├── days/                       日记
├── capabilities-<id>.json      能力表
└── .starmap-destroyed          星图永久销毁标记（全局）
```

**为什么这么分：**

- `brain.json` 只放"她是谁"，不放几万条经历
- 经历按年分片，唤醒只加载窗口
- `thinking.json` 与镜像双写，防一次坏档全丢
- 所有写盘原子 + 跨进程锁

---

## 五、三个入口的同一套能力

| 入口 | 数量 | 用途 |
|---|---|---|
| DSH 工具 | 21 | 桌面/Agent 宿主 |
| HTTP 边车 | 31 端点 | 任何语言 |
| CLI | 20+ 命令 | 运维/调试 |
| 模型适配 | 6 家 | 换模型不换脑 |
| 平台适配 | 3 个 | QQ / 腾讯官方 / 通用 |

**同一件事不会只有一条路：**
例如"学一轮"有 `feiyu_learn`、`POST /learn`、`npx feiyu` 三种入口，最后都进 `learnTurn`。

---

## 六、测试地图

| 套件 | 数量 | 管什么 |
|---|---|---|
| `selftest.mjs` | 194 | 主行为回归 |
| `test-newfeatures.mjs` | 13 | 主动发起 / 交互记忆 / 分支 / 并发 / 自愈 |
| `test-thinking-deep.mjs` | 27 | 思维边界 / 原则 / 迁移 / 持久化 |
| `test-dsh-plugin.mjs` | 31 | 22 个工具的接线 |
| `test-serve.mjs` | 30 | 30 个端点 |
| `test-contract.mjs` | 85 | 宿主验收标准 |
| `test-llm.mjs` | 13 | 6 家模型 + 边车 |
| `test-adapters.mjs` | 12 | 平台适配 |
| `audit.mjs` | — | 参数/schema/名单/文档/真调一次 |
| `deep-check.mjs` | 12 | 装成 npm 包后的深检 |

---

## 七、发版链路

```
npm run audit          # 接线
npm run verify         # 全套
node scripts/release.mjs
  ├─ audit
  ├─ sync-docs（跑真实套件，回写 OVERVIEW 数字）
  ├─ npm pack
  ├─ verify-tarball
  ├─ pack-astrbot
  └─ pack-dafeiyu
```

产物：

```
dist/feiyu-brain-3.1.4.tgz
dist/astrbot_plugin_feiyu_brain.zip
dist/dafeiyu-feiyu-brain-A.zip
```

---

## 八、维护规则（改代码前先看）

1. **脑不调模型**：除 `lib/chat.mjs` 外，core 不发网络请求。
2. **零依赖**：只用 Node ≥20 内置模块；不引入运行时依赖。
3. **数据目录可配**：不写死仓库路径；装进 `node_modules` 时落用户目录。
4. **写盘必须原子 + 锁**：新增持久化要接 `withLock` / `writeJsonAtomic`。
5. **加工具三件套**：`ALL_TOOLS` + doctor 白名单 + `test-dsh-plugin` 名单。
6. **加路由三件套**：`ROUTE_LIST` + `test-serve` + README。
7. **加字段先想旧档**：`normalizeBrain` / `initThinking` 要能吃旧数据。
8. **改行为先加测试**：selftest 是 194 项的地板。

---

## 九、当前欠账（先记着，不在这次复习里修）

```
3.2    语义标签（抱怨/敷衍/试探）
       课程式知识导入 / 示范学习
       并发写仍是串行排队（不丢，但会慢）
       同场景不同“when”还没有显式条件
```

---

## 十、最小上手路径

```bash
# 看状态
npx feiyu status

# 不接宿主跑一轮
npx feiyu observe 扶摇 "你嘴真硬"
npx feiyu brief

# 起边车
npx feiyu serve --port 7788
curl -X POST localhost:7788/wake -d '{"who":"老爹","text":"在吗"}'

# 全套自检
npm run verify
```

---

**记住一句话：**
`index.js` 是拼装厂，`core/` 是零件，`lib/` 是对外接口，`store.js` 是地基。
改任何一块，先问：数据从哪来、写到哪去、坏了怎么恢复。

## 十一、API 边界（3.0.0 新增）

index.js 仍有 217 个扁平导出（兼容旧宿主），但新增了显式分组：

```js
import { api } from 'feiyu-brain/api';

api.life.createBrain(...)
api.wake.wakeLine(...)
api.memory.recall(...)
api.thinking.learnTurn(...)
api.apps.recordAppAction(...)
```

分组：

```
life / wake / persona / memory / emotion / relation / body / mind /
thinking / apps / snapshot / starmap / adapters
```

`node scripts/check-api.mjs` 会检查：

```
217 个导出一个不少
每个只属于一个组
组里不能有 index 没导出的名字
api.<group>.<name> 不能是 undefined
```

`--write` 会生成 `docs/API.md`。
**以后加导出，先归组，不然 verify 会拦。**

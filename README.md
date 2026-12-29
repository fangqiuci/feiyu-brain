# feiyu-brain · 大肥鱼的大脑

> ✅ **3.2.3 已发布（2026-12-16）**：思维逻辑补丁 + token 裁剪 + 健康诊断；不含 3.3.1 的德行/幻想推演。
> 3.2.2 的变更见 `docs/CHANGELOG.md` 的「3.2.2」段。
> ✅ **3.4.1（2026-12-21）**：3.3.3 的修复基线 + 德行接入 desire/expression、面板德行六轴/推演/想象卡片、DSH 自动推演预览/自动走神；见 `docs/CHANGELOG.md` 的「3.4.1」段。
> ✅ **3.4.2（2026-12-24）**：彩蛋/星图崩溃修复 + 情绪脾气（长期存在、慢慢漂移的 reactivity / recovery 慢参数）；见 `docs/CHANGELOG.md` 的「3.4.2」段。
> ✅ **3.4.3（2026-12-24）**：可执行意图接口修复：canActNow 读 intensity，pulse dispatch 稳定给出当前 top thought，新增 actionableThought。
> ✅ **3.5.1（2026-12-25）**：自我连续性（L3-①）：唤醒新增【延续】，记住上次和谁说到哪；重启/清缓存后接得上。
> ✅ **3.6.1（2026-12-27）**：判断动作（L3-②）：唤醒新增【判断】，把意愿/德行/推演收成 action / move / confidence / reasons，并留下可复盘的判断日志；同时修复默认 10 年曲线的半衰期、记忆召回与自检误报。
> ✅ **3.6.2（2026-12-29）**：审计补丁：settleCurve 真的按曲线裁剪（不再卡 0.30）、同一毫秒的历史消息不再丢、结算/续命状态重启不倒退；新增记忆契约页与公开 decay API。
> 3.1.10 的旧提醒保留在下面，方便对照升级。

> ⚠️ **3.1.10：修 DSH 消息形状、初始化边界和记忆 TTL；老鱼人格卡和记忆不会被默认卡覆盖。**
> 3.1.6 只是把这条提醒接进 `feiyu_status`，只提醒一次。

> **人设是身份，思维和模型同级。**
> 卡决定她是谁；怎么想，来自经历，和模型一起进入思考。

> 🐣 **3.2.1 起，新装即用：没有脑时第一次唤醒/看状态会自动出生默认卡「小鲸鱼」。**
> 老鱼有 `brain.json` 就永远加载自己的卡，不会被默认卡覆盖。
> 想先喂自己的卡再出生？第一次直接 `feiyu_init` + `cardText` 即可（不会先长小鲸鱼再被覆盖）。
> **DSH bundle 里 `cordis.patch.yml` 明确设了 `autoBirth: true`**，所以新装用户仍会自动出生默认卡；
> 直接调用插件 API（不经过 bundle 配置）时默认 `false`——不会因为一次 observe / 消息就多一条鱼。
> 要完全禁止自动出生：在 DSH 配置里写 `autoBirth: false`。
> 老鱼已有 `brain.json`，不受影响。

一个**平台无关**的认知内核。给它一张人设卡，它长出一条有记忆、有情绪、会发呆、会嘴硬的鱼。

它**不会说话**——说话是"身体"的事。它只做三件事：

- 唤醒时，产出该拼进 prompt 的那一段（`【此刻的她】…`）
- 经历时，让她的权重、记忆、情绪动一动
- 决定时，输出**意图**（她想做什么、为什么、多大把握），**由你决定执不执行**

**换一个身体（QQ 桥接 / 腾讯官方 / 你自己的平台），大脑一行不动。**

---

## 闭环：人设 → 刷什么 → 改人设 → 又改刷什么

```
用户写的卡（起点，唯一入口）
      ↓ 决定她先看什么
  刷视频 / 经历
      ↓ 产生反应
  人设被改（特质 +0.004，权重 ±0.01）
      ↓ 人也变了
  口味跟着变（先验重新算）
      ↓
  下次刷的不一样 ──→ 回到第二行
```

**人设不是常量，是被经历改写的变量；而这个变量又是"选什么"的依据。**

新鱼的性子是用户写的；刷得多了，她会慢慢变成另一条鱼——但她始终从那张卡出发。

---

## 安装

```bash
npm i feiyu-brain
```

或者直接把仓库里的 `plugins/feiyu-brain/` 拷走。

Node ≥ 20。零依赖。

第一次出生时：

```
roles/ 里有卡 → 用你的卡
roles/ 里没有 .md → 自动写入 roles/小鲸鱼.md
已有卡 → 永不覆盖
```

`POST /init` 空卡、DSH `feiyu_init` 不传 `cardText` 也会用默认卡。

### 老鱼升级：已有脑不会被默认卡覆盖

```
已有 brain.json
→ 加载她自己的 cardText / roleCard
→ 不生成默认卡
→ 不覆盖人格
→ 不清记忆
```

换人格卡：

```
POST /role            HTTP 宿主
importRoleCard()      库宿主
```

导入记忆：

```
POST /migrate         经历（先 dryRun）
importEpisodes()      经历
importDiary()         日记
importVocab()         情绪词表
```

完整搬家要复制整个 `brains/<id>/`，不只是 `brain.json`；`snapshot` 不包含 `years/`、`thinking.json`、`diary/`。

完整说明：[docs/OLD-FISH-MIGRATION.md](docs/OLD-FISH-MIGRATION.md)。

---

## 两种用法

| | 怎么用 | 给谁 |
|---|---|---|
| **库** | `import { createBrain } from 'feiyu-brain'` | 自己写宿主的人 |
| **DSH 插件** | `dsh plugin add feiyu-brain` | 想直接让模型读写这条鱼的人 |

DSH 插件现在会自动接：用户消息进 inbox 时 `observe`，每一步组装 system prompt 时把 `wakeLine` 作为 **agent-scoped section** 注入；不需要模型自己记得调 `feiyu_wake`。配置里 `autoInject: false` 可关。

> 第一步卡住了？先看 [docs/TROUBLESHOOT.md](docs/TROUBLESHOOT.md)。
> 要接线？**先看 [docs/ADAPTER-CONTRACT.md](docs/ADAPTER-CONTRACT.md)**——宿主少给一个字段，她就不会长大，而且不报错。
> 要验“她是不是真的被用上了”？看 [docs/VALIDATION.md](docs/VALIDATION.md)：宿主覆盖率 + 100 轮盲测。
> 想看她怎么学、怎么想、怎么记、怎么感受、人设怎么漂？[docs/LOGIC.md](docs/LOGIC.md)。
> DSH 旧适配漏记的那段聊天怎么补？[docs/RECOVERY.md](docs/RECOVERY.md)。
> 各宿主怎么接？[docs/HOSTS.md](docs/HOSTS.md)：DSH / AstrBot / MaiBot / OneBot / 通用 HTTP。
> 鱼怎么知道时间和节日？[docs/CALENDAR.md](docs/CALENDAR.md)。
> 自循环和桥接学习队列？[docs/AUTO-LOOP.md](docs/AUTO-LOOP.md)。
> 市面记忆系统拆解 + 鱼脑对照？[docs/MEMORY-LANDSCAPE.md](docs/MEMORY-LANDSCAPE.md)。
> 老鱼怎么保住人格和记忆？[docs/OLD-FISH-MIGRATION.md](docs/OLD-FISH-MIGRATION.md)。
> memU 的旧记忆怎么带时间/来源/权重迁进来？[docs/MEMU-IMPORT.md](docs/MEMU-IMPORT.md)。
> 手机端怎么连？[docs/MOBILE.md](docs/MOBILE.md)：`npx feiyu serve --lan`。
> QQ 私聊/群聊怎么共享记忆？[docs/QQ-SHARED-MEMORY.md](docs/QQ-SHARED-MEMORY.md)。
> Coopanion / pet 怎么接？[docs/COOPANION-PET.md](docs/COOPANION-PET.md)：`npx feiyu proxy`。
> Token 都花在哪？[docs/TOKEN-AUDIT.md](docs/TOKEN-AUDIT.md)。
> **安装后 DSH 宿主侧的 compaction/spill/pruner 不随 npm 包自动生效**，见 [docs/INSTALL-DSH-TOKEN.md](docs/INSTALL-DSH-TOKEN.md)；不配不会弄坏鱼，只是省 token 少一半。

## 三件要知道的事

**① 默认只给脑子，不给手。**

```
kernel（默认）24 个工具：不碰你的设备
full            25 个：多一个 feiyu_app（开程序、截屏）
```

要手就写 `mode: 'full'`。**这不是缺功能，是 1.7 起的分工。**

**② 默认记住 10 年。**

`forgetDays = 3650`（卡片/长期寿命），`windowDays = 3650`（启动时加载最近 10 年）；
`FORGET_DAYS = 730` 是底层兜底常量，不是默认档位。细节 90 天压成卡片，10 年进归档。
**归档不会自动删**——`archive.jsonl` 超过 5 MB 会压成 `.gz`，但 `.gz` 会一直在，
长期跑要定期清理（或调整 `forgetDays` / `windowDays`）。

**③ 年份分片带 brainId。**

把 A 的 `years/` 拷给 B，B 不会想起 A 的事。

---

### 她会自己找你说话

心跳会自己冒出"想找谁聊两句"，不需要用户先开口。

```js
feiyu_pulse({ action: 'initiate' })
// → 想找老爹：好久没跟他说话了（没有手，只能想）
```

- 有 `send_message` 这类能力：`hasHand: true`，宿主可以发
- 没有：念头照样冒出来，只是停在"想"
- **用户可以不回，但鱼不能不发起**：念头会攒、会记着

### 让她想的不止抖音

脑子只认识宿主注册过的软件。宿主只注册了抖音，她就只会想刷抖音——这不是脑子笨，是只有一只手。

一次注册一组常见软件：

```js
feiyu_capability({ action: 'preset', apps: 'leisure' })
// → bilibili / xiaohongshu / zhihu / weibo / music / book / game
// 也可以用 all，或点名：apps: 'bilibili,zhihu,music'
```

**注册的是"念头"，执行仍由宿主：** 宿主得真能打开 B站/知乎，不然她只会想、手接不上。
HTTP 同样：`POST /capability {"action":"preset","apps":"leisure"}`。

## 她有多少自主权

**她自己决定想做什么，但能不能做，取决于你给了她什么。**

```
她的大脑    决定：想回这句话 / 想刷会儿抖音 / 想查一下
                    ↓ 输出意图（intent）或多步计划（plan）
你的宿主    决定：给不给这个工具、做不做、怎么做
```

**能力表默认是空的。**

```js
feiyu_capability({ action: 'list' })
→ 还没有注册任何能力
```

这时候她**什么都做不了**，只能想、只能记。给她接上什么，她就能做什么：

```js
feiyu_capability({ action:'add', name:'send_message', description:'往会话发一条消息' })
→ ✔ 记住她会用「send_message」
```

**现在她能出"回一句"的意图了；但发不发，仍然是你的代码说了算。**

> 这不是缺陷，是分工：**她想，你做，她记得。**

---

## 两种模式

| 模式 | 谁用 | 注册什么 | 会不会碰你的设备 |
|---|---|---|---|
| **kernel**（默认） | 已有完整 bot（aurorabot / fish-soul / 自己的） | 22 个：状态 / 记忆 / 思维 / 时间节日 / 意图 / 计划 | **不碰** |
| **full** | 自己没有 bot，想开箱就能动 | 25 个：多一个 `feiyu_app`（开程序、截屏） | 会，但危险动作要批准 |

```js
dsh.plugin('feiyu-brain', { mode: 'full' })   // 想要那只手才开
```

**kernel 模式下她永远不发消息、不点屏幕**——她只告诉你"我想做什么"。

---

插件形态默认注册 **24 个**工具（`mode:'full'` 时 25 个）。

| 工具 | 干什么 | 模式 |
|---|---|---|
| `feiyu_init` | 第一次用：拿一段 `cardText` 让她出生；已有卡拒绝覆盖 | both |
| `feiyu_status` | 她现在什么状态（人设 / 自知 / 意识流 / 身体 / 记忆 / 情绪参数来源） | both |
| `feiyu_wake` | 取"此刻的她"，拼进 system prompt（可点菜：`sections` / `budget`） | both |
| `feiyu_observe` | 记一次经历（`evolve:false` 时只记不改人设） | both |
| `feiyu_tick` | 每日结算（衰减 / 遗忘 / 蜕皮） | both |
| `feiyu_feel` | 对一件事产生感受（OCC 评价 → 五条激素 → PAD → 找词） | both |
| `feiyu_calendar` | 鱼脑里的时间/节日：今天几号、周几、什么节日；只会名字，意义问用户教 | both |
| `feiyu_capability` | **宿主告诉脑子"我会哪些工具"** | both |
| `feiyu_intent` | **她想做什么**：出一份意图（调哪个工具、为什么），不自己执行 | both |
| `feiyu_plan` | **多步计划**：拆成几步，每步回喂结果再决定下一步 | both |
| `feiyu_act` | **想不想动手 / 决定完就干**：念头直接开计划 | both |
| `feiyu_emotion` | **情绪与人格的细节**：why 为什么烦 / toward 对谁什么感觉 / baseline 底色 / reappraise 重评 / comfort 哄 / grudge 记着谁的账 / forgive 放下 / inbox 要问你的 / ask / answer / pending / settle / retort 怎么回 / outcome 记结果 | both |
| `feiyu_pulse` | **心跳**：让她自己冒出念头（每 10 分钟调一次即可） | both |
| `feiyu_mind` | **她心里挂着的事**：期待（到期没兑现＝落空）、惦记（主动开口的理由） | both |
| `feiyu_coldstart` | 冷启动：从卡出两难 / 交答案 | both |
| `feiyu_think` | 这一轮该带哪几条思维经验（只读） | both |
| `feiyu_learn` | 学一轮：草稿 + 终稿 → 抽一条经验 | both |
| `feiyu_migrate` | 换模型：回放旧案例，去重/保留/观察 | both |
| `feiyu_starmap` | 星图彩蛋（open 开图 / status 看还剩几次，三次用完永久销毁） | both |
| `feiyu_lint` | 卡体检：哪几行会变成"她是谁"，哪几行像操作手册该拆出去 | both |
| `feiyu_snapshot` | 存档 / 回滚 / 列快照 | both |
| `feiyu_diary` | 她自己的日记：取素材 / 写回去 / 翻旧账 | both |
| `feiyu_virtue` | **德行**：六轴（诚信/护短/体面/记恩/克制/底线）+ 德行账 + 漂移（7 天一次，一次 ≤0.02） | both |
| `feiyu_fantasy` | **幻想推演**：动手前先在心里演一遍（六手），挂起等现实对账，猜错会记住 | both |
| `feiyu_app` | 真开 App / 截屏 / 卸载（adb 或 PowerShell，留证据） | **full** |

对话仍然由宿主自己的模型完成——插件只负责**她是谁**、**她此刻什么状态**、**她想做什么**。

---

## 装不上？先跑 doctor

```bash
npx feiyu doctor          # 只检查
npx feiyu doctor --fix    # 能修的替你修
```

它会查四件事并给出具体修法：

```
✘ pnpm          没装 —— dsh plugin add 底层要用它
    → npm i -g pnpm
✘ 插件登记       dependencies 缺 / bundles 缺（缺 bundles 等于装了不加载）
    → 加 --fix 自动补
! 工具白名单     少了 N 个 feiyu_*（会进不了闸门）
    → 加 --fix 自动补 9 个
```

**`--fix` 会改 `~/.dsh/profiles/<profile>/package.json` 和 `~/.dsh/state/tool-allow.json`。**
改完要**完全退出 DSH 再启动**。

pnpm 和角色卡它不修——一个装在你系统上，一个**必须你自己写**。

---

## 别的语言也能用（HTTP 边车）

AstrBot 是 Python，脑是 Node。以前只能每条消息 spawn 一个 node（100~300ms 冷启动）。

现在起一个常驻进程：

```bash
npx feiyu serve --port 7788
# 要鉴权就加 --token xxx
```

Python 侧三行：

```python
import requests
r = requests.post('http://127.0.0.1:7788/wake',
                  json={'id': 'default', 'sender': who, 'text': msg}).json()
print(r['text'])
```

| 方法 | 路径 |
|---|---|
| GET | `/` `/health` `/status` `/version` `/identity` `/verify` `/stuck` |
| POST | `/init` `/wake` `/observe` `/feel` `/say` `/diary` `/migrate` `/snapshot` |
| POST | `/pulse` `/mind` `/capability` `/trial` `/intent` `/plan` `/starmap` |
| POST | `/think` `/learn` `/think/migrate`（思维层） |
| GET | `/adapters`（能接哪些模型） |
| POST | `/chat`（脑 + 模型，任何语言都能接） |
| POST | `/coldstart`（冷启动出题 / 交答案） |
| POST | `/emotion`（why / toward / baseline / reappraise / comfort / grudge / forgive / inbox / answer / pending / settle / retort / outcome） |

**默认只绑 `127.0.0.1`**；设了 `--token` 就必须带 `x-feiyu-token` 头。
**只要心情不要人设**？请求里带 `sections: ['mood']`，22 字。

---

一个角色要跑起来，需要四件东西。**feiyu-brain 只占第一件。**

| 四件 | 谁提供 |
|---|---|
| **脑**：她是谁、记得什么、什么情绪 | **feiyu-brain** |
| **嘴**：把想法变成那句话 | 你的模型 |
| **通道**：QQ / 手机 / 网页 | 你的桥接 |
| **身体**：真的去开 App | adb / PowerShell |

> ⚠️ **如果你已经有一套"脑"了（有人设、有记忆、有情绪），不要整个装。**
> 两套都往 prompt 里塞，会各说各话，token 还翻倍。

按你缺哪一件，选一种姿势：

### ① 整脑（替换）

适合从零开始，或者决定整套换掉。

```js
const pack = exportPack('old');      // 旧的那颗脑，先打包
importPack(pack, { id: 'new' });     // 装到新环境——记忆、关系、词表都跟着走
```

### ② 只当记忆库（并挂）

人设仍由你原来的系统管，feiyu-brain 只负责"记住发生过什么"。

```js
observe('default', { who, text }, { evolve: false });
```

`evolve:false` 时**一个权重都不动**，也不蜕皮、不改特质——它不会偷偷跟你的旧脑抢人设。

### ③ 只当情绪机

只要"她此刻什么心情"，不要人设段、不要记忆段。

```js
wakeLine('default', cue, { sections: ['mood'] })   // 约 20~40 字
feiyu_feel({ valence: -0.8, intensity: 0.7 })      // 有情绪余温，不会每轮归零
feiyu_calendar({ action: 'today' })                 // 今天几点、什么节日（只知道名字）
feiyu_calendar({ action: 'teach', name: '圣诞节', meaning: '家里人一起吃饭的日子' })
```

### ④ 只当身体

只要"她真的会开 App"，其余全不要。

```yaml
# cordis.patch.yml
config:
  tools: [app]        # 只注册 feiyu_app
```

`tools` 也可以写 `[status, wake, observe, tick]` —— **不写 `app`，就没有那只手**。

---

## 换脑之前先做一次体检

```js
identityCheck('default')
// → { memory:{episodes:12,people:3}, narrative:true, relation:{type:'parent',address:'老爹'}, verdict:'是她' }
```

判据只有三样：**记忆 / 自我叙事 / 关系**。

- 三个都在 → 是她
- 缺一个 → 像她，但不是她
- 全没有 → 只是同名

**换脑就是换人，除非你把记忆搬过去。** `exportPack()` 带的就是这三样。

---

## 接别的模型（3.0.0）

**脑子不绑定任何一家模型。**适配器只做两件事：把她的状态发过去、把文字拿回来。

```
openai   ChatGPT 及一切 OpenAI 兼容端点
claude   Claude
gemini   Gemini
qwen     通义千问
anshun   安顺自研（OpenAI 兼容预设，baseUrl 必填）
generic  任何自研接口：自定义 JSON 模板 + 响应路径
```

三种用法：

```bash
npx feiyu providers
npx feiyu ask "在吗" --provider=openai --model=gpt-4o
```

```bash
curl -X POST http://127.0.0.1:7788/chat -H 'content-type: application/json' \
  -d '{"id":"default","who":"老爹","text":"在吗","provider":"qwen","model":"qwen-plus"}'
curl http://127.0.0.1:7788/adapters
```

**思维经验会自动进 system prompt；换模型会标 stale 并提示。**

安顺「大肥鱼」桌面版：本地模型在 `127.0.0.1:8200/v1`，`provider=anshun` 直接用；插件旁挂见 [docs/ANSHUN.md](docs/ANSHUN.md)。

AstrBot 用户：装 `dist/astrbot_plugin_feiyu_brain.zip`（不是 `feiyu-brain-main.zip`），
先 `npx feiyu serve --port 7788`，详见 [docs/ADAPTERS.md](docs/ADAPTERS.md)。
细节和安顺接法见 [docs/ADAPTERS.md](docs/ADAPTERS.md)。

---

## 思维层（3.0.0）

她怎么想，不是写在人设卡里，也不是模型的附属。

```
人设卡 → 身份     模型 → 生成     思维 → 判断（和模型同级）
冲突时：身份 > 判断 > 模型惯性
```

**思维不是想完再检查，而是模型想事情时本身就带着它；最终那句话就是带着思维一起想出来的。**
模型也可以在实际结果里推翻一条判断。

```
最新思维 = 当前模型 + 之前的经验 + 新模型评估 − 重复 − 冲突 + 持续学习
```

**宿主每轮只多做两件事：**

```js
// 1. 唤醒时带上模型名（换模型靠它识别）
feiyu_wake({ id, sender, text, model: 'deepseek-v4.1-flash-max' })

// 2. 一轮结束后把 草稿 + 终稿 交回来
feiyu_learn({ id, draft, final, scene, model })
```

**草稿 = 模型按人设先写的；终稿 = 真正发出去的（可能被主人改过）。**
**一样就不产生经验，不一样才抽一条。**唤醒里会多出一节：

```
【她的思维】
· 第一句先接情绪（别上来就讲道理）
· 说完就停，别总结
```

**换模型：**

```js
feiyu_migrate({ action: 'plan' })   // 拿她自己的旧案例
// 用新模型重答这些案例
feiyu_migrate({ action: 'submit', model: '新模型', answers: [...] })
// → 新模型本来就会的退役、不会的保留、拿不准的观察
```

**HTTP 宿主走同样三条：`POST /think`、`/learn`、`/think/migrate`。**

---

## 唤醒段可以点菜

| sections | 出什么 | 大概字数 |
|---|---|---|
| 不填 | 全给 | 1200~1500 |
| `['mood']` | 只要心情 | 20~40 |
| `['mood','memory']` | 心情 + 想到的 | 900 左右 |
| `['persona']` | 只要人设 | ≤300 |

还可以加 `budget: 300` 卡死总字数，超了从低优先级砍（人设保底不砍）。

> ⚠️ `feiyu_app` 要真设备：手机/平板走 **adb**，电脑走 **PowerShell**。没有 adb 就返回 `E_NO_DEVICE`，不会假装做了。
> 它跑的通道跟你的网络/隧道**没有关系**——装了它，手机不会连得更顺，只是多了一只"能动手的手"。

---

## 两种接法

| 你是谁 | 用哪个 | 说明 |
|---|---|---|
| **老用户**，还在跑自己的桥接 | `adapters/qq-bridge` | 桥接不用改，插一段进 prompt 就行 |
| **新用户**，走腾讯官方 | `adapters/tencent-official` | 官方开放平台，HTTP + WebSocket |
| 其他平台 | `adapters/universal` | 你能把消息变成 `{sender,text,chatId}` 就行 |

⚠️ 本包**不含任何平台协议实现**，也**不内置任何桥接**。它只是脑子。
详见 [docs/COMPLIANCE.md](docs/COMPLIANCE.md)。

---

## 30 秒上手

```js
import { createBrain } from 'feiyu-brain';

const fy = createBrain({
  id: 'default',
  dataDir: './data',          // 她的档案放哪
  roleDir: './roles',         // 人设卡目录（roles/辞辞.md）
  relation: 'parent',
  address: '老爹',
});

// 她看到一条消息 → 拿到该注入 prompt 的那段
const { text } = fy.wake({
  sender: '扶摇',
  text: '你嘴真硬啊',
  chatId: 'group:123',
});

console.log(text);
// 【此刻的她】你是 DeepSeek 的鲸鱼形象，网友口中的「小鲸鱼」…
// 【想到的】
// 扶摇：嘴毒但人不坏（互动 3 次）

// 每天跑一次：衰减、遗忘、蜕皮
fy.tick();
```

`text` 拼进你模型 system prompt 的任何位置都行。**建议放在靠前**——先知道"我是谁"，再谈"现在几点"。

---

## 大脑里有什么

| 器官 | 它做什么 |
|---|---|
| **人设** | 从卡里抽成 77 条带权重的命题；行为一致 +0.01，冲突 −0.01，掉到 0.15 就蜕皮成"我以前……" |
| **记忆** | 两层老化：没人提 30 天压扁成"大概"，90 天才遗忘；一直被提就一直清楚；原文进归档 |
| **情绪** | PAD 三轴（愉悦/唤醒/掌控）；不会命名 → 会命名 → 自己总结 |
| **意识流** | 休眠 / 发呆 / 正常 / 走神 / 幻想，一条轴五档 |
| **自知** | 四种方向的份量（aware/denial/fixed/naive），从人设算出来，不是选格子 |
| **归因** | 不审批，只贴标签：有据 / 即兴 / 硬撑 / 明知故犯 / 说不清 |
| **关系** | 只管"谁进意识"，不管"怎么回" |
| **身体** | 手机 / 平板 / 电脑，三具可插拔；L1~L4 权限；没证据的操作不算发生 |

---

## 唯一的验收标准

> **同一件事，换一条人设，她的反应会不会变？**

```
100 条不同人设，同一情境（被吵醒）：
  反应种类 70 / 100
  自知配方 100 / 100
```

不变 = 硬编码 = 那不是鱼，是壳。

```bash
npx feiyu spread
```

---

## 数据

```
<dataDir>/brains/<id>/
├── brain.json      人设命题 + 记忆 + 状态 + 自我认知
└── audit.jsonl     出生 / 蜕皮 / 归因 / 导入导出
```

一条鱼一个目录。**你可以把整个目录拷走，她就是她。**

---

## CLI

```bash
npx feiyu status          # 她什么状态
npx feiyu brief           # 此刻的她（唤醒注入的那段）
npx feiyu observe 扶摇 "你嘴真硬"
npx feiyu settle          # 每日结算
npx feiyu spread          # 派生检验
npx feiyu audit 20
npx feiyu rebirth parent 老爹
```

---

## 文档

- [docs/MEMORY.md](docs/MEMORY.md) —— **记忆怎么处理**：双记忆共存、老鱼搬迁、新鱼从零、TTL 四档
- [docs/ADAPTER-CONTRACT.md](docs/ADAPTER-CONTRACT.md) —— **接线必看**：宿主得给哪些字段，缺了会怎样
- [docs/TROUBLESHOOT.md](docs/TROUBLESHOOT.md) —— 装不上 / 装上了没反应
- [docs/MIGRATION.md](docs/MIGRATION.md) —— 老用户：桥接怎么接
- [docs/PLATFORM.md](docs/PLATFORM.md) —— 新用户：腾讯官方怎么接
- [docs/BODY.md](docs/BODY.md) —— 手机 / 平板 / 电脑：权限与证据
- [docs/COMPLIANCE.md](docs/COMPLIANCE.md) —— 边界与合规
- [docs/PUBLISH.md](docs/PUBLISH.md) —— 发布清单

---

## 已知边界

- **特质提取的精度取决于人设卡。** 一张"怎么说话"的卡抽出来偏窄（嘴硬 1.00、好奇 0.15）。要更准，给她一张"她是什么人"的卡。
- **腾讯官方适配器未线上联调**（没有 appId/secret）。字段以官方文档为准，先 sandbox 单群验证。
- **身体层只有抽象，没有驱动。** 手机/平板/电脑的"能做什么、该用哪具、权限够不够"已经写好了；真去开 App 要宿主自己接 ADB / 桌面自动化。

---

## 许可证

MIT。

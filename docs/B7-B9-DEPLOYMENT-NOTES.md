# B7 / B9 部署说明（给接手的 DSH / 运维）

> 这两项**不在 `feiyu-brain` 插件 zip 的运行代码里**：
> - B7 改的是 **QQ 桥接的 agent preset**（`qq-chat` / `qq-chat-v2`）
> - B9 改的是 **QQ 桥接 `src/bridge.js`**
>
> 只装插件包、不动桥接，B7/B9 不会生效。下面是必须知道的特殊注意。

---

## B7 · 情绪上报（agent preset）

### 改了什么

在 `qq-chat` 和 `qq-chat-v2` 的 `agent.cordis.yml` 里，人格 prompt 增加：

```
【情绪：按明确语义上报，不猜】
- 当对方明确夸你、骂你、向你道歉、久别重逢、安慰你、或明确怪你时，
  先调用 feiyu_feel，kind 用 praised / insulted / apology / reunion / comforted / blamed，
  what 写对方原话（≤60 字）。
- 普通闲聊、玩梗、阴阳但听不出明确意图时，不要调用；不要自己猜 valence。
```

### 生效条件（缺一不可）

```
1. 该会话用的是 qq-chat 或 qq-chat-v2 preset
   —— 换别的 preset（自定义）要自己把这段 prompt 抄过去
2. 该会话能拿到 feiyu_* 工具
   —— qq-tool-restrict 的白名单已允许 `feiyu_` 前缀；
      如果改过白名单，确认 feiyu_feel 没被 restrict 掉
3. 改完 preset 后必须重启 QQ 桥接 + 重开该会话
   —— 已存在的 DSH 会话不会热更新 prompt
```

### 怎么确认真的生效

```
· 让群友明确夸一句 / 骂一句
· 看桥接日志里有没有 feiyu_feel 工具调用
· 看 feiyu_status 的 feel 计数是否 +1
· 看 mood 是否不再恒为“平静”
```

### 不要做的事

```
✗ 不要在桥接里用正则猜“这句话是不是夸/骂”，再用 valence 硬塞
  —— 工单明确要求“按明确语义、kind 显式”，不要文本猜情感
✗ 不要对每条普通闲聊都调 feiyu_feel
  —— 会把情绪刷成噪音，也会多花 token
✗ 不要只改插件、不改 preset
  —— 插件只提供工具，不会自己知道“该在什么时候感受”
```

### 特殊注意

- `feiyu_feel` 的 `kind` 是**显式语义**，优先于 `valence`；传了 `kind` 就不需要再猜数值。
- `what` 只写对方原话（≤60 字），不要把整段群聊贴进去。
- 如果对方只是玩梗/阴阳、没有明确意图，**不调用**；宁可少记，不要乱记。
- 这条依赖模型愿意调工具；如果模型一直不调，先检查 preset 是否真的加载、工具 schema 是否在会话里，而不是继续加 prompt。

---

## B9 · 会话轮换（bridge）

### 改了什么

`qq-bridge/src/bridge.js`：

```
· 创建/加载 agentToken 统一 48 位（randomBytes(24)）
· 旧 32 位 token 加载时升级，旧 token 留在脱敏集合
· 每个会话记录 sessionStartedAt / sessionTurns
· socialLoopTick 每 5 秒检查：
    超过 sessionRotateHours（默认 24h）
    或超过 sessionRotateTurns（默认 200 轮）
  → retireSession(key)：
      停掉旧 DSH 会话的活、轮换 agentToken、
      清映射、下一次消息/唤醒重建会话
· 交接靠大脑 wake / 记忆，不靠聊天历史
```

### 配置

`qq-bridge/config.json`：

```json
{
  "sessionRotateHours": 24,
  "sessionRotateTurns": 200
}
```

- 任意一个设 `0` = 关掉该项
- 两个都设 `0` = 完全不轮换
- 默认值：24 小时 / 200 轮

### 必须知道的副作用

```
1. 轮换会换 agentToken
   旧 token 立刻失效；还在用旧 token 的 MCP 调用会 403
2. 旧 DSH 会话会被停掉
   正在进行的 turn 可能被取消；这是预期行为，不是崩溃
3. 新会话没有旧聊天历史
   她靠 wake / 记忆接上；如果大脑没开、或 wake 没注入，会显得“断片”
4. 轮换计数只在 sendWakePromptV2 里 +1
   如果桥接走别的路径发送，轮数会少算；以 24h 兜底
5. 升级后第一次 tick 才给老会话记 sessionStartedAt
   不会立刻把所有人踢掉；24h 后才轮换
```

### 怎么确认真的生效

```
· 桥接日志出现：会话轮换：<key> 已运行 Xh / Y 轮，退役重建
· 轮换后下一轮输入 token 明显下降（新会话上下文短）
· feiyu_status / brain.json 不增长
· DSH 里旧 session 被归档，新 session 出现
```

### 回滚

```json
{ "sessionRotateHours": 0, "sessionRotateTurns": 0 }
```

重启桥接即可；已经轮换掉的旧会话不会自动恢复（历史在大脑里，不在 DSH 会话里）。

### 特殊注意

- **B9 只对 QQ 桥接生效**；DSH 桌面会话不走这套轮换。
- 轮换不是“删记忆”，记忆在 `brain/`；它只是换 DSH 会话，降低每轮上下文。
- 如果发现轮换后她“像失忆”，先查 `feiyu_wake` 是否注入、`dataDir` 是否指对，不要先关轮换。
- 200 轮是**唤醒次数**，不是消息条数；一个唤醒可能处理多条未读。
- `sessionStartedAt` / `sessionTurns` 存在 `sessions.json` 的 state 里；如果这个文件只读降级，轮换不会写回，重启后计时会重来。

---

## 一页检查清单

### B7

```
[ ] 用的是 qq-chat / qq-chat-v2（或已抄 prompt）
[ ] feiyu_ 前缀没被 qq-tool-restrict 挡
[ ] 改完 preset 重启了桥接 + 重开会话
[ ] 明确夸奖/辱骂时能看到 feiyu_feel 调用
[ ] 没有用正则猜情感
```

### B9

```
[ ] config.json 有 sessionRotateHours / sessionRotateTurns
[ ] 重启了桥接
[ ] 日志能看到“会话轮换”
[ ] 轮换后 token 48 位、旧 token 403
[ ] 轮换后 wake 正常、brain.json 不涨
[ ] 知道怎么回滚（两个都设 0）
```

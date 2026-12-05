# DSH 记忆补录（事故恢复模式）

用于这个恶性问题的后续处理：

```
DSH 里对话了，但旧适配器只注册工具，
没有自动 observe。
所以那段时间的聊天没有进 brain.json。
```

现在适配修好了，但**过去那段记忆不会自己回来**。  
这个工具从 DSH 自己的会话日志里，把真实用户消息补回鱼脑。

---

## 一、先明确：能补什么，不能补什么

### 能补

```
真实用户消息 → brain episode
时间戳保留
对每个人的互动次数 +N
来源标记 source=recovery
```

### 可选补

```
--rebuild-personality
  用这些消息重新匹配人设命题，补人格权重方向
  不是精确历史回放：它没有当时的情绪、关系、上下文
```

### 不能补

```
思维经验 / 原则 / 观点
  原因：DSH 日志只有最终回复，没有草稿 vs 终稿的差分
       没有差分就学不了，硬造就是假记忆

当时的情绪
  原因：日志没有 valence / kind
       不猜文本情绪，不伪造 PAD

当时的记仇 / 道歉 / 关系细节
  原因：日志只有文本，没有当时的判断
```

**这个工具只补“她经历过什么”，不补“她当时怎么想、怎么感觉”。**

---

## 二、先预览

```bash
node scripts/recover-dsh.mjs \
  --workspace "state/slang-agent" \
  --since 2026-11-01
```

默认是 `preview`，**不写任何东西**。

输出：

```
可补 N 条；扫描 X 条真实用户消息；跳过：范围 / 空 / 已存在 / 超上限
范围：...
前 10 条：...
```

### 参数

| 参数 | 说明 |
|---|---|
| `--workspace` | 只恢复这个 cwd 下的 DSH 会话，例如 `state/slang-agent` |
| `--match` | 只恢复 system prompt / title 含这个词的会话，例如 `小鲸鱼`、`辞辞`、`大肥鱼` |
| `--preset` | 只恢复某个 agent preset，例如 `qq-chat-v2`；读 session projection cache |
| `--since` | 起始日期 `YYYY-MM-DD` 或 ISO |
| `--until` | 结束日期（包含当天） |
| `--sessions` | 自定义 DSH sessions 根目录，默认 `~/.dsh/sessions` |
| `--package` | feiyu-brain 包目录；默认脚本的上一级 |
| `--data-dir` | 自定义 brain 数据目录；默认包配置 |
| `--brain-id` | 默认 `default` |
| `--who` | 补进来的“谁”，默认 `用户` |
| `--max` | 最多补多少条，默认 5000 |
| `--json` | 输出 JSON 报告 |
| `--no-dedupe` | 不按文本去重（不推荐） |

---

## 三、确认后补录

```bash
node scripts/recover-dsh.mjs \
  --workspace "state/slang-agent" \
  --since 2026-11-01 \
  --apply
```

写前自动备份：

```
brain.json.recovery-bak-YYYYMMDDTHHMMSS
thinking.json.recovery-bak-...
```

写后：

```
导入记忆 N 条；跳过 N 条；涉及 N 个人
```

---

## 四、要不要补人格权重

默认**不补**。

如果你觉得“那段时间她的人格也没长”，加：

```bash
node scripts/recover-dsh.mjs \
  --workspace "state/slang-agent" \
  --since 2026-11-01 \
  --apply \
  --rebuild-personality
```

它做的是：

```
每条用户消息 → observe(remember:false, evolve:true)
  → 只动 persona.units 权重
  → 不新增 episode
  → 不伪造情绪
```

**但这不是按当时时间精确回放**：  
它没有当时的 valence、关系、上下文，只能补“方向”。

---

## 五、回滚

备份后缀：

```
.recovery-bak-YYYYMMDDTHHMMSS
```

把备份改回原名即可：

```powershell
Copy-Item brain.json.recovery-bak-... brain.json
Copy-Item thinking.json.recovery-bak-... thinking.json
```

---

## 六、验证

补完让模型调：

```
feiyu_status
```

看：

```
记忆 经历 N / 印象 N / 卡片 N
```

再问一件那段时间的事：

```
你还记得我之前说过 xxx 吗？
```

如果 `【想到的】` 里出现补录内容，说明检索生效。

---

## 七、为什么不做“全量自动补”

```
1. DSH 日志里有大量系统上下文、项目指令、工具输出
   只取 source.kind=user 的真实用户消息
2. 不同会话的 cwd 不同，必须按 workspace 过滤
3. 已存在的记忆要按文本去重，避免重复
4. 思维/情绪无法可靠恢复，不能硬编
5. 写前必须备份，必须能回滚
```

**这是一个“有边界的事故恢复”，不是“把聊天记录倒进脑子”。**

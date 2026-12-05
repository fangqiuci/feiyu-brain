# feiyu-brain DSH 记忆补录包

用于修复这个问题造成的记忆缺口：

```
旧 DSH 适配只注册工具，没有自动 observe。
那段时间的聊天没有进 brain.json。
```

现在适配已修，但**过去的记忆不会自己回来**。  
这个包从 DSH 会话日志里，只取真实用户消息，补回鱼脑。

---

## 先预览

在解压目录运行：

```powershell
node .\recover-dsh.mjs `
  --package "C:\Users\你\.dsh\profiles\desktop\node_modules\feiyu-brain" `
  --workspace "state/slang-agent" `
  --match "小鲸鱼" `
  --since 2026-11-01
```

默认 **preview**，不写任何东西。

`--match "小鲸鱼"` 只会看 system prompt/title 里出现“小鲸鱼”的会话，避免把项目工作日志也补成鱼记忆。  
如果她的卡里没有这个词，换成 `--match "辞辞"` 或 `--match "大肥鱼"`，或者先不加 `--match` 看预览。

`--package` 指向你安装的 feiyu-brain 包目录。  
如果它在 `~/.dsh/profiles/desktop/node_modules/feiyu-brain`，直接复制上面即可。

---

## 确认后补记忆

```powershell
node .\recover-dsh.mjs `
  --package "C:\Users\你\.dsh\profiles\desktop\node_modules\feiyu-brain" `
  --workspace "state/slang-agent" `
  --since 2026-11-01 `
  --apply
```

写前自动备份：

```
brain.json.recovery-bak-YYYYMMDDTHHMMSS
thinking.json.recovery-bak-...
```

---

## 可选：补人格权重方向

```powershell
node .\recover-dsh.mjs `
  --package "C:\Users\你\.dsh\profiles\desktop\node_modules\feiyu-brain" `
  --workspace "state/slang-agent" `
  --since 2026-11-01 `
  --apply `
  --rebuild-personality
```

这是近似回放，不是精确历史：没有当时的情绪、关系、上下文。  
**思维经验和情绪不能从日志可靠恢复，不伪造。**

---

## 为什么只取 source.kind=user

DSH 会话日志里还有：

```
system prompt
runtime context
skill catalog
time context
工具输出
```

这些不是“用户说的话”，补进去只会污染记忆。  
脚本只取：

```js
r.type === 'user/message'
r.data.source.kind === 'user'
```

---

## 回滚

把 `.recovery-bak-...` 改回原名即可。

---

## 需要

```
Node 24+（DSH 自带运行时即可）
DSH 的 ~/.dsh/sessions 日志还在
```

日志被清掉就补不回来。

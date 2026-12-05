# feiyu-brain DSH 自动注入补丁

适用症状：

```
DSH 里装了 feiyu-brain，但模型只是按人设演鱼；
不会主动调用 feiyu_wake；
状态里没有【此刻的她】/【她的思维】；
feiyu_status 的宿主覆盖率一直是 0。
```

根因：

```
旧版 DSH 适配器只注册工具（inject = ['tools']），
没有把 wakeLine 自动注入 system prompt。
模型不调工具，脑子就没接上。
```

这个补丁只替换三个文件：

```
lib/dsh-plugin.mjs      DSH 自动注入
lib/chat.mjs            CLI / POST /chat 默认先 observe
adapters/universal.js    universal host 默认先 observe
```

DSH 部分做两件事：

```
用户消息进 inbox
  → 自动 observe

每一步组装 system prompt
  → 动态 section 调 wakeLine
  → 【脑内状态】进入 system prompt
```

**不会**改写用户消息历史；**不会**动 `brain.json` / `thinking.json` / 人设卡。

---

## 安装

### 方式 A：双击（推荐）

1. 解开 zip。
2. 双击 `apply-hotfix.cmd`。
3. 看到 `✔ 已替换`。
4. 完全退出 DSH，再重新打开；或至少开一个新会话。
5. 发一句消息，再让模型调 `feiyu_status`，看“宿主”那一行。

### 方式 B：PowerShell

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\apply-hotfix.ps1
```

如果自动找不到包：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\apply-hotfix.ps1 -PackagePath "C:\path\to\node_modules\feiyu-brain"
```

---

## 验证

发一句普通消息，然后看：

```
feiyu_status
```

应该出现：

```
宿主   观察 N / 唤醒 N / 学习 N（带草稿终稿 N） / 感受 N（带信号 N） / 思维注入 N
```

或者直接调：

```
feiyu_wake
```

应该返回：

```
【此刻的她】...
【想到的】...
【她的思维】...
```

### 注意

DSH 的“思考”面板显示的是模型自己的 CoT，不是 `thinking.json`。  
脑内状态进入的是 **system prompt**，不一定显示在“思考”里。  
判断有没有接上，看 `feiyu_status` 的宿主覆盖率。

---

## 回滚

安装脚本会在同目录备份：

```
dsh-plugin.mjs.bak-YYYYMMDD-HHmmss
```

把它改回 `dsh-plugin.mjs` 即可。

---

## 兼容性

```
DSH 0.2.2-rc.5 或更新
feiyu-brain 3.1.0 / 3.1.1 的文件结构
```

如果 DSH 版本太旧、没有 `systemPrompt` 服务，插件可能不激活——先升级 DSH。

---

## 不改什么

```
不改 profile 的 package.json
不改 cordis.patch.yml
不改 dataDir / roleDir
不改 brain.json / thinking.json / 记忆 / 人设卡
```

只替换上面三个代码文件。

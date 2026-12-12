# 唤醒分层：给宿主省缓存的两块

> 3.2.1 起新增 `wakeLayers()` / `hysteresisWindow()` / `WAKE_STABLE_SECTIONS`。
> 目的：让宿主把**不变的部分**放进 system 前缀、**每轮变的部分**放到尾部，缓存才能命中。

---

## 1. 为什么要有它

```
宿主的 prompt = system 前缀 + 历史 + 本轮输入
缓存是"前缀匹配"：system 第一个字变了，后面全按原价重算。
```

鱼脑的唤醒内容里，**人设和思维协议基本不变**，心情/念头/记忆每轮都变。
以前整段塞进 system，等于每轮把前缀打断一次。

`wakeLayers()` 把唤醒拆成两块：

```js
import { wakeLayers } from 'feiyu-brain'

const { stable, volatile } = wakeLayers('default', { who: '主人', text: '在吗' })
// stable   = 【此刻的她】…【她的思维】…        ← 放 system
// volatile = 【心情】【想到的】【手上的东西】… ← 放历史尾部或单独一条 system
```

`stable` 只在**换卡 / 学了新经验**时变；`volatile` 每轮都可能变。

---

## 2. 推荐拼法

```js
const { stable, volatile } = wakeLayers(id, cue)
const messages = [
  { role: 'system', content: hostSystem + '\n\n' + stable },   // 固定前缀
  ...hysteresisWindow(history, { keep: 8, max: 16 }),           // 滞回历史
  { role: 'system', content: volatile },                        // 每轮变化的尾部
  { role: 'user', content: userText },
]
```

### 为什么历史要用 `hysteresisWindow`

```
每轮都按"最近 8 轮"滑窗：前缀每轮都变 → 缓存永远命中不了
滞回：没超过 16 轮就一动不动；超过了一次裁到 8 轮，然后又能稳定 8 轮
```

```js
hysteresisWindow(messages, { keep: 8, max: 16 })
// 15 轮 → 原样返回
// 30 轮 → 裁到最近 8 轮
// 再跑一次 → 还是 8 轮（不重复裁）
```

---

## 3. 注意

- `stable` 里包含【她的思维】，她学到新经验时会变——这属于"极少变"，可以接受。
- 安装提示（首次唤醒那一次）在 `volatile` 里，第一次会话会多一段，之后就没了。
- 如果宿主没有缓存机制（本地模型 / 小模型），拆不拆都行，拆了也不亏。

---

## 4. 测试

```powershell
node scripts\test-prompt-layers.mjs
```

覆盖：稳定层只含人设+思维、易变层不重复人设、换人时稳定层不变、两层拼起来不漏段、滞回窗口不重复裁。

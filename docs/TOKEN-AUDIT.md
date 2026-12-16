# Token 暴涨审计（鱼脑/插件侧）

## 3.2.3 实测（2026-12-16）

- 3.2.3 full wake：703 字（budget 700 软上限）；stable 249 / volatile 514；short 197；budget 450 时 445。
- 当前鱼状态：memory 272、persona 176、coldStart 80、thinking 72、recent 38、hunger 27、body 24、mood 20、desire 19、self 15、bond 11。
- 本机 DSH 会话：685 轮 / 7852 请求；平均上下文 340k、峰值 849k；固定 48.8k/请求（system 18.2k + tools 30.6k）；18 次压缩。
- KV：cacheRead 3.520B / uncached input 22.4M；命中率 99.37%（最近 300 次 99.05%）。
- 鱼脑 snapshot：250 次，平均 640 字；总计 160k 字 ≈ 61.5k token；运行时上下文总计 341k 字。
- 3.2.3 省 token 后：memory 注入 272→171、coldStart 80→38、install 128→约55；full 实测 703→621 字。

> 结论：KV 命中已经很高，主要成本是会话历史、工具 schema、请求次数和工具结果；
> 鱼脑侧优先砍重复/低价值文本，不动记忆本体，不把动态思维放进稳定 system。
> reasoning effort 不默认调整：它直接换回答质量，属于用户按需取舍；本次没有强制降档。

> 先给结论：
>
> **鱼脑每步固定注入约 670 字，不会自己把会话撑到 50 万。**
> 真正会放大 token 的是：唤醒次数、DSH 会话历史、全部工具 schema、以及桥接侧共享原文。

---

## 1. 实测固定注入

当前 default 鱼：

```
identity       621 字
thinking        72 字
wakeLine(700)  670 字
```

折算中文约 **400~500 token / 次唤醒**。

这不是 50 万级，也不是每次翻倍的主因。

---

## 2. 插件侧热点排序

| 热点 | 何时发生 | 量级 | 处理 |
|---|---|---|---|
| **DSH 会话历史** | 每一轮都带 | 随轮数线性增长 | 宿主 compaction，不是鱼脑 |
| **23 个工具 schema** | 每次模型请求 | 固定但很大 | 只启用需要的工具 |
| **唤醒次数** | 桥接触发 | 每次 670 字 | 降概率 / 关提问 / batch 窗口 |
| **`feiyu_wake` 被模型再调一次** | 与 autoInject 叠加 | 多 670 字/次 | autoInject 开启时不要手动调 |
| **`feiyu_status`** | 模型主动查 | 2k~4k 字 | 只在诊断时调，不要每轮调 |
| **`feiyu_emotion` / `feiyu_mind`** | 主动调 | 中 | 模型按需调，不要习惯性调 |
| **`openai proxy`** | Coopanion/pet 每次请求 | 693 字 + 宿主历史 | 独立代理层，不影响 DSH |
| **QQ 共享原文** | 桥接每次唤醒 | 最多 2400 字 | `memorySharedText:false` 可关 |

---

## 3. 为什么“次数少但更贵”

截图里的数字：

```
昨天 427 次 86 元   ≈ 0.20 元/次
今天 142 次 50+ 元  ≈ 0.35 元/次
前天 732 次 35 元   ≈ 0.05 元/次
```

单次价格差 7 倍，说明不是单价变了，是**每次带的上下文和工具输出变了**。

常见来源：

```
1. DSH 会话历史没压缩，越聊越长
2. 每次唤醒都带记忆 / 原文 / 工具结果
3. 工具 schema 全量发送
4. 一次唤醒里模型多步调用工具，每步都带完整上下文
5. 唤醒频率被重置成“每条消息一次”
```

---

## 4. 鱼脑侧可控项

### 4.1 唤醒预算

```js
createBrain({ ... })
configure({ briefChars: 200 })      // 默认 300
wakeLine(id, cue, { budget: 450 })  // 默认 700
```

### 4.2 思维预算

```js
configure({ thinkingPolicy: 'compact' }) // 1 条动态规则
```

### 4.3 工具白名单

DSH 插件配置 `tools` 只保留实际用的：

```json
{
  "tools": ["status", "wake", "observe", "feel", "tick"]
}
```

工具 schema 是每轮固定成本，砍掉不用的最划算。

### 4.4 不要重复唤醒

```
autoInject: true
→ 不要再让模型调 feiyu_wake
```

`feiyu_wake` 是给手动注入宿主用的；DSH 已自动注入时再调就是双份。

### 4.5 诊断工具不要每轮调

`feiyu_status` / `feiyu_emotion` / `feiyu_snapshot` 是诊断，不是每轮上下文。

### 4.6 DSH profile 调参不在 npm 包里（但别漏）

npm 只装插件代码，不会改宿主的 `cordis.patch.yml`。DSH 用户要自己把这段合进 profile：

```yaml
compaction-basic:
  thresholdRatio: 0.6
  retainRatio: 0.1
  headroomTokens: 32768
  maxTokens: 4096
spill-policy:
  maxInlineTokens: 8000
tool-result-pruner:
  thresholdChars: 8000
  headChars: 4000
  tailChars: 1200
```

不应用这段，只修了“鱼脑不污染 system 前缀”那一半；宿主自己的长会话仍会膨胀。


---

## 5. 桥接侧可控项

```
wakeConfig.probability      随机唤醒概率
wakeConfig.triggers.question 提问是否唤醒
wakeConfig.batchWindowMs    攒消息窗口
wakeConfig.triggers.keywords 关键词数量
memorySharedText            是否带共享原文
```

推荐低成本档：

```
probability 0.03
question false
batchWindowMs 8000
memorySharedText false   // 只保留摘要
```

---

## 6. 最该先做的

1. **确认唤醒配置不被旧进程写回**（桥接 updatedAt 合并已加）
2. **只启用需要的工具**
3. **autoInject 开启时不要调 feiyu_wake**
4. **DSH 会话历史做宿主压缩，不要算到鱼脑**
5. **共享原文可关**

---

## 7. 一句话

**鱼脑固定注入只有 670 字；token 爆炸主要来自“唤醒次数 × 会话历史 × 工具 schema”，不是鱼脑每次多写了几百字。**

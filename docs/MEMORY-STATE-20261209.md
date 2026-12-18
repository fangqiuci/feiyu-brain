# 记忆系统现状（2026-12-09 16:30）

> 这份是"现在到底是什么样"的快照，不是规范。
> 规范看 `MEMORY-SYSTEM.md`，150 年规划看 `MEMORY-150Y.md`。

---

## 一、一张图

```
对话 / 事件
   │ observe()
   ├─ 噪声拒绝：只丢"带日期的系统块"和够长的系统标记（精度优先，不误杀真话）
   ├─ 去重：同 id，或同一个人 10 秒内同一句话
   ├─ 严重度：生气/羞辱类，expiresAt 从 90 天延长（hard 模式用；curve 模式忽略）
   ├─ 重要判定：近 21 天同话题 ≥3 次 → important + longTerm
   ▼
memory.episodes（活跃记忆，最多 5000 条）
   │
   ├─ 被检索命中 → recall()
   │     decayR = 1，decayAnchor = now（保鲜期重新从 14 天算）
   │     连续天数 +1；连续 15 天 → longTerm
   │
   └─ 每日 settle（curve 曲线模式）
         ├─ 0–14 天     R = 1.000   原文
         ├─ 90 天       R = 0.693   原文
         ├─ 180 天      R = 0.500   → 摘要（同人同天合一条）
         ├─ 1.6 年      R = 0.300   → 关键词（正文截 30 字）
         └─ 10 年       R = 0.220   → 墓地（forgotten + archive）
   ▼
years/YYYY.jsonl（原文只追加，永不删除；保存只清 0 字节文件）
```

---

## 二、当前参数

| 项 | 值 | 说明 |
|---|---|---|
| `ttlPolicy` | `curve` | 曲线模式；`hard` 三段模式保留兼容 |
| `curveGraceDays` | 14 | 前 14 天 R=1 |
| `curveHalfLifeDays` | 166 | 加上保鲜期 = 第 180 天转摘要（半年） |
| `curveGraveDays` | 3650 | 10 年进墓地 |
| `windowDays` | 3650 | 启动加载最近 10 年 |
| `compressDays` / `forgetDays` | 90 / 3650 | hard 模式用；curve 模式不拿来当遗忘点 |
| 检索预算 | 900 字 / 最多 10 条 | 条数是今天加的硬上限 |
| 唤醒记忆段 | 320 字 | `wakeLine` 里再截一次 |
| 活跃记忆上限 | 5000 条 | 只在批量导入时触发容量压缩 |
| 快照 | 每族 2 张 / 总 12 张 | 自动清理 |

---

## 三、各层寿命

| 层 | 寿命 | 存在哪 |
|---|---|---|
| 原文年档 | **永久** | `years/YYYY.jsonl`，只追加 |
| 活跃原文 | 约半年 | `brain.json` 的 `memory.episodes`（分片后只剩 recent） |
| 摘要 | 约半年–1.6 年 | 同上，`compressed: true` |
| 关键词 | 约 1.6–10 年 | 同上，`keywords: true`，正文 ≤30 字 |
| 墓地 | 10 年后 | `memory.forgotten`（最多 500 条）+ `archive.jsonl` |
| 人物印象 | 曲线，约 10 年 | `memory.impressions` |
| 卡片 | 10 年（蜕壳卡永久） | `memory.cards`，最多 30 张 |
| 事实 / 喜好 | 长期 | `memory.facts` / `taste` |
| 纲（gist） | 长期 | `memory.gists`，skill 主题 |
| 伞（umbrella） | 长期 | `memory.umbrellas` |
| 重要记忆 | 跨窗口加载 | 年档 `shards[y].important > 0` 的年份破例读入 |

---

## 四、检索怎么选记忆

一次 `retrieve(cue, memory)` 按车道拼，900 字 / 10 条封顶：

```
app        她玩过的软件/口味
card       卡片（蜕壳、阶段总结）
umbrella   人物伞 / 主题伞
gist       主题纲（词频）
person     这个人是谁、最近说过什么
keyword    关键词命中
keyword-episode  关键词命中的原经历
mood       同心情
recent     最近 7 天最情绪化的
weight     高权重命题
```

命中后：

```
条数 ≤10、总字数 ≤900
同 id / 同文本去重
clip 64 字
touchByIds 续命：decayR=1，decayAnchor=now
```

唤醒里再截到 320 字，进【想到的】。

---

## 五、她现在的真实数据（16:30）

```
活跃经历（年档）   166 条，全在 2026 年
brain.json 里      episodes 0（已分片，只剩 recent 30 的影子）
卡片              0（还没到第一批压扁：最早 2027-05 左右才满 180 天）
纲                3 条（人物纲「主人」+ 主题纲「插件」「记忆」；旧废纲已清）
伞                0
人物印象          3 个（主人 163 次 / 访秋辞 2 / 睡不醒 1）
fact / taste      0
墓地              0
memoryV2          shadow：claims 1、people 4、add 1 / noop 1
年档大小          2026.jsonl 约 166 行
brain.json        88 KB（含 recent 30 条备份）
```

**结论：她的 166 条经历现在全部是"原文 + R=1"，一条都还没进入曲线降级。**
第一批摘要大约在 2027 年 5 月出现（从 11-21 起算 180 天）。

---

## 六、今天动了什么

```
1. 10 年档：windowDays 3650；forgetDays 3650；卡/印象 TTL 跟着走
2. 曲线模式：ttlPolicy curve，14 天保鲜 + 166 天半衰 + 10 年墓地
3. 回合一响：recall 重置 decayR/decayAnchor（以前只续 expiresAt）
4. 重要记忆跨窗口：shards 记 important，窗口外年份破例加载
5. 修掉保存删年档：只清 0 字节文件（以前会烧掉窗口外年份）
6. 检索条数硬上限 10（预算之外再加一层）
7. 噪声正则改成精度优先：引用【当前时间】不再被吞
8. 主题纲加质量门槛：停用词 + 至少 2 人 / 同一人跨 3 天；旧废纲已快照后清掉
```

---

## 七、还没做 / 已知边界

```
· 150 年：档案索引 + 懒加载还没做；10 年窗口外只靠 readYear 手动翻
· 墓地：原文不删，但 10 年后默认不再参与检索
· 遗忘复活：年档里那行还在，重启后 loadBrain 会把它读回来（语义待定）
· memoryV2 仍是 shadow，claims 1 条，没进 active
· 曲线参数是拍板值（14/166/3650），没有按真实语料回测
```

---

## 八、想改哪里

```js
// 插件配置 cordis.patch.yml
ttlPolicy: curve
curveGraceDays: 14        // 保鲜期
curveHalfLifeDays: 166    // 半衰（+14 = 180 天转摘要）
curveGraveDays: 3650      // 墓地
windowDays: 3650          // 加载窗口

// 或者运行时
configure({ curveHalfLifeDays: 120 })   // 想更早模糊
```

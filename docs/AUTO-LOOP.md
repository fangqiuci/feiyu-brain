# 自循环 / 学习队列

DSH 插件在 `apply()` 时启动一次本地循环，每 60 秒跑：

```
pulse()          她自己冒念头
settleBrain()    每日结算（内部按天幂等）
22:00 后         当天日记素材写到 days/<日期>.md.digest.md
能力预设          douyin / bilibili / xiaohongshu / zhihu / weibo / music / book / game / browser
learn-queue       有“草稿 vs 实际发出”的差分就 learnTurn
```

不调模型，不阻塞进程（`setInterval(...).unref()`）。  
测试或不需要自循环时：

```
配置 autoLoop: false
或环境变量 FEIYU_DISABLE_AUTO_LOOP=1
```

## 学习队列

宿主把“模型原文 vs 实际发出去”写到：

```
<dataDir>/learn-queue.jsonl
```

每行：

```json
{"draft":"模型原文","final":"实际发出","scene":"场景","who":"对谁","model":"模型名"}
```

约束：

```
draft/final 必须不同
各自 ≤ 2000 字
坏行 / 相同行不会被删，留在文件里下次再试
单 tick 最多消费 80 条
```

消费后：

```
learnTurn(id, {draft, final, scene, who, model})
```

桥接/宿主侧只要写这个文件，插件会自动学；不需要模型自己调 `feiyu_learn`。

## 为什么不在桥接里直接调 learnTurn

桥接是另一个进程，加载不到插件实例。  
写队列文件是最稳的跨进程方式：桥接只管追加，插件负责消费和落盘。

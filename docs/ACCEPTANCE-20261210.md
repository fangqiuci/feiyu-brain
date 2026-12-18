# 3.2.1 新用户安装验收（2026-12-10）

> 对象：`feiyu-brain-3.2.1-internal.3`（从 zip 解压后的包）
> 方法：不碰真实数据，全部在临时目录里模拟"刚下载、还没有鱼"的新用户。

---

## 一、模拟的新用户路径

```
下载解压
 → 空数据目录
 → DSH 插件装好、第一次 status/wake
 → 自动出生默认卡「小鲸鱼」
 → 第一次 feiyu_init 换成自己的卡（零经历才允许）
 → 说三句话、感受一次、看她还记不记得
 → 日记 / 惦记 / 快照 / 结算 / 学习 / 日历 / 能力 / 思考
 → 7~14 天第一次蜕皮（模拟时间）
 → 半年转摘要、十年进墓地（模拟时间）
 → 关掉再开（重启）
 → 脑文件坏掉（.bak 恢复 / 双坏隔离）
 → 起 HTTP 边车、35 条路由
 → 纯 Node 宿主 import
```

## 二、验收脚本覆盖（87 项）

| # | 场景 | 关键断言 |
|---|---|---|
| 1 | 包完整性 | 版本 3.2.1、零依赖、Node≥20、DSH bundle、关键文件、无 node_modules/.git/state |
| 2 | 新装即用 | 空目录 status 自动出生、默认卡小鲸鱼、wake 有【此刻的她】【她的思维】 |
| 2b | roles/ 带卡 | 用户自己的卡被用上，不是默认小鲸鱼 |
| 2c | autoBirth:false | 不偷偷建脑，status/wake 明确提示没卡 |
| 3 | 第一次 init | 零经历新生儿替换默认卡；换完 wake 是新卡 |
| 4 | 第一天对话 | observe 去重、印象计数、feel、wake 记忆段、预算 ≤700 |
| 5 | 其余工具 | diary 写读、mind 期待、snapshot 存取、tick、learn、calendar、capability、think |
| 6 | 首蜕 + 曲线 | 3 天不蜕、20 天蜕一条「我以前……」、身份不动；90 天原文 / 400 天摘要 / 4000 天墓地 |
| 7 | 重启 | 经历/卡/印象/年档都还在 |
| 8 | 坏档 | .bak 恢复；双坏报 E_BRAIN_CORRUPT，不静默清空 |
| 9 | 边车 | 35 条路由；空目录 /status 明确 E_NO_CARD；/init 后可用；/chat 没模型 E_CHAT 不是 500 |
| 10 | 纯 Node | 放进 node_modules 后 import 能拿到 createBrain/wakeLine |
| 11 | 全工具/全路由 | 23 个工具 schema 完整、空参不 throw；35 条路由空参不 500/超时 |
| 12 | README | npm i / Node≥20 / 零依赖 / autoBirth / 老鱼不覆盖 / 3.2.1 与 3.1.10 口径 |

---

## 三、结果

```
新用户验收：87 / 87
连续 3 轮：全部通过
全量回归：23 个测试文件 × 3 轮，全部通过
decay-curve：26 项通过
```

## 四、这轮抓出来并修掉的问题

### 1. POST /chat 空 body 会卡到网络超时（真 bug）

```
新用户/宿主误发一个空 body：
  以前 → 进 chat()，可能等模型/网络，8 秒都不回
  现在 → 立即 E_ARGS：「要给 text 或 messages（空消息不调模型）」
回归：test-serve 38 项，/chat 空 body 直接 E_ARGS
```

### 2. 同一进程切 dataDir 会拿到上一条鱼（真 bug）

```
configure({dataDir}) 换了目录，但脑缓存没清：
  下一条鱼可能拿到上一条鱼的卡/记忆
现在：dataDir 变化就清空缓存
（单用户单目录不受影响；测试、多账号宿主会踩）
```

### 3. 边车 /status 不自动出生（不是 bug，是口径）

```
DSH 插件：autoBirth 默认开，第一次 status/wake 就出生
HTTP 边车：/status 明确回 E_NO_CARD，让你先 POST /init
这是两种入口的不同设计，不是坏了；
README 的「新装即用」指的是 DSH 插件，边车仍要 init。
```

## 五、已知边界

```
· 150 年：档案索引 + 懒加载还没做
· 墓地原文不删，10 年后默认不检索
· memoryV2 仍 shadow，claims 1 条
· 主题纲只做门槛，没做语义聚类
· 首蜕对老鱼是"补一次"
```

---

## 六、怎么复跑

```powershell
cd <解压后的包>
node scripts\acceptance-new-user.mjs
```

看到 `通过 87 项，失败 0 项` 即通过。

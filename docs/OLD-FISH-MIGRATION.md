# 老鱼怎么办：默认卡、换卡、导入记忆

> 结论先说：
> **2026-12-09 起，DSH bundle 默认配置会打开 `autoBirth`：新装用户不用先跑 `feiyu_init`——没有脑时第一次唤醒/看状态就自动出生默认卡「小鲸鱼」。**
> 直接调用插件 API（不经过 bundle 配置）时默认 `autoBirth:false`，不会因为一次 observe/消息被动出生；要完全禁止自动出生，在配置里写 `autoBirth: false`。
> **老鱼的脑永远不会被默认卡覆盖。**
> **老鱼 = 新鱼，新鱼 = 老鱼**：把老鱼的卡（或整个 `brains/<id>/`）导进新鱼就行；
> 导入卡会**覆盖新鱼的人设**，记忆带不带由你决定。

---

## 0. 新装就有默认卡（3.2.1 起）

```
没有 brain.json
  → 第一次唤醒 / 第一次 feiyu_status / 第一条消息
  → 自动出生「小鲸鱼」默认卡
```

不想要自动出生，在插件配置里关掉：

```yaml
feiyu-brain:
  autoBirth: false      # 回到老规矩：必须先 feiyu_init
```

有脑的老鱼不受影响：

```
有 brain.json → 直接加载它自己的卡，不会重新生成默认卡
```

**换成人话：** 新装即用；想换人设就把老鱼的卡导进来，导进来的卡覆盖新鱼的人设，记忆按你迁移的范围保留。

---

## 1. 先分清三件事

### 1.1 新鱼

```
没有 brain.json
```

自动出生（`autoBirth` 默认开）：

```
生成/使用默认卡 小鲸鱼
按默认卡出生
```

也可以不让她先出生：

```
第一次先喂 feiyu_init + cardText → 直接按你的卡出生
（不会先长出一只小鲸鱼再被覆盖）
```

### 1.2 老鱼

```
有 brain.json
```

哪怕 `roles/` 被删了，脑里还存着：

```
persona.cardText
roleCard
```

加载时直接用脑里的卡，**不会重新生成默认卡**。

### 1.3 换卡

```
脑还在
但想换一张人格卡
```

这走 **导入卡**，不是重新出生：

```
importRoleCard(id, cardText)
```

或者 HTTP：

```
POST /role
```

换卡会更新：

```
persona.units
persona.traits
persona.cardText
roleCard
self.style
```

不会清：

```
memory
affect
relation
vocab
diary
years/
```

---

## 2. 这轮加的老鱼保护

之前有一个危险路径：

```
createBrain({ id, cardText })
```

如果这个 `id` 已经有脑，旧代码会重新 `birth`，把人格和记忆覆盖掉。

现在改成：

```js
const existing = loadBrain(id);
if (!existing) {
  birth(...)          // 只有新鱼才出生
} else if (options.cardText && options.replaceCard) {
  importRoleCard(...) // 老鱼换卡必须显式 replaceCard
}
```

也就是说：

```
已有脑 + 传新卡
→ 默认什么都不做
→ 不会覆盖
→ 要换卡请用 importRoleCard / POST /role
```

HTTP `/init` 也加了同样的保护：

```
POST /init 带卡 + 目标 id 已有脑
→ 返回 existing: true
→ replaced: false
→ 不覆盖
```

新增：

```
hasBrain(id)      判断这条鱼是不是已有脑
POST /role        老鱼换卡，只换人格
```

---

## 3. 老鱼的数据到底有哪些

一条鱼不是只有一个 `brain.json`。

```
dataDir/brains/<id>/
  brain.json          人格、关系、情绪、最近记忆、计划、能力
  brain.json.bak      写前备份
  years/YYYY.jsonl    按年经历（完整历史）
  thinking.json       思维经验/原则/观点
  thinking.json.bak   思维备份
  archive.jsonl       压扁/遗忘的原文
  diary/              她写的日记
  snapshots/          brain 快照
  attachments/        附件（如果有）
```

另外：

```
roles/<名字>.md       人格卡文件
roles/<名字>.traits.json  精确特质覆盖（可选）
```

**重点：**

- `brain.json` 里的 `memory.episodes` 只是最近窗口。
- 完整历史在 `years/*.jsonl`。
- `snapshot` 只备份 `brain.json`，**不包含** `years/`、`thinking.json`、`diary/`。
- 要完整搬家，复制整个 `brains/<id>/` 目录，不要只复制 `brain.json`。

---

## 4. 老鱼导入人格卡

### 4.1 推荐：用 importRoleCard

```js
import { importRoleCard } from 'feiyu-brain';

importRoleCard('default', cardText, {
  name: '阿鱼',
  source: 'manual',
});
```

或者 HTTP：

```http
POST /role
{
  "id": "default",
  "cardText": "你是阿鱼。\n- 我嘴硬。\n- 我念旧。",
  "cardName": "阿鱼"
}
```

返回：

```json
{
  "ok": true,
  "name": "阿鱼",
  "units": 12,
  "previous": { "units": 10 }
}
```

### 4.2 换卡后会发生什么

```
人格命题换成新卡的
特质重新从新卡统计
卡原文换成新卡
冷启动指纹换新
旧的冷启动经验标记为 stale
```

不会：

```
清空记忆
清空关系
清空情绪
清空日记
清空年档
```

### 4.3 卡文件方式

如果不想调 API：

```
把新卡放到 roles/阿鱼.md
确保 current-role.json 指向它
重启/重新加载
```

注意：

```
已有脑不会因为 roles/ 里多了一张卡就自动换卡
需要显式选择/导入
```

---

## 5. 老鱼导入记忆

### 5.1 从别的系统导经历

```js
import { importEpisodes } from 'feiyu-brain';

importEpisodes('default', [
  { at: 1760000000000, who: '老爹', what: '今天一起吃饭', feel: '开心' },
  { at: 1760003600000, who: '阿肥', what: '群里聊了游戏', feel: '一般' },
], { source: 'import' });
```

规则：

```
at 保留历史时间
who / what / feel / mood / app / platform 尽量带
同人同话会去重
导入后更新 impressions
不覆盖已有经历
```

### 5.2 从文件迁移

```js
migrateMemory('default', {
  text: '...jsonl 或 json...',
  format: 'jsonl',
  dryRun: true,
});
```

先 `dryRun: true` 看报告：

```
parsed      解析到多少
duplicated  重复多少
willImport  实际会导多少
span        时间范围
```

确认后再 `dryRun: false`。

HTTP：

```http
POST /migrate
{
  "id": "default",
  "text": "...",
  "format": "jsonl",
  "dryRun": true
}
```

### 5.3 导入日记

```js
importDiary('default', [
  { date: '2026-12-01', text: '今天她第一次自己写了日记。' },
], { overwrite: false });
```

默认不覆盖已有日期。

### 5.4 导入情绪词表

```js
importVocab('default', [
  { word: '委屈', pad: [-0.6, 0.3, -0.7], sources: ['旧脑', '迁移'] },
]);
```

或者老鱼一次性补基础词：

```js
seedVocab('default');
```

### 5.5 完整包

```js
const pack = exportPack('default');
importPack(pack, { id: 'new-id', keepMemory: true });
```

注意：

```
importPack 会 birth 目标 id
→ 适合搬到新 id / 新宿主
→ 不要拿它覆盖一个已经有脑的老鱼
```

完整恢复用：

```js
importBrain(data);
```

这是**整档替换**，先备份。

---

## 6. 正确迁移顺序

### 从旧版鱼脑升级

```
1. 备份整个 brains/<id>/
2. 保留 id 不变
3. 启动新版本
4. ensureBrain 加载旧档
5. 不会生成默认卡
6. 需要换卡 → importRoleCard
7. 需要补记忆 → importEpisodes / migrateMemory
8. tick 一次
9. 看 status
```

### 从别的系统搬过来

```
1. 先导人格卡 → importRoleCard
2. 再导经历 → importEpisodes
3. 再导日记/词表
4. tick 一次，让卡片/纲/伞生成
5. 看 status：经历/印象/卡片/情绪
```

### 换人格但保留记忆

```
1. 备份
2. importRoleCard 新卡
3. 旧冷启动经验自动 stale
4. 记忆/关系/情绪保留
5. 如果不想保留旧人格痕迹 → 新建一个 id，不要覆盖老鱼
```

---

## 7. 什么会覆盖，什么不会

| 操作 | 人格 | 记忆 | 关系/情绪 | 思维 |
|---|---|---|---|---|
| 新鱼默认卡 | 新建 | 空 | 空 | 空 |
| `ensureBrain` 老鱼 | 保留 | 保留 | 保留 | 保留 |
| `importRoleCard` | **替换** | 保留 | 保留 | 冷启动经验 stale |
| `importEpisodes` | 保留 | **追加** | 保留 | 保留 |
| `importDiary` | 保留 | 保留 | 保留 | 保留 |
| `importPack` 到新 id | **替换** | 替换/合并 | 替换 | 不包含 |
| `importBrain` | **整档替换** | **整档替换** | **整档替换** | 不包含 |
| `snapshot/restore` | 恢复 brain | 最近窗口 | 恢复 | 不包含 |

---

## 8. 常见问题

### Q：插件会自己生成一个新人格吗？

会，但只在**没有脑**的时候，而且不会覆盖已有脑。

```
没有 brain.json → autoBirth 开 → 出生默认卡「小鲸鱼」
有 brain.json   → 加载脑里的卡，不会重新生成
autoBirth:false → 回到"必须先 feiyu_init"
```

### Q：我想把老鱼搬到新装的环境，会打架吗？

不会，**老鱼 = 新鱼**：

```
最省事：把整个 brains/<老id>/ 复制到新 dataDir 的 brains/<新id>/
         （人格 + 记忆 + 年档 + 思维 + 日记一起过去）
只换人设：POST /role 或 importRoleCard(cardText)
           → 新鱼的人设被老鱼的卡覆盖，记忆保留新鱼自己的
```

导入卡 = 覆盖人设，不清记忆；要连记忆一起搬，就复制目录或用 `importPack`（新 id）。

### Q：老鱼的卡文件丢了怎么办？

脑里还有：

```
persona.cardText
roleCard
```

`ensureBrain` 会用它。

不会因为 `roles/` 空了就换默认卡。

### Q：换卡会不会把记忆清掉？

不会。

`importRoleCard` 只改人格相关字段，不动 `memory`、`affect`、`relation`、`vocab`。

### Q：旧人格的冷启动经验怎么办？

换卡后：

```
旧冷启动经验 → stale
```

不再当作“她”的当前倾向，但历史还在。

### Q：`snapshot` 能当完整备份吗？

不能。

它只存 `brain.json`。

完整备份请复制：

```
brains/<id>/
```

包括 `years/`、`thinking.json`、`diary/`、`archive.jsonl`。

### Q：老鱼能直接导入别人的记忆吗？

能，但先想清楚：

```
那是“她经历过”，还是“你希望她记得”？
```

两者在鱼脑里都叫 episode，但语义不同。  
建议给导入经历打：

```
source: 'import'
```

并在 `what` 里写清楚来源。

---

## 9. 一句话

**新装自动长默认卡；有脑的鱼永远先加载自己的脑。**

**老鱼 = 新鱼**：搬卡就覆盖人设，搬目录就连记忆一起搬。

**换卡用 `importRoleCard` / `POST /role`，不要用 `createBrain` 重新出生。**

**记忆可以导，但 `snapshot` 不是完整备份，完整搬家要复制整个 `brains/<id>/`。**

# memU → feiyu-brain 记忆迁移

> 结论：**能导，但不是把一段段文字硬倒进去。**
> memU 是“记忆文件/片段库”，鱼脑是 episode + 卡片 + 印象 + 命题权重。
> 所以这里做一层字段映射：能保留的保留，不能保留的说清楚，不伪造。

---

## 1. 为什么不能直接倒

memU：

```
memu_recall_files        文件（name / description / content / track）
memu_recall_file_segments 文件切片（text / embedding）
memu_resources           资源（url / local_path / caption）
```

鱼脑：

```
episode  谁、什么时候、说了什么、当时心情
card     旧事压扁后的卡片
gist/伞  人物关系层
persona  命题权重
```

两者不是同一张表：

```
硬倒文本 → 只剩句子，时间和来源全丢
```

这个导入器做的就是：

```
memU 文件/片段
→ 带时间、来源 id、track、分数/权重的 episode
→ 再交给鱼脑的卡片/记忆流程
```

---

## 2. 能保留什么

| memU 字段 | 鱼脑字段 | 说明 |
|---|---|---|
| `id` | `sourceKey` / `memu.id` | 重复导入靠它去重 |
| `created_at` / `updated_at` | `at` | 原时间，不会“搬进来就过期” |
| `name` / `track` | `memu.name` / `memu.track` | 保留来源文件 |
| `description` / `content` / segments | `what` | 长内容切成 <=140 字 |
| `score` / `weight` / `confidence` | `weight` | 0..1，进检索的“高权重”通道 |
| `important` / 高权重 | `important` | 不因时间久被轻易压掉 |
| `who` / `speaker` / `sender` | `who` | **源里有才保留** |
| 记忆文件/片段 | `source='import'` | 不按新经历老化 |

### 不能保留什么

```
1. 人格命题权重
   memU 没有鱼脑的 unit/weight，无法还原。
   要保留人格，请导人格卡（importRoleCard / POST /role）。

2. 旧情绪
   memU 没有当时的 PAD/激素；不伪造。
   导进来的 episode 情绪值默认 0。

3. 说话人
   当前 memU schema 没有 who；不会把文件名当人。
   如果整批都属于同一个人，用 --who 显式指定。
```

---

## 3. 准备

### 先备份

```
复制整个 dataDir/brains/<id>/
```

不是只复制 `brain.json`。

### 找 memU 数据库

本地 memU 默认：

```
~/.memu/memu.sqlite3
```

或以 `~/.memu/config.env` 里的 `MEMU_DB` 为准。

### 如果只有 JSON 导出

支持：

```json
[
  {
    "id": "mem-1",
    "text": "老爹周五一起吃饭",
    "who": "老爹",
    "created_at": "2026-11-01T12:00:00Z",
    "weight": 0.82,
    "track": "memory"
  }
]
```

也接受：

```
{ "memories": [...] }
{ "results": [...] }
{ "recall_files": [...] }
{ "data": [...] }
```

---

## 4. 先 dry-run

```bash
node scripts/import-memu.mjs \
  --db ~/.memu/memu.sqlite3 \
  --id default \
  --data <dataDir> \
  --who 老爹
```

默认就是 dry-run，不写入。输出：

```json
{
  "episodes": 123,
  "people": 4,
  "names": ["老爹", "阿肥"],
  "weighted": 120,
  "important": 8,
  "missingWho": 0,
  "span": { "from": "...", "to": "..." }
}
```

重点看：

```
episodes    会生成多少条
missingWho  有多少条没说话人（不会伪造）
span        时间范围对不对
```

---

## 5. 确认后写入

```bash
node scripts/import-memu.mjs \
  --db ~/.memu/memu.sqlite3 \
  --id default \
  --data <dataDir> \
  --who 老爹 \
  --apply
```

重复执行：

```
同一个 memU id 的 sourceKey 已存在 → 跳过
不会因为导入两次长两遍
```

---

## 6. JSON 方式

```bash
node scripts/import-memu.mjs \
  --json memu-export.json \
  --id default \
  --data <dataDir> \
  --who 老爹 \
  --apply
```

---

## 7. 导入后

```
1. 跑一次 feiyu_tick / settle
   让卡片、纲、伞按新经历生成
2. 看 status
   经历 / 印象 / 权重是否上来
3. 发一次唤醒
   高权重旧事会进“weight”检索通道
```

---

## 8. 常见问题

### Q：为什么导入后人格没变？

memU 只有记忆，没有人格命题。

人格请单独导卡：

```
importRoleCard / POST /role
```

### Q：为什么有些条目的 who 是空的？

因为 memU schema 里没有“谁说的”。

不会拿文件名或 `user_id` 冒充说话人。  
如果整批都是同一个人，用 `--who` 明确指定。

### Q：权重为什么不是原来的“人格权重”？

memU 的 score/weight 是记忆条目分数，不是鱼脑命题权重。

导入器把它存成 episode 的 `weight`，用于：

```
重要记忆标记
高权重检索通道
```

它不会直接改人格。

### Q：能导 skill track 吗？

会作为一个 episode 导进来，保留：

```
memu.track = 'skill'
```

但不会自动变成鱼脑的“思维原则”。

### Q：Node 版本不够？

SQLite 读取需要 Node >= 22.5（`node:sqlite`）。  
旧 Node 请先从 memU 导出 JSON，再用 `--json`。

---

## 9. 一句话

**memU 不能“整库复制”，但可以“带上下文迁入”：时间、来源 id、track、分数、说话人（有就留）都保留，长内容切条，重复导入去重；人格卡另导。**

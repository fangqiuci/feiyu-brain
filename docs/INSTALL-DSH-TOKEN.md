# 安装后：DSH 省 token 的宿主侧配置

> 这是一项**可选的省 token 设置**：限制 DSH 长会话和大工具输出，减少重复上下文。
> 它不改鱼脑记忆、人格、情绪，也不改变她说什么；只是让宿主少把旧上下文/大输出反复塞进模型。
> npm 包只能自动生效“鱼脑注入”那一半；DSH profile 的 compaction/spill/pruner 属于宿主配置，**不会随 npm 包自动改写**。

## 1. 先看当前状态

在 `feiyu-brain` 包目录执行：

```powershell
node scripts/apply-dsh-token-profile.mjs status
```

输出：

```json
{
  "profile": "C:\\Users\\Admin\\.dsh\\profiles\\desktop",
  "managedBlock": false,
  "entries": {
    "compaction-basic": { "present": true, "values": { "thresholdRatio": "0.6", "retainRatio": "0.1" } },
    "spill-policy": { "present": true, "values": { "maxInlineTokens": "8000" } },
    "tool-result-pruner": { "present": true, "values": { "thresholdChars": "8000" } }
  },
  "existingCompaction": true,
  "safeToApply": true
}
```

- `present: true`：profile 里已经有这条 entry，脚本会**就地改**它管的几个键。
- `present: false`：没有这条 entry，apply 时会追加一个托管块。
- `safeToApply` 现在恒为 `true`：3.2.1 起不再拒绝已有配置，改成原地改 + 备份 + 回读校验。

## 2. 一键应用

```powershell
node scripts/apply-dsh-token-profile.mjs apply --dry   # 先看会改什么，不落盘
node scripts/apply-dsh-token-profile.mjs apply         # 真写
```

它会：

```
先备份 cordis.patch.yml（.bak-feiyu-token-<时间>）
已有 entry → 只改脚本管的键，其它字段和注释原样保留
没有 entry → 追加一个带 BEGIN/END 的托管块
写完回读校验；对不上自动还原并报错
不碰 brain.json
```

回退：

```powershell
node scripts/apply-dsh-token-profile.mjs revert        # 删托管块
# 就地改的值：用 apply 生成的 .bak-feiyu-token-* 还原
Copy-Item "cordis.patch.yml.bak-feiyu-token-2026-12-09T..." "cordis.patch.yml"
```

## 3. 它到底改哪几个键

```yaml
- id: compaction-basic
  config:
    thresholdRatio: 0.6
    retainRatio: 0.1
    headroomTokens: 32768
    maxTokens: 4096

- id: spill-policy
  config:
    maxInlineTokens: 8000

- id: tool-result-pruner
  config:
    thresholdChars: 8000
    headChars: 4000
    tailChars: 1200
```

DSH 的 `config` 是整块替换，不是深合并；所以脚本只动上面这些键，别的键（比如你自己加的）一律保留。

改后重启 DSH。

## 4. 验证

```powershell
node scripts/apply-dsh-token-profile.mjs status
```

应该看到 `compaction-basic` 的 `thresholdRatio` 是 `0.6`、`spill-policy` 的 `maxInlineTokens` 是 `8000`、`tool-result-pruner` 的 `thresholdChars` 是 `8000`。

脚本自带自检：

```powershell
node scripts/test-token-profile.mjs
```

## 5. 不配会怎样

```
鱼脑注入：仍然正常，3.1.10 的注入修复仍生效
宿主长会话：不会被这一半收紧
```

所以不配不会弄坏鱼，只是省 token 少一半。

## 6. 给安装助手的说明

如果你是被用户叫来安装的助手，请：

1. 先跑 `status`；
2. 已有配置也可以直接 `apply`（就地改，不吞字段，写前备份、写后回读）；
3. 改前想留手工备份就自己再 `Copy-Item` 一份；
4. 不要改 `brain.json`；
5. 不要动 `.feiyu-brain/state` 里的记忆；
6. 告诉用户这一步是**可选的宿主优化**，不影响鱼的人格和记忆。

---

## 7. 唤醒间隔（QQ 桥接侧，和 compaction 配套）

两个东西管的是不同维度：

```
compaction（上面 1~4 节）  每次带多少上下文
唤醒间隔（这一节）         她多久醒一次去看群
```

频次 × 单次体积 = token 消耗，所以两个都要调，不能只调一半。

```powershell
# 在 qq-bridge 目录
node scripts/apply-wake-profile.mjs status          # 当前值 vs 推荐值
node scripts/apply-wake-profile.mjs apply --dry     # 只看计划
node scripts/apply-wake-profile.mjs apply --yes     # 写推荐值（自动备份 + 回读校验）
node scripts/apply-wake-profile.mjs revert          # 用最近一次备份还原

# 只改一项，其余不动
node scripts/apply-wake-profile.mjs apply --yes --sleep-min 600000
```

管的键只有这些（不碰人格、群规则、发送策略）：

```
sleepMinMs / sleepMaxMs      两次唤醒之间的等待区间
maxWakePerHour / maxWakePerMinute   唤醒频率上限
batchWindowMs                合并消息的窗口
```

---

**一句话：插件负责注入那一半；DSH profile 这一半需要用户/安装助手显式配置，不自动改宿主。**

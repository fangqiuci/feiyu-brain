# DSH 插件市场条目与刷新

> 这张页是给维护者看的：市场条目在哪里、什么时候刷新、为什么还显示旧版本。
> 市场仓库条目模板：`market/fangqiuci__feiyu-brain.yml`。

## 1. 市场读什么

市场不是从本仓库的 `market/*.yml` 直接读，而是从市场仓库里的条目读取：

```
awesome-dsh-plugin/data/plugins/fangqiuci__feiyu-brain.yml
```

条目本身**不写死版本号**（版本由市场按仓库 / npm 的最新版本渲染）。
所以常规发版只需要：

1. 更新本仓库 `package.json` 的 `version`
2. 更新本仓库 `market/fangqiuci__feiyu-brain.yml` 里的说明/工具数（有变化时）
3. npm 发布对应版本（如发布）
4. 打 GitHub tag / Release（如发布）

## 2. 为什么市场还显示旧版本

先确认源头已经是新的：

```bash
# npm 最新版本
npm view feiyu-brain version

# GitHub 最新 tag
git ls-remote --tags https://github.com/fangqiuci/feiyu-brain.git
```

如果源头已经是新版本，市场还旧：

- 市场有索引缓存，等索引刷新；
- 或到市场仓库对应条目提交一个空更新 / 修正 PR；
- 如果文件名或仓库 topic 不对，条目不会刷新：
  - 文件名必须是 `fangqiuci__feiyu-brain.yml`（双下划线）
  - 仓库要有 `dsh-plugin` topic
  - `package.json` 要有 `dsh.bundle.patch`

## 3. 第一次进市场

1. 复制 `market/fangqiuci__feiyu-brain.yml` 到市场仓库 `data/plugins/`，文件名保持双下划线。
2. 确认 `url`、`name`、`category: memory`、描述与工具数正确。
3. 仓库创建满 1 天、打好 `dsh-plugin` topic 后提 PR。
4. 首次贡献可能需要人工放行；CI 会在条件满足后自动重跑。

## 4. 更新市场描述

目前市场描述是 3.2.2 / 25 个工具/ 五行记忆等，不是 3.3.1 未发布内容。
**未发布的功能不要写进市场条目**，否则市场会宣传一个还不存在的版本。

发布 3.3.1 时再同步：

```
工具数 23→25（virtue/fantasy）→ 如发布 3.3.1 仍 25
描述补：自我想象、思维反馈、冷启动、反例、自动回放
版本号：市场自动渲染，不在 yml 写死
```

## 5. 常见错误

| 现象 | 原因 |
|---|---|
| 市场还是旧版本 | 索引缓存；或 npm/GitHub 源头未更新 |
| 条目没出现 | 文件名不是双下划线 / 仓库不足 1 天 / 缺 `dsh-plugin` topic |
| 安装后更新不了 | `package.json` 缺 `dsh.bundle.patch` 或 `cordis.patch.yml` |
| 版本号不对 | 市场按最新版本渲染，条目里不要写死 `version` |

## 6. 本仓库文件

- 条目模板：`market/fangqiuci__feiyu-brain.yml`
- 本地市场元数据：`market/feiyu-brain.market.json`
- 安装/发布说明：`docs/INSTALL-DSH-TOKEN.md`、`docs/PUBLISH.md`

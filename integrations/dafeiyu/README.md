# 大肥鱼桌面版 · 集成说明

## 一、装成他们的 DSH 插件（推荐）

1. 把 `npm pack` 出来的 tgz（文件名形如 `feiyu-brain-<版本>.tgz`）拷到：

```
<大肥鱼>\data\profiles\work\feiyu-brain-<版本>.tgz
```

2. 改 `data/profiles/work/package.json`：

```json
{
  "dependencies": {
    "feiyu-brain": "file:./feiyu-brain-<版本>.tgz"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "dshmarket",
        "dsh-pet",
        "dafeiyu",
        "feiyu-brain"
      ]
    }
  }
}
```

3. 让 profile 装依赖（二选一）：

```bash
# 有 pnpm
cd <大肥鱼>/data/profiles/work && pnpm install

# 没有 pnpm / 离线
# 直接把 tgz 解压成 node_modules/feiyu-brain
tar -xzf feiyu-brain-<版本>.tgz -C node_modules && mv node_modules/package node_modules/feiyu-brain
```

4. 重启大肥鱼。她的模型会多出 **22 个** `feiyu_*` 工具（默认 kernel 模式；要开 `feiyu_app` 就把插件配置 `mode: full`，共 23 个）。

5. 数据目录显式指到他们包内（不要用默认的 `~/.feiyu-brain`）：

```yaml
# 在 profile 的 cordis.patch.yml 或插件配置里
feiyu-brain:
  brainId: dafeiyu
  dataDir: <大肥鱼>/data/feiyu-brain
  roleDir: <大肥鱼>/data/feiyu-brain/roles
```

## 二、只想用他们的本地模型（不装插件）

```bash
npx feiyu ask "在吗" --provider=anshun --model=mai_replier_9b_v3
```

默认地址 `http://127.0.0.1:8200/v1`（他们 `lib/replier/config.js` 里的实际默认）。
先确认模型服务在跑：

```bash
curl http://127.0.0.1:8200/v1/models
```

## 三、要让思维影响他们的主链

旁挂插件不会改 dafeiyu 的 system prompt。需要他们在组装 prompt 的地方加：

```js
import { wakeLine } from 'feiyu-brain';
const wake = wakeLine('dafeiyu', { who, text }, { model: 'mai_replier_9b_v3' });
req.system_prompt += '\n\n' + wake;
```

详见 [docs/ANSHUN.md](../../docs/ANSHUN.md)。

## 注意

- `bundles` 和 `cordis.patch.yml` 二选一，别都写（会重复 entry）
- 别把数据写进他们 `data/` 根（他们有清理个人数据的工具）
- 本地 9B 别并发跑两份



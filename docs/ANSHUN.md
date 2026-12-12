# 接安顺「大肥鱼」桌面版

> 基于他们给的 `大肥鱼-除模型外清点.md` + `大肥鱼-除模型-代码.zip` 实际读过代码后的结论。

## 他们是什么

```
大肥鱼 4.2.0
├── resources/dsh            DSH 运行时（Electron 桌面）
├── data/profiles/work       DSH profile
│   ├── package.json         bundles: dsh-base / dsh-web-app / dshmarket / dsh-pet / dafeiyu / …
│   └── node_modules/dafeiyu 他们自己的插件（id: fish-soul），约 4000 文件
├── plugins/                 两个市场插件
└── data/…                   会话、记忆、账号、模型
```

**结论：他们不是“另一个模型 API”，而是“DSH + 一个巨大的 dafeiyu 插件”。**

**他们的本地模型**（`lib/replier/config.js`）：

```
baseUrl  http://127.0.0.1:8200/v1     ← OpenAI 兼容（本地 medium-engine）
model    mai_replier_9b_v3
apiKey   可空
maxTokens 256
```

**8201 是视觉服务，8200 才是本地模型。**我们 `anshun` 适配器的默认值已经改成 8200/v1。

---

## 三种接法（按侵入性排序）

### 方式 A：插件旁挂（他们不改聊天代码）

把我们当成**同 profile 里的第二个插件**：

```json
// data/profiles/work/package.json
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
        "dafeiyu",
        "feiyu-brain"
      ]
    }
  }
}
```

**把 tgz 放到 `profiles/work/` 下，重启。**
她的模型立刻多出 22 个 `feiyu_*` 工具（kernel；full 模式 23 个：记忆、情绪、思维、计划、星图）。

**配置建议：**

```yaml
# 不要用默认 dataDir（会落到 ~/.feiyu-brain）
dataDir: <大肥鱼>/data/feiyu-brain
roleDir: <大肥鱼>/data/feiyu-brain/roles
brainId: dafeiyu
```

**注意：** `feiyu-brain` 的 `cordis.patch.yml` 和 `bundles` 二选一，两个都写会重复 entry。

### 方式 B：模型层（他们不用插件，只借模型）

```bash
npx feiyu serve --port 7788
# 另一个终端
npx feiyu ask "在吗" --provider=anshun --model=mai_replier_9b_v3
```

**默认就打 `http://127.0.0.1:8200/v1`**，他们的桌面版开着就能用。
适合“在我们自己的客户端里用他们的本地模型”，不适合替他们的 QQ/B 站聊天主链。

### 方式 C：深度注入（要让思维影响他们的回复，需要他们改一处）

**旁挂插件只能让模型“主动调工具”，不会自动改变 dafeiyu 的 system prompt。**
要真正把【她的思维】塞进他们每一轮回复，得在他们的 prompt 组装处加一行：

```js
// dafeiyu/lib/llm.js 或 replier 组装处
import { wakeLine } from 'feiyu-brain';

const wake = wakeLine('dafeiyu', { who, text }, { model: 'mai_replier_9b_v3' });
req.system_prompt = (req.system_prompt ?? '') + '\n\n' + wake;
```

**这是唯一能让思维层覆盖他们主链的方式；改动一行，但必须他们同意。**

---

## 能直接给的产物

```
integrations/dafeiyu/README.md       安装步骤
integrations/dafeiyu/cordis.patch.yml.example   手工挂载示例
docs/ADAPTERS.md                     provider=anshun 用法
```

## 不建议做的

- **不要**把我们的 `brain.json` 写进他们的 `data/` 根：他们有 `clean-tokens`、`clean-personal-data` 工具，会误删。
- **不要**同时跑两个本地模型：`mai_replier` 是 9B 本地模型，并发会互相拖慢。
- **不要**在没确认 8200 端口的情况下把 `anshun` 设成默认生产模型；先 `curl 127.0.0.1:8200/v1/models` 确认。



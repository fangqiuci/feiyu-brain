# 接别的模型（模型适配层）

脑子不绑定任何一家模型。适配器只做两件事：**把她的状态发过去、把文字拿回来**；注入和学习由脑子负责。

## 一家一张表

| provider | 接谁 | 默认地址 | 密钥变量 |
|---|---|---|---|
| `openai` | ChatGPT，以及**一切 OpenAI 兼容端点**（vLLM / Ollama / LocalAI / 自建网关） | `https://api.openai.com/v1` | `OPENAI_API_KEY` |
| `claude` | Anthropic Claude（Messages） | `https://api.anthropic.com` | `ANTHROPIC_API_KEY` / `CLAUDE_API_KEY` |
| `gemini` | Google Gemini（generateContent） | `https://generativelanguage.googleapis.com` | `GEMINI_API_KEY` / `GOOGLE_API_KEY` |
| `qwen` | 通义千问（DashScope 兼容模式） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `DASHSCOPE_API_KEY` / `QWEN_API_KEY` |
| `anshun` | 安顺本地 medium-engine（OpenAI 兼容） | `http://127.0.0.1:8200/v1` | `FEIYU_ANSHUN_API_KEY`（可空） |
| `generic` | 任何自研接口：自定义 URL + JSON 模板 + 响应路径 | 无 | 可选 |

## 三条用法

### 1. 命令行（最快验证）

```bash
npx feiyu providers
npx feiyu ask "在吗" --provider=openai --model=gpt-4o --who=老爹
```

### 2. HTTP（任何语言）

```bash
curl -X POST http://127.0.0.1:7788/chat \
  -H 'content-type: application/json' \
  -d '{"id":"default","who":"老爹","text":"在吗","provider":"qwen","model":"qwen-plus"}'

curl http://127.0.0.1:7788/adapters   # 看这台机器能接哪些
```

**key 不落盘**：请求里带 `apiKey`，或宿主进程环境变量里给。

### 3. 代码

```js
import { chat } from 'feiyu-brain/lib';
const r = await chat('default', {
  who: '老爹', text: '今天累死了',
  provider: 'claude', model: 'claude-sonnet-4-5',
  final: '谁惹的？',        // 宿主改过她的原话时传，会触发学习
});
console.log(r.text, r.learned); // recorded / skipped_no_draft / null
```

## 思维层怎么带过去

`chat()` 调的是 `wakeLine(id, ..., { model })`，所以 **3.0.0 的思维经验会自动进 system prompt**，不用宿主操心：

```
【她的思维】
· 第一句先接情绪（别上来就讲道理）
· 说完就停，别总结
```

**换模型时**：`chat()` 会把 `model` 传进脑里，模型名一变，剖面自动标 stale，下一轮唤醒出现【换模型了】。

## 安顺（大肥鱼桌面版）

- 下载页：`http://download-182-92-198-110.sslip.io/`
- 现状：Windows 桌面程序，数据在包内 `data/`，自带本地视觉 **Qwen3-VL-4B**，视觉服务端口 **8201**
- **8200 是本地模型（`mai_replier_9b_v3`），8201 是视觉服务** —— 读他们代码确认过

### 默认就能用（桌面版开着的时候）

```bash
npx feiyu ask "在吗" --provider=anshun --model=mai_replier_9b_v3
# 默认 http://127.0.0.1:8200/v1
```

要换地址：`set FEIYU_ANSHUN_BASE_URL=http://他们的地址/v1`

**他们的插件结构、三种接法（旁挂 / 模型层 / 深度注入）见 [ANSHUN.md](ANSHUN.md)。**

**一行都不用改代码。**

### 如果他们给的是自定义 JSON

用 `generic`：

```js
await chat('default', {
  who: '老爹', text: '在吗',
  provider: 'generic',
  url: 'http://他们的地址/chat',
  template: {
    model: '{{model}}',
    prompt: '{{system}}\n用户：{{user}}',
  },
  responsePath: 'data.reply',
  apiKey: '他们的key',
});
```

**需要他们提供三样东西**：聊天接口 URL、请求体格式、响应里文字在哪一层。

## AstrBot

**AstrBot 装不上 `feiyu-brain-main.zip` 是正常的** —— 那是 Node 包；AstrBot 只认 `metadata.yaml + main.py`。

官方适配器在 `integrations/astrbot/`，打包命令：

```bash
npm run pack:astrbot      # → dist/astrbot_plugin_feiyu_brain.zip
```

先跑 `npx feiyu serve --port 7788`，再把 zip 从 AstrBot 面板装上去即可。
它做的事：每轮调用前 `/observe` + `/wake`，把【此刻的她】和【她的思维】追加进 system prompt。
详见 [integrations/astrbot/README.md](../integrations/astrbot/README.md)。

## 插件怎么上市场

- **DSH 市场**：`market/fangqiuci__feiyu-brain.yml`，PR 已提（awesome-dsh-plugin）
- **安顺市场**：`market/feiyu-brain.market.json` 是通用清单；他们若要求别的字段，按字段映射即可
- 安装包：`dist/feiyu-brain-<版本>.tgz`，`files` 里已包含 `lib/`、`docs/`、`market/`

**验收：**
1. 任意 AI 客户端只要会 HTTP，就能通过 `/wake` `/chat` `/learn` 用这颗脑子
2. 安顺桌面版只要暴露一个聊天接口，`provider=anshun` 或 `generic` 即可接
3. 思维经验跟着脑子走，换模型不丢

# Coopanion / pet 适配（OpenAI 兼容层）

> 目标：Coopanion 和 pet 继续用它们自己的桌宠界面，鱼脑负责身份、记忆、情绪、思维注入。
> 不要求它们装 DSH 插件，也不改它们的模型协议。

---

## 1. 原理

两边的共同点：都能把模型服务换成 **OpenAI 兼容接口**。

```
Coopanion / pet
  → 本地 OpenAI 兼容层（feiyu proxy）
  → 注入鱼脑 identity / thinking
  → 转发给 DeepSeek 或其他上游
  → 回复写回鱼脑
```

代理做的事：

```
1. 取最新一条 user 消息 → observe 进鱼脑
2. wakeParts → 把身份 + 思维拼进 system
3. 转发给上游
4. 把 assistant 回复也记回鱼脑
```

支持普通 JSON 和 SSE 流式。

---

## 2. 启动

```bash
FEIYU_UPSTREAM_KEY=sk-xxxx \
npx feiyu proxy --port 7790 --model deepseek-v4-flash
```

可选：

```bash
npx feiyu proxy \
  --port 7790 \
  --upstream https://api.deepseek.com \
  --upstream-key sk-xxxx \
  --model deepseek-v4-flash \
  --token local-token \
  --who 桌宠用户
```

启动后：

```
OpenAI 兼容层：http://127.0.0.1:7790/v1
```

`--token` 是给桌宠填的“API Key”；不设只允许本机。

---

## 3. Coopanion

设置 → 高级模式 → 模型供应商 → 接入兼容服务：

```
base_url   http://127.0.0.1:7790/v1
chat_path  /chat/completions
model      deepseek-v4-flash
api_key    local-token（如果启动时设了 --token，否则随便填）
```

如果 Coopanion 的 base_url 输入框要求不带 `/v1`：

```
base_url   http://127.0.0.1:7790
chat_path  /v1/chat/completions
```

两种写法代理都接受。

注意：

- 如果 Coopanion 发的模型名是 `feiyu-brain`，代理会映射到 `--model`。
- 视觉/电脑操作需要模型支持图片；鱼脑只注入文本，不替代视觉模型。
- 记忆在鱼脑 `default` 里，不在 Coopanion 的 `PARTNER.md` 里。

---

## 4. pet

pet 的 `config.json`/设置里对应字段：

```json
{
  "chat": {
    "active_provider": "feiyu",
    "providers": {
      "feiyu": {
        "name": "feiyu-brain",
        "base_url": "http://127.0.0.1:7790",
        "chat_path": "/v1/chat/completions",
        "model": "deepseek-v4-flash",
        "api_key_ref": "provider/feiyu",
        "timeout": 60.0,
        "max_tokens": 2048
      }
    }
  }
}
```

`api_key_ref` 里保存启动代理时用的 `--token`；没设 token 可以随便填。

pet 的默认 system prompt 会保留；鱼脑注入会加在它前面，不覆盖。

---

## 5. 记忆

两边共用同一个鱼脑：

```
dataDir/brains/default
```

Coopanion 说的话、pet 回的话，只要经过代理，就会：

```
observe 成 episode
进印象 / 卡片 / 情绪
下次 wake 再注入
```

Coopanion 自己的 `PARTNER.md` 不会自动迁入；那是另一份记忆。

---

## 6. 安全

```
默认绑 127.0.0.1
--token 建议设置
上游 key 只存在代理进程环境里
不要把 7790 暴露到公网
```

---

## 7. 验证

```bash
curl http://127.0.0.1:7790/health
```

返回：

```json
{"ok":true,"name":"feiyu-openai-proxy","id":"default",...}
```

发一条：

```bash
curl -X POST http://127.0.0.1:7790/v1/chat/completions \
  -H "authorization: Bearer local-token" \
  -H "content-type: application/json" \
  -d '{"model":"feiyu-brain","messages":[{"role":"user","content":"在吗"}]}'
```

然后：

```bash
npx feiyu status
```

经历数应该增加。

---

## 8. 一句话

**Coopanion 和 pet 不需要各写一套插件；把它们指向 `feiyu proxy` 的 `/v1`，鱼脑负责注入和记忆。**

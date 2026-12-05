# 大肥鱼大脑 · AstrBot 适配器

**AstrBot 装不上 `feiyu-brain-main.zip` 是正常的**：那是 Node 包，不是 AstrBot 插件。
AstrBot 要的是 `metadata.yaml + main.py` 这种 Python 插件。

## 装法

1. 先让脑子跑起来（Node ≥20）：

```bash
npm i -g feiyu-brain
npx feiyu serve --port 7788
```

2. 在 AstrBot 面板「插件 → 安装」里上传 **`astrbot_plugin_feiyu_brain.zip`**
3. 插件配置里填 `base_url`（默认 `http://127.0.0.1:7788`）和 `brain_id`

## 它做了什么

```
每轮调用模型前：
  POST /observe   把用户消息记成经历
  POST /wake      拿【此刻的她】+【她的思维】，追加进 req.system_prompt

模型回复后：
  POST /learn     草稿 vs 终稿 → 思维经验（3.1 起）
```

**人格、记忆、情绪、思维经验都跟着脑子走；AstrBot 换模型不影响她。**

## 命令

```
/feiyu          看她的状态（经历 / 印象 / 思维覆盖）
/feiyu think    看她这一轮会带着哪几条思维
```

## 它不做什么

- 不改 AstrBot 的模型调用（仍然用你在 AstrBot 里配的模型）
- 不替她发言（嘴在 AstrBot，脑在这里）
- 学习需要"草稿 + 终稿"：AstrBot 不暴露终稿/装饰结果时，`/learn` 会跳过，
  状态里会显示学习覆盖率低 —— 这是诚实，不是坏了

## 换模型

把插件配置里的 `model_name` 填上（如 `deepseek-v4.1-flash-max`）。
模型名一变，脑子的思维剖面会自动标「待重新验证」，并用 `/think/migrate` 走迁移。

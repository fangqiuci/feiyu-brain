# 情绪表达层（第③层）接入说明

> 位置：情绪系统的**输出侧**。上游是鱼脑自己的 OCC/PAD（第②层，自研，不动）。
> 这一层只回答一句话：**已经定下来的情绪，脸和声音怎么摆。**

---

## 0. 一句话

```
鱼脑给"语义"（什么脸、多强、什么语气）
你家模型自己决定"参数名"（f04 / happy / [sad]）
```

不把 Live2D 的 `f04`、ElevenLabs 的 `[sad]` 写进鱼脑——那是各家的方言，换一家就废。

---

## 1. 边界（硬约束）

| 可以做 | 不许做 |
|---|---|
| 读 `affect.p/a/d`、`affect.mood`、`vocab` | 写回 mood / PAD / 人格 |
| 给语义值 + 各家映射 | 用外部情绪分类覆盖 OCC 评价 |
| 前端自己挑 provider | 把 TTS 标签存成长期情绪 |

代码层面：`core/expression.js` 是纯函数，没有 IO、没有网络、没有 SDK；传入的 `affect` 不会被改（有测试盯着）。

---

## 2. HTTP

边车起来之后（`node cli.mjs serve`）：

```
GET /expression?id=default&provider=live2d
GET /expression/providers
```

参数：

| 参数 | 说明 |
|---|---|
| `id` | 鱼 id，缺省用边车默认 |
| `provider` | `generic` / `live2d` / `vrm` / `emotivoice` / `elevenlabs` / `gpt-sovits` / `sillytavern`，缺省 `generic`；不认识的一律按 generic 返回，不报错 |
| `map` | URL 编码的 JSON，覆盖映射表（见 §5） |

需要 token 时：`x-feiyu-token` 头，或 `?token=`。

---

## 3. 返回

真实样例（当前这条鱼，provider=live2d）：

```json
{
  "ok": true,
  "version": 1,
  "provider": "live2d",
  "at": 1796711884792,
  "pad": [-0.0414, 0.1059, 0.4872],
  "mood": "烦",
  "moodKnown": true,
  "source": "nearest",
  "distance": 0.399,
  "variant": false,
  "intensity": 0.231,
  "hint": { "face": "angry", "nuance": "annoyed", "gesture": "turnAway", "intensity": 0.231 },
  "voice": { "style": "annoyed", "rate": 1.033, "pitch": 0.036, "energy": 0.346 },
  "output": { "expression": "angry", "weight": 0.231 }
}
```

字段：

| 字段 | 含义 |
|---|---|
| `mood` | 这次叫出来的词；叫不出来是 `"说不上来"` |
| `moodKnown` | 这个词在不在她的词表里（`false` = 按坐标投影的，不是她真会说的） |
| `source` | `name` 用词名 / `nearest` 按坐标找最近原型 / `variant` 变体 / `neutral` 没情绪 |
| `intensity` | 0~1，离中性越远越强 |
| `hint` | **语义层**：六张脸之一 + nuance + 动作 + 强度。没有模型资源也能用 |
| `voice` | 通用语音参数：风格 / 语速 / 音高 / 力度 |
| `output` | 你选的那个 provider 的方言 |

`face` 只有六个：`neutral` `happy` `angry` `sad` `surprised` `relaxed`。
`nuance` 是给有定制立绘的人用的（`wronged` / `smug` / `bored` / `tired` / `warm` …），没有就忽略。

---

## 4. 各家默认映射

| provider | 输出 | 说明 |
|---|---|---|
| `generic` | `{face, nuance}` | 语义值，自己演 |
| `live2d` | `{expression, weight}` | 标准表情名；`relaxed` 落 `neutral`（Cubism 默认没有 relaxed） |
| `vrm` | `{expression, weight}` | VRM preset：happy/angry/sad/relaxed/surprised |
| `emotivoice` | `{style, speed}` | 风格名 + 语速 |
| `elevenlabs` | `{tag, stability, style}` | `[angry]` 这类标签；标签是这家方言 |
| `gpt-sovits` | `{refEmotion, note}` | 它吃参考音频，**不假装能给标签** |
| `sillytavern` | `{expression, sprite}` | `face_nuance`，直接对表情图文件名 |

`GET /expression/providers` 返回完整表，前端可以拿来自检。

---

## 5. 自定义映射

不同模型的参数名不统一，所以映射可覆盖：

```json
{
  "live2d": { "angry": "f04", "sad": "f07" },
  "vrm": { "relaxed": "relaxed_soft" },
  "semantic": { "生气": { "gesture": "slam" } }
}
```

```bash
node scripts/expression.mjs --map my-map.json --provider live2d
```

`semantic` 改的是语义层（会影响所有 provider），`live2d`/`vrm`/… 只改对应那家。

---

## 6. 前端怎么接

**Live2D / VRM**

```js
const r = await fetch('/expression?provider=vrm').then((x) => x.json());
model.expressionManager.setValue(r.output.expression, r.output.weight);
```

**语音**

```js
const r = await fetch('/expression?provider=elevenlabs').then((x) => x.json());
speak(text, { tag: r.output.tag, stability: r.output.stability });
```

**什么都没有的纯文字前端**

用 `hint.face` 换个头像/气泡颜色就够了；`generic` 不依赖任何资源。

---

## 7. 这一层不做什么

```
不产生情绪        —— 情绪只有 feel() 能改
不覆盖 OCC 评价   —— 外部只读
不把标签当状态    —— [sad] 是这一次的演出，不是她今天难过
不猜模型参数      —— 名字对不上就 neutral，宁可不动
```

---

## 8. 验

```bash
node scripts/test-expression.mjs        # 17 项，含 HTTP
node scripts/expression.mjs --provider live2d
node scripts/expression.mjs --all
```

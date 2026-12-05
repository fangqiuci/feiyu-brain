# 宿主适配矩阵

“所有平台”没有统一 API。  
真正稳定的做法是：

```
一个脑内核
  + 一个 HTTP 边车协议（任何宿主都能接）
  + 主流宿主的原生适配器
```

不是给每个平台重写一遍脑子。

---

## 原生适配

| 宿主 | 形态 | 自动 observe | 自动 wake | 学习 |
|---|---|---|---|---|
| **DSH** | Host 插件 | ✅ inbox 事件 | ✅ system prompt section | 需宿主传 draft/final |
| **AstrBot** | Python 插件 | ✅ on_llm_request | ✅ 拼 system_prompt | ✅ 草稿/终稿 |
| **MaiBot** | Python 插件 | ✅ chat.receive | ✅ replyer extra_prompt | ❌ 无 draft/final |
| **QQ bridge / OneBot** | JS 适配器 | ✅ buildBrainLine | ✅ 返回 prompt 段 | 需宿主传 |
| **Universal** | JS 宿主 | ✅ handle | ✅ handle | 需宿主传 |
| **CLI / lib/chat** | Node | ✅ chat() | ✅ chat() | ✅ normalize/final |
| **HTTP 边车** | 协议 | 宿主调 `/observe` | 宿主调 `/wake` | 宿主调 `/learn` |

---

## 通用接入

任何语言、任何框架，只要能发 HTTP：

```
POST /observe   {id, who, text}
POST /wake      {id, who, text}
POST /learn     {id, draft, final, scene, model}
POST /chat      {id, who, text, ...}   # 宿主模型
```

这就是“所有平台”的公共层。  
Koishi、NoneBot、LangBot、Discord/Telegram 机器人、自己写的 Node/Python bot，都走这层。

---

## MaiBot

```
integrations/maibot/
  _manifest.json
  plugin.py
  README.md
```

Hook：

```
chat.receive.before_process
  → POST /observe

maisaka.replyer.before_request
  → POST /wake
  → extra_prompt
```

限制：

```
MaiBot 没暴露草稿/终稿 → 不学思维
MaiBot 自带 A-Memorix → 两套记忆并存，先观察
真机未联调，按 MaiBot 1.4.3 / SDK 2.22 文档写
```

---

## 不能承诺“所有”

每个宿主的注入点不同：

```
DSH      system prompt section
AstrBot  on_llm_request
MaiBot   replyer extra_prompt
NoneBot  自己拼 prompt / 调 /wake
Koishi   中间件 / 调 /wake
```

强行说“全部原生适配”只会做出一堆没测过的壳。

**正确路线：**

```
HTTP 边车保证任何宿主能接
主流宿主做原生适配
每加一个宿主，必须有假宿主测试 + 真机验收
```

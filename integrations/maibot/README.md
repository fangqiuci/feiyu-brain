# feiyu-brain · MaiBot 适配

> **当前只做了假宿主测试，没有真机验证。** 先按 MaiBot 1.4.3 / SDK 2.22 文档接入，真机跑过再标“已验证”。

把 feiyu-brain 的 **observe / wake** 接进 MaiBot（麦麦）。

```
收到消息
  → POST /observe   记经历

回复前
  → POST /wake      取【此刻的她】【想到的】【她的思维】
  → 注入 replyer 的 extra_prompt
```

## 它不做什么

```
不接管 MaiBot 的 A-Memorix 记忆
不直接发消息（发送仍由 MaiBot 负责）
不伪造草稿/终稿（MaiBot 没暴露，思维层不学）
```

MaiBot 自己的记忆和 brain 可以并存；brain 只补“她怎么想/她经历过什么”。

## 安装

1. 先把 feiyu-brain 边车跑起来：

```bash
npx feiyu serve --port 7788 --id default
```

2. 把本目录（`integrations/maibot`）整个复制到 MaiBot 的：

```
plugins/feiyu-brain/
```

3. 在 MaiBot WebUI → 插件里启用。

4. 配置：

```
base_url   http://127.0.0.1:7788
brain_id   default
token      和 serve 的 token 一致
observe    true
inject     true
```

5. 发一条消息，插件日志应出现：

```
[feiyu] 已加载
```

再看 MaiBot 是否正常回复；回复前的模型会拿到脑内状态。

## 兼容性

```
MaiBot 1.4.x
maibot-plugin-sdk 2.22.x
```

SDK 用 `@HookHandler` 的：

```
chat.receive.before_process
maisaka.replyer.before_request
```

MaiBot 升级后 Hook 名如有变化，需要跟着改。

## 当前限制

```
MaiBot 没有暴露草稿/终稿差分 → 思维层不学
MaiBot 自带记忆 → 两套记忆并存，先观察是否重复
真机未联调：这是按 MaiBot 1.4.3 文档写的适配器
```

## 验证

发一句普通消息，然后看边车日志：

```
POST /observe
POST /wake
```

再看 MaiBot 的回复是否带上了她的状态。

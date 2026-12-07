# QQ 私聊 / 群聊记忆打通

> 目标：QQ 私聊和群聊共享“她记得的事”，包括**最近原文**；但不共享未读、全量聊天记录和会话令牌。

---

## 1. 现在打通的是哪一层

QQ 桥接原有三层轻量记忆，按会话 key 分开：

```
group:1108462204
  activeTopics
  pendingThoughts
  memberImpressions
  recentMessages

private:2084074957
  activeTopics
  pendingThoughts
  memberImpressions
  recentMessages
```

现在桥接在**读取/注入提示词**时合并所有 QQ 群聊/私聊：

```
formatMemoryV2(st, sharedQqMemory(st))
sharedQqRecentLine(key)
```

所以：

```
群里说过的事 → 私聊里能看到摘要
私聊里说过的事 → 群里能看到摘要
另一个会话最近几条原文 → 带 [私聊]/[群聊] 标签进入提示词
对某人的印象 → 两个会话共用
```

最近原文的限制：

```
每个另一侧会话最多 12 条
总共最多 20 条
总字数最多 2400
只取 recentMessages，不读 unread
```

---

## 2. 不打通什么

明确不共享：

```
unread           未读消息
完整聊天记录     全量 transcript
agentToken       会话令牌
wakeConfig       各会话的唤醒策略
sendTimes        发送频率
```

这是有意的：

- 未读不能替用户“已读”
- 全量记录会把上下文撑爆
- 会话令牌不能跨会话复用
- 唤醒策略应该按群/私聊分别控制

---

## 3. 多个群会怎样

默认：

```
所有 group:* + private:* 的摘要和最近原文合并
```

也就是说，如果存在多个群，它们之间也会互相看见最近原文。

如果不想这样，在 `config.json` 关闭：

```json
{
  "socialV2": {
    "memoryShared": false
  }
}
```

只想关“原文共享”、保留摘要：

```json
{
  "socialV2": {
    "memorySharedText": false
  }
}
```

---

## 4. 鱼脑 episode 和桥接记忆的区别

QQ 桥接有两套东西：

```
① 鱼脑 feiyu-brain
   episode / 卡片 / 印象 / 情绪
   由 createBridgeAdapter({ id: 'default' }) 共用同一个脑

② 桥接轻量记忆
   activeTopic / pendingThought / memberImpression / recentMessages
   这次打通的是这一层
```

所以现在：

```
鱼脑记忆：同一个 default 脑，跨 QQ 会话共享
桥接摘要：合并 QQ 私聊/群聊视图
桥接原文：另一个会话最近 8 条带来源标签进入提示词
```

---

## 5. 什么时候生效

需要重启 qq-bridge：

```
重启后：
- 群聊 append 的话题
- 私聊 append 的话题
- 对群友的印象
- 另一个会话最近几条原文
→ 两边 prompt 都会合并
```

已存在的记忆不需要迁移；读取时合并。

---

## 6. 验证

群聊里让 AI 记一个话题：

```
qq_memory_append category=activeTopic content="周五一起吃饭"
```

然后私聊查询：

```
qq_memory_query
```

应该能看到同一个话题。

反过来私聊记，群聊查，也一样。

原文共享验证：

```
私聊说一句“周五一起吃饭”
→ 群聊唤醒 prompt 出现：
  【别处最近聊过的原文】
  [私聊] 老爹：周五一起吃饭
```

---

## 7. 一句话

**QQ 私聊和群聊共享“话题、念头、印象”和最近原文；不共享未读、全量记录和会话令牌。**

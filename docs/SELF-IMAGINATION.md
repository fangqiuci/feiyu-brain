# 自我想象（3.3.1）

> 她闲下来会自己编一点东西：走神、虚构、胡思乱想。
> 和「幻想推演」不同：推演是演“我这么做他会怎么回”；自我想象是“我脑子里突然冒出来的怪念头”，不预测别人，也不对账。

## 规则

```
只进 memory.imagination
isReal: false
source: 'self-imagination'
imaginary: true
```

**永远不会**写进 `memory.episodes` / 年档 / 记忆卡。
唤醒里只显示最近 6 小时内的一条，前缀 `【胡思乱想】`；存放正文里的
“我胡思乱想：”会在唤醒层去掉，避免 `【胡思乱想】我胡思乱想：…` 双重前缀。

## 触发

```
selfImagine(id, { force?, now?, random? })   手动/测试
pulse()                                      每次心跳尝试；内部冷却 2 小时
wakeLine()                                   只读最近一条，不主动生成
```

- 2 小时内只生成一次（`SELF_IMAGINE_COOLDOWN_MS`）
- 唤醒里保留 6 小时（`SELF_IMAGINE_TTL_MS`）
- 想象池最多 80 条（`SELF_IMAGINE_MAX_POOL`）
- 没有材料时使用兜底词（今天的风/某个人/嘴硬/发呆），不会因为空脑崩

## 怎么编

从以下种子随机取：

```
最近经历（what）
人物印象（impressions 的 who）
性格特质（persona.traits 的 key）
当前心情（affect.mood / tags）
```

不再把人设原文（persona.units）塞进题目：整段卡文进模板会像填表，不是走神。

模板都以“如果/要是/我把…想成/我胡思乱想”开头，明确是虚构；
包含怪词（变成猫、飘到天花板、倒着走、在雨里发光）和场景（海底、屋顶、旧车站、冰箱后面）。

## 接线

- `pulse()` 心跳后调用 `imagineSelf`；返回值带 `imagine` / `imagineLine`
- `wakeLine` 的 `imagine` 段：只有最近 6 小时想过才出现
- API：`api.imagination.selfImagine / selfImagineLine / selfImagineState`
- 无新工具；工具数仍是 25

## 测试

```
node scripts/test-self-imagination.mjs    5 项
```

覆盖：虚构产出、isReal/source、只进 imagination、冷却、6 小时淡出、心跳自动走神。

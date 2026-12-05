# 时间 / 节日（鱼脑内）

鱼知道：

```
现在几点
今天几号、周几
今天是什么节日（只知道名字）
```

她**不内置节日意义**。意义必须由用户教，教完存入 `brain.json`，重启还在。

不访问外部日历 API。

---

## 1. 数据在哪

```json
{
  "clock": {
    "tz": "Asia/Shanghai",
    "lastDay": "2026-12-25",
    "lastTimeLineAt": 1790000000000,
    "lastSeenAt": 1790000000000
  },
  "calendar": {
    "meanings": {
      "圣诞节": {
        "name": "圣诞节",
        "meaning": "家里人一起吃饭的日子",
        "date": "2026-12-25",
        "recurrence": "yearly",
        "source": "user",
        "confidence": 1
      }
    },
    "asked": {},
    "pending": null
  }
}
```

`meanings` 按名字存；`date` 决定哪一天出现：

```
yearly  每年 MM-DD 出现
once    只有 YYYY-MM-DD 当天出现
```

---

## 2. 注入策略

不是每轮都塞完整时间。

只在：

```
第一次唤醒
跨天
距上次时间行 > 60 分钟
用户问“几点 / 今天几号 / 今天什么日子”
```

出现：

```
【时间】2026-12-25 周五 14:00
【今天】圣诞节（只知道名字，不知道意义）
【想问】圣诞节对你来说是什么日子？你告诉我，我就记住。
```

同一天只问一次。  
用户教过之后：

```
【今天】圣诞节：家里人一起吃饭的日子
```

---

## 3. 怎么学

### 自动接话

她问完之后，用户下一句如果像回答：

```
是…… / 就是…… / 因为…… / 纪念…… / 我们…… / 家里…… / 吃……
```

就存成候选意义，`confidence = 0.6`。

如果用户只是说“今天好累”，不会硬收。

### 显式教

```
feiyu_calendar({ action: 'teach', name: '圣诞节', meaning: '家里人一起吃饭的日子' })
```

HTTP：

```bash
curl -X POST http://127.0.0.1:7788/calendar \
  -H 'content-type: application/json' \
  -d '{"action":"teach","name":"圣诞节","meaning":"家里人一起吃饭的日子"}'
```

### 删除

```
feiyu_calendar({ action: 'forget', name: '圣诞节' })
```

---

## 4. 内置节日名字

只给名字：

```
公历：元旦、情人节、妇女节、愚人节、劳动节、青年节、
      儿童节、教师节、国庆节、平安夜、圣诞节、跨年夜
农历：春节、元宵节、端午节、七夕、中秋节、重阳节、腊八节、除夕
```

农历用 Node 自带 ICU 中文日历，不引外部表。

**不判断放不放假、不判断调休。**

---

## 5. 边界

```
只知道名字，不知道意义
用户教错可以覆盖 / 删除
多个节日同日只列名字
用户说“今天不是节日”可以 forget
时区默认 Asia/Shanghai，可配
```

---

## 6. 工具

```
feiyu_calendar action=today
feiyu_calendar action=teach name=... meaning=...
feiyu_calendar action=forget name=...
POST /calendar
```

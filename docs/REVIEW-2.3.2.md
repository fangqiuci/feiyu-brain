> 历史文档：2.3.2 时的审查记录，问题均已修复，仅作留档。

# feiyu-brain 2.3.2 · 小云验收问题清单（我的核对与修法）

> 2026-11-28 · 对照小云《2.3.2 拆分》逐条核对
> 结论：**方向对了，但"入口"这一层还有三处断线。** 全部可修，工作量都很小。

---

## 一、先认下他对的地方

| 他夸的 | 我的判断 |
|---|---|
| `POST /init`（新宿主能建鱼） | 对。这是"跑得起来"的前提 |
| Origin 校验（只看 remoteAddress 等于没拦） | 对。浏览器发来的请求源地址也是 127.0.0.1 |
| `scripts/` 终于进包 | 对。1.2.2 那次是同一个问题，第三次才修干净 |
| 版本号顺序（2.1.2 → 2.3.1 → 2.3.2） | 对。npm 上确实没有 2.2.x 和 2.3.0 |

**他一句话总结最准：**

> **"这版没加功能，是把「换一个身体，大脑一行不动」从文案变成了能实测的事。"**

---

## 二、九个问题（按严重度）

### 🔴 P0-1 `steps` 断在入口

**现象：** 能力带 3 个步骤 → `plan` 输出「拆成 0 步：这一轮做完了」。

**根因：** `plan.mjs` 会读 `declared.steps`，`capabilities.mjs` 也存了，**但两个入口都不收**：

```
lib/serve.mjs   POST /capability  → 只传 name/description/label/offers/tags
lib/dsh-plugin  feiyu_capability   → schema 里没有 steps，且 additionalProperties:false
```

**所以 `declared.steps` 那段代码在任何现有宿主上都走不到。**

**修法：**

```
① dsh-plugin 的 capability schema 加 steps（字符串，JSON 数组）
② /capability 路由 parse body.steps（数组或 JSON 字符串都收）
③ plan.mjs：声明了 steps 但为空时，明确报 E_EMPTY_STEPS，不要假装"这一轮做完了"
```

**工作量：** 半小时。

---

### 🔴 P0-2 `/wake` 丢了场合

**现象：**

```js
'POST /wake': { sender, text }   ← 只有这两个
```

`scene` / `isAtMe` 白传。实测 private / group / 群聊+点名，**【意愿】全是 0.39 犹豫**。

**这跟 2.1.1 修过的"approved 传不进来"是同一类病，在新宿主上原样复发。**

**修法：** `/wake` 把 `scene` / `isAtMe` / `audience` 透传进 `wakeLine` 的 cue。

**工作量：** 两行。

---

### 🔴 P0-3 默认不审批（闸门默认开着）

**现象：**

```js
if (step.danger && !step.approved && requireApproval === true) { ... }
```

`requireApproval` 默认 `false` → **新宿主接上边车，发评论 / 发私信 / 付款都不问一声。**

**前几版的问题是"闸门装了没生效"，这版是"闸门默认开着"。**

**修法（二选一）：**

```
A  默认 true（更安全，但违背"自主优先"）
B  默认按危险等级：comment/share/pay 默认要批，like/scroll 默认放行
```

**我建议 B** —— 跟 2.1 定的"分级放行"一致。

**工作量：** 半小时。

---

### 🟠 P1-4 自带的契约测试自己崩了

**现象：**

```
node scripts/test-contract.mjs
→ TypeError: Cannot read properties of undefined (reading 'level')  (961 行)
```

而且 `verify` 没包含它，`selftest` 里 `serve` 出现 0 次。

**21 条路由、185 行新代码，零断言——新功能最大的那块没人守。**

**修法：**

```
① 修 test-contract 的崩溃
② 新增 scripts/test-serve.mjs：起边车 → 打 21 条路由 → 断言关键响应
③ 挂进 npm run verify
```

**工作量：** 两小时（值得，这是唯一守着"可搬运"的测试）。

---

### 🟠 P1-5 面板页面有个真 bug

```js
fetch('/status?id=' + encodeURIComponent('${pid} '))   ← 末尾多一个空格
```

**id 带空格 → 查不到 → 面板永远显示「读不到」。**

**同段还有死代码：**

```js
const hs = s.hormoneTuning ? '' : '';   // 两个分支都是空串
```

**修法：** 去掉空格、删死代码。

**工作量：** 五分钟。

---

### 🟡 P2-6 文档又漏

```
serve 启动横幅只列 11 条路由     ← 实际 21 条
/init 和 /pulse 两个头号卖点没列
CHANGELOG 头部还写"从 1.6.0 到 2.2.0"
```

**修法：** 横幅改成从路由表自动生成，别再手写；CHANGELOG 头改 2.3.2。

---

### 🟡 P2-7 CHANGELOG 路由数写错

**说"补到 19 个"，实际 21 个** —— 差的 `GET /` 和 `GET /version` 没算进去。

**修法：** 改成 21，并把两个补上说明。

---

### 🟡 P2-8 CHANGELOG 版本号写错

**2.1.0 第⑤条写着「2.2.0 里我一度另写了一个 core/taste.js，已删除」——可那文件是 2.1.2 删的。**

**修法：** 改回 2.1.2。

---

### 🟡 P2-9 `/plan` 的 next 分支变量名脏

```js
body.planId ?? body.id2 ?? ''        ← id2 是手滑留下的
```

**修法：** 删掉 `id2`。

---

## 三、修复顺序

```
第 1 轮（半天，全是小刀）
  P0-1 steps 进两个入口
  P0-2 /wake 透传 scene / isAtMe
  P0-3 危险动作按等级默认审批
  P1-5 面板空格 + 死代码
  P2-6/7/8/9 文档与变量名

第 2 轮（两小时，补测试）
  P1-4 契约测试修好 + 新增 serve 测试 + 挂进 verify
```

---

## 四、验证方法（可复跑）

```bash
npm run verify                       # selftest + smoke + audit + dsh-plugin
node scripts/test-serve.mjs          # 21 条路由（新增）
npm run map -- <id>                  # 星图
npx feiyu serve --port 7788          # 面板 / 与 /map
```

**三条必看：**

```
① POST /capability 带 3 个 steps → POST /plan start 应输出「拆成 3 步」
② POST /wake 带 scene=working + isAtMe=true → 【意愿】应跟 private 时不同
③ POST /plan next 走到危险步骤 → 应返回 needsApproval:true
```

---

## 五、一句话

> **"可搬运"这件事，2.3.2 已经跑通了；**
> **但"搬过去之后还是不是她"，要看场合和步骤这两个入口接没接。**

**两条都在 P0，修完才谈情绪链和面板。**

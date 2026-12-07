# 手机端使用（DSH 手机 / HTTP 边车）

> 先分清两种“手机上的 DSH”：
>
> **A. 手机浏览器打开电脑/NAS 上的 DSH Web GUI**  
> 插件运行在宿主，手机只是前端。**DSH 调用插件没问题**，不需要 `--lan` 边车。
>
> **B. DSH 本体和插件都装在手机本地**  
> 需要手机版 DSH 支持加载 Node 插件。插件是纯 JS，无桌面原生依赖；但 `feiyu_app` 的 ADB 身体驱动在手机上不能控制手机自己。
>
> 下面的 `--lan` 是 **C. 手机直接访问 HTTP 边车**，不是 DSH 插件本身。

---

## 0. 手机 DSH 调插件（重点）

如果手机打开的是**宿主上的 DSH Web GUI**：

```
手机浏览器 → DSH Web GUI（宿主）→ feiyu-brain 插件（宿主）
```

模型、工具、记忆都在宿主执行，所以：

```
feiyu_status / feiyu_wake / feiyu_observe / feiyu_init ...
手机都能调
```

手机只是把界面显示出来，**插件不需要为手机单独改协议**。

如果 DSH 是手机本地运行时：

```
DSH 手机运行时 → 加载 feiyu-brain 插件
```

需要满足：

```
1. 手机 DSH 支持加载第三方 Node 插件
2. 运行时 Node >= 20
3. 数据目录可写
```

插件没有原生 `.node`、没有桌面路径硬编码；但有两处边界：

```
feiyu_app 的 ADB 驱动：手机没有 adb 设备，会返回 E_NO_DEVICE
memU SQLite 导入：需要 Node >= 22.5 的 node:sqlite；
                  手机 Node 不够时用 JSON 导入（POST /migrate memu）
```

---

## 1. 为什么 HTTP 边车之前手机打不开

边车默认：

```
host = 127.0.0.1
没有 token 只允许本机
Origin 只放行 127.0.0.1 / localhost
```

手机访问：

```
http://192.168.x.x:7788
```

会同时遇到：

```
1. 服务没绑 0.0.0.0，手机连不上
2. 手机不是本机回环，没 token 被拒
3. 手机页面的 Origin 不是 127.0.0.1，被 Origin 校验拒
```

---

## 2. 手机开启方式

```bash
npx feiyu serve --lan
```

等价于：

```
host = 0.0.0.0
token = 自动生成（没传 --token 时）
```

启动后会打印：

```
边车起来了：http://0.0.0.0:7788
  手机访问：http://192.168.1.20:7788/?token=xxxx
  手机 API 用 x-feiyu-token 头
```

手机和电脑要在同一个局域网。

---

## 3. 手机打开面板

直接打开打印出来的：

```
http://192.168.1.20:7788/?token=xxxx
```

面板会：

```
自适应窄屏
窄屏下隐藏侧栏，主体纵向排列
底部详情改成抽屉
```

URL 里的 token 只给浏览器面板用；不要把这个链接发到群里。

---

## 4. 手机调 API

```bash
curl -X POST http://192.168.1.20:7788/wake \
  -H "content-type: application/json" \
  -H "x-feiyu-token: xxxx" \
  -d '{"id":"default","sender":"老爹","text":"在吗"}'
```

Python：

```python
import requests

requests.post(
    'http://192.168.1.20:7788/wake',
    json={'id': 'default', 'sender': who, 'text': msg},
    headers={'x-feiyu-token': TOKEN},
    timeout=30,
)
```

也可以把 token 放 query：

```
POST /wake?token=xxxx
```

但 API 更推荐 header，避免 token 进日志。

---

## 5. 安全

必须知道：

```
--lan = 同局域网可访问
不等于公网可访问
```

不要做：

```
路由器端口转发 7788
把带 token 的 URL 发群
用 --lan 且 token 为空（CLI 会自动生成，别手动关掉）
```

要公网，用隧道 + HTTPS，不要把裸 HTTP 暴露出去。

---

## 6. 手机端能做什么

```
看面板（人设 / 记忆 / 情绪 / 身体）
调 wake / observe / feel / status
导入记忆（POST /migrate）
看星图
```

不能：

```
替 DSH 桌面端自动注入 prompt
越过宿主权限开 App
替手机上的聊天软件自动发消息
```

手机端是“看和调”，不是“换一个 DSH”。

---

## 7. 手机作为身体

`feiyu_app` 的手机驱动走 **adb**：

```
手机开 USB 调试 / 无线调试
电脑能 adb devices
body 设为 phone
```

这和 HTTP 边车是两回事：

```
HTTP 边车：手机浏览器访问脑
body phone：脑通过 adb 操作手机
```

详见 `docs/BODY.md`。

---

## 8. 验证

```bash
npx feiyu serve --lan
```

手机打开：

```
http://<局域网 IP>:7788/?token=<token>
```

电脑验证：

```bash
curl -H "x-feiyu-token: <token>" http://<局域网 IP>:7788/health
```

返回：

```json
{"ok":true,"name":"feiyu-brain","id":"default"}
```

就通了。

---

## 9. 一句话

**手机端不是另起一套插件，而是给同一个 HTTP 边车开 `--lan` + token + 同源 CORS + 窄屏面板。**

"""AstrBot 适配器：把 feiyu-brain 的脑子接进 AstrBot。

它不重写 AstrBot 的模型调用，只在调用前把「她此刻的状态 + 她的思维」
注入 system prompt，并把用户消息记成经历。脑子本体是独立进程：

    npx feiyu serve --port 7788

装法：把 astrbot_plugin_feiyu_brain.zip 从 AstrBot 面板"插件 → 安装"传上去。
（不要装 feiyu-brain-main.zip —— 那个是 Node 包，不是 AstrBot 插件。）
"""

import json

import aiohttp

from astrbot.api import logger
from astrbot.api.event import AstrMessageEvent, filter
from astrbot.api.star import Context, Star, register


@register(
    "astrbot_plugin_feiyu_brain",
    "fangqiuci",
    "大肥鱼大脑：人格/记忆/思维层，独立于模型",
    "3.1.0",
    "https://github.com/fangqiuci/feiyu-brain",
)
class FeiyuBrain(Star):
    def __init__(self, context: Context, config: dict | None = None):
        super().__init__(context)
        cfg = config or {}
        self.base = str(cfg.get("base_url") or "http://127.0.0.1:7788").rstrip("/")
        self.brain_id = str(cfg.get("brain_id") or "default")
        self.inject = bool(cfg.get("inject", True))
        self.observe = bool(cfg.get("observe", True))
        self.learn = bool(cfg.get("learn", True))
        self.model_name = str(cfg.get("model_name") or "")

    async def _post(self, path: str, payload: dict, timeout: int = 8) -> dict:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=timeout)) as session:
            async with session.post(self.base + path, json=payload) as resp:
                text = await resp.text()
                try:
                    return json.loads(text)
                except json.JSONDecodeError:
                    return {"ok": False, "text": text[:200]}

    async def _get(self, path: str, params: dict, timeout: int = 8) -> dict:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=timeout)) as session:
            async with session.get(self.base + path, params=params) as resp:
                text = await resp.text()
                try:
                    return json.loads(text)
                except json.JSONDecodeError:
                    return {"ok": False, "text": text[:200]}

    @filter.on_llm_request()
    async def inject_brain(self, event: AstrMessageEvent, req):
        """调用模型前：记经历 + 把她的状态和思维塞进 system prompt。"""
        if not self.inject:
            return
        try:
            who = event.get_sender_name()
        except Exception:
            who = ""
        text = getattr(event, "message_str", "") or ""
        try:
            if self.observe and text:
                await self._post("/observe", {"id": self.brain_id, "who": who, "text": text})
            payload = {"id": self.brain_id, "sender": who, "who": who, "text": text}
            if self.model_name:
                payload["model"] = self.model_name
            data = await self._post("/wake", payload)
            wake = str(data.get("text") or "")
            if wake:
                # 动态内容追加在 system prompt 末尾：人格/记忆/思维都在这一段里
                req.system_prompt = (req.system_prompt or "") + "\n\n" + wake
        except Exception as e:  # 脑子挂了不能拖垮聊天
            logger.warning("[feiyu] 注入失败（已忽略）：%s", e)

    @filter.on_llm_response()
    async def capture_draft(self, event: AstrMessageEvent, resp):
        """先留住模型原始草稿；装饰/发送后拿终稿比较。"""
        if not self.learn:
            return
        try:
            text = getattr(resp, "completion_text", None)
            if text is None:
                getter = getattr(resp, "get_plain_text", None)
                text = getter() if callable(getter) else ""
            text = str(text or "").strip()
            if text:
                # 同一 event 上暂存，不改 AstrBot 自己的状态
                setattr(event, "_feiyu_draft", text)
                setattr(event, "_feiyu_scene", getattr(event, "message_str", "") or "")
        except Exception as e:
            logger.warning("[feiyu] 草稿捕获失败（已忽略）：%s", e)

    @filter.on_decorating_result()
    async def learn_final(self, event: AstrMessageEvent):
        """装饰完成、真正发出去之前：草稿 vs 终稿交给 /learn。"""
        if not self.learn:
            return
        draft = str(getattr(event, "_feiyu_draft", "") or "").strip()
        if not draft:
            return
        try:
            result = event.get_result()
            final = result.get_plain_text() if result and hasattr(result, "get_plain_text") else ""
            final = str(final or "").strip()
            if not final or final == draft:
                return
            try:
                who = event.get_sender_name()
            except Exception:
                who = ""
            await self._post(
                "/learn",
                {
                    "id": self.brain_id,
                    "draft": draft,
                    "final": final,
                    "scene": getattr(event, "_feiyu_scene", "") or "",
                    "who": who,
                    "model": self.model_name,
                },
            )
        except Exception as e:
            logger.warning("[feiyu] 学习回调失败（已忽略）：%s", e)

    @filter.command("feiyu")
    async def feiyu_cmd(self, event: AstrMessageEvent):
        """看她的状态：/feiyu 或 /feiyu think"""
        arg = (getattr(event, "message_str", "") or "").replace("/feiyu", "", 1).strip()
        try:
            if arg in ("think", "思维"):
                data = await self._post("/think", {"id": self.brain_id, "text": ""})
                yield event.plain_result("🐟 " + str(data.get("text") or "（还没有长出自己的经验）"))
                return
            data = await self._get("/status", {"id": self.brain_id})
            memory = data.get("memory") or {}
            line = (
                f"🐟 {data.get('id', self.brain_id)} · 人设卡 {data.get('roleCard', '?')}\n"
                f"经历 {memory.get('episodes', 0)} / 印象 {len(memory.get('impressions') or {})} / 卡片 {memory.get('cards', 0)}\n"
                f"思维 " + self._thinking_line(data.get("thinking") or {})
            )
            yield event.plain_result(line)
        except Exception as e:
            yield event.plain_result(f"🐟 连不上脑子（{self.base}）：{e}")

    @staticmethod
    def _thinking_line(t: dict) -> str:
        if not t:
            return "（还没有数据）"
        pct = lambda k: f"{float(t.get(k) or 0) * 100:.0f}%"
        warn = "  ⚠️ 学习覆盖率低" if t.get("degraded") else ""
        return (
            f"经验 {t.get('active', 0)} · 原则 {t.get('principles', 0)} · 观点 {t.get('opinions', 0)} · 轮次 {t.get('turns', 0)}\n"
            f"改写 {pct('editRate')} · 复用 {pct('reuseRate')} · 覆盖 {pct('coverage')} · 采纳 {pct('adherenceRate')} · 退役 {t.get('retired', 0)}{warn}"
        )

    @filter.llm_tool(name="feiyu_remember")
    async def feiyu_remember(self, event: AstrMessageEvent, text: str):
        """把一件值得记住的事写进她的记忆。

        Args:
            text(string): 要记住的内容
        """
        try:
            await self._post("/observe", {"id": self.brain_id, "who": "她自己", "text": text})
            return f"记住了：{text}"
        except Exception as e:
            return f"没记住（{e}）"

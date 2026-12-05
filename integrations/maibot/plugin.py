"""MaiBot 适配：把 feiyu-brain 的 observe / wake 接进麦麦的对话链。

接法：
  chat.receive.before_process  → POST /observe（记经历）
  maisaka.replyer.before_request → POST /wake（脑内状态注入 extra_prompt）

不做：
  不接管 MaiBot 自己的记忆（A-Memorix）；
  不伪造草稿/终稿（MaiBot 没有暴露 draft/final，思维层不学）；
  不直接发消息（发送仍然由 MaiBot 负责）。
"""

from __future__ import annotations

import asyncio
import json
import time
import urllib.request
from typing import Any

from maibot_sdk import Field, HookHandler, MaiBotPlugin, PluginConfigBase
from maibot_sdk.types import ErrorPolicy, HookMode, HookOrder


class FeiyuConfig(PluginConfigBase):
    enabled: bool = Field(default=True, description="是否启用大脑注入")
    base_url: str = Field(default="http://127.0.0.1:7788", description="feiyu-brain 边车地址")
    token: str = Field(default="", description="边车 token，未设置则留空")
    brain_id: str = Field(default="default", description="鱼的 id")
    observe: bool = Field(default=True, description="收到消息时先记成经历")
    inject: bool = Field(default=True, description="回复前把 wakeLine 注入 extra_prompt")
    who: str = Field(default="用户", description="取不到昵称时使用的称呼")
    timeout_ms: int = Field(default=1500, description="边车请求超时（毫秒）")


class FeiyuBrainPlugin(MaiBotPlugin):
    config_model = FeiyuConfig

    def __init__(self) -> None:
        self._cues: dict[str, dict[str, Any]] = {}
        self._last: dict[str, float] = {}
        self._last_wake: dict[str, tuple[float, str]] = {}

    async def on_load(self) -> None:
        self.ctx.logger.info("[feiyu] 已加载：%s", self.config.base_url)

    async def on_unload(self) -> None:
        self._cues.clear()
        self._last.clear()
        self._last_wake.clear()
        self.ctx.logger.info("[feiyu] 已卸载")

    async def on_config_update(self, scope: str, config_data: dict, version: str) -> None:
        if scope == "self":
            self.ctx.logger.info("[feiyu] 配置更新：%s", version)

    # ── HTTP ─────────────────────────────────────────────
    async def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        cfg = self.config
        if not cfg.enabled:
            return {}

        def run() -> dict[str, Any]:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            req = urllib.request.Request(
                cfg.base_url.rstrip("/") + path,
                data=body,
                headers={"content-type": "application/json", **({"x-feiyu-token": cfg.token} if cfg.token else {})},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=max(0.2, cfg.timeout_ms / 1000)) as r:
                raw = r.read().decode("utf-8", "replace")
            return json.loads(raw) if raw else {}

        try:
            return await asyncio.to_thread(run)
        except Exception as e:  # 脑挂了不能挡麦麦回复
            self.ctx.logger.warning("[feiyu] %s 失败（已忽略）：%s", path, e)
            return {}

    # ── 消息提取 ─────────────────────────────────────────
    @staticmethod
    def _text(message: dict[str, Any]) -> str:
        raw = message.get("raw_message")
        if isinstance(raw, str) and raw.strip():
            return raw.strip()
        seg = message.get("message_segment") or message.get("segment")
        if isinstance(seg, dict):
            data = seg.get("data", "")
            if isinstance(data, str):
                return data.strip()
        content = message.get("content")
        if isinstance(content, list):
            return "".join(
                str(x.get("data", "")) for x in content
                if isinstance(x, dict) and x.get("type") in ("text", "plain")
            ).strip()
        return ""

    @staticmethod
    def _session(message: dict[str, Any]) -> str:
        for k in ("session_id", "stream_id", "chat_id", "group_id"):
            v = message.get(k)
            if v not in (None, ""):
                return str(v)
        info = message.get("message_info") or {}
        for k in ("session_id", "stream_id"):
            v = info.get(k)
            if v:
                return str(v)
        return "default"

    @staticmethod
    def _who(message: dict[str, Any], fallback: str) -> str:
        info = message.get("user_info") or message.get("sender") or {}
        if isinstance(info, dict):
            for k in ("user_nickname", "nickname", "card", "user_id"):
                if info.get(k):
                    return str(info[k])
        for k in ("user_id", "sender_id"):
            if message.get(k):
                return str(message[k])
        return fallback

    # ── 入站：记经历 ─────────────────────────────────────
    @HookHandler(
        "chat.receive.before_process",
        name="observe_message",
        description="把真实用户消息记进 feiyu-brain",
        mode=HookMode.BLOCKING,
        order=HookOrder.EARLY,
        error_policy=ErrorPolicy.SKIP,
    )
    async def observe_message(self, **kwargs: Any):
        if not self.config.enabled or not self.config.observe:
            return {"action": "continue"}
        message = kwargs.get("message") or {}
        text = self._text(message)
        if not text:
            return {"action": "continue"}
        session = self._session(message)
        who = self._who(message, self.config.who)
        self._cues[session] = {"text": text, "who": who, "at": time.time()}
        if len(self._cues) > 500:
            for k in list(self._cues)[:100]:
                self._cues.pop(k, None)
        await self._post("/observe", {"id": self.config.brain_id, "who": who, "text": text})
        return {"action": "continue"}

    # ── 出站：wake 注入 ─────────────────────────────────
    @HookHandler(
        "maisaka.replyer.before_request",
        name="inject_wake",
        description="把 feiyu-brain 的此刻状态放进 replyer 的额外提示",
        mode=HookMode.BLOCKING,
        order=HookOrder.NORMAL,
        error_policy=ErrorPolicy.SKIP,
    )
    async def inject_wake(self, **kwargs: Any):
        if not self.config.enabled or not self.config.inject:
            return {"action": "continue"}
        session = str(kwargs.get("session_id") or "")
        if not session:
            chat = kwargs.get("chat") or {}
            session = str(chat.get("session_id") or chat.get("stream_id") or "default")
        cue = self._cues.get(session) or {}
        text = str(cue.get("text") or "")
        who = str(cue.get("who") or self.config.who)
        key = f"{session}:{text[:80]}"
        now = time.time()
        cached = self._last_wake.get(key)
        if cached and now - cached[0] < 3:
            wake = cached[1]
        else:
            data = await self._post("/wake", {"id": self.config.brain_id, "who": who, "text": text})
            wake = str(data.get("text") or "").strip()
            self._last_wake[key] = (now, wake)
            if len(self._last_wake) > 200:
                for k in list(self._last_wake)[:50]:
                    self._last_wake.pop(k, None)
        if not wake:
            return {"action": "continue"}
        old = str(kwargs.get("extra_prompt") or "")
        kwargs["extra_prompt"] = (old + "\n\n" if old else "") + "【脑内状态｜不是用户发言】\n" + wake
        return {"action": "continue", "modified_kwargs": kwargs}


def create_plugin() -> MaiBotPlugin:
    return FeiyuBrainPlugin()

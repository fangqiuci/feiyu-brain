"""MaiBot 适配器的宿主模拟测试。

不是装 MaiBot；用最小假 maibot_sdk 导入真实 plugin.py，
验证 observe / wake / extra_prompt 注入。

    python scripts/test-maibot-hooks.py
"""

import asyncio
import importlib.util
import sys
import types
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
MAIN = ROOT / "integrations" / "maibot" / "plugin.py"

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


def module(name, **attrs):
    m = types.ModuleType(name)
    for k, v in attrs.items():
        setattr(m, k, v)
    sys.modules[name] = m
    return m


class HookMode:
    BLOCKING = "blocking"
    OBSERVE = "observe"


class HookOrder:
    EARLY = "early"
    NORMAL = "normal"
    LATE = "late"


class ErrorPolicy:
    SKIP = "skip"
    ABORT = "abort"
    LOG = "log"


class PluginConfigBase:
    pass


class MaiBotPlugin:
    pass


def Field(default=None, **_kwargs):
    return default


def HookHandler(*_args, **_kwargs):
    def deco(fn):
        return fn
    return deco


module("maibot_sdk", MaiBotPlugin=MaiBotPlugin, PluginConfigBase=PluginConfigBase, Field=Field, HookHandler=HookHandler)
module("maibot_sdk.types", HookMode=HookMode, HookOrder=HookOrder, ErrorPolicy=ErrorPolicy)

spec = importlib.util.spec_from_file_location("feiyu_maibot_plugin", MAIN)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

pass_n = 0
fails = []


def check(name, fn):
    global pass_n
    try:
        fn()
        pass_n += 1
        print("  ✔", name)
    except Exception as e:
        fails.append(f"{name}: {e}")
        print("  ✘", name, "->", e)


def make_plugin():
    p = mod.FeiyuBrainPlugin()
    p.ctx = SimpleNamespace(logger=SimpleNamespace(info=lambda *a, **k: None, warning=lambda *a, **k: None))
    p.config = SimpleNamespace(
        enabled=True, base_url="http://127.0.0.1:7788", token="", brain_id="default",
        observe=True, inject=True, who="用户", timeout_ms=1500,
    )
    calls = []

    async def fake_post(path, payload):
        calls.append((path, payload))
        if path == "/wake":
            return {"text": "【此刻的她】阿鱼\n【她的思维】· 说完就停，别总结"}
        return {"ok": True}

    p._post = fake_post
    return p, calls


def main():
    print("MaiBot 宿主模拟：")
    p, calls = make_plugin()

    async def run():
        await p.observe_message(message={
            "raw_message": "今天被领导骂了",
            "session_id": "s1",
            "user_info": {"user_nickname": "老爹", "user_id": "1001"},
        })
        out = await p.inject_wake(session_id="s1", extra_prompt="旧提示")
        return out

    out = asyncio.run(run())
    check("observe 调了 /observe", lambda: _assert(calls[0][0] == "/observe" and calls[0][1]["text"] == "今天被领导骂了"))
    check("wake 调了 /wake", lambda: _assert(any(c[0] == "/wake" for c in calls)))
    check("who 取昵称", lambda: _assert(calls[0][1]["who"] == "老爹"))
    check("extra_prompt 追加", lambda: _assert("旧提示" in out["modified_kwargs"]["extra_prompt"] and "【此刻的她】" in out["modified_kwargs"]["extra_prompt"]))
    check("返回 continue", lambda: _assert(out["action"] == "continue"))

    p2, c2 = make_plugin()

    async def empty():
        return await p2.observe_message(message={"raw_message": "", "session_id": "s2"})

    asyncio.run(empty())
    check("空消息不 observe", lambda: _assert(len(c2) == 0))

    print(f"\n{'─' * 40}")
    print(f"通过 {pass_n} 项，失败 {len(fails)} 项")
    for f in fails:
        print("  ✘", f)
    sys.exit(1 if fails else 0)


def _assert(v):
    if not v:
        raise AssertionError("断言失败")


if __name__ == "__main__":
    main()

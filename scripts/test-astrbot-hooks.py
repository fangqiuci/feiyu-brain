"""AstrBot 适配器的宿主模拟测试。

不是装 AstrBot，而是用最小假宿主导入真实的 integrations/astrbot/main.py，
验证 3.1 的草稿 → 终稿 → /learn 回调逻辑。

    python scripts/test-astrbot-hooks.py
"""

import asyncio
import importlib.util
import sys
import types
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent
MAIN = ROOT / "integrations" / "astrbot" / "main.py"


def module(name, **attrs):
    m = types.ModuleType(name)
    for k, v in attrs.items():
        setattr(m, k, v)
    sys.modules[name] = m
    return m


class Star:
    def __init__(self, context):
        self.context = context


class Event:
    def __init__(self, text, who="老爹", final="", draft=""):
        self.message_str = text
        self._who = who
        self._draft = draft
        self._result = types.SimpleNamespace(get_plain_text=lambda: final) if final else None

    def get_sender_name(self):
        return self._who

    def get_result(self):
        return self._result


class Resp:
    def __init__(self, text):
        self.completion_text = text


class Filter:
    def __getattr__(self, _name):
        def deco(*_args, **_kwargs):
            if _args and callable(_args[0]):
                return _args[0]

            def inner(fn):
                return fn

            return inner

        return deco


# 如果本机没有 aiohttp，也不影响：_post 会被替换
try:
    import aiohttp  # noqa: F401
except Exception:
    module("aiohttp", ClientSession=object, ClientTimeout=lambda **_: None)

module("astrbot")
module("astrbot.api", logger=types.SimpleNamespace(warning=lambda *a, **k: None, info=lambda *a, **k: None))
module("astrbot.api.event", AstrMessageEvent=Event, filter=Filter())
module("astrbot.api.star", Context=object, Star=Star, register=lambda *a, **k: (lambda cls: cls))

spec = importlib.util.spec_from_file_location("feiyu_astrbot_main", MAIN)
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


async def calls_for(config, event, draft):
    plugin = mod.FeiyuBrain(None, config)
    calls = []

    async def fake_post(path, payload, timeout=8):
        calls.append((path, payload))
        return {"ok": True}

    plugin._post = fake_post
    if draft is not None:
        await plugin.capture_draft(event, Resp(draft))
    await plugin.learn_final(event)
    return calls


def main():
    print("AstrBot 宿主模拟：")
    # 1. 正常草稿 + 终稿
    e = Event("今天被领导骂了", final="谁惹你了？")
    calls = asyncio.run(calls_for({"learn": True}, e, "别难过，一切都会好的。"))
    learn = [c for c in calls if c[0] == "/learn"]
    check("草稿+终稿 → /learn", lambda: (_ for _ in ()).throw(AssertionError(calls)) if len(learn) != 1 else None)
    check("draft 非空", lambda: _assert(learn[0][1]["draft"] == "别难过，一切都会好的。"))
    check("final 非空", lambda: _assert(learn[0][1]["final"] == "谁惹你了？"))
    check("scene 用了用户原话", lambda: _assert(learn[0][1]["scene"] == "今天被领导骂了"))
    check("who 是发送者", lambda: _assert(learn[0][1]["who"] == "老爹"))

    # 2. 草稿 = 终稿：不学
    e2 = Event("在吗", final="在")
    calls2 = asyncio.run(calls_for({"learn": True}, e2, "在"))
    check("草稿=终稿不回调", lambda: _assert(not [c for c in calls2 if c[0] == "/learn"]))

    # 3. 没有草稿：不学
    e3 = Event("在吗", final="在")
    calls3 = asyncio.run(calls_for({"learn": True}, e3, ""))
    check("无草稿不回调", lambda: _assert(not [c for c in calls3 if c[0] == "/learn"]))

    # 4. learn:false 不学
    e4 = Event("在吗", final="在")
    calls4 = asyncio.run(calls_for({"learn": False}, e4, "草稿"))
    check("learn:false 不回调", lambda: _assert(not [c for c in calls4 if c[0] == "/learn"]))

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

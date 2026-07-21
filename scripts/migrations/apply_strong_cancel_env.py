from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENV_EXAMPLE = ROOT / "subtitle-tool-v2" / ".env.example"


def main() -> None:
    text = ENV_EXAMPLE.read_text(encoding="utf-8").replace("\r\n", "\n")
    if "SUBTITLE_TOOL_WORKER_CONTROL_TOKEN=" in text:
        print("strong cancellation environment already present")
        return
    anchor = "SUBTITLE_TOOL_SESSION_TOKEN=\n"
    replacement = (
        "SUBTITLE_TOOL_SESSION_TOKEN=\n"
        "# Gateway 调用 Worker 控制接口使用；默认可与桌面会话令牌相同。\n"
        "SUBTITLE_TOOL_WORKER_CONTROL_TOKEN=\n"
    )
    if anchor not in text:
        raise AssertionError("session token environment anchor missing")
    ENV_EXAMPLE.write_text(
        text.replace(anchor, replacement, 1), encoding="utf-8", newline="\n"
    )
    print("strong cancellation environment applied")


if __name__ == "__main__":
    main()

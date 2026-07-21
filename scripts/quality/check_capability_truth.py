"""Static contract checks for truthful capability and translation behavior."""

from __future__ import annotations

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AI_SERVICE = ROOT / "subtitle-tool-v2" / "src" / "services" / "aiService.ts"
SPEAKER = ROOT / "subtitle-tool-v2" / "speaker_diarization.py"
TRANSLATE = ROOT / "subtitle-tool-v2" / "translate_api.py"


def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise AssertionError(f"missing {label}: {needle}")


def forbid(text: str, needle: str, label: str) -> None:
    if needle in text:
        raise AssertionError(f"forbidden {label}: {needle}")


def main() -> None:
    ai = AI_SERVICE.read_text(encoding="utf-8")
    speaker = SPEAKER.read_text(encoding="utf-8")
    translate = TRANSLATE.read_text(encoding="utf-8")

    ast.parse(speaker, filename=str(SPEAKER))
    ast.parse(translate, filename=str(TRANSLATE))

    forbid(ai, "getMockTranslate", "frontend mock translation")
    forbid(ai, "使用模拟翻译", "frontend false-success log")
    forbid(ai, "translatedMap.get(sub.id) || sub.sourceText", "source-text fallback")
    require(ai, "翻译服务不可用：", "frontend explicit failure")
    require(ai, "translateQualityUrl", "configured quality endpoint")

    forbid(speaker, "get_mock_result", "speaker mock result")
    forbid(speaker, "mock_mode", "speaker mock health")
    forbid(speaker, '"status": "healthy"', "unconditional healthy state")
    require(speaker, "DIARIZATION_UNAVAILABLE", "speaker unavailable contract")
    require(speaker, "REMOTE_AUDIO_URL_DISABLED", "remote URL safety gate")
    require(speaker, '"data_leaves_device": False', "local-data disclosure")

    forbid(translate, "truncate_text", "translation content truncation")
    forbid(translate, "adjusted_end", "translation timing shrink")
    forbid(translate, "translations.get(idx, origin)", "quality source fallback")
    forbid(translate, '"status": "healthy"', "unconditional translation health")
    require(translate, "TRANSLATION_PROVIDER_NOT_CONFIGURED", "provider readiness contract")
    require(translate, '"data_leaves_device": True', "online-data disclosure")
    require(translate, "await asyncio.to_thread", "non-blocking provider execution")

    print("capability truth contracts passed")


if __name__ == "__main__":
    main()

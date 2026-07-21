import json
import uuid
from pathlib import Path
from typing import Any, Optional

_DATA_DIR = Path(__file__).parent / "data"

_text_anim_cache: Optional[dict[str, dict]] = None
_video_anim_cache: Optional[dict[str, dict]] = None
_effect_cache: Optional[dict[str, dict]] = None


def _load_text_animations() -> dict[str, dict]:
    global _text_anim_cache
    if _text_anim_cache is None:
        data_file = _DATA_DIR / "text_animations.json"
        if not data_file.exists():
            _text_anim_cache = {}
            return _text_anim_cache
        with open(data_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        _text_anim_cache = {}
        for item in data:
            for key in ("ruchang", "chuchang", "xunhuan"):
                entries = item.get(key, [])
                for entry in entries:
                    rid = entry.get("resource_id", "")
                    if rid:
                        _text_anim_cache[rid] = entry
    return _text_anim_cache


def _load_video_animations() -> dict[str, dict]:
    global _video_anim_cache
    if _video_anim_cache is None:
        data_file = _DATA_DIR / "video_animations.json"
        if not data_file.exists():
            _video_anim_cache = {}
            return _video_anim_cache
        with open(data_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        _video_anim_cache = {}
        for item in data:
            for key in ("ins", "out", "group"):
                entries = item.get(key, [])
                for entry in entries:
                    rid = entry.get("resource_id", "")
                    if rid:
                        _video_anim_cache[rid] = entry
    return _video_anim_cache


def _load_video_effects() -> dict[str, dict]:
    global _effect_cache
    if _effect_cache is None:
        data_file = _DATA_DIR / "video_effects.json"
        if not data_file.exists():
            _effect_cache = {}
            return _effect_cache
        with open(data_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        _effect_cache = {}
        for entry in data:
            rid = entry.get("resource_id", "")
            if rid:
                _effect_cache[rid] = entry
    return _effect_cache


def add_text_animations(
    draft_content: dict[str, Any],
    ruchang_resource_id: str = "",
    chuchang_resource_id: str = "",
    xunhuan_resource_id: str = "",
) -> dict[str, Any]:
    animations_list: list[dict[str, Any]] = []
    lookup = _load_text_animations()

    for rid in (ruchang_resource_id, chuchang_resource_id, xunhuan_resource_id):
        if rid and rid in lookup:
            animations_list.append(lookup[rid])

    animations_obj = {
        "animations": animations_list,
        "id": str(uuid.uuid4()),
        "multi_language_current": "none",
        "type": "sticker_animation",
    }
    draft_content["materials"]["material_animations"].append(animations_obj)
    return animations_obj


def add_video_animations(
    draft_content: dict[str, Any],
    in_resource_id: str = "",
    out_resource_id: str = "",
    loop_resource_id: str = "",
) -> dict[str, Any]:
    animations_list: list[dict[str, Any]] = []
    lookup = _load_video_animations()

    for rid in (in_resource_id, out_resource_id, loop_resource_id):
        if rid and rid in lookup:
            animations_list.append(lookup[rid])

    animations_obj = {
        "animations": animations_list,
        "id": str(uuid.uuid4()),
        "multi_language_current": "none",
        "type": "sticker_animation",
    }
    draft_content["materials"]["material_animations"].append(animations_obj)
    return animations_obj


def add_video_effects(
    draft_content: dict[str, Any],
    resource_id: str,
) -> Optional[dict[str, Any]]:
    lookup = _load_video_effects()
    effect = lookup.get(resource_id)
    if effect is None:
        return None

    effect_copy = dict(effect)
    effect_copy["id"] = str(uuid.uuid4())
    draft_content["materials"]["video_effects"].append(effect_copy)
    return effect_copy

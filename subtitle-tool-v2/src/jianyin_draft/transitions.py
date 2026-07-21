import json
import uuid
from pathlib import Path
from typing import Any, Optional

_DATA_DIR = Path(__file__).parent / "data"

_transition_cache: Optional[dict[str, dict]] = None


def _load_transitions() -> dict[str, dict]:
    global _transition_cache
    if _transition_cache is None:
        data_file = _DATA_DIR / "transitions.json"
        if not data_file.exists():
            _transition_cache = {}
            return _transition_cache
        with open(data_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        _transition_cache = {}
        for entry in data:
            rid = entry.get("resource_id", "")
            if rid:
                _transition_cache[rid] = entry
    return _transition_cache


def get_all_transitions(
    category: str = "",
    vip_only: bool = False,
    free_only: bool = False,
) -> list[dict[str, Any]]:
    lookup = _load_transitions()
    results = list(lookup.values())
    if category:
        results = [t for t in results if t.get("category_id") == category]
    if vip_only:
        results = [t for t in results if t.get("is_vip")]
    if free_only:
        results = [t for t in results if not t.get("is_vip")]
    return results


def add_transition(
    draft_content: dict[str, Any],
    resource_id: str,
) -> Optional[dict[str, Any]]:
    lookup = _load_transitions()
    template = lookup.get(resource_id)
    if template is None:
        return None

    effect = {
        "algorithm_artifact_path": "",
        "apply_target_type": 1,
        "apply_time_range": None,
        "category_id": template.get("category_id", ""),
        "category_name": template.get("category_name", ""),
        "common_keyframes": [],
        "disable_effect_faces": [],
        "effect_id": template.get("effect_id", ""),
        "formula_id": "",
        "id": str(uuid.uuid4()),
        "name": template.get("name", ""),
        "path": "",
        "platform": "all",
        "render_index": 0,
        "request_id": "",
        "resource_id": resource_id,
        "source_platform": 0,
        "time_range": None,
        "track_render_index": 0,
        "type": "transition",
        "value": 1,
        "version": "",
    }

    adjust_params = []
    default_dura = template.get("default_duration", 500000)
    is_overlap = template.get("is_overlap", True)
    adjust_params.append({
        "default": default_dura / 1000000.0,
        "effect_key": "transition_duration",
        "max": 4.0,
        "min": 0.2,
    })
    adjust_params.append({
        "default": is_overlap,
        "effect_key": "transition_overlap",
        "max": 1,
        "min": 0,
    })
    effect["adjust_params"] = adjust_params

    draft_content["materials"]["transitions"].append(effect)
    return effect

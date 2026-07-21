import random
from typing import Optional

from .animations import _load_text_animations, _load_video_animations, _load_video_effects
from .transitions import _load_transitions


def random_text_animation(
    anim_type: str = "in",
    vip_mode: int = 0,
) -> Optional[dict]:
    lookup = _load_text_animations()
    if not lookup:
        return None

    candidates = []
    for entry in lookup.values():
        entry_type = entry.get("type", "")
        entry_category = entry.get("category_id", "")
        if anim_type == "in" and entry_category not in ("ruchang",):
            continue
        if anim_type == "out" and entry_category not in ("chuchang",):
            continue
        if anim_type == "loop" and entry_category not in ("xunhuan",):
            continue
        if vip_mode == 1 and entry.get("is_vip"):
            continue
        if vip_mode == 2 and not entry.get("is_vip"):
            continue
        candidates.append(entry)

    if not candidates:
        return None
    return random.choice(candidates)


def random_video_animation(
    anim_type: str = "in",
    vip_mode: int = 0,
) -> Optional[dict]:
    lookup = _load_video_animations()
    if not lookup:
        return None

    candidates = []
    for entry in lookup.values():
        entry_category = entry.get("category_id", "")
        if anim_type == "in" and entry_category not in ("in", "ins"):
            continue
        if anim_type == "out" and entry_category not in ("out",):
            continue
        if anim_type == "loop" and entry_category not in ("group",):
            continue
        if vip_mode == 1 and entry.get("is_vip"):
            continue
        if vip_mode == 2 and not entry.get("is_vip"):
            continue
        candidates.append(entry)

    if not candidates:
        return None
    return random.choice(candidates)


def random_video_effect(
    vip_mode: int = 0,
) -> Optional[dict]:
    lookup = _load_video_effects()
    if not lookup:
        return None

    candidates = []
    for entry in lookup.values():
        if vip_mode == 1 and entry.get("is_vip"):
            continue
        if vip_mode == 2 and not entry.get("is_vip"):
            continue
        candidates.append(entry)

    if not candidates:
        return None
    return random.choice(candidates)


def random_transition(
    category: str = "",
    vip_mode: int = 0,
) -> Optional[dict]:
    lookup = _load_transitions()
    if not lookup:
        return None

    candidates = []
    for entry in lookup.values():
        if category and entry.get("category_id") != category:
            continue
        if vip_mode == 1 and entry.get("is_vip"):
            continue
        if vip_mode == 2 and not entry.get("is_vip"):
            continue
        candidates.append(entry)

    if not candidates:
        return None
    return random.choice(candidates)


def random_animation_set(
    vip_mode: int = 0,
) -> dict:
    text_in = random_text_animation("in", vip_mode)
    text_out = random_text_animation("out", vip_mode)
    text_loop = random_text_animation("loop", vip_mode)
    video_in = random_video_animation("in", vip_mode)
    video_out = random_video_animation("out", vip_mode)
    video_loop = random_video_animation("loop", vip_mode)
    effect = random_video_effect(vip_mode)

    return {
        "tx_in_ani_res_id": text_in.get("resource_id", "") if text_in else "",
        "tx_out_ani_res_id": text_out.get("resource_id", "") if text_out else "",
        "tx_loop_ani_res_id": text_loop.get("resource_id", "") if text_loop else "",
        "im_in_ani_res_id": video_in.get("resource_id", "") if video_in else "",
        "im_out_ani_res_id": video_out.get("resource_id", "") if video_out else "",
        "im_loop_ani_res_id": video_loop.get("resource_id", "") if video_loop else "",
        "effects_resource_id": effect.get("resource_id", "") if effect else "",
    }

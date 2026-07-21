import uuid
from typing import Any

from .time_utils import make_source_timerange, make_target_timerange


def add_new_tracks(
    draft_content: dict[str, Any],
    track_type: str,
) -> dict[str, Any]:
    track = {
        "attribute": 0,
        "flag": 1,
        "id": str(uuid.uuid4()),
        "segments": [],
        "type": track_type,
    }
    draft_content["tracks"].append(track)
    return track


def add_new_segments(
    track: dict[str, Any],
    material_id: str,
    start_us: int,
    duration_us: int,
) -> dict[str, Any]:
    segment = {
        "caption_info": None,
        "cartoon": False,
        "clip": {
            "alpha": 1.0,
            "flip": {"horizontal": False, "vertical": False},
            "rotation": 0.0,
            "scale": {"x": 1.0, "y": 1.0},
            "transform": {"x": 0.0, "y": 0.0},
        },
        "common_keyframes": [],
        "enable_adjust": True,
        "enable_color_correct_adjust": False,
        "enable_color_curves": True,
        "enable_color_match_adjust": False,
        "enable_color_wheels": True,
        "enable_lut": True,
        "enable_smart_color_adjust": False,
        "extra_material_refs": [],
        "group_id": "",
        "hdr_settings": {"intensity": 1.0, "mode": 1, "nits": 1000},
        "id": str(uuid.uuid4()),
        "intensifies_audio": False,
        "is_placeholder": False,
        "is_tone_modify": False,
        "keyframe_refs": [],
        "last_nonzero_volume": 1.0,
        "material_id": material_id,
        "render_index": 1,
        "responsive_layout": {
            "enable": False,
            "horizontal_pos_layout": 0,
            "size_layout": 0,
            "target_follow": "",
            "vertical_pos_layout": 0,
        },
        "reverse": False,
        "source_timerange": make_source_timerange(duration_us, 0),
        "speed": 1.0,
        "target_timerange": make_target_timerange(duration_us, start_us),
        "template_id": "",
        "template_scene": "default",
        "track_attribute": 0,
        "track_render_index": 3,
        "uniform_scale": {"on": True, "value": 1.0},
        "visible": True,
        "volume": 1.0,
    }
    track["segments"].append(segment)
    return segment

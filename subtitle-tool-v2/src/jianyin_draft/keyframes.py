import uuid
from typing import Any


def _calc_position_and_scale(
    animation: int, magnification: float
) -> tuple[dict, dict, dict, dict]:
    m = magnification / 100.0
    pos_v1 = {"x": 0.0, "y": 0.0}
    pos_v2 = {"x": 0.0, "y": 0.0}
    scale_v3 = {"x": m + 1, "y": m + 1}
    scale_v4 = {"x": m + 1, "y": m + 1}

    if animation == 0:
        pass
    elif animation == 1:
        pos_v1 = {"x": -m, "y": 0.0}
        pos_v2 = {"x": m, "y": 0.0}
    elif animation == 2:
        pos_v1 = {"x": m, "y": 0.0}
        pos_v2 = {"x": -m, "y": 0.0}
    elif animation == 3:
        pos_v1 = {"x": 0.0, "y": -m}
        pos_v2 = {"x": 0.0, "y": m}
    elif animation == 4:
        pos_v1 = {"x": 0.0, "y": m}
        pos_v2 = {"x": 0.0, "y": -m}
    elif animation == 5:
        scale_v3 = {"x": 1.0, "y": 1.0}
        scale_v4 = {"x": m + 1, "y": m + 1}
    elif animation == 6:
        scale_v3 = {"x": m + 1, "y": m + 1}
        scale_v4 = {"x": 1.0, "y": 1.0}

    return pos_v1, pos_v2, scale_v3, scale_v4


def _make_keyframe_video(
    kf_id: str, position: dict, scale: dict, time_offset: int
) -> dict[str, Any]:
    return {
        "alpha": 1.0,
        "brightness_value": 0.0,
        "chroma_intensity": 0.0,
        "chroma_shadow": 0.0,
        "contrast_value": 0.0,
        "effect_adjust_param_1": 1.0,
        "effect_adjust_param_2": 1.0,
        "effect_adjust_param_3": 1.0,
        "fade_value": 0.0,
        "figure_slim": None,
        "figure_stretch": None,
        "figure_zoom": None,
        "filter_value": 1.0,
        "flags": 7,
        "graph": None,
        "highlight_value": 0.0,
        "id": kf_id,
        "last_volume": 1.0,
        "light_sensation_value": 0.0,
        "log_color_wheels_intensity": 1.0,
        "lut_value": 0.0,
        "mask_config": None,
        "particle_value": 0.0,
        "position": position,
        "primary_color_wheels_intensity": 1.0,
        "rotation": 0.0,
        "saturation_value": 0.0,
        "scale": scale,
        "shadow_value": 0.0,
        "sharpen_value": 0.0,
        "smart_color_adjust_value": 0.0,
        "temperature_value": 0.0,
        "time_offset": time_offset,
        "tone_value": 0.0,
        "type": "video",
        "vignetting_value": 0.0,
        "volume": 1.0,
    }


def add_keyframes(
    draft_content: dict[str, Any],
    track: dict[str, Any],
    image_id: str,
    magnification: float = 15,
    animation: int = 1,
    start_us: int = 0,
    duration_us: int = 0,
) -> None:
    pos_v1, pos_v2, scale_v3, scale_v4 = _calc_position_and_scale(
        animation, magnification
    )

    kf_id_v1 = str(uuid.uuid4())
    kf_id_v2 = str(uuid.uuid4())
    canvas_id = str(uuid.uuid4())
    speed_id = str(uuid.uuid4())
    mapping_id = str(uuid.uuid4())

    video_v1 = _make_keyframe_video(kf_id_v1, pos_v1, scale_v3, 0)
    video_v2 = _make_keyframe_video(kf_id_v2, pos_v2, scale_v4, duration_us)

    canvas = {
        "album_image": "",
        "blur": 0.0,
        "color": "",
        "id": canvas_id,
        "image": "",
        "image_id": "",
        "image_name": "",
        "source_platform": 0,
        "team_id": "",
        "type": "canvas_color",
    }

    mapping = {
        "audio_channel_mapping": 0,
        "id": mapping_id,
        "is_config_open": False,
        "type": "none",
    }

    speed = {
        "curve_speed": None,
        "id": speed_id,
        "mode": 0,
        "speed": 1.0,
        "type": "speed",
    }

    m = magnification / 100.0
    segment = {
        "cartoon": False,
        "clip": {
            "alpha": 1.0,
            "flip": {"horizontal": False, "vertical": False},
            "rotation": 0.0,
            "scale": {"x": m + 1, "y": m + 1},
            "transform": {"x": 0.0, "y": 0.0},
        },
        "common_keyframes": [],
        "enable_adjust": True,
        "enable_color_curves": True,
        "enable_color_wheels": True,
        "enable_lut": True,
        "enable_smart_color_adjust": False,
        "extra_material_refs": [speed_id, canvas_id, mapping_id],
        "group_id": "",
        "hdr_settings": {"intensity": 1.0, "mode": 1, "nits": 1000},
        "id": str(uuid.uuid4()),
        "intensifies_audio": False,
        "is_placeholder": False,
        "is_tone_modify": False,
        "keyframe_refs": [kf_id_v1, kf_id_v2],
        "last_nonzero_volume": 1.0,
        "material_id": image_id,
        "render_index": 0,
        "reverse": False,
        "source_timerange": {"duration": duration_us, "start": 0},
        "speed": 1.0,
        "target_timerange": {"duration": duration_us, "start": start_us},
        "template_id": "",
        "template_scene": "default",
        "track_attribute": 0,
        "track_render_index": 0,
        "visible": True,
        "volume": 1.0,
    }

    draft_content["keyframes"]["videos"].extend([video_v1, video_v2])
    draft_content["materials"]["canvases"].append(canvas)
    draft_content["materials"]["sound_channel_mappings"].append(mapping)
    draft_content["materials"]["speeds"].append(speed)
    track["segments"].append(segment)

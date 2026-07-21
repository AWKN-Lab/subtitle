import os
import uuid
from typing import Any


def add_audio(
    draft_content: dict[str, Any],
    audio_path: str,
    duration_us: int,
) -> dict[str, Any]:
    audio = {
        "app_id": 0,
        "category_id": "",
        "category_name": "local",
        "check_flag": 1,
        "duration": duration_us,
        "effect_id": "",
        "formula_id": "",
        "id": str(uuid.uuid4()),
        "intensifies_path": "",
        "local_material_id": str(uuid.uuid4()),
        "music_id": str(uuid.uuid4()),
        "name": os.path.basename(audio_path),
        "path": audio_path,
        "request_id": "",
        "resource_id": "",
        "source_platform": 0,
        "team_id": "",
        "text_id": "",
        "tone_category_id": "",
        "tone_category_name": "",
        "tone_effect_id": "",
        "tone_effect_name": "",
        "tone_speaker": "",
        "tone_type": "",
        "type": "extract_music",
        "video_id": "",
        "wave_points": [],
    }
    draft_content["materials"]["audios"].append(audio)
    return audio

import json
from typing import Any, Optional

from .add_audio import add_audio
from .add_text import add_text
from .add_video import add_video
from .animations import add_text_animations, add_video_animations, add_video_effects
from .constants import DEFAULT_CANVAS_HEIGHT, DEFAULT_CANVAS_WIDTH
from .drafts_task import create_draft_file, get_draft_json, save_draft_json
from .styled_text import generate_styled_text
from .text_split import split_text_with_timing
from .time_utils import sec_to_us
from .tracks import add_new_segments, add_new_tracks


class DraftDetailItem:
    def __init__(
        self,
        mp3_url: str,
        duration: float,
        subtitle_start: float,
        subtitle_content: str,
        subtitle_duration: float = 0.0,
        key_words: str = "",
        img_url: str = "",
        img_width: int = 1920,
        img_height: int = 1080,
        tx_in_ani_res_id: str = "",
        tx_out_ani_res_id: str = "",
        tx_loop_ani_res_id: str = "",
        im_in_ani_res_id: str = "",
        im_out_ani_res_id: str = "",
        im_loop_ani_res_id: str = "",
        effects_resource_id: str = "",
        split_subtitle: bool = False,
        split_max_chars: int = 8,
    ):
        self.mp3_url = mp3_url
        self.duration = duration
        self.subtitle_start = subtitle_start
        self.subtitle_content = subtitle_content
        self.subtitle_duration = subtitle_duration or duration
        self.key_words = key_words
        self.img_url = img_url
        self.img_width = img_width
        self.img_height = img_height
        self.tx_in_ani_res_id = tx_in_ani_res_id
        self.tx_out_ani_res_id = tx_out_ani_res_id
        self.tx_loop_ani_res_id = tx_loop_ani_res_id
        self.im_in_ani_res_id = im_in_ani_res_id
        self.im_out_ani_res_id = im_out_ani_res_id
        self.im_loop_ani_res_id = im_loop_ani_res_id
        self.effects_resource_id = effects_resource_id
        self.split_subtitle = split_subtitle
        self.split_max_chars = split_max_chars


def jianyin_export_task(
    draft_path: str,
    draft_name: str,
    details: list[DraftDetailItem],
    canvas_width: int = DEFAULT_CANVAS_WIDTH,
    canvas_height: int = DEFAULT_CANVAS_HEIGHT,
) -> str:
    target_dir = create_draft_file(draft_path, draft_name)
    draft_content = get_draft_json(target_dir)

    draft_content["canvas_config"]["width"] = canvas_width
    draft_content["canvas_config"]["height"] = canvas_height

    audio_track = add_new_tracks(draft_content, "audio")
    text_track = add_new_tracks(draft_content, "text")
    image_track = add_new_tracks(draft_content, "video")
    image_track["is_default_name"] = True
    image_track["flag"] = 2
    texiao_track = add_new_tracks(draft_content, "effect")

    for item in details:
        duration_us = sec_to_us(item.duration)
        start_us = sec_to_us(item.subtitle_start)

        audio_obj = add_audio(draft_content, item.mp3_url, duration_us)
        add_new_segments(audio_track, audio_obj["id"], start_us, duration_us)

        if item.split_subtitle:
            sub_segments = split_text_with_timing(
                item.subtitle_content, start_us, duration_us,
                max_chars=item.split_max_chars,
            )
            for sub in sub_segments:
                text_obj = add_text(draft_content, sub["text"])
                if item.key_words:
                    text_obj["content"] = json.dumps(
                        generate_styled_text(sub["text"], item.key_words),
                        ensure_ascii=False,
                    )
                text_seg = add_new_segments(
                    text_track, text_obj["id"], sub["start_us"], sub["duration_us"],
                )
                text_seg["clip"]["transform"]["y"] = -0.8

                if item.tx_in_ani_res_id or item.tx_out_ani_res_id or item.tx_loop_ani_res_id:
                    tmp_ani = add_text_animations(
                        draft_content,
                        item.tx_in_ani_res_id,
                        item.tx_out_ani_res_id,
                        item.tx_loop_ani_res_id,
                    )
                    text_seg["extra_material_refs"].append(tmp_ani["id"])
        else:
            text_obj = add_text(draft_content, item.subtitle_content)
            if item.key_words:
                text_obj["content"] = json.dumps(
                    generate_styled_text(item.subtitle_content, item.key_words),
                    ensure_ascii=False,
                )
            text_seg = add_new_segments(text_track, text_obj["id"], start_us, duration_us)
            text_seg["clip"]["transform"]["y"] = -0.1

            if item.tx_in_ani_res_id or item.tx_out_ani_res_id or item.tx_loop_ani_res_id:
                tmp_ani = add_text_animations(
                    draft_content,
                    item.tx_in_ani_res_id,
                    item.tx_out_ani_res_id,
                    item.tx_loop_ani_res_id,
                )
                text_seg["extra_material_refs"].append(tmp_ani["id"])

        if item.img_url:
            img_duration_us = sec_to_us(item.subtitle_duration)
            image_obj = add_video(
                draft_content,
                item.img_url,
                img_duration_us,
                item.img_width,
                item.img_height,
                is_video=False,
            )
            v_seg = add_new_segments(image_track, image_obj["id"], start_us, duration_us)
            v_seg["clip"]["scale"]["x"] = 0.7
            v_seg["clip"]["scale"]["y"] = 0.7
            v_seg["clip"]["transform"]["y"] = 0.44

            if item.im_in_ani_res_id or item.im_out_ani_res_id or item.im_loop_ani_res_id:
                v_ani = add_video_animations(
                    draft_content,
                    item.im_in_ani_res_id,
                    item.im_out_ani_res_id,
                    item.im_loop_ani_res_id,
                )
                v_seg["extra_material_refs"].append(v_ani["id"])

        if item.effects_resource_id:
            effect = add_video_effects(draft_content, item.effects_resource_id)
            if effect:
                add_new_segments(texiao_track, effect["id"], start_us, duration_us)

    save_draft_json(target_dir, draft_content)
    return target_dir

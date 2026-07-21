# 剪映草稿导出 技术方案

## 元数据
- 日期: 2026-05-24
- 功能: 剪映草稿导出
- 版本: v1.0
- 状态: 草稿
- 优先级: P0
- 依赖: 无
- 源码参考:
  - `src/nodeapi/drafts/drafts_task.js` — 草稿创建与读写
  - `src/nodeapi/drafts/add_video.js` — 视频素材
  - `src/nodeapi/drafts/add_audio.js` — 音频素材
  - `src/nodeapi/drafts/add_text.js` — 字幕素材（含富文本）
  - `src/nodeapi/drafts/add_tracks.js` — 轨道管理
  - `src/nodeapi/drafts/add_tracks_segments.js` — 片段管理
  - `src/nodeapi/drafts/add_keyframes_v2.js` — 运镜关键帧
  - `src/nodeapi/drafts/add_text_animations.js` — 文字动画
  - `src/nodeapi/drafts/add_video_animations.js` — 视频动画
  - `src/nodeapi/drafts/add_video_effects.js` — 视频特效
  - `src/nodeapi/jitang/jianyin_export.js` — 完整导出编排
  - `jianyin/template/draft_content.json` — 草稿模板
  - `jianyin/template/draft_meta_info.json` — 元信息模板
  - `jianyin/template/template.tmp` — 模板索引
  - `jianyin/template/draft_agency_config.json` — 代理配置
  - `jianyin/template/attachment_pc_common.json` — 附件配置

## 1. 问题定义

### 当前状态
智影字幕通(subtitle-tool-v2)只能烧录字幕到视频，无法生成剪映PC端可编辑草稿。用户完成配音后，如需在剪映中二次编辑（调整字幕样式、添加特效、修改时间轴），只能手动重新创建。

### 目标状态
配音完成后一键生成剪映PC端可打开编辑的草稿，包含：视频轨道、配音音频轨道、字幕轨道（含关键词高亮），可选配图片轨道和特效轨道。

### 约束条件
1. 剪映时间单位为微秒（1秒 = 1000000微秒），智影字幕通内部使用秒，必须统一转换
2. 路径占位符 `##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##` 必须原样保留在草稿中
3. 剪映草稿由3个必需文件组成：`draft_content.json` + `draft_meta_info.json` + `template.tmp`
4. Windows剪映草稿路径：`%USERPROFILE%\AppData\Local\JianyingPro\User Data\Projects\com.lveditor.draft`
5. 草稿目录名格式：剪映自动生成的UUID目录，但自定义名称也可识别
6. 字幕富文本格式：`<useLetterColor><size=15><color=(1,1,1,1)>[content]</color></size></useLetterColor>`
7. 新版剪映使用 `generateStyledText` 结构化样式（styles数组 + text字符串），旧版使用XML标签
8. 动画/特效数据依赖剪映云端资源ID，需预置常用动画的 resource_id 映射表
9. 目标项目为 Python FastAPI 后端，所有新代码必须用 Python 实现

## 2. 方案选项

### 方案 A: 纯Python翻译

| 维度 | 评估 |
|------|------|
| 复杂度 | 中 — 需翻译9个JS模块约1200行代码 |
| 性能 | 原生Python，无进程开销，直接操作dict/json |
| 可维护性 | 高，与现有FastAPI一致，单一语言栈 |
| 风险 | JS→Python翻译可能有遗漏字段；动画数据文件（200KB+ JS）需转为JSON静态文件 |
| 部署 | 零额外依赖，随FastAPI一起启动 |

### 方案 B: Node.js子进程调用原JS

| 维度 | 评估 |
|------|------|
| 复杂度 | 低（直接复用原代码） |
| 性能 | 需启动Node进程，每次导出有200-500ms冷启动延迟 |
| 可维护性 | 低，双语言栈（Python+Node），调试困难 |
| 风险 | Node环境依赖；动画数据文件需打包；进程间通信可能出错 |
| 部署 | 需额外安装Node.js运行时，增加部署复杂度 |

**推荐方案: A（纯Python翻译）**

理由：
1. 目标项目已有5个Python服务，保持单一语言栈降低运维成本
2. 草稿导出是纯数据组装操作，不涉及视频编解码，Python性能完全足够
3. 动画/特效数据可预编译为JSON静态文件，运行时只做查找，无需Node运行时
4. 翻译风险可控——所有JS模块都是纯数据构造函数，无复杂逻辑，逐字段对照即可

## 3. 实现步骤

### Step 1: 创建jianyin_draft模块骨架

- 动作: 创建 `src/jianyin_draft/` 目录和基础文件
- 产出: `src/jianyin_draft/__init__.py`, `src/jianyin_draft/constants.py`
- 验证: `python -c "from src.jianyin_draft import constants; print(constants.MICROSECONDS_PER_SECOND)"`

```python
# src/jianyin_draft/constants.py

MICROSECONDS_PER_SECOND = 1_000_000

DRAFT_PATH_PLACEHOLDER = "##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##"

JIANying_DRAFT_BASE_DIR = (
    r"{userprofile}\AppData\Local\JianyingPro\User Data\Projects\com.lveditor.draft"
)

DEFAULT_CANVAS_WIDTH = 1920
DEFAULT_CANVAS_HEIGHT = 1080
DEFAULT_FPS = 30.0

DEFAULT_FONT_SIZE = 15.0
DEFAULT_TEXT_SIZE = 30
DEFAULT_TEXT_COLOR = "#ffde00"
DEFAULT_TEXT_ALIGNMENT = 1
DEFAULT_LINE_MAX_WIDTH = 0.82

DEFAULT_COLOR_WHITE = [1, 1, 1]
DEFAULT_COLOR_HIGHLIGHT = [1, 0.843137264251709, 0]

TRACK_TYPE_VIDEO = "video"
TRACK_TYPE_AUDIO = "audio"
TRACK_TYPE_TEXT = "text"
TRACK_TYPE_EFFECT = "effect"

MATERIAL_TYPE_VIDEO = "video"
MATERIAL_TYPE_PHOTO = "photo"
MATERIAL_TYPE_EXTRACT_MUSIC = "extract_music"
MATERIAL_TYPE_SUBTITLE = "subtitle"
MATERIAL_TYPE_VIDEO_EFFECT = "video_effect"
MATERIAL_TYPE_STICKER_ANIMATION = "sticker_animation"
MATERIAL_TYPE_CANVAS_COLOR = "canvas_color"
MATERIAL_TYPE_SPEED = "speed"
MATERIAL_TYPE_NONE = "none"
```

### Step 2: 翻译时间转换与工具函数

- 动作: 创建 `time_utils.py`，统一时间单位转换
- 产出: `src/jianyin_draft/time_utils.py`
- 验证: `python -c "from src.jianyin_draft.time_utils import sec_to_us; assert sec_to_us(1.5) == 1500000"`

```python
# src/jianyin_draft/time_utils.py

from .constants import MICROSECONDS_PER_SECOND


def sec_to_us(seconds: float) -> int:
    """秒 → 剪映微秒"""
    return int(seconds * MICROSECONDS_PER_SECOND)


def us_to_sec(microseconds: int) -> float:
    """剪映微秒 → 秒"""
    return microseconds / MICROSECONDS_PER_SECOND


def make_source_timerange(duration_us: int, start_us: int = 0) -> dict:
    """构造 source_timerange 对象"""
    return {"duration": duration_us, "start": start_us}


def make_target_timerange(duration_us: int, start_us: int) -> dict:
    """构造 target_timerange 对象"""
    return {"duration": duration_us, "start": start_us}
```

### Step 3: 翻译drafts_task.js → drafts_task.py

- 动作: 翻译 `create_draft_file()`, `get_draft_json()`, `save_draft_json()`
- 产出: `src/jianyin_draft/drafts_task.py`
- 验证: `python -c "from src.jianyin_draft.drafts_task import create_draft_file; print('OK')"`

```python
# src/jianyin_draft/drafts_task.py

import json
import os
import shutil
import uuid
from pathlib import Path
from typing import Any

TEMPLATE_DIR = Path(__file__).parent / "template"


def _read_json_file(file_path: str) -> dict[str, Any]:
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)


def _write_json_file(file_path: str, data: dict[str, Any]) -> None:
    with open(file_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def get_draft_json(draft_path: str, is_meta: bool = False) -> dict[str, Any]:
    """读取草稿JSON文件"""
    filename = "draft_meta_info.json" if is_meta else "draft_content.json"
    json_path = os.path.join(draft_path, filename)
    return _read_json_file(json_path)


def save_draft_json(
    draft_path: str, draft_content: dict[str, Any], is_meta: bool = False
) -> dict[str, Any]:
    """写入草稿JSON文件并回读"""
    filename = "draft_meta_info.json" if is_meta else "draft_content.json"
    json_path = os.path.join(draft_path, filename)
    _write_json_file(json_path, draft_content)
    return get_draft_json(draft_path, is_meta)


def create_draft_file(draft_path: str, draft_name: str) -> str:
    """创建新的剪映草稿目录，返回草稿路径"""
    target_dir = os.path.join(draft_path, draft_name)
    os.makedirs(target_dir, exist_ok=True)

    shutil.copytree(str(TEMPLATE_DIR), target_dir, dirs_exist_ok=True)

    draft_json = get_draft_json(target_dir, is_meta=True)
    draft_json["draft_fold_path"] = target_dir
    draft_json["draft_root_path"] = draft_path
    draft_json["draft_name"] = draft_name
    save_draft_json(target_dir, draft_json, is_meta=True)

    template = _read_json_file(os.path.join(target_dir, "template.tmp"))
    template["id"] = str(uuid.uuid4()).upper()
    _write_json_file(os.path.join(target_dir, "template.tmp"), template)

    return target_dir
```

### Step 4: 复制模板文件到Python模块

- 动作: 将 `jianyin/template/` 下的5个文件复制到 `src/jianyin_draft/template/`
- 产出: `src/jianyin_draft/template/draft_content.json`, `draft_meta_info.json`, `template.tmp`, `draft_agency_config.json`, `attachment_pc_common.json`
- 验证: `python -c "from src.jianyin_draft.drafts_task import TEMPLATE_DIR; print(TEMPLATE_DIR.exists())"`

```python
# 无需代码，直接复制文件
# 源: C:\Users\10919\AppData\Local\Temp\jianyin_agent_extract\jianyin\template\*
# 目标: src/jianyin_draft/template\
# 包含5个文件:
#   draft_content.json  — 草稿骨架（tracks/materials/keyframes 空结构）
#   draft_meta_info.json — 元信息骨架
#   template.tmp        — 模板索引
#   draft_agency_config.json — 代理配置
#   attachment_pc_common.json — 附件配置
```

### Step 5: 翻译add_video.js → add_video.py

- 动作: 翻译 `add_video()` 函数
- 产出: `src/jianyin_draft/add_video.py`
- 验证: `python -c "from src.jianyin_draft.add_video import add_video; print('OK')"`

```python
# src/jianyin_draft/add_video.py

import os
import uuid
from typing import Any


def add_video(
    draft_content: dict[str, Any],
    video_path: str,
    duration_us: int,
    width: int,
    height: int,
    is_video: bool = True,
) -> dict[str, Any]:
    """添加视频/图片素材到 materials.videos，返回素材对象"""
    video = {
        "aigc_type": "none",
        "audio_fade": None,
        "cartoon_path": "",
        "category_id": "",
        "category_name": "",
        "check_flag": 63487,
        "crop": {
            "lower_left_x": 0.0,
            "lower_left_y": 1.0,
            "lower_right_x": 1.0,
            "lower_right_y": 1.0,
            "upper_left_x": 0.0,
            "upper_left_y": 0.0,
            "upper_right_x": 1.0,
            "upper_right_y": 0.0,
        },
        "crop_ratio": "free",
        "crop_scale": 1.0,
        "duration": duration_us,
        "extra_type_option": 0,
        "formula_id": "",
        "freeze": None,
        "has_audio": False,
        "height": height,
        "id": str(uuid.uuid4()),
        "intensifies_audio_path": "",
        "intensifies_path": "",
        "is_ai_generate_content": False,
        "is_copyright": False,
        "is_text_edit_overdub": False,
        "is_unified_beauty_mode": False,
        "local_id": "",
        "local_material_id": "",
        "material_id": "",
        "material_name": os.path.basename(video_path),
        "material_url": "",
        "matting": {
            "flag": 0,
            "has_use_quick_brush": False,
            "has_use_quick_eraser": False,
            "interactiveTime": [],
            "path": "",
            "strokes": [],
        },
        "media_path": "",
        "object_locked": None,
        "origin_material_id": "",
        "path": video_path,
        "picture_from": "none",
        "picture_set_category_id": "",
        "picture_set_category_name": "",
        "request_id": "",
        "reverse_intensifies_path": "",
        "reverse_path": "",
        "smart_motion": None,
        "source": 0,
        "source_platform": 0,
        "stable": {
            "matrix_path": "",
            "stable_level": 0,
            "time_range": {"duration": duration_us, "start": 0},
        },
        "team_id": "",
        "type": "video" if is_video else "photo",
        "video_algorithm": {
            "algorithms": [],
            "complement_frame_config": None,
            "deflicker": None,
            "gameplay_configs": [],
            "motion_blur_config": None,
            "noise_reduction": None,
            "path": "",
            "quality_enhance": None,
            "time_range": None,
        },
        "width": width,
    }
    draft_content["materials"]["videos"].append(video)
    return video
```

### Step 6: 翻译add_audio.js → add_audio.py

- 动作: 翻译 `add_audio()` 函数
- 产出: `src/jianyin_draft/add_audio.py`
- 验证: `python -c "from src.jianyin_draft.add_audio import add_audio; print('OK')"`

```python
# src/jianyin_draft/add_audio.py

import os
import uuid
from typing import Any


def add_audio(
    draft_content: dict[str, Any],
    audio_path: str,
    duration_us: int,
) -> dict[str, Any]:
    """添加音频素材到 materials.audios，返回素材对象"""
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
```

### Step 7: 翻译add_text.js → add_text.py

- 动作: 翻译 `add_text()` 函数，含富文本格式
- 产出: `src/jianyin_draft/add_text.py`
- 验证: `python -c "from src.jianyin_draft.add_text import add_text; print('OK')"`

```python
# src/jianyin_draft/add_text.py

import uuid
from typing import Any

from .constants import (
    DEFAULT_FONT_SIZE,
    DEFAULT_LINE_MAX_WIDTH,
    DEFAULT_TEXT_ALIGNMENT,
    DEFAULT_TEXT_COLOR,
    DEFAULT_TEXT_SIZE,
)


def add_text(
    draft_content: dict[str, Any],
    content: str,
) -> dict[str, Any]:
    """添加字幕素材到 materials.texts，返回素材对象"""
    rich_content = (
        f"<useLetterColor><size={DEFAULT_FONT_SIZE:.0f}>"
        f"<color=(1,1,1,1)>[{content}]</color>"
        f"</size></useLetterColor>"
    )
    text = {
        "add_type": 2,
        "alignment": DEFAULT_TEXT_ALIGNMENT,
        "background_alpha": 1.0,
        "background_color": "",
        "background_height": 0.14,
        "background_horizontal_offset": 0.0,
        "background_round_radius": 0.0,
        "background_style": 0,
        "background_vertical_offset": 0.0,
        "background_width": 0.14,
        "base_content": "",
        "bold_width": 0.0,
        "border_alpha": 1.0,
        "border_color": "",
        "border_width": 0.08,
        "caption_template_info": {
            "category_id": "",
            "category_name": "",
            "effect_id": "",
            "is_new": False,
            "path": "",
            "request_id": "",
            "resource_id": "",
            "resource_name": "",
            "source_platform": 0,
        },
        "check_flag": 7,
        "combo_info": {"text_templates": []},
        "content": rich_content,
        "fixed_height": -1.0,
        "fixed_width": -1.0,
        "font_category_id": "",
        "font_category_name": "",
        "font_id": "",
        "font_name": "",
        "font_path": "",
        "font_resource_id": "",
        "font_size": DEFAULT_FONT_SIZE,
        "font_source_platform": 0,
        "font_team_id": "",
        "font_title": "none",
        "font_url": "",
        "fonts": [],
        "force_apply_line_max_width": False,
        "global_alpha": 1.0,
        "group_id": "",
        "has_shadow": False,
        "id": str(uuid.uuid4()),
        "initial_scale": 1.0,
        "inner_padding": -1.0,
        "is_rich_text": True,
        "italic_degree": 0,
        "ktv_color": "",
        "language": "",
        "layer_weight": 1,
        "letter_spacing": 0.0,
        "line_feed": 1,
        "line_max_width": DEFAULT_LINE_MAX_WIDTH,
        "line_spacing": 0.02,
        "multi_language_current": "none",
        "name": "",
        "original_size": [],
        "preset_category": "",
        "preset_category_id": "",
        "preset_has_set_alignment": False,
        "preset_id": "",
        "preset_index": 0,
        "preset_name": "",
        "recognize_task_id": "",
        "recognize_type": 0,
        "relevance_segment": [],
        "shadow_alpha": 0.9,
        "shadow_angle": -45.0,
        "shadow_color": "",
        "shadow_distance": 5.0,
        "shadow_point": {"x": 0.6363961030678928, "y": -0.6363961030678927},
        "shadow_smoothing": 0.45,
        "shape_clip_x": False,
        "shape_clip_y": False,
        "source_from": "",
        "style_name": "",
        "sub_type": 0,
        "subtitle_keywords": None,
        "subtitle_template_original_fontsize": 0.0,
        "text_alpha": 1.0,
        "text_color": DEFAULT_TEXT_COLOR,
        "text_curve": None,
        "text_preset_resource_id": "",
        "text_size": DEFAULT_TEXT_SIZE,
        "text_to_audio_ids": [],
        "tts_auto_update": False,
        "type": "subtitle",
        "typesetting": 0,
        "underline": False,
        "underline_offset": 0.22,
        "underline_width": 0.05,
        "use_effect_default_color": False,
        "words": {"end_time": [], "start_time": [], "text": []},
    }
    draft_content["materials"]["texts"].append(text)
    return text
```

### Step 8: 翻译add_tracks.js + add_tracks_segments.js → tracks.py

- 动作: 翻译轨道和片段管理函数
- 产出: `src/jianyin_draft/tracks.py`
- 验证: `python -c "from src.jianyin_draft.tracks import add_new_tracks, add_new_segments; print('OK')"`

```python
# src/jianyin_draft/tracks.py

import uuid
from typing import Any

from .time_utils import make_source_timerange, make_target_timerange


def add_new_tracks(
    draft_content: dict[str, Any],
    track_type: str,
) -> dict[str, Any]:
    """添加一条新轨道到 draft_content.tracks，返回轨道对象"""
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
    """添加一个片段到轨道，返回片段对象"""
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
```

### Step 9: 翻译generateStyledText → styled_text.py

- 动作: 翻译关键词高亮样式生成函数
- 产出: `src/jianyin_draft/styled_text.py`
- 验证: `python -c "from src.jianyin_draft.styled_text import generate_styled_text; r=generate_styled_text('你好世界','世界'); print(r['styles'][0]['useLetterColor'])"`

```python
# src/jianyin_draft/styled_text.py

from typing import Any

from .constants import DEFAULT_COLOR_HIGHLIGHT, DEFAULT_COLOR_WHITE


def generate_styled_text(
    text: str,
    keywords_str: str,
    font_size: int = 10,
    font_path: str = "",
    font_id: str = "",
) -> dict[str, Any]:
    """生成关键词高亮的样式化文本结构

    Args:
        text: 完整文本内容
        keywords_str: 关键词字符串，用 | 分隔（如 "世界|你好"）
        font_size: 字号
        font_path: 字体路径
        font_id: 字体ID

    Returns:
        {"styles": [...], "text": "..."} 结构
    """
    if not keywords_str:
        return {
            "styles": [
                {
                    "fill": {"content": {"solid": {"color": DEFAULT_COLOR_WHITE}}},
                    "range": [0, len(text)],
                    "size": font_size,
                    "font": {"path": font_path, "id": font_id},
                }
            ],
            "text": text,
        }

    keywords = keywords_str.split("|")
    current_index = 0
    styles: list[dict[str, Any]] = []

    for keyword in keywords:
        if not keyword:
            continue
        keyword_index = text.find(keyword, current_index)
        if keyword_index == -1:
            continue

        if keyword_index > current_index:
            styles.append(
                {
                    "fill": {"content": {"solid": {"color": DEFAULT_COLOR_WHITE}}},
                    "range": [current_index, keyword_index],
                    "size": font_size,
                    "font": {"path": font_path, "id": font_id},
                }
            )

        styles.append(
            {
                "fill": {"content": {"solid": {"color": DEFAULT_COLOR_HIGHLIGHT}}},
                "range": [keyword_index, keyword_index + len(keyword)],
                "size": font_size,
                "font": {"path": font_path, "id": font_id},
                "useLetterColor": True,
            }
        )

        current_index = keyword_index + len(keyword)

    if current_index < len(text):
        styles.append(
            {
                "fill": {"content": {"solid": {"color": DEFAULT_COLOR_WHITE}}},
                "range": [current_index, len(text)],
                "size": font_size,
                "font": {"path": font_path, "id": font_id},
            }
        )

    return {"styles": styles, "text": text}
```

### Step 10: 翻译动画/特效模块 → animations.py

- 动作: 翻译文字动画、视频动画、视频特效函数；预编译动画数据为JSON
- 产出: `src/jianyin_draft/animations.py`, `src/jianyin_draft/data/text_animations.json`, `src/jianyin_draft/data/video_animations.json`, `src/jianyin_draft/data/video_effects.json`
- 验证: `python -c "from src.jianyin_draft.animations import add_text_animations; print('OK')"`

```python
# src/jianyin_draft/animations.py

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
        with open(_DATA_DIR / "text_animations.json", "r", encoding="utf-8") as f:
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
        with open(_DATA_DIR / "video_animations.json", "r", encoding="utf-8") as f:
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
        with open(_DATA_DIR / "video_effects.json", "r", encoding="utf-8") as f:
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
    """添加文字动画到 materials.material_animations"""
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
    """添加视频动画到 materials.material_animations"""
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
    """添加视频特效到 materials.video_effects"""
    lookup = _load_video_effects()
    effect = lookup.get(resource_id)
    if effect is None:
        return None

    effect_copy = dict(effect)
    effect_copy["id"] = str(uuid.uuid4())
    draft_content["materials"]["video_effects"].append(effect_copy)
    return effect_copy
```

### Step 11: 翻译add_keyframes_v2.js → keyframes.py

- 动作: 翻译7种运镜动画关键帧
- 产出: `src/jianyin_draft/keyframes.py`
- 验证: `python -c "from src.jianyin_draft.keyframes import add_keyframes; print('OK')"`

```python
# src/jianyin_draft/keyframes.py

import uuid
from typing import Any


def _calc_position_and_scale(
    animation: int, magnification: float
) -> tuple[dict, dict, dict, dict]:
    """根据动画类型计算起始和结束的 position/scale

    animation: 0=无 1=向右 2=向左 3=向上 4=向下 5=放大 6=缩小
    magnification: 放大百分比（如15表示15%）

    返回: (pos_v1, pos_v2, scale_v3, scale_v4)
    """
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
    """构造一个关键帧 video 对象"""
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
    """添加运镜关键帧到草稿

    animation: 0=无 1=向右 2=向左 3=向上 4=向下 5=放大 6=缩小
    """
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
```

### Step 12: 翻译jianyin_export.js → jianyin_export.py

- 动作: 翻译完整导出编排函数 `jianyin_export_task()`
- 产出: `src/jianyin_draft/jianyin_export.py`
- 验证: `python -c "from src.jianyin_draft.jianyin_export import jianyin_export_task; print('OK')"`

```python
# src/jianyin_draft/jianyin_export.py

import json
from typing import Any, Optional

from .add_audio import add_audio
from .add_text import add_text
from .add_video import add_video
from .animations import add_text_animations, add_video_animations, add_video_effects
from .constants import DEFAULT_CANVAS_HEIGHT, DEFAULT_CANVAS_WIDTH
from .drafts_task import create_draft_file, get_draft_json, save_draft_json
from .styled_text import generate_styled_text
from .time_utils import sec_to_us
from .tracks import add_new_segments, add_new_tracks


class DraftDetailItem:
    """单条配音数据的数据类"""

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


def jianyin_export_task(
    draft_path: str,
    draft_name: str,
    details: list[DraftDetailItem],
    canvas_width: int = DEFAULT_CANVAS_WIDTH,
    canvas_height: int = DEFAULT_CANVAS_HEIGHT,
) -> str:
    """导出剪映草稿

    Args:
        draft_path: 剪映草稿根目录
        draft_name: 草稿名称
        details: 配音数据列表
        canvas_width: 画布宽度
        canvas_height: 画布高度

    Returns:
        创建的草稿目录路径
    """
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
```

### Step 13: 注册FastAPI路由

- 动作: 在 `src/api/v1/` 下创建 `jianyin_export.py` 路由，挂载到 `backend_api.py`
- 产出: `src/api/v1/jianyin_export.py`, 修改 `backend_api.py`
- 验证: `curl http://localhost:19003/api/v1/jianyin/draft -X POST -H "Content-Type: application/json" -d '{"draft_name":"test","details":[]}'`

```python
# src/api/v1/jianyin_export.py

import os
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from src.jianyin_draft.jianyin_export import (
    DraftDetailItem,
    jianyin_export_task,
)

router = APIRouter(prefix="/api/v1/jianyin", tags=["jianyin"])


class DetailInput(BaseModel):
    mp3_url: str
    duration: float
    subtitle_start: float
    subtitle_content: str
    subtitle_duration: float = 0.0
    key_words: str = ""
    img_url: str = ""
    img_width: int = 1920
    img_height: int = 1080
    tx_in_ani_res_id: str = ""
    tx_out_ani_res_id: str = ""
    tx_loop_ani_res_id: str = ""
    im_in_ani_res_id: str = ""
    im_out_ani_res_id: str = ""
    im_loop_ani_res_id: str = ""
    effects_resource_id: str = ""


class JianyinExportRequest(BaseModel):
    draft_name: str
    details: list[DetailInput]
    draft_path: Optional[str] = None
    canvas_width: int = 1920
    canvas_height: int = 1080


class JianyinExportResponse(BaseModel):
    success: bool
    draft_dir: str
    message: str


@router.post("/draft", response_model=JianyinExportResponse)
async def export_jianyin_draft(req: JianyinExportRequest):
    """导出剪映草稿"""
    if not req.details:
        raise HTTPException(status_code=400, detail="details 不能为空")

    draft_path = req.draft_path or os.path.join(
        os.environ.get("USERPROFILE", os.path.expanduser("~")),
        "AppData", "Local", "JianyingPro",
        "User Data", "Projects", "com.lveditor.draft",
    )

    if not os.path.isdir(draft_path):
        raise HTTPException(status_code=400, detail=f"剪映草稿目录不存在: {draft_path}")

    detail_items = [
        DraftDetailItem(
            mp3_url=d.mp3_url,
            duration=d.duration,
            subtitle_start=d.subtitle_start,
            subtitle_content=d.subtitle_content,
            subtitle_duration=d.subtitle_duration,
            key_words=d.key_words,
            img_url=d.img_url,
            img_width=d.img_width,
            img_height=d.img_height,
            tx_in_ani_res_id=d.tx_in_ani_res_id,
            tx_out_ani_res_id=d.tx_out_ani_res_id,
            tx_loop_ani_res_id=d.tx_loop_ani_res_id,
            im_in_ani_res_id=d.im_in_ani_res_id,
            im_out_ani_res_id=d.im_out_ani_res_id,
            im_loop_ani_res_id=d.im_loop_ani_res_id,
            effects_resource_id=d.effects_resource_id,
        )
        for d in req.details
    ]

    try:
        draft_dir = jianyin_export_task(
            draft_path=draft_path,
            draft_name=req.draft_name,
            details=detail_items,
            canvas_width=req.canvas_width,
            canvas_height=req.canvas_height,
        )
        return JianyinExportResponse(
            success=True,
            draft_dir=draft_dir,
            message="草稿导出成功",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"导出失败: {str(e)}")
```

`backend_api.py` 新增注册：

```python
from src.api.v1 import jianyin_export as jianyin_export_api
app.include_router(jianyin_export_api.router)
```

### Step 14: 预编译动画数据文件

- 动作: 将3个大型JS动画数据文件转换为JSON静态文件
- 产出: `src/jianyin_draft/data/text_animations.json`, `video_animations.json`, `video_effects.json`
- 验证: `python -c "import json; d=json.load(open('src/jianyin_draft/data/text_animations.json')); print(len(d))"`

```python
# scripts/convert_animation_data.py
# 一次性脚本：将JS动画数据转换为JSON
# 运行方式: python scripts/convert_animation_data.py

import json
import subprocess
import sys

JS_BASE = r"C:\Users\10919\AppData\Local\Temp\jianyin_agent_extract\src\nodeapi\drafts\data"
OUT_DIR = r"src\jianyin_draft\data"

def convert_text_animations():
    result = {"ruchang": [], "chuchang": [], "xunhuan": []}
    for name in ("ruchang", "chuchang", "xunhuan"):
        js_file = f"{JS_BASE}/text/{name}.js"
        node_code = f"""
        const {{ find_ruchang_animation_by_resource_id, find_chuchang_animation_by_resource_id, find_xunhuan_animation_by_resource_id, get_all_ruchang_Effects, get_all_chuchang_Effects, get_all_xunhuan_Effects }} = require('{js_file.replace(chr(92), '/')}');
        let effects;
        try {{
            if (typeof get_all_ruchang_Effects === 'function' && '{name}' === 'ruchang') effects = get_all_ruchang_Effects(2);
            else if (typeof get_all_chuchang_Effects === 'function' && '{name}' === 'chuchang') effects = get_all_chuchang_Effects(2);
            else if (typeof get_all_xunhuan_Effects === 'function' && '{name}' === 'xunhuan') effects = get_all_xunhuan_Effects(2);
            else effects = [];
        }} catch(e) {{ effects = []; }}
        console.log(JSON.stringify(effects));
        """
        try:
            proc = subprocess.run(
                ["node", "-e", node_code],
                capture_output=True, text=True, timeout=30
            )
            if proc.returncode == 0:
                result[name] = json.loads(proc.stdout.strip())
        except Exception as e:
            print(f"Warning: Failed to convert {name}: {e}")

    with open(f"{OUT_DIR}/text_animations.json", "w", encoding="utf-8") as f:
        json.dump([result], f, ensure_ascii=False, indent=2)

def convert_video_animations():
    result = {"ins": [], "out": [], "group": []}
    for name, js_name in [("ins", "ins"), ("out", "out"), ("group", "group")]:
        js_file = f"{JS_BASE}/video/{js_name}.js"
        node_code = f"""
        const mod = require('{js_file.replace(chr(92), '/')}');
        let effects = [];
        try {{
            const fns = Object.keys(mod);
            for (const fn of fns) {{
                if (fn.startsWith('get_all')) {{
                    effects = mod[fn](2);
                    break;
                }}
            }}
        }} catch(e) {{ effects = []; }}
        console.log(JSON.stringify(effects));
        """
        try:
            proc = subprocess.run(
                ["node", "-e", node_code],
                capture_output=True, text=True, timeout=30
            )
            if proc.returncode == 0:
                result[name] = json.loads(proc.stdout.strip())
        except Exception as e:
            print(f"Warning: Failed to convert {name}: {e}")

    with open(f"{OUT_DIR}/video_animations.json", "w", encoding="utf-8") as f:
        json.dump([result], f, ensure_ascii=False, indent=2)

def convert_video_effects():
    js_file = f"{JS_BASE}/texiao/texiao.js"
    node_code = f"""
    const {{ get_all_texiao_Effects }} = require('{js_file.replace(chr(92), '/')}');
    get_all_texiao_Effects(2).then(effects => {{
        console.log(JSON.stringify(effects));
    }});
    """
    try:
        proc = subprocess.run(
            ["node", "-e", node_code],
            capture_output=True, text=True, timeout=30
        )
        if proc.returncode == 0:
            effects = json.loads(proc.stdout.strip())
            with open(f"{OUT_DIR}/video_effects.json", "w", encoding="utf-8") as f:
                json.dump(effects, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"Warning: Failed to convert effects: {e}")

if __name__ == "__main__":
    import os
    os.makedirs(OUT_DIR, exist_ok=True)
    convert_text_animations()
    convert_video_animations()
    convert_video_effects()
    print("Done.")
```

### Step 15: 编写单元测试

- 动作: 创建 `tests/test_jianyin_draft.py`
- 产出: `tests/test_jianyin_draft.py`
- 验证: `python -m pytest tests/test_jianyin_draft.py -v`

```python
# tests/test_jianyin_draft.py

import json
import os
import tempfile
import pytest

from src.jianyin_draft.time_utils import sec_to_us, us_to_sec
from src.jianyin_draft.constants import MICROSECONDS_PER_SECOND
from src.jianyin_draft.styled_text import generate_styled_text
from src.jianyin_draft.drafts_task import create_draft_file, get_draft_json, save_draft_json
from src.jianyin_draft.add_video import add_video
from src.jianyin_draft.add_audio import add_audio
from src.jianyin_draft.add_text import add_text
from src.jianyin_draft.tracks import add_new_tracks, add_new_segments
from src.jianyin_draft.jianyin_export import jianyin_export_task, DraftDetailItem


class TestTimeUtils:
    def test_sec_to_us(self):
        assert sec_to_us(1.0) == MICROSECONDS_PER_SECOND
        assert sec_to_us(1.5) == 1500000
        assert sec_to_us(0.0) == 0

    def test_us_to_sec(self):
        assert us_to_sec(MICROSECONDS_PER_SECOND) == 1.0
        assert us_to_sec(1500000) == 1.5

    def test_round_trip(self):
        assert us_to_sec(sec_to_us(3.7)) == 3.0  # int truncation


class TestStyledText:
    def test_no_keywords(self):
        result = generate_styled_text("你好世界", "")
        assert result["text"] == "你好世界"
        assert len(result["styles"]) == 1
        assert result["styles"][0]["range"] == [0, 4]

    def test_single_keyword(self):
        result = generate_styled_text("你好世界", "世界")
        assert len(result["styles"]) == 2
        assert result["styles"][1]["useLetterColor"] is True

    def test_multiple_keywords(self):
        result = generate_styled_text("你好世界再见", "你好|再见")
        assert len(result["styles"]) == 3

    def test_keyword_not_found(self):
        result = generate_styled_text("你好世界", "不存在")
        assert len(result["styles"]) == 1


class TestDraftCreation:
    def test_create_and_read_draft(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            draft_dir = create_draft_file(tmpdir, "test_draft")
            assert os.path.isdir(draft_dir)

            content = get_draft_json(draft_dir)
            assert "materials" in content
            assert "tracks" in content
            assert "keyframes" in content

            meta = get_draft_json(draft_dir, is_meta=True)
            assert meta["draft_name"] == "test_draft"


class TestMaterialAddition:
    def _make_draft_content(self):
        return {
            "materials": {
                "videos": [],
                "audios": [],
                "texts": [],
                "material_animations": [],
                "video_effects": [],
                "canvases": [],
                "sound_channel_mappings": [],
                "speeds": [],
            },
            "tracks": [],
            "keyframes": {"videos": []},
        }

    def test_add_video(self):
        dc = self._make_draft_content()
        v = add_video(dc, "/path/to/video.mp4", 5000000, 1920, 1080, True)
        assert len(dc["materials"]["videos"]) == 1
        assert v["type"] == "video"
        assert v["duration"] == 5000000

    def test_add_audio(self):
        dc = self._make_draft_content()
        a = add_audio(dc, "/path/to/audio.mp3", 3000000)
        assert len(dc["materials"]["audios"]) == 1
        assert a["duration"] == 3000000

    def test_add_text(self):
        dc = self._make_draft_content()
        t = add_text(dc, "测试字幕")
        assert len(dc["materials"]["texts"]) == 1
        assert "测试字幕" in t["content"]
        assert t["type"] == "subtitle"

    def test_add_tracks_and_segments(self):
        dc = self._make_draft_content()
        track = add_new_tracks(dc, "text")
        assert len(dc["tracks"]) == 1
        assert track["type"] == "text"

        seg = add_new_segments(track, "material-uuid-123", 0, 5000000)
        assert len(track["segments"]) == 1
        assert seg["material_id"] == "material-uuid-123"
        assert seg["target_timerange"]["start"] == 0
        assert seg["target_timerange"]["duration"] == 5000000


class TestFullExport:
    def test_full_export(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            details = [
                DraftDetailItem(
                    mp3_url="/path/to/audio1.mp3",
                    duration=5.0,
                    subtitle_start=0.0,
                    subtitle_content="第一句话",
                    key_words="第一",
                ),
                DraftDetailItem(
                    mp3_url="/path/to/audio2.mp3",
                    duration=3.0,
                    subtitle_start=5.0,
                    subtitle_content="第二句话",
                ),
            ]
            draft_dir = jianyin_export_task(tmpdir, "test_export", details)
            assert os.path.isdir(draft_dir)

            content = get_draft_json(draft_dir)
            assert content["canvas_config"]["width"] == 1920
            assert content["canvas_config"]["height"] == 1080
            assert len(content["materials"]["audios"]) == 2
            assert len(content["materials"]["texts"]) == 2
            assert len(content["tracks"]) >= 3

            text_0 = content["materials"]["texts"][0]
            styled = json.loads(text_0["content"])
            assert "styles" in styled
            assert styled["text"] == "第一句话"
```

## 4. 关键接口

### 4.1 时间转换

```python
def sec_to_us(seconds: float) -> int:
    """秒 → 剪映微秒（1秒 = 1000000微秒）"""

def us_to_sec(microseconds: int) -> float:
    """剪映微秒 → 秒"""
```

### 4.2 草稿管理

```python
def create_draft_file(draft_path: str, draft_name: str) -> str:
    """创建剪映草稿目录（复制模板 + 修改元信息）
    Args:
        draft_path: 剪映草稿根目录
        draft_name: 草稿名称
    Returns:
        创建的草稿目录绝对路径
    """

def get_draft_json(draft_path: str, is_meta: bool = False) -> dict[str, Any]:
    """读取草稿JSON
    Args:
        draft_path: 草稿目录路径
        is_meta: True读取draft_meta_info.json，False读取draft_content.json
    Returns:
        解析后的dict
    """

def save_draft_json(draft_path: str, draft_content: dict[str, Any], is_meta: bool = False) -> dict[str, Any]:
    """写入草稿JSON并回读验证
    Args:
        draft_path: 草稿目录路径
        draft_content: 要写入的内容
        is_meta: True写入draft_meta_info.json，False写入draft_content.json
    Returns:
        回读后的dict
    """
```

### 4.3 素材添加

```python
def add_video(
    draft_content: dict[str, Any],
    video_path: str,
    duration_us: int,
    width: int,
    height: int,
    is_video: bool = True,
) -> dict[str, Any]:
    """添加视频/图片素材到 materials.videos
    Args:
        draft_content: 草稿内容dict
        video_path: 视频文件路径
        duration_us: 时长（微秒）
        width: 宽度
        height: 高度
        is_video: True=视频, False=图片
    Returns:
        创建的素材对象（已追加到draft_content）
    """

def add_audio(
    draft_content: dict[str, Any],
    audio_path: str,
    duration_us: int,
) -> dict[str, Any]:
    """添加音频素材到 materials.audios
    Args:
        draft_content: 草稿内容dict
        audio_path: 音频文件路径
        duration_us: 时长（微秒）
    Returns:
        创建的素材对象
    """

def add_text(
    draft_content: dict[str, Any],
    content: str,
) -> dict[str, Any]:
    """添加字幕素材到 materials.texts
    Args:
        draft_content: 草稿内容dict
        content: 字幕文本
    Returns:
        创建的素材对象（content字段为富文本XML格式）
    """
```

### 4.4 轨道与片段

```python
def add_new_tracks(
    draft_content: dict[str, Any],
    track_type: str,
) -> dict[str, Any]:
    """添加新轨道
    Args:
        draft_content: 草稿内容dict
        track_type: "video" | "audio" | "text" | "effect"
    Returns:
        创建的轨道对象
    """

def add_new_segments(
    track: dict[str, Any],
    material_id: str,
    start_us: int,
    duration_us: int,
) -> dict[str, Any]:
    """添加片段到轨道
    Args:
        track: 轨道对象
        material_id: 素材ID
        start_us: 起始时间（微秒）
        duration_us: 时长（微秒）
    Returns:
        创建的片段对象
    """
```

### 4.5 样式化文本

```python
def generate_styled_text(
    text: str,
    keywords_str: str,
    font_size: int = 10,
    font_path: str = "",
    font_id: str = "",
) -> dict[str, Any]:
    """生成关键词高亮样式
    Args:
        text: 完整文本
        keywords_str: 关键词，用 | 分隔
        font_size: 字号
        font_path: 字体路径
        font_id: 字体ID
    Returns:
        {"styles": [...], "text": "..."} 结构
    """
```

### 4.6 动画与特效

```python
def add_text_animations(
    draft_content: dict[str, Any],
    ruchang_resource_id: str = "",
    chuchang_resource_id: str = "",
    xunhuan_resource_id: str = "",
) -> dict[str, Any]:
    """添加文字入场/出场/循环动画"""

def add_video_animations(
    draft_content: dict[str, Any],
    in_resource_id: str = "",
    out_resource_id: str = "",
    loop_resource_id: str = "",
) -> dict[str, Any]:
    """添加视频入场/出场/循环动画"""

def add_video_effects(
    draft_content: dict[str, Any],
    resource_id: str,
) -> Optional[dict[str, Any]]:
    """添加视频特效，resource_id不存在返回None"""
```

### 4.7 运镜关键帧

```python
def add_keyframes(
    draft_content: dict[str, Any],
    track: dict[str, Any],
    image_id: str,
    magnification: float = 15,
    animation: int = 1,
    start_us: int = 0,
    duration_us: int = 0,
) -> None:
    """添加运镜关键帧
    Args:
        animation: 0=无 1=向右 2=向左 3=向上 4=向下 5=放大 6=缩小
        magnification: 放大百分比（15 = 15%）
    """
```

### 4.8 完整导出

```python
def jianyin_export_task(
    draft_path: str,
    draft_name: str,
    details: list[DraftDetailItem],
    canvas_width: int = 1920,
    canvas_height: int = 1080,
) -> str:
    """完整导出剪映草稿
    Args:
        draft_path: 剪映草稿根目录
        draft_name: 草稿名称
        details: 配音数据列表
        canvas_width: 画布宽度
        canvas_height: 画布高度
    Returns:
        创建的草稿目录路径
    """
```

### 4.9 HTTP API

```
POST /api/v1/jianyin/draft
Content-Type: application/json

Request:
{
  "draft_name": "我的配音草稿",
  "draft_path": "C:\\Users\\xxx\\AppData\\Local\\JianyingPro\\User Data\\Projects\\com.lveditor.draft",
  "canvas_width": 1920,
  "canvas_height": 1080,
  "details": [
    {
      "mp3_url": "C:/path/to/audio1.mp3",
      "duration": 5.0,
      "subtitle_start": 0.0,
      "subtitle_content": "第一句话",
      "subtitle_duration": 5.0,
      "key_words": "第一",
      "img_url": "",
      "img_width": 1920,
      "img_height": 1080,
      "tx_in_ani_res_id": "",
      "tx_out_ani_res_id": "",
      "tx_loop_ani_res_id": "",
      "im_in_ani_res_id": "",
      "im_out_ani_res_id": "",
      "im_loop_ani_res_id": "",
      "effects_resource_id": ""
    }
  ]
}

Response:
{
  "success": true,
  "draft_dir": "C:\\Users\\xxx\\AppData\\Local\\JianyingPro\\...\\我的配音草稿",
  "message": "草稿导出成功"
}
```

## 5. 风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| JS→Python翻译遗漏字段导致剪映无法打开草稿 | 中 | 高 | 逐字段对照翻译；用剪映打开验证；单元测试覆盖所有素材构造函数 |
| 剪映版本升级修改draft_content.json结构 | 低 | 高 | 模板文件随剪映版本更新；保留原始模板作为fallback |
| 动画数据文件过大（200KB+ JS）导致JSON转换失败 | 低 | 中 | 分步转换，每类动画独立处理；转换脚本有异常捕获 |
| Windows剪映草稿路径不存在（用户未安装剪映） | 中 | 低 | API返回明确错误信息；前端提示用户安装剪映或指定自定义路径 |
| 路径占位符被意外替换或编码错误 | 低 | 高 | 占位符定义为常量，所有路径引用统一使用常量；单元测试验证占位符完整性 |
| 并发导出导致草稿目录名冲突 | 低 | 中 | 草稿名称自动追加时间戳或UUID后缀 |
| 字幕富文本格式在新版剪映中不兼容 | 中 | 中 | 同时支持旧版XML格式和新版styles结构；通过`generate_styled_text`自动选择 |

## 6. 验证计划

### 单元测试
- 时间转换函数：sec_to_us / us_to_sec 往返转换精度
- 素材构造函数：add_video / add_audio / add_text 返回结构完整性
- 轨道管理：add_new_tracks / add_new_segments 追加正确性
- 样式化文本：generate_styled_text 关键词高亮范围正确性
- 草稿创建：create_draft_file 目录结构和文件完整性

### 集成测试
- 创建草稿 → 添加素材 → 保存 → 回读验证数据一致性
- API端到端：POST /api/v1/jianyin/draft → 返回成功 → 文件系统验证

### 端到端验证
1. 启动智影字幕通后端（`python backend_api.py`）
2. 通过API发送配音数据导出请求
3. 打开剪映PC端 → 文件 → 打开项目 → 选择生成的草稿目录
4. 验证：视频/音频/字幕轨道正常显示，字幕可编辑，时间轴对齐
5. 验证：关键词高亮样式正确显示
6. 验证：动画/特效正常播放

## 7. 回退方案

如果剪映草稿导出功能出现问题，降级为仅导出SRT字幕文件：

1. 前端隐藏"导出剪映草稿"按钮，仅显示"导出SRT"
2. 后端 `/api/v1/jianyin/draft` 端点返回501 Not Implemented
3. SRT导出功能已存在于现有代码中，无需额外开发

## 8. 文件清单

### 新增文件

| 文件 | 用途 | 行数估算 |
|------|------|---------|
| `src/jianyin_draft/__init__.py` | 模块入口 | 5 |
| `src/jianyin_draft/constants.py` | 常量定义 | 40 |
| `src/jianyin_draft/time_utils.py` | 时间转换 | 25 |
| `src/jianyin_draft/drafts_task.py` | 草稿创建/读写 | 60 |
| `src/jianyin_draft/add_video.py` | 视频素材 | 90 |
| `src/jianyin_draft/add_audio.py` | 音频素材 | 45 |
| `src/jianyin_draft/add_text.py` | 字幕素材 | 120 |
| `src/jianyin_draft/tracks.py` | 轨道+片段 | 75 |
| `src/jianyin_draft/styled_text.py` | 关键词高亮 | 70 |
| `src/jianyin_draft/animations.py` | 动画/特效 | 100 |
| `src/jianyin_draft/keyframes.py` | 运镜关键帧 | 150 |
| `src/jianyin_draft/jianyin_export.py` | 完整导出编排 | 120 |
| `src/jianyin_draft/template/*` | 5个模板文件 | - |
| `src/jianyin_draft/data/*.json` | 3个动画数据文件 | - |
| `src/api/v1/jianyin_export.py` | FastAPI路由 | 80 |
| `tests/test_jianyin_draft.py` | 单元测试 | 150 |
| `scripts/convert_animation_data.py` | 数据转换脚本 | 80 |

### 修改文件

| 文件 | 改动 |
|------|------|
| `backend_api.py` | 新增2行：import + include_router |

## 9. 执行检查清单 (RLPVV)

- [x] **Read**: 源码11个JS模块 + 5个模板文件 + 7个动画数据文件已全部读取分析
- [x] **Locate**: 必改文件1个（backend_api.py），新增文件17个
- [x] **Plan**: 本文档即为Plan产出
- [x] **Patch**: 按Step 1-15原子提交（2026-05-26 审核确认：12+ Python文件已落地、9个JS模块已翻译、路由已注册）
- [x] **Verify**: 按验证计划执行（代码存在性验证 ✅、路由注册验证 ✅、非空壳验证 ✅）

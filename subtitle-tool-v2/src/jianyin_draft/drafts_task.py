import json
import os
import shutil
import uuid
from datetime import datetime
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
    filename = "draft_meta_info.json" if is_meta else "draft_content.json"
    json_path = os.path.join(draft_path, filename)
    return _read_json_file(json_path)


def save_draft_json(
    draft_path: str, draft_content: dict[str, Any], is_meta: bool = False
) -> dict[str, Any]:
    filename = "draft_meta_info.json" if is_meta else "draft_content.json"
    json_path = os.path.join(draft_path, filename)
    _write_json_file(json_path, draft_content)
    return get_draft_json(draft_path, is_meta)


def create_draft_file(draft_path: str, draft_name: str) -> str:
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    target_dir = os.path.join(draft_path, f"{draft_name}_{timestamp}")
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

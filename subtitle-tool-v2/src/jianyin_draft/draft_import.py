import json
import os
import re
import uuid
from typing import Any, Optional

import httpx

from .constants import DRAFT_PATH_PLACEHOLDER
from .drafts_task import create_draft_file, save_draft_json


async def _download_file(url: str, dest_dir: str, file_ext: str = "") -> tuple[str, str]:
    file_name = f"{uuid.uuid4()}{file_ext}"
    file_path = os.path.join(dest_dir, file_name)

    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
        response = await client.get(url)
        response.raise_for_status()
        with open(file_path, "wb") as f:
            f.write(response.content)

    return file_path, file_name


def _extract_draft_id_from_url(url: str) -> Optional[str]:
    match = re.search(r"/draft/([a-f0-9-]+)\.json", url)
    if match:
        return match.group(1)
    return None


def _replace_resource_paths(draft_content: dict[str, Any], resource_dir_name: str) -> dict[str, Any]:
    placeholder_prefix = f"{DRAFT_PATH_PLACEHOLDER}/{resource_dir_name}/"

    for audio in draft_content.get("materials", {}).get("audios", []):
        if audio.get("path") and not audio["path"].startswith(DRAFT_PATH_PLACEHOLDER):
            audio["path"] = f"{placeholder_prefix}{os.path.basename(audio['path'])}"

    for video in draft_content.get("materials", {}).get("videos", []):
        if video.get("path") and not video["path"].startswith(DRAFT_PATH_PLACEHOLDER):
            video["path"] = f"{placeholder_prefix}{os.path.basename(video['path'])}"

    return draft_content


async def import_draft_from_json(
    draft_content: dict[str, Any],
    draft_path: str,
    draft_name: str = "",
    open_after: bool = False,
) -> str:
    if not draft_name:
        draft_name = f"imported_{uuid.uuid4().hex[:8]}"

    resource_dir_name = uuid.uuid4().hex
    target_dir = create_draft_file(draft_path, draft_name)
    resource_dir = os.path.join(target_dir, resource_dir_name)
    os.makedirs(resource_dir, exist_ok=True)

    audio_urls = [
        a.get("path", "") for a in draft_content.get("materials", {}).get("audios", [])
        if a.get("path") and (a["path"].startswith("http://") or a["path"].startswith("https://"))
    ]
    video_urls = [
        v.get("path", "") for v in draft_content.get("materials", {}).get("videos", [])
        if v.get("path") and (v["path"].startswith("http://") or v["path"].startswith("https://"))
    ]

    for url in audio_urls:
        try:
            _, file_name = await _download_file(url, resource_dir, ".mp3")
        except Exception:
            pass

    for url in video_urls:
        try:
            ext = ".mp4" if any(v.get("type") == "video" and v.get("path") == url
                                for v in draft_content.get("materials", {}).get("videos", [])) else ".png"
            _, file_name = await _download_file(url, resource_dir, ext)
        except Exception:
            pass

    draft_content = _replace_resource_paths(draft_content, resource_dir_name)
    save_draft_json(target_dir, draft_content)

    return target_dir


async def import_draft_from_url(
    draft_url: str,
    draft_path: str,
    draft_name: str = "",
) -> str:
    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
        response = await client.get(draft_url)
        response.raise_for_status()
        draft_content = response.json()

    if not draft_name:
        extracted_id = _extract_draft_id_from_url(draft_url)
        draft_name = extracted_id or f"imported_{uuid.uuid4().hex[:8]}"

    return await import_draft_from_json(draft_content, draft_path, draft_name)

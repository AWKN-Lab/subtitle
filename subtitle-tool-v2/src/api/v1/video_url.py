"""
Video URL API v1 - 视频链接解析与下载
"""
import os
import uuid
import asyncio
import subprocess
import json
import re
import shutil
import urllib.request
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel, Field, HttpUrl

from src.api.v1.auth import verify_jwt
from src.database.connection import get_connection

router = APIRouter(prefix="/video-url", tags=["video-url"])

BASE_DIR = Path(__file__).parent.parent.parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

MAX_DOWNLOAD_SIZE = 2 * 1024 * 1024 * 1024
DOWNLOAD_TIMEOUT = 300
OPENCLI_BIN = os.getenv("OPENCLI_BIN", "opencli")
OPENCLI_NODE_BIN = os.getenv("OPENCLI_NODE_BIN", "node")

ALLOWED_DOMAINS = [
    "bilibili.com", "www.bilibili.com", "b23.tv",
    "douyin.com", "www.douyin.com",
    "xiaohongshu.com", "www.xiaohongshu.com",
    "youtube.com", "www.youtube.com", "youtu.be",
    "twitter.com", "x.com",
    "v.qq.com", "v.youku.com",
    "weibo.com", "video.weibo.com",
]


class ParseRequest(BaseModel):
    url: str = Field(..., description="视频网页链接")


class ParseResponse(BaseModel):
    title: str
    duration: Optional[int] = None
    thumbnail: Optional[str] = None
    platform: str
    formats: list[str] = []
    url: str


class DownloadRequest(BaseModel):
    url: str = Field(..., description="视频网页链接")
    format: Optional[str] = Field(default="best", description="视频格式选择")


class DownloadResponse(BaseModel):
    file_id: int
    filename: str
    file_size: int


def get_platform(url: str) -> str:
    if "bilibili" in url or "b23.tv" in url:
        return "bilibili"
    elif "douyin" in url:
        return "douyin"
    elif "xiaohongshu" in url:
        return "xiaohongshu"
    elif "youtube" in url or "youtu.be" in url:
        return "youtube"
    elif "twitter" in url or "x.com" in url:
        return "twitter"
    elif "qq.com" in url:
        return "qq"
    elif "youku" in url:
        return "youku"
    elif "weibo" in url:
        return "weibo"
    return "unknown"


def validate_url(url: str) -> bool:
    for domain in ALLOWED_DOMAINS:
        if domain in url:
            return True
    return False


def extract_bvid(url_or_bvid: str) -> str:
    match = re.search(r"BV[0-9A-Za-z]+", url_or_bvid)
    if not match:
        raise ValueError("未找到 B站 BV 号")
    return match.group(0)


def parse_duration_seconds(value: str) -> Optional[int]:
    match = re.search(r"\((\d+)s\)", value or "")
    if match:
        return int(match.group(1))
    hms = re.fullmatch(r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?", value or "")
    if hms:
        hours = int(hms.group(1) or 0)
        minutes = int(hms.group(2) or 0)
        seconds = int(hms.group(3) or 0)
        return hours * 3600 + minutes * 60 + seconds
    return None


def extract_json_payload(output: str):
    decoder = json.JSONDecoder()
    for marker in ("[", "{"):
        start = output.find(marker)
        if start >= 0:
            try:
                payload, _ = decoder.raw_decode(output[start:])
                return payload
            except json.JSONDecodeError:
                continue
    raise ValueError("OpenCLI 输出不是 JSON")


async def parse_bilibili_with_opencli(url_or_bvid: str) -> ParseResponse:
    bvid = extract_bvid(url_or_bvid)
    opencli_cmd = [OPENCLI_BIN, "bilibili", "video", bvid, "-f", "json"]
    if OPENCLI_BIN.endswith(".js"):
        opencli_cmd = [OPENCLI_NODE_BIN, OPENCLI_BIN, "bilibili", "video", bvid, "-f", "json"]
    elif shutil.which(OPENCLI_BIN) is None:
        raise RuntimeError("OpenCLI 未安装或 OPENCLI_BIN 不可用")

    proc = await asyncio.create_subprocess_exec(
        *opencli_cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )


def parse_bilibili_public_api_sync(url_or_bvid: str) -> ParseResponse:
    bvid = extract_bvid(url_or_bvid)
    api_url = f"https://api.bilibili.com/x/web-interface/view?bvid={bvid}"
    req = urllib.request.Request(
        api_url,
        headers={
            "User-Agent": "Mozilla/5.0",
            "Referer": f"https://www.bilibili.com/video/{bvid}",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        payload = json.loads(response.read().decode("utf-8", "replace"))

    if payload.get("code") != 0:
        raise RuntimeError(payload.get("message") or "Bilibili API returned non-zero code")

    data = payload.get("data") or {}
    return ParseResponse(
        title=data.get("title") or "未知标题",
        duration=data.get("duration"),
        thumbnail=data.get("pic"),
        platform="bilibili",
        formats=[],
        url=url_or_bvid,
    )


async def parse_bilibili_public_api(url_or_bvid: str) -> ParseResponse:
    return await asyncio.to_thread(parse_bilibili_public_api_sync, url_or_bvid)
    stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=45)
    if proc.returncode != 0:
        err_msg = stderr.decode(errors="replace")[:200] or stdout.decode(errors="replace")[:200]
        raise RuntimeError(f"OpenCLI 解析失败: {err_msg}")

    rows = extract_json_payload(stdout.decode(errors="replace"))
    if not isinstance(rows, list):
        raise RuntimeError("OpenCLI 返回格式不是字段列表")

    info = {str(item.get("field")): item.get("value") for item in rows if isinstance(item, dict)}
    return ParseResponse(
        title=str(info.get("title") or "未知标题"),
        duration=parse_duration_seconds(str(info.get("duration") or "")),
        thumbnail=str(info.get("thumbnail") or "") or None,
        platform="bilibili",
        formats=[],
        url=url_or_bvid,
    )


@router.post("/parse", response_model=ParseResponse)
async def parse_video_url(request: ParseRequest):
    """
    POST /api/v1/video-url/parse - 解析视频链接信息
    """
    if not validate_url(request.url):
        raise HTTPException(status_code=400, detail="不支持的视频平台")

    try:
        proc = await asyncio.create_subprocess_exec(
            "yt-dlp",
            "--dump-json",
            "--no-download",
            "--no-warnings",
            request.url,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=30)

        if proc.returncode != 0:
            err_msg = stderr.decode(errors="replace")[:200]
            if get_platform(request.url) == "bilibili":
                try:
                    return await parse_bilibili_public_api(request.url)
                except Exception as public_api_error:
                    try:
                        return await parse_bilibili_with_opencli(request.url)
                    except Exception as opencli_error:
                        err_msg = (
                            f"{err_msg}; Bilibili API fallback failed: {str(public_api_error)[:120]}; "
                            f"OpenCLI fallback failed: {str(opencli_error)[:120]}"
                        )
            raise HTTPException(status_code=400, detail=f"解析失败: {err_msg}")

        info = json.loads(stdout)
        formats = []
        for f in info.get("formats", []):
            height = f.get("height")
            if height and f.get("vcodec") != "none":
                label = f"{height}p"
                if label not in formats:
                    formats.append(label)
        formats.sort(key=lambda x: int(x.replace("p", "")), reverse=True)

        return ParseResponse(
            title=info.get("title", "未知标题"),
            duration=info.get("duration"),
            thumbnail=info.get("thumbnail"),
            platform=get_platform(request.url),
            formats=formats[:5],
            url=request.url,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=408, detail="解析超时，请稍后重试")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="解析结果格式错误")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"解析出错: {str(e)[:200]}")


@router.post("/download", response_model=DownloadResponse)
async def download_video_url(
    request: DownloadRequest,
    background_tasks: BackgroundTasks,
    authorization: Optional[str] = None,
):
    """
    POST /api/v1/video-url/download - 下载视频到服务器
    """
    user_id = None
    if authorization:
        if authorization.startswith("Bearer "):
            payload = verify_jwt(authorization[7:])
            if payload and payload.get("sub"):
                user_id = int(payload["sub"])

    if not validate_url(request.url):
        raise HTTPException(status_code=400, detail="不支持的视频平台")

    file_id = uuid.uuid4().hex[:16]
    output_template = str(UPLOAD_DIR / f"{file_id}_%(title).50s.%(ext)s")

    try:
        cmd = [
            "yt-dlp",
            "-f", request.format if request.format != "best" else "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
            "--merge-output-format", "mp4",
            "--max-filesize", "2G",
            "-o", output_template,
            "--no-warnings",
            request.url,
        ]

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=DOWNLOAD_TIMEOUT)

        if proc.returncode != 0:
            err_msg = stderr.decode(errors="replace")[:200]
            raise HTTPException(status_code=400, detail=f"下载失败: {err_msg}")

        downloaded_files = list(UPLOAD_DIR.glob(f"{file_id}_*"))
        if not downloaded_files:
            raise HTTPException(status_code=500, detail="下载完成但找不到文件")

        file_path = downloaded_files[0]
        actual_size = file_path.stat().st_size

        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "INSERT INTO media_file (user_id, filename, path, size, mime_type) VALUES (?, ?, ?, ?, ?)",
                (user_id, file_path.name, str(file_path), actual_size, "video/mp4"),
            )
            conn.commit()
            db_file_id = cursor.lastrowid

        return DownloadResponse(
            file_id=db_file_id,
            filename=file_path.name,
            file_size=actual_size,
        )
    except asyncio.TimeoutError:
        for f in UPLOAD_DIR.glob(f"{file_id}_*"):
            f.unlink(missing_ok=True)
        raise HTTPException(status_code=408, detail="下载超时（5分钟），请尝试较低清晰度")
    except HTTPException:
        raise
    except Exception as e:
        for f in UPLOAD_DIR.glob(f"{file_id}_*"):
            f.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"下载出错: {str(e)[:200]}")

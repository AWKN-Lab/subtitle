"""
抖音视频下载 API v1 - 无水印视频下载
"""
import os
import re
import uuid
import asyncio
import json
import tempfile
from pathlib import Path
from typing import Optional

import requests
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel, Field

from src.database.connection import get_connection

router = APIRouter(prefix="/douyin", tags=["douyin"])

BASE_DIR = Path(__file__).parent.parent.parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

DOWNLOAD_TIMEOUT = 300
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": "https://www.douyin.com/",
}


class DownloadRequest(BaseModel):
    url: str = Field(..., description="抖音分享链接或视频URL")


class DownloadResponse(BaseModel):
    file_path: str = Field(..., description="下载后的文件路径")
    original_url: str = Field(..., description="原始链接")
    video_id: Optional[str] = Field(None, description="视频ID")
    title: Optional[str] = Field(None, description="视频标题")


def is_douyin_url(url: str) -> bool:
    """检查URL是否为抖音链接"""
    douyin_domains = [
        "douyin.com",
        "v.douyin.com",
        "www.douyin.com",
        "aweme.sn",
        "ies DouYin",
    ]
    url_lower = url.lower()
    for domain in douyin_domains:
        if domain in url_lower:
            return True
    return False


def extract_video_id(url: str) -> Optional[str]:
    """从分享链接中提取视频ID"""
    patterns = [
        r'/video/(\d+)',
        r'video/(\d+)',
        r'(\d{19,})',
        r'aweme/detail/(\d+)',
    ]
    for pattern in patterns:
        match = re.search(pattern, url)
        if match:
            return match.group(1)
    return None


def parse_share_url(url: str) -> str:
    """解析分享链接，提取实际URL"""
    if "http" not in url and "www" not in url:
        if "##" in url:
            parts = url.split("##")
            for part in parts:
                if "http" in part:
                    return part
        return url

    if "v.douyin.com" in url or "aweme.sn" in url:
        try:
            response = requests.get(url, headers=HEADERS, timeout=10, allow_redirects=True)
            return response.url if response.status_code == 200 else url
        except Exception:
            return url

    return url


async def get_video_info(video_id: str) -> dict:
    """通过抖音API获取视频信息"""
    api_url = f"https://www.iesdouyin.com/web/api/v2/aweme/iteminfo/?item_ids={video_id}"

    try:
        response = await asyncio.to_thread(
            lambda: requests.get(api_url, headers=HEADERS, timeout=15)
        )

        if response.status_code == 200:
            data = response.json()
            if data.get("status_code") == 0 and data.get("item_list"):
                item = data["item_list"][0]
                video_info = item.get("video", {})
                play_addr = video_info.get("play_addr", {})
                url_list = play_addr.get("url_list", [])

                no_watermark_url = None
                for url in url_list:
                    if "watermark" not in url and url.startswith("http"):
                        no_watermark_url = url
                        break

                if not no_watermark_url and url_list:
                    no_watermark_url = url_list[0]

                return {
                    "video_id": video_id,
                    "title": item.get("desc", ""),
                    "no_watermark_url": no_watermark_url or url_list[0] if url_list else None,
                    "cover_url": video_info.get("cover", {}).get("url_list", [None])[0],
                    "duration": video_info.get("duration", 0) / 1000,
                }
    except Exception as e:
        print(f"[Douyin] API获取失败: {e}")

    return {"video_id": video_id, "no_watermark_url": None}


async def download_video(url: str, output_path: Path) -> bool:
    """下载视频到指定路径"""
    chunk_size = 1024 * 1024
    downloaded = 0

    try:
        response = await asyncio.to_thread(
            lambda: requests.get(url, headers=HEADERS, timeout=30, stream=True)
        )

        if response.status_code != 200:
            return False

        with open(output_path, "wb") as f:
            for chunk in response.iter_content(chunk_size=chunk_size):
                if chunk:
                    f.write(chunk)
                    downloaded += len(chunk)

        return True

    except Exception as e:
        print(f"[Douyin] 下载失败: {e}")
        if output_path.exists():
            output_path.unlink()
        return False


@router.post("/download", response_model=DownloadResponse)
async def download_douyin_video(
    request: DownloadRequest,
    background_tasks: BackgroundTasks,
):
    """
    POST /api/v1/douyin/download - 下载抖音视频（无水印）

    支持的链接格式：
    - https://v.douyin.com/xxx (短链接)
    - https://www.douyin.com/video/xxx (长链接)
    - https://www.douyin.com/discover?search=xxx (搜索页)
    - 分享内容文本（含 ## 分隔符）
    """
    if not is_douyin_url(request.url):
        raise HTTPException(status_code=400, detail="非抖音链接，请输入有效的抖音分享链接")

    file_id = uuid.uuid4().hex[:16]
    temp_file = UPLOAD_DIR / f"douyin_{file_id}.mp4"

    try:
        original_url = parse_share_url(request.url)
        print(f"[Douyin] 解析链接: {original_url}")

        video_id = extract_video_id(original_url)
        if not video_id:
            raise HTTPException(status_code=400, detail="无法解析视频ID，请检查链接是否正确")

        print(f"[Douyin] 视频ID: {video_id}")

        video_info = await get_video_info(video_id)

        if not video_info.get("no_watermark_url"):
            raise HTTPException(
                status_code=500,
                detail="获取无水印链接失败，抖音可能更新了接口"
            )

        video_url = video_info["no_watermark_url"]
        print(f"[Douyin] 无水印URL: {video_url[:80]}...")

        success = await download_video(video_url, temp_file)

        if not success or not temp_file.exists():
            raise HTTPException(status_code=500, detail="视频下载失败")

        actual_size = temp_file.stat().st_size
        if actual_size < 1024 * 100:
            temp_file.unlink()
            raise HTTPException(status_code=500, detail="下载文件过小，可能解析失败")

        print(f"[Douyin] 下载成功: {temp_file}, 大小: {actual_size / 1024 / 1024:.2f} MB")

        return DownloadResponse(
            file_path=str(temp_file),
            original_url=request.url,
            video_id=video_id,
            title=video_info.get("title"),
        )

    except HTTPException:
        raise
    except Exception as e:
        if temp_file.exists():
            temp_file.unlink()
        print(f"[Douyin] 错误: {e}")
        raise HTTPException(status_code=500, detail=f"下载失败: {str(e)[:200]}")


@router.get("/parse")
async def parse_douyin_url(url: str):
    """
    GET /api/v1/douyin/parse?url=xxx - 解析抖音链接

    返回视频信息（不下载）
    """
    if not is_douyin_url(url):
        return {"error": "非抖音链接"}

    try:
        original_url = parse_share_url(url)
        video_id = extract_video_id(original_url)

        if not video_id:
            return {"error": "无法解析视频ID"}

        video_info = await get_video_info(video_id)

        return {
            "video_id": video_id,
            "title": video_info.get("title"),
            "duration": video_info.get("duration"),
            "cover_url": video_info.get("cover_url"),
            "has_no_watermark": bool(video_info.get("no_watermark_url")),
        }
    except Exception as e:
        return {"error": str(e)}
import logging
import os
import time
from pathlib import Path
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from src.media_search.pexels_client import PexelsClient
from src.media_search.video_downloader import VideoDownloader

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/media", tags=["media"])

_pexels_client: Optional[PexelsClient] = None
_video_downloader: Optional[VideoDownloader] = None


def get_pexels_client() -> PexelsClient:
    if _pexels_client is None:
        api_key = os.environ.get("PEXELS_API_KEY", "")
        if not api_key:
            raise HTTPException(
                status_code=500,
                detail="PEXELS_API_KEY 未配置。请在 .env 文件中设置 PEXELS_API_KEY",
            )
        raise HTTPException(status_code=503, detail="PexelsClient 未初始化")
    return _pexels_client


def get_video_downloader() -> VideoDownloader:
    if _video_downloader is None:
        raise HTTPException(status_code=503, detail="VideoDownloader 未初始化")
    return _video_downloader


async def init_media_services() -> None:
    global _pexels_client, _video_downloader
    api_key = os.environ.get("PEXELS_API_KEY", "")
    if api_key:
        _pexels_client = PexelsClient(api_key)
        logger.info("PexelsClient initialized")
    else:
        logger.warning("PEXELS_API_KEY not set, media search disabled")

    _video_downloader = VideoDownloader()
    logger.info("VideoDownloader initialized")


async def shutdown_media_services() -> None:
    global _pexels_client, _video_downloader
    if _pexels_client:
        await _pexels_client.close()
        _pexels_client = None
        logger.info("PexelsClient closed")
    if _video_downloader:
        await _video_downloader.close()
        _video_downloader = None
        logger.info("VideoDownloader closed")


class SearchResponse(BaseModel):
    success: bool
    data: list[dict]
    total_results: int = 0
    page: int = 1
    per_page: int = 10
    has_next: bool = False


@router.get("/search", response_model=SearchResponse)
async def search_media(
    query: str = Query(..., min_length=1, max_length=200, description="搜索关键词"),
    type: str = Query("video", pattern="^(video|photo)$", description="素材类型"),
    per_page: int = Query(10, ge=1, le=40, description="每页数量"),
    page: int = Query(1, ge=1, description="页码"),
    orientation: Optional[str] = Query(
        None, pattern="^(landscape|portrait|square)$", description="方向过滤"
    ),
    size: Optional[str] = Query(
        None, pattern="^(large|medium|small)$", description="尺寸过滤"
    ),
):
    client = get_pexels_client()

    try:
        if type == "video":
            result = await client.search_videos(
                query=query,
                per_page=per_page,
                page=page,
                orientation=orientation,
                size=size,
            )
            items = []
            for v in result.get("videos", []):
                video_files = v.get("video_files", [])
                best_file = PexelsClient.pick_best_video_file(video_files, "sd")
                items.append({
                    "id": v["id"],
                    "type": "video",
                    "url": v.get("url", ""),
                    "image": v.get("image", ""),
                    "duration": v.get("duration", 0),
                    "width": v.get("width", 0),
                    "height": v.get("height", 0),
                    "user": v.get("user", {}).get("name", ""),
                    "video_files": [
                        {
                            "id": vf.get("id"),
                            "quality": vf.get("quality", ""),
                            "file_type": vf.get("file_type", ""),
                            "width": vf.get("width", 0),
                            "height": vf.get("height", 0),
                            "link": vf.get("link", ""),
                        }
                        for vf in video_files
                    ],
                    "best_file": {
                        "quality": best_file.get("quality", ""),
                        "link": best_file.get("link", ""),
                    } if best_file else None,
                })
        else:
            result = await client.search_photos(
                query=query,
                per_page=per_page,
                page=page,
                orientation=orientation,
                size=size,
            )
            items = []
            for p in result.get("photos", []):
                items.append({
                    "id": p["id"],
                    "type": "photo",
                    "url": p.get("url", ""),
                    "width": p.get("width", 0),
                    "height": p.get("height", 0),
                    "user": p.get("photographer", ""),
                    "image_small": p.get("src", {}).get("small", ""),
                    "image_medium": p.get("src", {}).get("medium", ""),
                    "image_large": p.get("src", {}).get("large", ""),
                    "image_original": p.get("src", {}).get("original", ""),
                })

        total = result.get("total_results", 0)
        return SearchResponse(
            success=True,
            data=items,
            total_results=total,
            page=page,
            per_page=per_page,
            has_next=(page * per_page) < total,
        )

    except httpx.HTTPStatusError as e:
        if e.response.status_code == 401:
            raise HTTPException(status_code=401, detail="Pexels API Key 无效")
        if e.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Pexels API 请求频率超限，请稍后再试")
        raise HTTPException(status_code=502, detail=f"Pexels API 请求失败: {e.response.status_code}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"搜索失败: {str(e)}")


class AddToDraftRequest(BaseModel):
    video_url: str
    video_id: int
    quality: str = "sd"
    type: str = "video"
    draft_path: Optional[str] = None
    draft_name: str
    start_time_sec: float = 0.0
    duration_sec: float = 0.0
    canvas_width: int = 1920
    canvas_height: int = 1080


class AddToDraftResponse(BaseModel):
    success: bool
    local_path: str = ""
    draft_dir: str = ""
    message: str = ""


@router.post("/add-to-draft", response_model=AddToDraftResponse)
async def add_to_draft(req: AddToDraftRequest):
    try:
        from src.jianyin_draft.drafts_task import get_draft_json, save_draft_json
        from src.jianyin_draft.add_video import add_video
        from src.jianyin_draft.tracks import add_new_segments, add_new_tracks
        from src.jianyin_draft.time_utils import sec_to_us
    except ImportError as e:
        raise HTTPException(
            status_code=501,
            detail=f"剪映草稿功能尚未实现（缺少模块: {e}）。请先完成 DOC-1 剪映草稿导出功能。",
        )

    downloader = get_video_downloader()

    try:
        local_path = await downloader.download(req.video_url)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"视频下载失败: {str(e)}")

    draft_path = req.draft_path or os.path.join(
        os.environ.get("USERPROFILE", os.path.expanduser("~")),
        "AppData", "Local", "JianyingPro",
        "User Data", "Projects", "com.lveditor.draft",
    )

    draft_dir = os.path.join(draft_path, req.draft_name)
    if not os.path.isdir(draft_dir):
        raise HTTPException(status_code=404, detail=f"剪映草稿不存在: {req.draft_name}")

    try:
        draft_content = get_draft_json(draft_dir)

        video_track = None
        for t in draft_content.get("tracks", []):
            if t.get("type") == "video":
                video_track = t
                break

        if video_track is None:
            video_track = add_new_tracks(draft_content, "video")

        duration_us = sec_to_us(req.duration_sec) if req.duration_sec > 0 else 5000000
        start_us = sec_to_us(req.start_time_sec)

        is_video = req.type == "video"

        video_obj = add_video(
            draft_content,
            local_path,
            duration_us,
            req.canvas_width,
            req.canvas_height,
            is_video=is_video,
        )

        add_new_segments(video_track, video_obj["id"], start_us, duration_us)

        save_draft_json(draft_dir, draft_content)

        return AddToDraftResponse(
            success=True,
            local_path=local_path,
            draft_dir=draft_dir,
            message="视频已添加到剪映草稿" if is_video else "图片已添加到剪映草稿",
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"添加到草稿失败: {str(e)}")


class CacheStatsResponse(BaseModel):
    file_count: int
    total_size_mb: float
    oldest_file_age_hours: float
    cache_dir: str


@router.get("/cache/stats", response_model=CacheStatsResponse)
async def get_cache_stats():
    downloader = get_video_downloader()
    stats = downloader.get_cache_stats()
    return CacheStatsResponse(**stats)


class CacheClearResponse(BaseModel):
    success: bool
    deleted_count: int
    message: str


@router.delete("/cache", response_model=CacheClearResponse)
async def clear_cache():
    downloader = get_video_downloader()
    count = downloader.clear_cache()
    return CacheClearResponse(
        success=True,
        deleted_count=count,
        message=f"已清理 {count} 个缓存文件",
    )

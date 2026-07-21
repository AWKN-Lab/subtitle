"""
Banner 运营位配置 API
提供 Banner 列表查询，支持后台配置的 Banner 展示
"""

import json
import time
from pathlib import Path
from typing import Optional, List
from datetime import datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/banner", tags=["banner"])

CONFIG_FILE = Path(__file__).parent.parent.parent / "src" / "data" / "banner_config.json"

_cache: Optional[dict] = None
_cache_time: float = 0
CACHE_TTL = 3600


def _load_config() -> dict:
    """加载 Banner 配置文件，支持缓存"""
    global _cache, _cache_time
    
    current_time = time.time()
    if _cache is not None and (current_time - _cache_time) < CACHE_TTL:
        return _cache
    
    if not CONFIG_FILE.exists():
        return {"banners": [], "config": {"cache_ttl_seconds": 3600, "default_autoplay_duration": 5000}}
    
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            _cache = json.load(f)
            _cache_time = current_time
            return _cache
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"加载Banner配置失败: {str(e)}")


def _is_banner_valid(banner: dict) -> bool:
    """检查 Banner 是否在有效期内"""
    if not banner.get("is_active", False):
        return False
    
    current_time = datetime.now()
    
    start_time_str = banner.get("start_time")
    if start_time_str:
        start_time = datetime.fromisoformat(start_time_str.replace("Z", "+00:00"))
        if current_time < start_time.replace(tzinfo=None):
            return False
    
    end_time_str = banner.get("end_time")
    if end_time_str:
        end_time = datetime.fromisoformat(end_time_str.replace("Z", "+00:00"))
        if current_time > end_time.replace(tzinfo=None):
            return False
    
    return True


class BannerItem(BaseModel):
    id: str
    title: str
    image_url: str
    link_url: str
    sort_order: int
    is_active: bool
    start_time: Optional[str] = None
    end_time: Optional[str] = None


class BannerListResponse(BaseModel):
    code: int = 200
    message: str = "success"
    data: List[BannerItem]
    total: int


@router.get("/list", response_model=BannerListResponse)
async def list_banners() -> BannerListResponse:
    """
    获取 Banner 列表
    
    返回当前有效且在有效期内的 Banner，按 sort_order 排序
    
    返回字段：
    - id: Banner 唯一标识
    - title: Banner 标题
    - image_url: Banner 图片地址
    - link_url: Banner 点击跳转链接
    - sort_order: 排序顺序
    - is_active: 是否启用
    - start_time: 开始时间
    - end_time: 结束时间
    """
    config = _load_config()
    banners = config.get("banners", [])
    
    valid_banners = [b for b in banners if _is_banner_valid(b)]
    valid_banners.sort(key=lambda x: x.get("sort_order", 0))
    
    return BannerListResponse(
        code=200,
        message="success",
        data=[BannerItem(**b) for b in valid_banners],
        total=len(valid_banners)
    )


@router.get("/config")
async def get_banner_config() -> dict:
    """获取 Banner 配置信息（缓存设置等）"""
    config = _load_config()
    return {
        "code": 200,
        "message": "success",
        "data": config.get("config", {})
    }
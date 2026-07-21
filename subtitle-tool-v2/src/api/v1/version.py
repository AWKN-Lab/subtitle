"""
版本检查 API
提供最新版本信息，支持强制更新
"""

import json
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel


router = APIRouter()


class VersionInfo(BaseModel):
    """版本信息模型"""
    version: str
    release_date: str
    download_url: str
    changelog: list[str]
    is_mandatory: bool


class VersionCheckResponse(BaseModel):
    """版本检查响应模型"""
    current_version: str
    latest_version: str
    needs_update: bool
    version_info: Optional[VersionInfo] = None


def get_version_config() -> dict:
    """读取版本配置文件"""
    version_file = Path(__file__).parent.parent.parent / "data" / "version.json"
    if not version_file.exists():
        raise HTTPException(status_code=500, detail="版本配置文件不存在")
    with open(version_file, "r", encoding="utf-8") as f:
        return json.load(f)


def compare_versions(current: str, latest: str) -> bool:
    """比较版本号，判断是否需要更新"""
    def parse_version(v: str) -> tuple:
        parts = v.lstrip('v').split('.')
        return tuple(int(p) for p in parts if p.isdigit()) if parts else (0,)

    current_tuple = parse_version(current)
    latest_tuple = parse_version(latest)

    if len(current_tuple) < len(latest_tuple):
        current_tuple = current_tuple + (0,) * (len(latest_tuple) - len(current_tuple))
    elif len(latest_tuple) < len(current_tuple):
        latest_tuple = latest_tuple + (0,) * (len(current_tuple) - len(latest_tuple))

    return latest_tuple > current_tuple


@router.get("/version/latest", response_model=VersionCheckResponse)
async def get_latest_version():
    """
    获取最新版本信息

    响应：
    - current_version: 后端当前版本
    - latest_version: 最新版本号
    - needs_update: 是否需要更新
    - version_info: 版本详细信息（仅当需要更新时返回）
    """
    try:
        config = get_version_config()

        latest_version = config.get("version", "0.0.0")
        current_version = config.get("current_version", "1.0.0")

        needs_update = compare_versions(current_version, latest_version)

        response = {
            "current_version": current_version,
            "latest_version": latest_version,
            "needs_update": needs_update,
            "version_info": None
        }

        if needs_update:
            response["version_info"] = {
                "version": latest_version,
                "release_date": config.get("release_date", ""),
                "download_url": config.get("download_url", ""),
                "changelog": config.get("changelog", []),
                "is_mandatory": config.get("is_mandatory", False)
            }

        return JSONResponse(content=response)

    except HTTPException:
        raise
    except Exception as e:
        print(f"[版本检查] 错误：{e}")
        raise HTTPException(status_code=500, detail=f"版本检查失败：{str(e)}")


@router.get("/version/check/{version}", response_model=VersionCheckResponse)
async def check_version(version: str):
    """
    检查指定版本是否需要更新

    参数：
    - version: 要检查的版本号

    响应：
    - needs_update: 是否需要更新
    """
    try:
        config = get_version_config()
        latest_version = config.get("version", "0.0.0")

        needs_update = compare_versions(version, latest_version)

        response = {
            "current_version": version,
            "latest_version": latest_version,
            "needs_update": needs_update,
            "version_info": None
        }

        if needs_update:
            response["version_info"] = {
                "version": latest_version,
                "release_date": config.get("release_date", ""),
                "download_url": config.get("download_url", ""),
                "changelog": config.get("changelog", []),
                "is_mandatory": config.get("is_mandatory", False)
            }

        return JSONResponse(content=response)

    except Exception as e:
        print(f"[版本检查] 错误：{e}")
        raise HTTPException(status_code=500, detail=f"版本检查失败：{str(e)}")
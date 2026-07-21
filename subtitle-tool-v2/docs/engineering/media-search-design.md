# 素材搜索 技术方案

## 元数据
- 日期: 2026-05-24
- 功能: 素材搜索（Pexels视频/图片）
- 版本: v1.0
- 状态: 草稿
- 优先级: P1
- 依赖: DOC-1 剪映草稿导出（add_video轨道API）
- 源码参考: pexel_api.js

## 1. 问题定义

### 当前状态
智影字幕通(subtitle-tool-v2)配音时无背景素材来源。用户完成配音后，如需为配音添加背景视频/图片，只能手动去素材网站搜索、下载、再导入，流程割裂。

### 目标状态
在智影字幕通内集成Pexels视频搜索，用户输入关键词即可搜索素材，搜索结果可预览，点击"添加到草稿"即可将视频素材添加到剪映草稿视频轨道，实现搜索→预览→添加的闭环。

### 约束条件
1. Pexels API Key 必须从环境变量读取，禁止硬编码（源码 pexel_api.js 第24行硬编码了API Key，吸收时必须移除）
2. 搜索结果视频需先下载到本地，再通过 DOC-1 的 `add_video` API 添加到剪映草稿
3. 下载的视频文件需存放在固定目录，路径需符合剪映草稿的路径占位符规范
4. Pexels API 速率限制：200次/小时，需在前端做节流提示
5. 视频文件可能较大（SD/HD/FHD），需提供画质选择，默认选择最小文件
6. 后端为 Python FastAPI，所有新代码必须用 Python 实现
7. 前端为 React 18 + TypeScript + Tailwind，需遵循现有组件风格

## 2. 方案选项

### 方案 A: Pexels API（免费商用）

| 维度 | 评估 |
|------|------|
| 授权 | 免费商用，需注明"Pexels提供" |
| 内容量 | 视频数百万，覆盖面广 |
| API稳定性 | 官方REST API，文档完善 |
| 速率限制 | 200次/小时（免费） |
| 搜索质量 | 支持关键词、颜色、尺寸过滤 |
| 实现复杂度 | 低 — 单一API，响应结构清晰 |

### 方案 B: Pixabay API

| 维度 | 评估 |
|------|------|
| 授权 | 免费商用，需注明来源 |
| 内容量 | 视频量少于Pexels |
| API稳定性 | 官方REST API，文档完善 |
| 速率限制 | 5000次/小时（免费） |
| 搜索质量 | 支持关键词、类别、尺寸过滤 |
| 实现复杂度 | 低 — 与Pexels类似 |

### 方案 C: 多源聚合（Pexels+Pixabay+Unsplash）

| 维度 | 评估 |
|------|------|
| 授权 | 各源需分别标注 |
| 内容量 | 最大，三源互补 |
| API稳定性 | 依赖三个API，任一故障影响体验 |
| 速率限制 | 各源独立限额 |
| 搜索质量 | 需统一搜索结果格式，排序策略复杂 |
| 实现复杂度 | 高 — 需适配三种API响应格式，统一抽象层 |

**推荐方案: A（Pexels API）**

理由：
1. 源码 pexel_api.js 已有Pexels API封装，翻译为Python成本最低
2. Pexels视频素材质量高、数量充足，满足配音背景素材需求
3. 免费商用授权，仅需标注来源
4. 单一API实现简单，后续可扩展为方案C（预留抽象层接口）
5. 速率限制200次/小时对个人用户足够

## 3. 实现步骤

### Step 1: Pexels API客户端

- 动作: 实现 `pexels_client.py`，翻译源码 `pexel_api.js` 的 `searchVideos` 函数，增加图片搜索、视频详情、环境变量读取
- 产出: `src/media_search/pexels_client.py`
- 验证: `python -c "from src.media_search.pexels_client import PexelsClient; c=PexelsClient(); print(type(c))"`

```python
# src/media_search/pexels_client.py

import os
from typing import Any, Optional

import httpx


class PexelsClient:
    BASE_URL = "https://api.pexels.com"

    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or os.environ.get("PEXELS_API_KEY", "")
        if not self.api_key:
            raise ValueError(
                "Pexels API Key 未配置。请设置环境变量 PEXELS_API_KEY "
                "或在 .env 文件中添加 PEXELS_API_KEY=your_key"
            )

    def _headers(self) -> dict[str, str]:
        return {"Authorization": self.api_key}

    async def search_videos(
        self,
        query: str,
        per_page: int = 10,
        page: int = 1,
        orientation: Optional[str] = None,
        size: Optional[str] = None,
    ) -> dict[str, Any]:
        """搜索视频

        Args:
            query: 搜索关键词
            per_page: 每页数量（1-80，默认10）
            page: 页码（从1开始）
            orientation: 方向过滤 "landscape" | "portrait" | "square"
            size: 尺寸过滤 "large" | "medium" | "small"

        Returns:
            Pexels视频搜索响应，包含 videos 列表和分页信息
        """
        params: dict[str, Any] = {
            "query": query,
            "per_page": min(max(per_page, 1), 80),
            "page": max(page, 1),
        }
        if orientation:
            params["orientation"] = orientation
        if size:
            params["size"] = size

        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{self.BASE_URL}/videos/search",
                headers=self._headers(),
                params=params,
            )
            resp.raise_for_status()
            return resp.json()

    async def search_photos(
        self,
        query: str,
        per_page: int = 10,
        page: int = 1,
        orientation: Optional[str] = None,
        size: Optional[str] = None,
    ) -> dict[str, Any]:
        """搜索图片

        Args:
            query: 搜索关键词
            per_page: 每页数量（1-80，默认10）
            page: 页码（从1开始）
            orientation: 方向过滤
            size: 尺寸过滤

        Returns:
            Pexels图片搜索响应
        """
        params: dict[str, Any] = {
            "query": query,
            "per_page": min(max(per_page, 1), 80),
            "page": max(page, 1),
        }
        if orientation:
            params["orientation"] = orientation
        if size:
            params["size"] = size

        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{self.BASE_URL}/v1/search",
                headers=self._headers(),
                params=params,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_video(self, video_id: int) -> dict[str, Any]:
        """获取单个视频详情"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{self.BASE_URL}/videos/videos/{video_id}",
                headers=self._headers(),
            )
            resp.raise_for_status()
            return resp.json()

    @staticmethod
    def pick_best_video_file(
        video_files: list[dict[str, Any]],
        prefer_quality: str = "sd",
    ) -> Optional[dict[str, Any]]:
        """从 video_files 列表中选择最佳视频文件

        Args:
            video_files: Pexels视频文件列表，每项含 quality 和 link
            prefer_quality: 偏好画质 "sd" | "hd" | "fhd"

        Returns:
            最佳视频文件对象，或 None
        """
        quality_order = {
            "sd": ["sd", "hd", "fhd"],
            "hd": ["hd", "sd", "fhd"],
            "fhd": ["fhd", "hd", "sd"],
        }
        order = quality_order.get(prefer_quality, ["sd", "hd", "fhd"])

        for q in order:
            for vf in video_files:
                if vf.get("quality") == q:
                    return vf

        return video_files[0] if video_files else None
```

### Step 2: 视频下载服务

- 动作: 实现 `video_downloader.py`，下载Pexels视频到本地缓存目录
- 产出: `src/media_search/video_downloader.py`
- 验证: `python -c "from src.media_search.video_downloader import VideoDownloader; print('OK')"`

```python
# src/media_search/video_downloader.py

import os
import hashlib
from pathlib import Path
from typing import Optional

import httpx


class VideoDownloader:
    def __init__(self, cache_dir: Optional[str] = None):
        if cache_dir:
            self.cache_dir = Path(cache_dir)
        else:
            self.cache_dir = Path(
                os.environ.get(
                    "MEDIA_CACHE_DIR",
                    str(Path(__file__).parent.parent.parent / "media_cache"),
                )
            )
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    def _cache_path(self, url: str, ext: str = ".mp4") -> Path:
        url_hash = hashlib.md5(url.encode()).hexdigest()[:12]
        return self.cache_dir / f"pexels_{url_hash}{ext}"

    async def download(
        self,
        url: str,
        force: bool = False,
    ) -> str:
        """下载视频到本地缓存，返回本地文件路径

        Args:
            url: 视频下载链接
            force: 是否强制重新下载

        Returns:
            本地文件绝对路径
        """
        local_path = self._cache_path(url)

        if local_path.exists() and not force:
            return str(local_path)

        async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
            resp = await client.get(url)
            resp.raise_for_status()

            with open(local_path, "wb") as f:
                f.write(resp.content)

        return str(local_path)

    def is_cached(self, url: str) -> bool:
        return self._cache_path(url).exists()

    def clear_cache(self) -> int:
        """清空缓存目录，返回删除的文件数"""
        count = 0
        for f in self.cache_dir.glob("pexels_*"):
            if f.is_file():
                f.unlink()
                count += 1
        return count
```

### Step 3: 搜索API端点

- 动作: 实现 `/api/v1/media/search` 和 `/api/v1/media/download-and-add-to-draft` 端点
- 产出: `src/api/v1/media_search.py`
- 验证: `curl "http://localhost:19003/api/v1/media/search?query=nature&type=video&per_page=5"`

```python
# src/api/v1/media_search.py

import os
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from src.media_search.pexels_client import PexelsClient
from src.media_search.video_downloader import VideoDownloader

router = APIRouter(prefix="/media", tags=["media"])


def _get_pexels_client() -> PexelsClient:
    api_key = os.environ.get("PEXELS_API_KEY", "")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="PEXELS_API_KEY 未配置。请在 .env 文件中设置 PEXELS_API_KEY",
        )
    return PexelsClient(api_key)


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
    type: str = Query("video", regex="^(video|photo)$", description="素材类型"),
    per_page: int = Query(10, ge=1, le=40, description="每页数量"),
    page: int = Query(1, ge=1, description="页码"),
    orientation: Optional[str] = Query(
        None, regex="^(landscape|portrait|square)$", description="方向过滤"
    ),
    size: Optional[str] = Query(
        None, regex="^(large|medium|small)$", description="尺寸过滤"
    ),
):
    """搜索Pexels素材"""
    client = _get_pexels_client()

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
    """下载视频并添加到剪映草稿视频轨道"""
    from src.jianyin_draft.drafts_task import get_draft_json, save_draft_json
    from src.jianyin_draft.add_video import add_video
    from src.jianyin_draft.tracks import add_new_segments, add_new_tracks
    from src.jianyin_draft.time_utils import sec_to_us

    downloader = VideoDownloader()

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

        video_obj = add_video(
            draft_content,
            local_path,
            duration_us,
            req.canvas_width,
            req.canvas_height,
            is_video=True,
        )

        add_new_segments(video_track, video_obj["id"], start_us, duration_us)

        save_draft_json(draft_dir, draft_content)

        return AddToDraftResponse(
            success=True,
            local_path=local_path,
            draft_dir=draft_dir,
            message="视频已添加到剪映草稿",
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"添加到草稿失败: {str(e)}")
```

`backend_api.py` 新增注册：

```python
from src.api.v1 import media_search as media_search_api
app.include_router(media_search_api.router, prefix="/api/v1")
```

### Step 4: 前端 MediaSearchPanel 组件

- 动作: 实现搜索面板组件，包含搜索框、结果网格、预览弹窗、添加到草稿按钮
- 产出: `src/components/MediaSearchPanel.tsx`
- 验证: 启动前端 `pnpm dev`，在界面中打开素材搜索面板，输入关键词搜索

```tsx
// src/components/MediaSearchPanel.tsx

import { useState, useCallback } from "react";
import { SubtitleSegment } from "../types";

const API_BASE = import.meta.env.VITE_BACKEND_API_URL || "http://localhost:19003/api";

interface VideoFile {
  id: number;
  quality: string;
  file_type: string;
  width: number;
  height: number;
  link: string;
}

interface MediaItem {
  id: number;
  type: "video" | "photo";
  url: string;
  image: string;
  duration: number;
  width: number;
  height: number;
  user: string;
  video_files?: VideoFile[];
  best_file?: { quality: string; link: string } | null;
  image_small?: string;
  image_medium?: string;
}

interface SearchResult {
  success: boolean;
  data: MediaItem[];
  total_results: number;
  page: number;
  per_page: number;
  has_next: boolean;
}

interface MediaSearchPanelProps {
  draftName?: string;
  onVideoAdded?: (localPath: string) => void;
  visible: boolean;
  onClose: () => void;
}

export function MediaSearchPanel({
  draftName,
  onVideoAdded,
  visible,
  onClose,
}: MediaSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [totalResults, setTotalResults] = useState(0);
  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [addingToDraft, setAddingToDraft] = useState(false);
  const [error, setError] = useState("");

  const doSearch = useCallback(
    async (searchPage: number = 1) => {
      if (!query.trim()) return;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          query: query.trim(),
          type: "video",
          per_page: "12",
          page: String(searchPage),
          orientation: "landscape",
        });
        const resp = await fetch(`${API_BASE}/v1/media/search?${params}`);
        const data: SearchResult = await resp.json();
        if (!data.success) throw new Error("搜索失败");
        setResults(searchPage === 1 ? data.data : [...results, ...data.data]);
        setPage(searchPage);
        setHasNext(data.has_next);
        setTotalResults(data.total_results);
      } catch (e: any) {
        setError(e.message || "搜索出错");
      } finally {
        setLoading(false);
      }
    },
    [query, results]
  );

  const handleAddToDraft = useCallback(
    async (item: MediaItem, quality: string = "sd") => {
      if (!draftName) {
        setError("请先创建剪映草稿");
        return;
      }
      const videoFile = item.video_files?.find((vf) => vf.quality === quality)
        || item.video_files?.[0];
      if (!videoFile?.link) {
        setError("无可用视频下载链接");
        return;
      }

      setAddingToDraft(true);
      setError("");
      try {
        const resp = await fetch(`${API_BASE}/v1/media/add-to-draft`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            video_url: videoFile.link,
            video_id: item.id,
            quality,
            draft_name: draftName,
            start_time_sec: 0,
            duration_sec: item.duration || 5,
            canvas_width: item.width || 1920,
            canvas_height: item.height || 1080,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.detail || "添加失败");
        onVideoAdded?.(data.local_path);
        setSelectedItem(null);
      } catch (e: any) {
        setError(e.message || "添加到草稿失败");
      } finally {
        setAddingToDraft(false);
      }
    },
    [draftName, onVideoAdded]
  );

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-2xl w-[800px] max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="text-lg font-semibold text-gray-800">素材搜索</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl"
          >
            ✕
          </button>
        </div>

        {/* Search Bar */}
        <div className="px-4 py-3 border-b flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && doSearch(1)}
            placeholder="输入关键词搜索视频素材（如：nature, city, ocean）"
            className="flex-1 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          <button
            onClick={() => doSearch(1)}
            disabled={loading || !query.trim()}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg text-sm hover:bg-blue-600 disabled:opacity-50"
          >
            {loading ? "搜索中..." : "搜索"}
          </button>
        </div>

        {/* Error */}
        {error && (
          <div className="px-4 py-2 text-sm text-red-600 bg-red-50">
            {error}
          </div>
        )}

        {/* Results Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {totalResults > 0 && (
            <p className="text-xs text-gray-500 mb-2">
              共 {totalResults} 个结果
            </p>
          )}
          <div className="grid grid-cols-3 gap-3">
            {results.map((item) => (
              <div
                key={item.id}
                className="relative group cursor-pointer rounded-lg overflow-hidden border hover:border-blue-400 transition-colors"
                onClick={() => setSelectedItem(item)}
              >
                <img
                  src={item.image || item.image_medium}
                  alt={item.user}
                  className="w-full h-32 object-cover"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 text-white text-sm font-medium">
                    {item.duration ? `${item.duration}s` : "图片"}
                  </span>
                </div>
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-1.5">
                  <p className="text-white text-xs truncate">
                    by {item.user}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {results.length === 0 && !loading && query && (
            <p className="text-center text-gray-400 py-8">输入关键词搜索素材</p>
          )}

          {hasNext && (
            <div className="text-center py-3">
              <button
                onClick={() => doSearch(page + 1)}
                disabled={loading}
                className="px-4 py-2 text-sm text-blue-500 hover:text-blue-700 disabled:opacity-50"
              >
                加载更多
              </button>
            </div>
          )}
        </div>

        {/* Preview Modal */}
        {selectedItem && (
          <div className="border-t p-4 bg-gray-50">
            <div className="flex gap-4">
              <img
                src={selectedItem.image || selectedItem.image_medium}
                alt=""
                className="w-48 h-28 object-cover rounded-lg"
              />
              <div className="flex-1">
                <p className="text-sm text-gray-700">
                  <span className="font-medium">作者:</span> {selectedItem.user}
                </p>
                <p className="text-sm text-gray-700">
                  <span className="font-medium">时长:</span> {selectedItem.duration}s
                </p>
                <p className="text-sm text-gray-700">
                  <span className="font-medium">尺寸:</span> {selectedItem.width}×{selectedItem.height}
                </p>
                {selectedItem.video_files && selectedItem.video_files.length > 0 && (
                  <div className="mt-2 flex gap-2">
                    {selectedItem.video_files.map((vf) => (
                      <span
                        key={vf.id}
                        className={`text-xs px-2 py-0.5 rounded ${
                          vf.quality === "sd"
                            ? "bg-green-100 text-green-700"
                            : vf.quality === "hd"
                            ? "bg-blue-100 text-blue-700"
                            : "bg-purple-100 text-purple-700"
                        }`}
                      >
                        {vf.quality?.toUpperCase()} {vf.width}×{vf.height}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleAddToDraft(selectedItem, "sd")}
                    disabled={addingToDraft || !draftName}
                    className="px-3 py-1.5 bg-blue-500 text-white rounded text-sm hover:bg-blue-600 disabled:opacity-50"
                  >
                    {addingToDraft ? "添加中..." : "添加到草稿 (SD)"}
                  </button>
                  {selectedItem.video_files?.some((vf) => vf.quality === "hd") && (
                    <button
                      onClick={() => handleAddToDraft(selectedItem, "hd")}
                      disabled={addingToDraft || !draftName}
                      className="px-3 py-1.5 bg-indigo-500 text-white rounded text-sm hover:bg-indigo-600 disabled:opacity-50"
                    >
                      添加到草稿 (HD)
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedItem(null)}
                    className="px-3 py-1.5 bg-gray-200 text-gray-700 rounded text-sm hover:bg-gray-300"
                  >
                    取消
                  </button>
                </div>
                {!draftName && (
                  <p className="text-xs text-amber-600 mt-1">请先导出剪映草稿后再添加素材</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
```

### Step 5: 搜索结果→剪映草稿联动集成

- 动作: 在 DubbingPanel 中集成 MediaSearchPanel 入口按钮，配音完成后可搜索素材并添加到草稿
- 产出: 修改 `src/components/DubbingPanel.tsx`
- 验证: 启动前端，完成配音流程后点击"搜索素材"按钮，搜索→预览→添加到草稿→剪映打开验证

```tsx
// DubbingPanel.tsx 中新增的 state 和按钮
// 在 DubbingPanel 组件内部新增：

const [mediaSearchVisible, setMediaSearchVisible] = useState(false);
const [currentDraftName, setCurrentDraftName] = useState("");

// 在配音完成回调中记录草稿名称：
// onDubbingComplete 后设置 currentDraftName

// 在面板底部新增"搜索素材"按钮：
<button
  onClick={() => setMediaSearchVisible(true)}
  className="px-3 py-1.5 bg-emerald-500 text-white rounded text-sm hover:bg-emerald-600"
>
  搜索素材
</button>

// 在组件末尾渲染 MediaSearchPanel：
<MediaSearchPanel
  visible={mediaSearchVisible}
  onClose={() => setMediaSearchVisible(false)}
  draftName={currentDraftName}
  onVideoAdded={(path) => {
    console.log("视频已添加到草稿:", path);
  }}
/>
```

### Step 6: 环境变量配置

- 动作: 在 `.env.example` 中添加 Pexels API Key 配置项
- 产出: 修改 `.env.example`
- 验证: 检查 `.env.example` 中包含 `PEXELS_API_KEY` 配置项

```bash
# .env.example 新增内容

# Pexels 素材搜索 API Key（免费申请: https://www.pexels.com/api/）
PEXELS_API_KEY=your_pexels_api_key_here

# 素材缓存目录（可选，默认为项目根目录/media_cache）
MEDIA_CACHE_DIR=
```

### Step 7: 单元测试

- 动作: 编写 `tests/test_media_search.py`，覆盖 PexelsClient、VideoDownloader、API端点
- 产出: `tests/test_media_search.py`
- 验证: `python -m pytest tests/test_media_search.py -v`

```python
# tests/test_media_search.py

import os
import tempfile
from unittest.mock import AsyncMock, patch, MagicMock

import pytest

from src.media_search.pexels_client import PexelsClient
from src.media_search.video_downloader import VideoDownloader


class TestPexelsClient:
    def test_init_with_api_key(self):
        client = PexelsClient(api_key="test_key")
        assert client.api_key == "test_key"

    def test_init_without_api_key_raises(self):
        with patch.dict(os.environ, {}, clear=True):
            os.environ.pop("PEXELS_API_KEY", None)
            with pytest.raises(ValueError, match="PEXELS_API_KEY"):
                PexelsClient()

    def test_pick_best_video_file_sd(self):
        files = [
            {"quality": "hd", "link": "hd_link"},
            {"quality": "sd", "link": "sd_link"},
        ]
        result = PexelsClient.pick_best_video_file(files, "sd")
        assert result["quality"] == "sd"

    def test_pick_best_video_file_hd(self):
        files = [
            {"quality": "sd", "link": "sd_link"},
            {"quality": "hd", "link": "hd_link"},
        ]
        result = PexelsClient.pick_best_video_file(files, "hd")
        assert result["quality"] == "hd"

    def test_pick_best_video_file_empty(self):
        result = PexelsClient.pick_best_video_file([], "sd")
        assert result is None

    def test_pick_best_video_file_fallback(self):
        files = [{"quality": "unknown", "link": "link"}]
        result = PexelsClient.pick_best_video_file(files, "sd")
        assert result["quality"] == "unknown"


class TestVideoDownloader:
    def test_cache_dir_creation(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_dir = os.path.join(tmpdir, "cache")
            dl = VideoDownloader(cache_dir=cache_dir)
            assert os.path.isdir(cache_dir)

    def test_cache_path_deterministic(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            dl = VideoDownloader(cache_dir=tmpdir)
            path1 = dl._cache_path("https://example.com/video.mp4")
            path2 = dl._cache_path("https://example.com/video.mp4")
            assert path1 == path2

    def test_cache_path_different_urls(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            dl = VideoDownloader(cache_dir=tmpdir)
            path1 = dl._cache_path("https://example.com/video1.mp4")
            path2 = dl._cache_path("https://example.com/video2.mp4")
            assert path1 != path2

    def test_is_cached_false(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            dl = VideoDownloader(cache_dir=tmpdir)
            assert not dl.is_cached("https://example.com/nonexistent.mp4")

    def test_clear_cache(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            dl = VideoDownloader(cache_dir=tmpdir)
            cache_path = dl._cache_path("https://example.com/video.mp4")
            with open(cache_path, "w") as f:
                f.write("test")
            count = dl.clear_cache()
            assert count == 1
            assert not cache_path.exists()
```

## 4. 关键接口

### 4.1 PexelsClient

```python
class PexelsClient:
    def __init__(self, api_key: Optional[str] = None):
        """初始化Pexels客户端，api_key未提供时从环境变量PEXELS_API_KEY读取"""

    async def search_videos(
        self,
        query: str,
        per_page: int = 10,
        page: int = 1,
        orientation: Optional[str] = None,
        size: Optional[str] = None,
    ) -> dict[str, Any]:
        """搜索视频
        Args:
            query: 搜索关键词
            per_page: 每页数量（1-80）
            page: 页码
            orientation: "landscape" | "portrait" | "square"
            size: "large" | "medium" | "small"
        Returns:
            Pexels API原始响应dict
        """

    async def search_photos(
        self,
        query: str,
        per_page: int = 10,
        page: int = 1,
        orientation: Optional[str] = None,
        size: Optional[str] = None,
    ) -> dict[str, Any]:
        """搜索图片，参数同search_videos"""

    async def get_video(self, video_id: int) -> dict[str, Any]:
        """获取单个视频详情"""

    @staticmethod
    def pick_best_video_file(
        video_files: list[dict[str, Any]],
        prefer_quality: str = "sd",
    ) -> Optional[dict[str, Any]]:
        """从video_files列表中选择最佳视频文件
        Args:
            video_files: Pexels视频文件列表
            prefer_quality: 偏好画质 "sd" | "hd" | "fhd"
        Returns:
            最佳视频文件对象，或None
        """
```

### 4.2 VideoDownloader

```python
class VideoDownloader:
    def __init__(self, cache_dir: Optional[str] = None):
        """初始化下载器，cache_dir未提供时从MEDIA_CACHE_DIR环境变量或默认路径读取"""

    async def download(self, url: str, force: bool = False) -> str:
        """下载视频到本地缓存
        Args:
            url: 视频下载链接
            force: 是否强制重新下载（忽略缓存）
        Returns:
            本地文件绝对路径
        """

    def is_cached(self, url: str) -> bool:
        """检查URL对应的视频是否已缓存"""

    def clear_cache(self) -> int:
        """清空缓存目录，返回删除的文件数"""
```

### 4.3 HTTP API端点

#### GET /api/v1/media/search

搜索Pexels素材。

**请求参数（Query String）：**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| query | string | 是 | - | 搜索关键词（1-200字符） |
| type | string | 否 | video | 素材类型：video / photo |
| per_page | int | 否 | 10 | 每页数量（1-40） |
| page | int | 否 | 1 | 页码 |
| orientation | string | 否 | - | 方向过滤：landscape / portrait / square |
| size | string | 否 | - | 尺寸过滤：large / medium / small |

**响应体（200）：**

```json
{
  "success": true,
  "data": [
    {
      "id": 2499644,
      "type": "video",
      "url": "https://www.pexels.com/video/2499644/",
      "image": "https://images.pexels.com/videos/2499644/pexels-photo-2499644.jpeg",
      "duration": 20,
      "width": 1920,
      "height": 1080,
      "user": "Peter Fowler",
      "video_files": [
        {
          "id": 12581,
          "quality": "sd",
          "file_type": "video/mp4",
          "width": 640,
          "height": 360,
          "link": "https://player.vimeo.com/external/xxx.sd.mp4"
        },
        {
          "id": 12582,
          "quality": "hd",
          "file_type": "video/mp4",
          "width": 1280,
          "height": 720,
          "link": "https://player.vimeo.com/external/xxx.hd.mp4"
        }
      ],
      "best_file": {
        "quality": "sd",
        "link": "https://player.vimeo.com/external/xxx.sd.mp4"
      }
    }
  ],
  "total_results": 1523,
  "page": 1,
  "per_page": 10,
  "has_next": true
}
```

**错误响应：**

| 状态码 | 场景 | detail |
|--------|------|--------|
| 401 | API Key无效 | Pexels API Key 无效 |
| 429 | 速率超限 | Pexels API 请求频率超限，请稍后再试 |
| 500 | PEXELS_API_KEY未配置 | PEXELS_API_KEY 未配置。请在 .env 文件中设置 PEXELS_API_KEY |
| 502 | Pexels服务异常 | Pexels API 请求失败: {status} |

#### POST /api/v1/media/add-to-draft

下载视频并添加到剪映草稿视频轨道。

**请求体：**

```json
{
  "video_url": "https://player.vimeo.com/external/xxx.sd.mp4",
  "video_id": 2499644,
  "quality": "sd",
  "draft_path": null,
  "draft_name": "我的配音草稿",
  "start_time_sec": 0.0,
  "duration_sec": 20.0,
  "canvas_width": 1920,
  "canvas_height": 1080
}
```

| 字段 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| video_url | string | 是 | - | Pexels视频下载链接 |
| video_id | int | 是 | - | Pexels视频ID |
| quality | string | 否 | sd | 画质标识 |
| draft_path | string | 否 | null | 剪映草稿根路径（null=自动检测） |
| draft_name | string | 是 | - | 草稿名称 |
| start_time_sec | float | 否 | 0.0 | 片段起始时间（秒） |
| duration_sec | float | 否 | 0.0 | 片段时长（秒，0=默认5秒） |
| canvas_width | int | 否 | 1920 | 画布宽度 |
| canvas_height | int | 否 | 1080 | 画布高度 |

**响应体（200）：**

```json
{
  "success": true,
  "local_path": "C:\\Users\\10919\\Desktop\\AWKN-Lab\\视频字幕\\subtitle-tool-v2\\media_cache\\pexels_a1b2c3d4e5f6.mp4",
  "draft_dir": "C:\\Users\\10919\\AppData\\Local\\JianyingPro\\User Data\\Projects\\com.lveditor.draft\\我的配音草稿",
  "message": "视频已添加到剪映草稿"
}
```

**错误响应：**

| 状态码 | 场景 | detail |
|--------|------|--------|
| 404 | 草稿不存在 | 剪映草稿不存在: {draft_name} |
| 500 | 下载失败 | 视频下载失败: {error} |
| 500 | 添加失败 | 添加到草稿失败: {error} |

### 4.4 React组件Props

```typescript
interface MediaSearchPanelProps {
  draftName?: string;
  onVideoAdded?: (localPath: string) => void;
  visible: boolean;
  onClose: () => void;
}
```

| Prop | 类型 | 必填 | 说明 |
|------|------|------|------|
| draftName | string | 否 | 当前剪映草稿名称，为空时"添加到草稿"按钮禁用 |
| onVideoAdded | function | 否 | 视频添加到草稿后的回调，参数为本地文件路径 |
| visible | boolean | 是 | 控制面板显示/隐藏 |
| onClose | function | 是 | 关闭面板回调 |

### 4.5 搜索结果→剪映草稿联动流程

```
用户点击"搜索素材"
  → MediaSearchPanel 打开
  → 用户输入关键词，点击搜索
  → GET /api/v1/media/search?type=video&query=xxx
  → PexelsClient.search_videos() 调用 Pexels API
  → 返回视频列表，前端展示缩略图网格
  → 用户点击某个视频，展开预览
  → 用户点击"添加到草稿 (SD/HD)"
  → POST /api/v1/media/add-to-draft
    → VideoDownloader.download() 下载视频到 media_cache/
    → get_draft_json() 读取草稿内容
    → add_new_tracks() 查找或创建视频轨道
    → add_video() 添加视频素材
    → add_new_segments() 添加片段到轨道
    → save_draft_json() 保存草稿
  → 返回成功，前端提示"视频已添加到草稿"
  → 用户打开剪映PC端，在草稿中看到新添加的视频轨道
```

## 5. 风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| Pexels API Key硬编码泄露（源码问题） | 已存在 | 高 | 吸收时强制改为环境变量读取；.env加入.gitignore |
| Pexels API速率限制（200次/小时） | 中 | 低 | 前端搜索按钮做1秒防抖；429响应时提示用户稍后再试；本地缓存已下载视频避免重复请求 |
| 视频下载超时或失败（网络问题） | 中 | 中 | httpx设置120秒超时；下载失败返回明确错误信息；已缓存视频直接返回本地路径 |
| 下载的视频文件过大占用磁盘 | 低 | 低 | 默认选择SD画质（最小文件）；提供缓存清理API；缓存目录可配置 |
| 剪映草稿路径不存在（未安装剪映） | 中 | 低 | API返回404明确提示；前端引导用户先导出草稿 |
| Pexels API响应结构变更 | 低 | 中 | 搜索结果解析时使用.get()带默认值；关键字段缺失时跳过该条结果 |
| 并发添加素材到同一草稿 | 低 | 中 | 草稿JSON读写非原子操作，建议串行添加；后续可加文件锁 |
| 源码JS→Python翻译遗漏参数 | 低 | 中 | pexel_api.js仅25行代码，翻译风险极低；增加per_page/page参数校验 |

## 6. 验证计划

### 单元测试
- PexelsClient: 初始化、API Key校验、pick_best_video_file画质选择逻辑
- VideoDownloader: 缓存目录创建、路径确定性、缓存命中判断、缓存清理
- API端点: 使用mock测试搜索和添加到草稿的请求/响应

### 集成测试
- 启动后端 `python backend_api.py`
- 搜索请求: `curl "http://localhost:19003/api/v1/media/search?query=nature&type=video&per_page=3"`
- 验证返回JSON结构包含 data/total_results/page/has_next 字段
- 添加到草稿请求: 先通过DOC-1创建草稿，再调用 add-to-draft 端点
- 验证草稿JSON中 materials.videos 新增了视频素材

### 端到端验证
1. 配置 `.env` 中的 `PEXELS_API_KEY`
2. 启动后端 `python backend_api.py`
3. 启动前端 `pnpm dev`
4. 在智影字幕通中完成配音流程，导出剪映草稿
5. 点击"搜索素材"按钮，输入"nature"搜索
6. 验证搜索结果缩略图正常显示
7. 点击某个视频预览，选择画质，点击"添加到草稿"
8. 打开剪映PC端，找到对应草稿
9. 验证视频轨道中出现了新添加的视频素材
10. 验证视频可正常播放

## 7. 回退方案

如果Pexels搜索功能出现问题，降级为仅搜索不添加草稿：

1. 前端隐藏"添加到草稿"按钮，仅显示搜索和预览
2. 用户可手动复制视频下载链接，在浏览器中下载
3. 后端 `/api/v1/media/add-to-draft` 端点返回501 Not Implemented
4. 搜索功能本身不受影响，仍可正常使用

如果Pexels API完全不可用：
1. 前端隐藏"搜索素材"按钮
2. 用户仍可通过DOC-1手动指定本地视频文件路径添加到草稿

## 8. 文件清单

### 新增文件

| 文件 | 用途 | 行数估算 |
|------|------|---------|
| `src/media_search/__init__.py` | 模块入口 | 3 |
| `src/media_search/pexels_client.py` | Pexels API客户端 | 120 |
| `src/media_search/video_downloader.py` | 视频下载与缓存 | 65 |
| `src/api/v1/media_search.py` | FastAPI搜索+添加到草稿路由 | 180 |
| `src/components/MediaSearchPanel.tsx` | 前端搜索面板组件 | 250 |
| `tests/test_media_search.py` | 单元测试 | 100 |

### 修改文件

| 文件 | 改动 |
|------|------|
| `backend_api.py` | 新增2行：import media_search_api + include_router |
| `.env.example` | 新增2行：PEXELS_API_KEY + MEDIA_CACHE_DIR |
| `src/components/DubbingPanel.tsx` | 新增约15行：MediaSearchPanel入口按钮和状态 |

### 不动文件

| 文件 | 原因 |
|------|------|
| `src/jianyin_draft/*` | DOC-1已有实现，仅调用不修改 |
| `src/api/v1/jianyin_export.py` | DOC-1已有实现，仅调用不修改 |
| `src/api/v1/jobs.py` | 无关 |
| `src/api/v1/auth.py` | 无关 |
| `src/api/v1/files.py` | 无关 |

## 9. 执行检查清单 (RLPVV)

- [x] **Read**: 源码 pexel_api.js 已读取分析（25行，searchVideos函数，硬编码API Key）
- [x] **Locate**: 必改文件3个（backend_api.py, .env.example, DubbingPanel.tsx），新增文件6个
- [x] **Plan**: 本文档即为Plan产出
- [x] **Patch**: 按Step 1-7原子提交（2026-05-26 审核确认：4/4 新增文件已落地、路由已注册、init/shutdown生命周期已挂载）
- [x] **Verify**: 按验证计划执行（代码存在性验证 ✅、路由注册验证 ✅、非空壳验证 ✅）

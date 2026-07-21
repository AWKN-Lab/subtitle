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
        self._client: Optional[httpx.AsyncClient] = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                timeout=30.0,
                headers={"Authorization": self.api_key},
            )
        return self._client

    async def close(self) -> None:
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def __aenter__(self) -> "PexelsClient":
        return self

    async def __aexit__(self, *args: Any) -> None:
        await self.close()

    async def search_videos(
        self,
        query: str,
        per_page: int = 10,
        page: int = 1,
        orientation: Optional[str] = None,
        size: Optional[str] = None,
    ) -> dict[str, Any]:
        params: dict[str, Any] = {
            "query": query,
            "per_page": min(max(per_page, 1), 80),
            "page": max(page, 1),
        }
        if orientation:
            params["orientation"] = orientation
        if size:
            params["size"] = size

        client = self._get_client()
        resp = await client.get(f"{self.BASE_URL}/videos/search", params=params)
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
        params: dict[str, Any] = {
            "query": query,
            "per_page": min(max(per_page, 1), 80),
            "page": max(page, 1),
        }
        if orientation:
            params["orientation"] = orientation
        if size:
            params["size"] = size

        client = self._get_client()
        resp = await client.get(f"{self.BASE_URL}/v1/search", params=params)
        resp.raise_for_status()
        return resp.json()

    async def get_video(self, video_id: int) -> dict[str, Any]:
        client = self._get_client()
        resp = await client.get(f"{self.BASE_URL}/videos/videos/{video_id}")
        resp.raise_for_status()
        return resp.json()

    @staticmethod
    def pick_best_video_file(
        video_files: list[dict[str, Any]],
        prefer_quality: str = "sd",
    ) -> Optional[dict[str, Any]]:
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

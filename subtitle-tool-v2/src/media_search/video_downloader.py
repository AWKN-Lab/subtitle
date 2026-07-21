import hashlib
import logging
import os
import time
from pathlib import Path
from typing import Any, Optional

import httpx

logger = logging.getLogger(__name__)

MAX_DOWNLOAD_SIZE_MB = 500
DEFAULT_MAX_CACHE_SIZE_MB = 2048
DEFAULT_CACHE_TTL_HOURS = 168


class VideoDownloader:
    def __init__(
        self,
        cache_dir: Optional[str] = None,
        max_cache_size_mb: int = DEFAULT_MAX_CACHE_SIZE_MB,
        cache_ttl_hours: int = DEFAULT_CACHE_TTL_HOURS,
    ):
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
        self.max_cache_size_mb = max_cache_size_mb
        self.cache_ttl_hours = cache_ttl_hours
        self._client: Optional[httpx.AsyncClient] = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=120.0, follow_redirects=True)
        return self._client

    async def close(self) -> None:
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def __aenter__(self) -> "VideoDownloader":
        return self

    async def __aexit__(self, *args: Any) -> None:
        await self.close()

    def _cache_path(self, url: str, ext: str = ".mp4") -> Path:
        url_hash = hashlib.md5(url.encode()).hexdigest()[:12]
        return self.cache_dir / f"pexels_{url_hash}{ext}"

    async def download(
        self,
        url: str,
        force: bool = False,
    ) -> str:
        local_path = self._cache_path(url)

        if local_path.exists() and not force:
            mtime = local_path.stat().st_mtime
            age_hours = (time.time() - mtime) / 3600
            if age_hours > self.cache_ttl_hours:
                local_path.unlink()
                logger.info("Cache expired (age=%.1fh): %s", age_hours, local_path)
            else:
                return str(local_path)

        self._enforce_cache_limit()
        self.cleanup_expired()

        tmp_path = local_path.with_suffix(local_path.suffix + ".tmp")
        client = self._get_client()

        try:
            async with client.stream("GET", url) as resp:
                resp.raise_for_status()

                content_length = resp.headers.get("content-length")
                if content_length:
                    size_mb = int(content_length) / (1024 * 1024)
                    if size_mb > MAX_DOWNLOAD_SIZE_MB:
                        raise ValueError(
                            f"文件过大 ({size_mb:.1f}MB)，超过 {MAX_DOWNLOAD_SIZE_MB}MB 限制"
                        )

                with open(tmp_path, "wb") as f:
                    async for chunk in resp.aiter_bytes(chunk_size=65536):
                        f.write(chunk)

            tmp_path.rename(local_path)
            logger.info("Downloaded %s -> %s", url, local_path)
            return str(local_path)

        except Exception:
            if tmp_path.exists():
                tmp_path.unlink()
            raise

    def is_cached(self, url: str) -> bool:
        path = self._cache_path(url)
        if not path.exists():
            return False
        mtime = path.stat().st_mtime
        age_hours = (time.time() - mtime) / 3600
        return age_hours <= self.cache_ttl_hours

    def get_cache_stats(self) -> dict[str, Any]:
        files = [
            f for f in self.cache_dir.glob("pexels_*")
            if f.is_file() and not f.suffix.endswith(".tmp")
        ]
        total_size = sum(f.stat().st_size for f in files)
        oldest_age_hours = 0.0
        if files:
            oldest_mtime = min(f.stat().st_mtime for f in files)
            oldest_age_hours = (time.time() - oldest_mtime) / 3600
        return {
            "file_count": len(files),
            "total_size_mb": round(total_size / (1024 * 1024), 2),
            "oldest_file_age_hours": round(oldest_age_hours, 1),
            "cache_dir": str(self.cache_dir),
        }

    def cleanup_expired(self) -> int:
        count = 0
        cutoff = time.time() - (self.cache_ttl_hours * 3600)
        for f in self.cache_dir.glob("pexels_*"):
            if f.is_file() and not f.suffix.endswith(".tmp"):
                if f.stat().st_mtime < cutoff:
                    f.unlink()
                    count += 1
        if count:
            logger.info("Cleaned up %d expired cache files", count)
        return count

    def _enforce_cache_limit(self) -> None:
        files = [
            f for f in self.cache_dir.glob("pexels_*")
            if f.is_file() and not f.suffix.endswith(".tmp")
        ]
        total_size_mb = sum(f.stat().st_size for f in files) / (1024 * 1024)
        if total_size_mb <= self.max_cache_size_mb:
            return

        files.sort(key=lambda f: f.stat().st_mtime)
        for f in files:
            if total_size_mb <= self.max_cache_size_mb * 0.8:
                break
            size_mb = f.stat().st_size / (1024 * 1024)
            f.unlink()
            total_size_mb -= size_mb
            logger.info("Evicted cache file (LRU): %s (%.1fMB)", f, size_mb)

    def clear_cache(self) -> int:
        count = 0
        for f in self.cache_dir.glob("pexels_*"):
            if f.is_file() and not f.suffix.endswith(".tmp"):
                f.unlink()
                count += 1
        return count

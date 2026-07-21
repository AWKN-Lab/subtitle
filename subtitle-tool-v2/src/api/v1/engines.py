import subprocess
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection

router = APIRouter(prefix="/engines", tags=["engines"])

UPLOAD_DIR = Path(__file__).parent.parent.parent.parent / "uploads"
THUMBNAIL_DIR = UPLOAD_DIR / "thumbnails"

LANG_SUPPORT = {
    "edge": ["zh", "en", "ja", "ko", "tl", "th", "vi", "id", "ms", "ru", "fr", "de", "es", "pt", "it", "hi", "ar", "tr", "nl", "pl", "uk"],
    "piper": ["en", "zh"],
    "minimax": ["zh", "en"],
    "gptsovits": ["zh", "en", "ja"],
    "mms": ["en", "zh", "ja", "ko", "tl", "th", "vi", "id", "ms", "ru", "fr", "de", "es", "pt", "it", "hi", "ar", "tr", "nl", "pl", "uk"],
}


@router.get("/recommend")
async def recommend_engine(
    source_lang: str = Query(...),
    target_lang: str = Query(...),
    task_type: str = Query("transcribe"),
):
    with get_connection() as conn:
        rows = conn.execute(
            """SELECT engine_id, status, success_rate, latency_ms
            FROM engine_health_log
            WHERE checked_at > datetime('now', '-1 day')
            AND (language = ? OR language IS NULL)
            ORDER BY success_rate DESC, latency_ms ASC""",
            (target_lang,),
        ).fetchall()

    available = []
    for r in rows:
        engine_id = r["engine_id"]
        if target_lang in LANG_SUPPORT.get(engine_id, []):
            available.append(
                {
                    "engine_id": engine_id,
                    "status": r["status"],
                    "success_rate": r["success_rate"],
                    "latency_ms": r["latency_ms"],
                    "recommended": False,
                }
            )

    if not available:
        for engine_id, langs in LANG_SUPPORT.items():
            if target_lang in langs:
                available.append(
                    {
                        "engine_id": engine_id,
                        "status": "unknown",
                        "success_rate": None,
                        "latency_ms": None,
                        "recommended": False,
                    }
                )

    if available:
        available[0]["recommended"] = True

    return {"engines": available, "recommended": available[0] if available else None}


@router.get("/health")
async def get_engine_health():
    with get_connection() as conn:
        rows = conn.execute(
            """SELECT engine_id, language, status, success_rate, latency_ms, checked_at
            FROM engine_health_log
            WHERE checked_at > datetime('now', '-1 day')
            ORDER BY checked_at DESC"""
        ).fetchall()
    return {"engines": [dict(r) for r in rows]}


@router.get("/lang-support")
async def get_language_support():
    return {"engines": LANG_SUPPORT}


@router.post("/tasks/{task_id}/thumbnail")
async def generate_thumbnail(
    task_id: str,
    video_path: str,
    user_id: int = Depends(require_auth_async),
):
    THUMBNAIL_DIR.mkdir(parents=True, exist_ok=True)
    thumbnail_path = THUMBNAIL_DIR / f"{task_id}.jpg"
    try:
        subprocess.run(
            [
                "ffmpeg",
                "-i",
                video_path,
                "-ss",
                "00:00:01",
                "-vframes",
                "1",
                "-vf",
                "scale=160:120",
                str(thumbnail_path),
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )

        with get_connection() as conn:
            conn.execute(
                """INSERT INTO task_thumbnail (task_id, thumbnail_path)
                VALUES (?, ?)
                ON CONFLICT(task_id) DO UPDATE SET thumbnail_path = excluded.thumbnail_path""",
                (task_id, str(thumbnail_path)),
            )
            conn.commit()
        return {"success": True, "thumbnail_path": str(thumbnail_path)}
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail="缩略图生成超时")
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"FFmpeg 错误: {e.stderr.decode() if e.stderr else str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

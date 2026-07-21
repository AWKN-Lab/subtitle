from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse

from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection

router = APIRouter(prefix="/voices", tags=["voices"])

PREVIEW_DIR = Path(__file__).parent.parent.parent.parent / "uploads" / "voice_previews"
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)


@router.get("/preview/{voice_id}")
async def get_voice_preview(
    voice_id: str,
    engine_id: str = Query(...),
    language: str = Query("en"),
    user_id: int = Depends(require_auth_async),
):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT preview_path FROM voice_preview WHERE voice_id = ? AND engine_id = ? AND language = ?",
            (voice_id, engine_id, language),
        ).fetchone()

    if row:
        preview_path = Path(row["preview_path"])
        if preview_path.exists():
            return FileResponse(str(preview_path), media_type="audio/mpeg")

    preview_path = PREVIEW_DIR / f"{engine_id}_{voice_id}_{language}.mp3"
    if preview_path.exists():
        return FileResponse(str(preview_path), media_type="audio/mpeg")

    raise HTTPException(status_code=404, detail="声音预览暂未生成，请稍后再试")


@router.post("/preview/{voice_id}/generate")
async def generate_voice_preview(
    voice_id: str,
    engine_id: str = Query(...),
    language: str = Query("en"),
    sample_text: str = Query("你好，这是声音预览示例。"),
    user_id: int = Depends(require_auth_async),
):
    preview_path = PREVIEW_DIR / f"{engine_id}_{voice_id}_{language}.mp3"

    with get_connection() as conn:
        conn.execute(
            """INSERT INTO voice_preview (voice_id, engine_id, language, preview_path)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(voice_id, engine_id, language) DO UPDATE SET preview_path = excluded.preview_path""",
            (voice_id, engine_id, language, str(preview_path)),
        )
        conn.commit()

    return {"success": True, "preview_url": f"/api/voices/preview/{voice_id}?engine_id={engine_id}&language={language}"}

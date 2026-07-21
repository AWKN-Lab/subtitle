from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection

router = APIRouter(prefix="/users", tags=["users"])


class UserPreferenceInput(BaseModel):
    preferred_source_lang: str = "auto"
    preferred_target_lang: str = "en"
    preferred_engine: str = "edge"
    preferred_voice: Optional[str] = None


class UserPreferenceOutput(BaseModel):
    preferred_source_lang: str = "auto"
    preferred_target_lang: str = "en"
    preferred_engine: str = "edge"
    preferred_voice: Optional[str] = None


@router.get("/me/preferences")
async def get_preferences(user_id: int = Depends(require_auth_async)):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT preferred_source_lang, preferred_target_lang, preferred_engine, preferred_voice FROM user_preference WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    if not row:
        return {"preference": None}
    return {"preference": dict(row)}


@router.put("/me/preferences")
async def update_preferences(
    pref: UserPreferenceInput,
    user_id: int = Depends(require_auth_async),
):
    with get_connection() as conn:
        conn.execute(
            """INSERT INTO user_preference (user_id, preferred_source_lang, preferred_target_lang, preferred_engine, preferred_voice, updated_at)
            VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                preferred_source_lang = excluded.preferred_source_lang,
                preferred_target_lang = excluded.preferred_target_lang,
                preferred_engine = excluded.preferred_engine,
                preferred_voice = excluded.preferred_voice,
                updated_at = CURRENT_TIMESTAMP""",
            (user_id, pref.preferred_source_lang, pref.preferred_target_lang, pref.preferred_engine, pref.preferred_voice),
        )
        conn.commit()
    return {"success": True}


@router.get("/me/history")
async def get_user_history(
    limit: int = 10,
    user_id: int = Depends(require_auth_async),
):
    with get_connection() as conn:
        rows = conn.execute(
            """SELECT pj.id, pj.project_id, vp.name as video_name, pj.status, pj.progress, pj.created_at, tt.thumbnail_path
            FROM processing_job pj
            LEFT JOIN video_project vp ON pj.project_id = vp.id
            LEFT JOIN task_thumbnail tt ON pj.id = tt.task_id
            WHERE pj.user_id = ?
            ORDER BY pj.created_at DESC
            LIMIT ?""",
            (user_id, limit),
        ).fetchall()
    return {"tasks": [dict(r) for r in rows]}

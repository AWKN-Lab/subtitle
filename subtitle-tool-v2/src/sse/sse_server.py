"""
SSE Server - Server-Sent Events 状态推送
支持实时推送任务状态变化给客户端
"""
import json
import asyncio
from datetime import datetime
from typing import Dict, Set, Optional
from collections import defaultdict

from fastapi import APIRouter, HTTPException, Depends, Request
from fastapi.responses import StreamingResponse
from sse_starlette.sse import EventSourceResponse
import sse_starlette

from src.database.connection import get_connection

router = APIRouter(prefix="/sse", tags=["sse"])

CLIENTS: Dict[str, Set] = defaultdict(set)


def get_optional_user_id(request: Request) -> Optional[int]:
    authorization = request.headers.get("authorization")
    token = request.query_params.get("token")

    actual_token = None
    if authorization:
        if not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Authorization格式错误")
        actual_token = authorization[7:]
    elif token:
        actual_token = token

    if not actual_token:
        return None

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT user_id FROM auth_token WHERE token = ? AND expires_at > datetime('now')",
            (actual_token,)
        )
        row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=401, detail="Token无效或已过期")

    return row["user_id"]


async def event_generator(user_id: Optional[int], job_id: Optional[int] = None):
    last_status = {}
    last_progress = {}

    while True:
        try:
            with get_connection() as conn:
                cursor = conn.cursor()

                if job_id:
                    if user_id:
                        cursor.execute(
                            "SELECT id, status, progress FROM processing_job WHERE id = ? AND user_id = ?",
                            (job_id, user_id)
                        )
                    else:
                        cursor.execute(
                            "SELECT id, status, progress FROM processing_job WHERE id = ?",
                            (job_id,)
                        )
                else:
                    if user_id:
                        cursor.execute(
                            "SELECT id, status, progress FROM processing_job WHERE user_id = ? ORDER BY created_at DESC LIMIT 10",
                            (user_id,)
                        )
                    else:
                        yield {
                            "event": "error",
                            "data": json.dumps({"error": "需要登录才能查看所有任务"})
                        }
                        break

                rows = cursor.fetchall()

            current_status = {row["id"]: (row["status"], row["progress"]) for row in rows}

            for job_id_check, (status, progress) in current_status.items():
                old_status, old_progress = last_status.get(job_id_check, (None, None))

                if status != old_status or progress != old_progress:
                    event_data = {
                        "job_id": job_id_check,
                        "status": status,
                        "progress": progress,
                        "timestamp": datetime.now().isoformat()
                    }

                    yield {
                        "event": "job_update",
                        "data": json.dumps(event_data)
                    }

                    last_status[job_id_check] = (status, progress)
                    last_progress[job_id_check] = progress

            await asyncio.sleep(2)

        except Exception as e:
            yield {
                "event": "error",
                "data": json.dumps({"error": str(e)})
            }
            break


@router.get("/jobs/{job_id}")
async def sse_job_status(
    job_id: int,
    user_id: Optional[int] = Depends(get_optional_user_id)
):
    return EventSourceResponse(
        event_generator(user_id, job_id),
        media_type="text/event-stream"
    )


@router.get("/jobs")
async def sse_all_jobs(
    user_id: Optional[int] = Depends(get_optional_user_id)
):
    return EventSourceResponse(
        event_generator(user_id, None),
        media_type="text/event-stream"
    )

"""
批量导入 API v1 - 批量任务创建端点
"""

import json
from datetime import datetime
from typing import Optional, Any

from fastapi import APIRouter, HTTPException, Depends, Header
from pydantic import BaseModel, Field

from src.database.connection import get_connection
from src.api.v1.auth import verify_jwt


router = APIRouter(prefix="/batch", tags=["batch"])


def get_optional_user_id(authorization: Optional[str] = Header(None)) -> Optional[int]:
    if not authorization:
        return None
    if not authorization.startswith("Bearer "):
        return None
    token = authorization[7:]
    payload = verify_jwt(token)
    if payload is None:
        return None
    return int(payload["sub"])


class ImportItem(BaseModel):
    title: str = Field(..., min_length=1, max_length=500, description="任务标题")
    content: str = Field(default="", max_length=100000, description="任务内容/字幕文本")
    tags: Optional[str] = Field(default="", description="标签，逗号分隔")
    metadata: Optional[dict] = Field(default=None, description="附加元数据")


class BatchImportRequest(BaseModel):
    taskType: str = Field(..., description="任务类型: transcribe | translate | export")
    items: list[ImportItem] = Field(..., min_length=1, max_length=1000, description="导入项目列表")
    options: Optional[dict] = Field(default=None, description="批量任务选项")


class BatchImportResult(BaseModel):
    total: int
    success: int
    failed: int
    results: list[dict]
    errors: list[dict]


@router.post("/import", response_model=BatchImportResult)
async def batch_import(
    request: BatchImportRequest,
    user_id: Optional[int] = Depends(get_optional_user_id)
):
    """
    批量导入任务

    请求：
    - taskType: 任务类型（transcribe/translate/export）
    - items: 导入项目列表
    - options: 可选配置

    响应：
    - total: 总数
    - success: 成功数
    - failed: 失败数
    - results: 创建的任务结果列表
    - errors: 失败项的错误信息
    """
    valid_task_types = {"transcribe", "translate", "export"}
    if request.taskType not in valid_task_types:
        raise HTTPException(
            status_code=400,
            detail=f"taskType 必须是 {valid_task_types} 之一"
        )

    results = []
    errors = []
    success_count = 0
    failed_count = 0

    now = datetime.now().isoformat()

    with get_connection() as conn:
        cursor = conn.cursor()

        for idx, item in enumerate(request.items):
            try:
                if not item.title or not item.title.strip():
                    errors.append({
                        "row": idx + 1,
                        "title": item.title,
                        "error": "标题不能为空"
                    })
                    failed_count += 1
                    continue

                metadata = dict(item.metadata or {})
                if item.tags:
                    metadata["tags"] = item.tags

                metadata_json = json.dumps(metadata) if metadata else None

                cursor.execute(
                    """
                    INSERT INTO processing_job (
                        user_id, project_id, steps, options, status, progress,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)
                    """,
                    (
                        user_id,
                        None,
                        json.dumps([{"type": request.taskType}]),
                        metadata_json,
                        now,
                        now
                    )
                )
                conn.commit()

                job_id = cursor.lastrowid

                results.append({
                    "row": idx + 1,
                    "jobId": job_id,
                    "title": item.title.strip(),
                    "status": "created"
                })
                success_count += 1

            except Exception as e:
                errors.append({
                    "row": idx + 1,
                    "title": item.title,
                    "error": str(e)
                })
                failed_count += 1
                conn.rollback()

    return BatchImportResult(
        total=len(request.items),
        success=success_count,
        failed=failed_count,
        results=results,
        errors=errors
    )


@router.get("/summary")
async def batch_summary(
    user_id: Optional[int] = Depends(get_optional_user_id)
):
    """
    获取批量任务统计摘要
    """
    with get_connection() as conn:
        cursor = conn.cursor()

        if user_id is not None:
            cursor.execute(
                """
                SELECT status, COUNT(*) as count
                FROM processing_job
                WHERE user_id = ?
                GROUP BY status
                """,
                (user_id,)
            )
        else:
            cursor.execute(
                """
                SELECT status, COUNT(*) as count
                FROM processing_job
                WHERE user_id IS NULL
                GROUP BY status
                """
            )

        rows = cursor.fetchall()

        summary = {
            "total": 0,
            "pending": 0,
            "processing": 0,
            "completed": 0,
            "failed": 0,
            "cancelled": 0
        }

        for row in rows:
            status = row["status"]
            count = row["count"]
            if status in summary:
                summary[status] = count
                summary["total"] += count

        return summary
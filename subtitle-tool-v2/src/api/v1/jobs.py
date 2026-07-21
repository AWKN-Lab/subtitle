"""
Job API v1 - 任务管理端点
"""
import json
import os
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Depends, Header
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from src.database.connection import get_connection

from src.api.v1.auth import verify_jwt

ARTIFACT_NAME_MAP = {
    "srt": "字幕文件.srt",
    "txt": "转写文本.txt",
    "audio": "配音音频.mp3",
    "video": "合成视频.mp4",
    "audio_batch": "配音片段.json",
    "video_burned": "烧录字幕视频.mp4",
}

ARTIFACT_PREVIEWABLE = {"srt", "txt", "audio_batch"}

ALLOWED_DOWNLOAD_DIRS = ("/data/jobs/", "/tmp/subtitle-whisper/", "/var/www/subtitle-tool/")

MIME_MAP = {
    ".srt": "text/plain",
    ".txt": "text/plain",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".mp4": "video/mp4",
    ".json": "application/json",
}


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


def _check_job_access(row_user_id: Optional[int], current_user_id: Optional[int]) -> None:
    if current_user_id is not None and row_user_id is not None and row_user_id != current_user_id:
        raise HTTPException(status_code=403, detail="无权限访问此任务")


def _artifact_display_name(artifact_type: str) -> str:
    if artifact_type in ARTIFACT_NAME_MAP:
        return ARTIFACT_NAME_MAP[artifact_type]
    if artifact_type.startswith("srt_"):
        lang = artifact_type[4:]
        return f"{lang}翻译.srt"
    return f"{artifact_type}"


def _artifact_previewable(artifact_type: str) -> bool:
    if artifact_type in ARTIFACT_PREVIEWABLE:
        return True
    if artifact_type.startswith("srt_"):
        return True
    return False


router = APIRouter(prefix="/jobs", tags=["jobs"])


class CreateJobRequest(BaseModel):
    file_id: Optional[int] = Field(default=None, description="媒体文件ID（可选）")
    project_id: Optional[int] = Field(default=None, description="项目ID（可选）")
    steps: list = Field(..., min_length=1, description="任务步骤列表 (JSON数组)")
    options: Optional[dict] = Field(default=None, description="可选配置")


class JobResponse(BaseModel):
    job_id: int
    status: str
    created_at: Optional[str] = None


class JobDetailResponse(BaseModel):
    job_id: int
    project_id: Optional[int]
    status: str
    progress: int
    steps: list
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ArtifactItem(BaseModel):
    artifact_id: int
    type: str
    name: str
    size: int
    download_url: str
    previewable: bool
    created_at: str


class ArtifactsResponse(BaseModel):
    artifacts: list[ArtifactItem]


class CancelResponse(BaseModel):
    job_id: int
    status: str


class RetryResponse(BaseModel):
    job_id: int
    status: str


class RerunRequest(BaseModel):
    from_step: str = Field(..., description="从哪个步骤重跑: translate/synthesize/merge")
    steps: list[str] = Field(..., min_length=1, description="要执行的步骤列表")
    options: Optional[dict] = Field(default=None, description="覆盖原任务 options 的参数")


class RerunResponse(BaseModel):
    job_id: int
    source_job_id: int
    status: str
    steps: list[str]
    options: dict


@router.post("", response_model=JobResponse)
async def create_job(request: CreateJobRequest, user_id: Optional[int] = Depends(get_optional_user_id)):
    with get_connection() as conn:
        cursor = conn.cursor()

        now = datetime.now().isoformat()
        steps_json = json.dumps(request.steps)
        project_id = request.project_id
        options = dict(request.options or {})
        if request.file_id is not None:
            options["file_id"] = request.file_id
        options_json = json.dumps(options) if options else None

        cursor.execute(
            """
            INSERT INTO processing_job (user_id, project_id, steps, options, status, progress, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)
            """,
            (user_id, project_id, steps_json, options_json, now, now)
        )
        conn.commit()

        job_id = cursor.lastrowid

        return JobResponse(
            job_id=job_id,
            status="pending",
            created_at=now
        )


@router.get("", response_model=list[JobResponse])
async def list_jobs(user_id: Optional[int] = Depends(get_optional_user_id)):
    with get_connection() as conn:
        cursor = conn.cursor()

        if user_id is not None:
            cursor.execute(
                "SELECT id, status, created_at FROM processing_job WHERE user_id = ? ORDER BY id DESC LIMIT 50",
                (user_id,)
            )
        else:
            cursor.execute(
                "SELECT id, status, created_at FROM processing_job WHERE user_id IS NULL ORDER BY id DESC LIMIT 50"
            )
        rows = cursor.fetchall()

        return [
            JobResponse(job_id=row["id"], status=row["status"], created_at=row["created_at"])
            for row in rows
        ]


@router.get("/{job_id}", response_model=JobDetailResponse)
async def get_job(job_id: int, user_id: Optional[int] = Depends(get_optional_user_id)):
    with get_connection() as conn:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT id, project_id, steps, status, progress, created_at, updated_at, user_id
            FROM processing_job WHERE id = ?
            """,
            (job_id,)
        )
        row = cursor.fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="任务不存在")

        _check_job_access(row["user_id"], user_id)

        steps = json.loads(row["steps"]) if row["steps"] else []

        return JobDetailResponse(
            job_id=row["id"],
            project_id=row["project_id"] if row["project_id"] != 0 else None,
            status=row["status"],
            progress=row["progress"],
            steps=steps,
            created_at=row["created_at"],
            updated_at=row["updated_at"]
        )


@router.get("/{job_id}/artifacts", response_model=ArtifactsResponse)
async def get_artifacts(job_id: int, user_id: Optional[int] = Depends(get_optional_user_id)):
    with get_connection() as conn:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT user_id FROM processing_job WHERE id = ?",
            (job_id,)
        )
        row = cursor.fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="任务不存在")

        _check_job_access(row["user_id"], user_id)

        cursor.execute(
            """
            SELECT id, type, path, size, created_at
            FROM job_artifact WHERE job_id = ?
            """,
            (job_id,)
        )
        rows = cursor.fetchall()

        artifacts = [
            ArtifactItem(
                artifact_id=row["id"],
                type=row["type"],
                name=_artifact_display_name(row["type"]),
                size=row["size"] or 0,
                download_url=f"/subtitle/api/v1/jobs/{job_id}/artifacts/{row['id']}/download",
                previewable=_artifact_previewable(row["type"]),
                created_at=row["created_at"]
            )
            for row in rows
        ]

        return ArtifactsResponse(artifacts=artifacts)


@router.get("/{job_id}/artifacts/{artifact_id}/download")
async def download_artifact(
    job_id: int,
    artifact_id: int,
    user_id: Optional[int] = Depends(get_optional_user_id)
):
    with get_connection() as conn:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT user_id FROM processing_job WHERE id = ?",
            (job_id,)
        )
        job_row = cursor.fetchone()

        if not job_row:
            raise HTTPException(status_code=404, detail="任务不存在")

        _check_job_access(job_row["user_id"], user_id)

        cursor.execute(
            "SELECT id, type, path, content FROM job_artifact WHERE id = ? AND job_id = ?",
            (artifact_id, job_id)
        )
        artifact = cursor.fetchone()

        if not artifact:
            raise HTTPException(status_code=404, detail="产物不存在")

    file_path = artifact["path"]
    content = artifact["content"]
    display_name = _artifact_display_name(artifact["type"])

    if file_path and os.path.isfile(file_path):
        resolved = os.path.realpath(file_path)
        if not any(resolved.startswith(d) for d in ALLOWED_DOWNLOAD_DIRS):
            raise HTTPException(status_code=403, detail="文件路径不合法")

        ext = os.path.splitext(file_path)[1].lower()
        media_type = MIME_MAP.get(ext, "application/octet-stream")
        return FileResponse(
            path=file_path,
            media_type=media_type,
            filename=display_name,
        )

    if content:
        ext = os.path.splitext(display_name)[1].lower()
        media_type = MIME_MAP.get(ext, "text/plain")
        import tempfile
        tmp = tempfile.NamedTemporaryFile(delete=False, suffix=ext, mode="w", encoding="utf-8")
        try:
            tmp.write(content)
            tmp.close()
            return FileResponse(
                path=tmp.name,
                media_type=media_type,
                filename=display_name,
            )
        except Exception:
            os.unlink(tmp.name)
            raise

    raise HTTPException(status_code=404, detail="产物文件不存在")


@router.post("/{job_id}/cancel", response_model=CancelResponse)
async def cancel_job(job_id: int, user_id: Optional[int] = Depends(get_optional_user_id)):
    with get_connection() as conn:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT id, status, user_id FROM processing_job WHERE id = ?",
            (job_id,)
        )
        row = cursor.fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="任务不存在")

        _check_job_access(row["user_id"], user_id)

        if row["status"] in ("completed", "failed", "cancelled"):
            raise HTTPException(status_code=400, detail=f"任务已是 {row['status']} 状态，无法取消")

        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE processing_job SET status = 'cancelled', updated_at = ? WHERE id = ?",
            (now, job_id)
        )
        conn.commit()

        return CancelResponse(job_id=job_id, status="cancelled")


@router.post("/{job_id}/retry", response_model=RetryResponse)
async def retry_job(job_id: int, user_id: Optional[int] = Depends(get_optional_user_id)):
    with get_connection() as conn:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT id, status, user_id FROM processing_job WHERE id = ?",
            (job_id,)
        )
        row = cursor.fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="任务不存在")

        _check_job_access(row["user_id"], user_id)

        if row["status"] not in ("failed", "cancelled"):
            raise HTTPException(status_code=400, detail=f"任务状态为 {row['status']}，只能重试失败或已取消的任务")

        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE processing_job SET status = 'pending', progress = 0, updated_at = ? WHERE id = ?",
            (now, job_id)
        )
        conn.commit()

        return RetryResponse(job_id=job_id, status="pending")


@router.post("/{job_id}/rerun", response_model=RerunResponse)
async def rerun_job(
    job_id: int,
    request: RerunRequest,
    user_id: Optional[int] = Depends(get_optional_user_id)
):
    valid_steps = {"translate", "synthesize", "merge"}
    if request.from_step not in valid_steps:
        raise HTTPException(status_code=400, detail=f"from_step 必须是 {valid_steps} 之一")

    with get_connection() as conn:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT id, user_id, project_id, steps, options, status FROM processing_job WHERE id = ?",
            (job_id,)
        )
        source_job = cursor.fetchone()

        if not source_job:
            raise HTTPException(status_code=404, detail="原任务不存在")

        _check_job_access(source_job["user_id"], user_id)

        if source_job["status"] != "completed":
            raise HTTPException(status_code=400, detail="只能重跑已完成的任务")

        source_options = json.loads(source_job["options"]) if source_job["options"] else {}
        merged_options = {**source_options}
        if request.options:
            merged_options.update(request.options)

        cursor.execute(
            "SELECT type, path, content FROM job_artifact WHERE job_id = ?",
            (job_id,)
        )
        source_artifacts = cursor.fetchall()

        artifact_map = {}
        for a in source_artifacts:
            artifact_map[a["type"]] = {"path": a["path"], "content": a["content"]}

        if request.from_step == "translate":
            if "srt" not in artifact_map:
                raise HTTPException(status_code=400, detail="缺少上游产物：字幕文件(srt)，无法重跑翻译")
            srt_content = artifact_map["srt"]["content"]
            if not srt_content:
                raise HTTPException(status_code=400, detail="字幕文件内容为空，无法重跑翻译")

        elif request.from_step == "synthesize":
            srt_content = None
            for key in artifact_map:
                if key == "srt" or key.startswith("srt_"):
                    srt_content = artifact_map[key].get("content")
                    if srt_content:
                        break
            if not srt_content:
                raise HTTPException(status_code=400, detail="缺少上游产物：字幕文件，无法重跑配音")

        elif request.from_step == "merge":
            if "audio" not in artifact_map:
                raise HTTPException(status_code=400, detail="缺少上游产物：配音音频(audio)，无法重跑合成")

        now = datetime.now().isoformat()
        steps_json = json.dumps(request.steps)
        merged_options["source_job_id"] = job_id
        options_json = json.dumps(merged_options)

        cursor.execute(
            """
            INSERT INTO processing_job (user_id, project_id, steps, options, status, progress, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)
            """,
            (user_id, source_job["project_id"], steps_json, options_json, now, now)
        )
        new_job_id = cursor.lastrowid

        if request.from_step == "translate":
            srt_content = artifact_map["srt"]["content"]
            cursor.execute(
                "INSERT INTO job_artifact (job_id, type, path, content, size, created_at) VALUES (?, 'srt', '', ?, ?, ?)",
                (new_job_id, srt_content, len(srt_content) if srt_content else 0, now)
            )
        elif request.from_step == "synthesize":
            for key in ("srt",):
                if key in artifact_map:
                    c = artifact_map[key].get("content", "")
                    if c:
                        cursor.execute(
                            "INSERT INTO job_artifact (job_id, type, path, content, size, created_at) VALUES (?, ?, '', ?, ?, ?)",
                            (new_job_id, key, c, len(c), now)
                        )
            for key in artifact_map:
                if key.startswith("srt_"):
                    c = artifact_map[key].get("content", "")
                    if c:
                        cursor.execute(
                            "INSERT INTO job_artifact (job_id, type, path, content, size, created_at) VALUES (?, ?, '', ?, ?, ?)",
                            (new_job_id, key, c, len(c), now)
                        )
        elif request.from_step == "merge":
            if "audio" in artifact_map:
                a = artifact_map["audio"]
                cursor.execute(
                    "INSERT INTO job_artifact (job_id, type, path, content, size, created_at) VALUES (?, 'audio', ?, '', ?, ?)",
                    (new_job_id, a["path"], a["path"] and os.path.getsize(a["path"]) if os.path.isfile(a["path"]) else 0, now)
                )

        conn.commit()

        return RerunResponse(
            job_id=new_job_id,
            source_job_id=job_id,
            status="pending",
            steps=request.steps,
            options=merged_options,
        )

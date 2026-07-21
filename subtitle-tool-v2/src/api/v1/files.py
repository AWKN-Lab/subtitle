"""
Files API v1 - 文件上传下载端点
"""
import subprocess
import uuid
import os
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, UploadFile, File, Header
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel

from src.api.v1.auth import require_auth
from src.database.connection import get_connection

router = APIRouter(prefix="/files", tags=["files"])

MAX_FILE_SIZE = 500 * 1024 * 1024
ALLOWED_EXTENSIONS = {".mp4", ".mov", ".mkv", ".avi", ".m4v", ".webm", ".mp3", ".wav", ".m4a", ".flac", ".ogg"}
BASE_DIR = Path(__file__).parent.parent.parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)


def validate_file_extension(filename: str) -> bool:
    ext = Path(filename).suffix.lower()
    return ext in ALLOWED_EXTENSIONS


class FileUploadResponse(BaseModel):
    file_id: int
    filename: str
    path: str
    size: int


@router.get("/", summary="获取文件列表")
async def list_files(
    limit: int = 20,
    offset: int = 0,
    authorization: Optional[str] = Header(None)
):
    user_id = None
    if authorization and authorization.startswith("Bearer "):
        from src.api.v1.auth import verify_jwt
        payload = verify_jwt(authorization[7:])
        user_id = int(payload["sub"]) if payload else None

    with get_connection() as conn:
        cursor = conn.cursor()
        if user_id is not None:
            cursor.execute(
                "SELECT id, filename, path, size, mime_type, created_at FROM media_file WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
                (user_id, limit, offset),
            )
        else:
            cursor.execute(
                "SELECT id, filename, path, size, mime_type, created_at FROM media_file ORDER BY created_at DESC LIMIT ? OFFSET ?",
                (limit, offset),
            )
        rows = cursor.fetchall()

    files = []
    for row in rows:
        files.append({
            "file_id": row["id"],
            "filename": row["filename"],
            "path": row["path"],
            "size": row["size"],
            "mime_type": row["mime_type"],
            "created_at": str(row["created_at"]) if row["created_at"] else None,
        })

    return {"files": files, "total": len(files)}


@router.post("/upload", response_model=FileUploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(None)
):
    """
    POST /api/v1/files/upload - 上传视频/音频文件
    - 支持 mp4/mov/mkv/avi/m4v/webm/mp3/wav/m4a/flac/ogg 格式
    - 大小限制 500MB
    - 支持匿名上传
    """
    user_id = None
    if authorization:
        from src.api.v1.auth import verify_jwt
        if authorization.startswith("Bearer "):
            payload = verify_jwt(authorization[7:])
            user_id = int(payload["sub"]) if payload else None

    if not file.filename:
        raise HTTPException(status_code=400, detail="文件名为空")

    if not validate_file_extension(file.filename):
        raise HTTPException(status_code=400, detail="不支持的文件格式")

    file.file.seek(0, 2)
    file_size = file.file.tell()
    file.file.seek(0)

    if file_size > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail=f"文件大小超过限制（最大 {MAX_FILE_SIZE // 1024 // 1024}MB）")

    file_id = uuid.uuid4().hex[:16]
    safe_filename = f"{file_id}_{Path(file.filename).name}"
    file_path = UPLOAD_DIR / safe_filename

    with open(file_path, "wb") as f:
        content = await file.read()
        f.write(content)

    actual_size = file_path.stat().st_size

    ext = Path(file.filename).suffix.lower()
    mime_map = {
        ".mp4": "video/mp4", ".mov": "video/quicktime", ".mkv": "video/x-matroska",
        ".avi": "video/x-msvideo", ".m4v": "video/mp4", ".webm": "video/webm",
        ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4",
        ".flac": "audio/flac", ".ogg": "audio/ogg",
    }
    mime_type = mime_map.get(ext, "application/octet-stream")

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO media_file (user_id, filename, path, size, mime_type)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, file.filename, str(file_path), actual_size, mime_type)
        )
        conn.commit()
        db_file_id = cursor.lastrowid

    return FileUploadResponse(
        file_id=db_file_id,
        filename=file.filename,
        path=str(file_path),
        size=actual_size
    )


@router.get("/{file_id}")
async def download_file(
    file_id: int,
    authorization: Optional[str] = Header(None)
):
    """
    GET /api/v1/files/{file_id} - 下载文件
    - 匿名用户可下载匿名上传的文件
    - 登录用户只能下载自己的文件
    """
    user_id = None
    if authorization and authorization.startswith("Bearer "):
        from src.api.v1.auth import verify_jwt
        payload = verify_jwt(authorization[7:])
        user_id = int(payload["sub"]) if payload else None

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, user_id, filename, path, size, mime_type FROM media_file WHERE id = ?",
            (file_id,)
        )
        row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="文件不存在")

    if user_id is not None and row["user_id"] is not None and row["user_id"] != user_id:
        raise HTTPException(status_code=403, detail="无权访问此文件")

    file_path = Path(row["path"])
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="文件已丢失")

    def file_iterator():
        with open(file_path, "rb") as f:
            while chunk := f.read(8192):
                yield chunk

    return StreamingResponse(
        file_iterator(),
        media_type=row["mime_type"] or "application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{row['filename']}",
            "Content-Length": str(row["size"])
        }
    )


@router.get("/{file_id}/download")
async def download_file_alias(file_id: int, authorization: Optional[str] = Header(None)):
    return await download_file(file_id, authorization)


@router.get("/{file_id}/audio")
async def stream_audio(file_id: int, authorization: Optional[str] = Header(None)):
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT path, filename, mime_type FROM media_file WHERE id = ?", (file_id,))
        row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="文件不存在")

    file_path = Path(row["path"])
    if not file_path.exists():
        audio_dir = UPLOAD_DIR / "audio"
        alt_path = audio_dir / f"audio_{file_id}.wav"
        if alt_path.exists():
            file_path = alt_path
        else:
            raise HTTPException(status_code=404, detail="音频文件已丢失")

    mime = row["mime_type"] or "audio/wav"
    if file_path.suffix.lower() == ".wav":
        mime = "audio/wav"
    elif file_path.suffix.lower() == ".mp3":
        mime = "audio/mpeg"

    return FileResponse(
        file_path,
        media_type=mime,
        filename=file_path.name,
    )


@router.post("/{file_id}/extract-audio")
async def extract_audio_by_file_id(file_id: int, authorization: Optional[str] = Header(None)):
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT path, filename FROM media_file WHERE id = ?", (file_id,))
        row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="文件不存在")

    video_path = Path(row["path"])
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="视频文件已丢失")

    audio_dir = UPLOAD_DIR / "audio"
    audio_dir.mkdir(exist_ok=True)
    audio_filename = video_path.stem + ".wav"
    audio_path = audio_dir / f"audio_{file_id}_{audio_filename}"

    try:
        result = subprocess.run(
            [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(video_path),
                "-vn", "-ac", "1", "-ar", "16000",
                "-acodec", "pcm_s16le",
                str(audio_path),
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=300,
        )
    except subprocess.CalledProcessError as e:
        raise HTTPException(status_code=500, detail=f"音频提取失败: {e.stderr or e}")
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail="音频提取超时")

    if not audio_path.exists() or audio_path.stat().st_size == 0:
        raise HTTPException(status_code=500, detail="音频提取产出空文件")

    duration = 0.0
    try:
        probe = subprocess.run(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(audio_path),
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=30,
        )
        duration = float(probe.stdout.strip() or 0)
    except Exception:
        pass

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO media_file (filename, path, size, mime_type) VALUES (?, ?, ?, ?)",
            (audio_filename, str(audio_path), audio_path.stat().st_size, "audio/wav"),
        )
        conn.commit()
        audio_file_id = cursor.lastrowid

    return {
        "success": True,
        "audio_path": str(audio_path),
        "audio_filename": audio_filename,
        "audio_file_id": audio_file_id,
        "duration": duration,
    }
"""
文件管理API
"""
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Query
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional
import os
import aiofiles
import uuid
from pathlib import Path
from app.core.database import get_db
from app.core.config import settings
from app.models.models import User, File, FileType
from app.models.schemas import FileResponse, FileUploadResponse, MessageResponse
from app.api.auth import get_current_user

router = APIRouter(prefix="/files", tags=["文件管理"])


def get_file_type(filename: str) -> FileType:
    """根据文件扩展名判断文件类型"""
    ext = filename.lower().split(".")[-1] if "." in filename else ""
    if ext in settings.ALLOWED_VIDEO_EXTENSIONS:
        return FileType.VIDEO
    elif ext in settings.ALLOWED_AUDIO_EXTENSIONS:
        return FileType.AUDIO
    elif ext in ["srt", "vtt", "ass", "txt"]:
        return FileType.SUBTITLE
    return FileType.OTHER


def ensure_upload_dir(user_id: str) -> Path:
    """确保用户上传目录存在"""
    upload_dir = Path(settings.UPLOAD_DIR) / user_id
    upload_dir.mkdir(parents=True, exist_ok=True)
    return upload_dir


@router.post("/upload", response_model=FileUploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """上传文件"""
    # 检查文件大小
    if file.size and file.size > settings.MAX_UPLOAD_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"文件大小超过限制 ({settings.MAX_UPLOAD_SIZE // (1024*1024*1024)}GB)"
        )
    
    # 生成文件名
    file_ext = file.filename.split(".")[-1] if "." in file.filename else ""
    new_filename = f"{uuid.uuid4()}.{file_ext}" if file_ext else str(uuid.uuid4())
    
    # 创建用户目录
    user_dir = ensure_upload_dir(str(current_user.id))
    file_path = user_dir / new_filename
    
    # 保存文件
    async with aiofiles.open(file_path, "wb") as f:
        content = await file.read()
        await f.write(content)
    
    # 获取文件大小
    file_size = os.path.getsize(file_path)
    
    # 创建数据库记录
    file_record = File(
        user_id=current_user.id,
        filename=new_filename,
        original_name=file.filename,
        file_path=str(file_path),
        file_size=file_size,
        mime_type=file.content_type,
        file_type=get_file_type(file.filename)
    )
    db.add(file_record)
    await db.commit()
    await db.refresh(file_record)
    
    return FileUploadResponse(
        file_id=file_record.id,
        filename=file_record.original_name or file_record.filename,
        file_size=file_size,
        message="文件上传成功"
    )


@router.get("/{file_id}", response_model=FileResponse)
async def get_file_info(
    file_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """获取文件信息"""
    result = await db.execute(
        select(File).where(File.id == file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在"
        )
    
    return FileResponse.model_validate(file_record)


@router.get("/{file_id}/download")
async def download_file(
    file_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """下载文件"""
    result = await db.execute(
        select(File).where(File.id == file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在"
        )
    
    if not os.path.exists(file_record.file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件已被删除"
        )
    
    return FileResponse(
        path=file_record.file_path,
        filename=file_record.original_name or file_record.filename,
        media_type=file_record.mime_type
    )


@router.get("/{file_id}/preview")
async def preview_file(
    file_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """流媒体预览（支持Range请求）"""
    result = await db.execute(
        select(File).where(File.id == file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在"
        )
    
    if not os.path.exists(file_record.file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件已被删除"
        )
    
    # 返回文件响应，支持Range请求
    return FileResponse(
        path=file_record.file_path,
        media_type=file_record.mime_type
    )


@router.delete("/{file_id}", response_model=MessageResponse)
async def delete_file(
    file_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """删除文件"""
    result = await db.execute(
        select(File).where(File.id == file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在"
        )
    
    # 删除物理文件
    if os.path.exists(file_record.file_path):
        os.remove(file_record.file_path)
    
    # 删除数据库记录
    await db.delete(file_record)
    await db.commit()
    
    return MessageResponse(message="文件已删除")


@router.get("/", response_model=list[FileResponse])
async def list_files(
    file_type: Optional[FileType] = None,
    limit: int = Query(20, le=100),
    offset: int = 0,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """获取文件列表"""
    query = select(File).where(File.user_id == current_user.id)
    
    if file_type:
        query = query.where(File.file_type == file_type)
    
    query = query.order_by(File.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    files = result.scalars().all()
    
    return [FileResponse.model_validate(f) for f in files]

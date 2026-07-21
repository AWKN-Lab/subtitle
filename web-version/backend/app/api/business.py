"""
业务API - 封装现有Python服务
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.config import settings
from app.models.models import User, File
from app.models.schemas import (
    TranscribeRequest, TranscribeResponse,
    TranslateRequest, TranslateResponse,
    TTSRequest, TTSResponse,
    MessageResponse
)
from app.api.auth import get_current_user
import httpx
from typing import Dict, Any
import os

router = APIRouter(prefix="/api", tags=["业务API"])


async def call_service(url: str, data: Dict[str, Any], timeout: float = 300.0) -> Dict[str, Any]:
    """调用后端服务"""
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(url, json=data)
        response.raise_for_status()
        return response.json()


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe(
    request: TranscribeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    字幕转写
    调用 whisper_api (19002)
    """
    # 获取文件信息
    from sqlalchemy import select
    result = await db.execute(
        select(File).where(File.id == request.input_file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="文件不存在")
    
    if not os.path.exists(file_record.file_path):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="文件已被删除")
    
    # 调用 whisper_api
    try:
        response = await call_service(
            f"{settings.WHISPER_API_URL}/transcribe",
            {
                "audio_path": file_record.file_path,
                "language": request.language,
                "model": request.model,
                "enable_diarization": request.enable_diarization
            }
        )
        
        return TranscribeResponse(
            segments=response.get("segments", []),
            language=response.get("language", "unknown"),
            duration=response.get("duration", 0)
        )
    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"转写服务调用失败: {str(e)}"
        )


@router.post("/translate", response_model=TranslateResponse)
async def translate(
    request: TranslateRequest,
    current_user: User = Depends(get_current_user)
):
    """
    翻译
    调用 translate_api (19004)
    """
    try:
        response = await call_service(
            f"{settings.TRANSLATE_API_URL}/translate",
            {
                "segments": [s.model_dump() for s in request.segments],
                "source_lang": request.source_lang,
                "target_lang": request.target_lang
            }
        )
        
        return TranslateResponse(segments=response.get("segments", []))
    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"翻译服务调用失败: {str(e)}"
        )


@router.post("/tts", response_model=TTSResponse)
async def tts(
    request: TTSRequest,
    current_user: User = Depends(get_current_user)
):
    """
    TTS 配音
    调用 tts_api (19005)
    """
    try:
        response = await call_service(
            f"{settings.TTS_API_URL}/synthesize",
            {
                "text": request.text,
                "voice": request.voice,
                "speed": request.speed,
                "speaker_audio": request.speaker_audio
            }
        )
        
        return TTSResponse(
            audio_url=response.get("audio_url", ""),
            duration=response.get("duration", 0)
        )
    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"TTS服务调用失败: {str(e)}"
        )


@router.post("/speaker-diarization")
async def speaker_diarization(
    file_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    说话人识别
    调用 speaker_api (19006)
    """
    from sqlalchemy import select
    result = await db.execute(
        select(File).where(File.id == file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="文件不存在")
    
    try:
        response = await call_service(
            f"{settings.SPEAKER_API_URL}/diarize",
            {"audio_path": file_record.file_path}
        )
        return response
    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"说话人识别服务调用失败: {str(e)}"
        )


@router.post("/extract-audio")
async def extract_audio(
    file_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    提取音频
    调用 backend_api (19003) 的 FFmpeg 功能
    """
    from sqlalchemy import select
    result = await db.execute(
        select(File).where(File.id == file_id, File.user_id == current_user.id)
    )
    file_record = result.scalar_one_or_none()
    
    if not file_record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="文件不存在")
    
    try:
        response = await call_service(
            f"{settings.BACKEND_API_URL}/extract-audio",
            {"video_path": file_record.file_path}
        )
        return response
    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"音频提取服务调用失败: {str(e)}"
        )


@router.post("/compose-video")
async def compose_video(
    video_file_id: str,
    audio_file_ids: list[str],
    subtitle_file_id: str = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    合成视频
    调用 backend_api (19003) 的 FFmpeg 功能
    """
    from sqlalchemy import select
    
    # 获取视频文件
    result = await db.execute(
        select(File).where(File.id == video_file_id, File.user_id == current_user.id)
    )
    video_file = result.scalar_one_or_none()
    if not video_file:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="视频文件不存在")
    
    # 获取音频文件
    audio_paths = []
    for audio_id in audio_file_ids:
        result = await db.execute(
            select(File).where(File.id == audio_id, File.user_id == current_user.id)
        )
        audio_file = result.scalar_one_or_none()
        if audio_file:
            audio_paths.append(audio_file.file_path)
    
    # 获取字幕文件
    subtitle_path = None
    if subtitle_file_id:
        result = await db.execute(
            select(File).where(File.id == subtitle_file_id, File.user_id == current_user.id)
        )
        subtitle_file = result.scalar_one_or_none()
        if subtitle_file:
            subtitle_path = subtitle_file.file_path
    
    try:
        response = await call_service(
            f"{settings.BACKEND_API_URL}/compose-video",
            {
                "video_path": video_file.file_path,
                "audio_paths": audio_paths,
                "subtitle_path": subtitle_path
            }
        )
        return response
    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"视频合成服务调用失败: {str(e)}"
        )

"""
Celery 任务定义
"""
from celery import Celery
from app.core.config import settings
from datetime import datetime
import httpx
import json

# 创建 Celery 应用
celery_app = Celery(
    "subtitle_worker",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL
)

# 配置
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Shanghai",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=3600,  # 1小时超时
    worker_prefetch_multiplier=1,
)


async def update_task_status(task_id: str, status: str, progress: int = 0, result: dict = None, error: str = None):
    """更新任务状态（通过数据库或API）"""
    # TODO: 实现数据库更新逻辑
    pass


async def call_service(url: str, data: dict, timeout: float = 300.0) -> dict:
    """调用后端服务"""
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(url, json=data)
        response.raise_for_status()
        return response.json()


@celery_app.task(bind=True)
def process_transcribe(self, task_id: str, file_path: str, options: dict):
    """
    字幕转写任务
    """
    import asyncio
    
    async def _process():
        try:
            # 更新状态为处理中
            self.update_state(state="PROCESSING", meta={"progress": 0})
            
            # 调用 whisper_api
            result = await call_service(
                f"{settings.WHISPER_API_URL}/transcribe",
                {
                    "audio_path": file_path,
                    "language": options.get("language", "auto"),
                    "model": options.get("model", "large-v3"),
                    "enable_diarization": options.get("enable_diarization", False)
                }
            )
            
            # 更新进度
            self.update_state(state="PROCESSING", meta={"progress": 100})
            
            return {
                "status": "completed",
                "result": result
            }
        except Exception as e:
            return {
                "status": "failed",
                "error": str(e)
            }
    
    return asyncio.run(_process())


@celery_app.task(bind=True)
def process_translate(self, task_id: str, segments: list, options: dict):
    """
    翻译任务
    """
    import asyncio
    
    async def _process():
        try:
            self.update_state(state="PROCESSING", meta={"progress": 0})
            
            result = await call_service(
                f"{settings.TRANSLATE_API_URL}/translate",
                {
                    "segments": segments,
                    "source_lang": options.get("source_lang", "auto"),
                    "target_lang": options.get("target_lang", "zh")
                }
            )
            
            self.update_state(state="PROCESSING", meta={"progress": 100})
            
            return {
                "status": "completed",
                "result": result
            }
        except Exception as e:
            return {
                "status": "failed",
                "error": str(e)
            }
    
    return asyncio.run(_process())


@celery_app.task(bind=True)
def process_tts(self, task_id: str, text: str, voice_options: dict):
    """
    TTS 配音任务
    """
    import asyncio
    
    async def _process():
        try:
            self.update_state(state="PROCESSING", meta={"progress": 0})
            
            result = await call_service(
                f"{settings.TTS_API_URL}/synthesize",
                {
                    "text": text,
                    "voice": voice_options.get("voice", "default"),
                    "speed": voice_options.get("speed", 1.0),
                    "speaker_audio": voice_options.get("speaker_audio")
                }
            )
            
            self.update_state(state="PROCESSING", meta={"progress": 100})
            
            return {
                "status": "completed",
                "result": result
            }
        except Exception as e:
            return {
                "status": "failed",
                "error": str(e)
            }
    
    return asyncio.run(_process())


@celery_app.task(bind=True)
def process_compose(self, task_id: str, video_path: str, audio_paths: list, subtitle_path: str = None):
    """
    视频合成任务
    """
    import asyncio
    
    async def _process():
        try:
            self.update_state(state="PROCESSING", meta={"progress": 0})
            
            result = await call_service(
                f"{settings.BACKEND_API_URL}/compose-video",
                {
                    "video_path": video_path,
                    "audio_paths": audio_paths,
                    "subtitle_path": subtitle_path
                }
            )
            
            self.update_state(state="PROCESSING", meta={"progress": 100})
            
            return {
                "status": "completed",
                "result": result
            }
        except Exception as e:
            return {
                "status": "failed",
                "error": str(e)
            }
    
    return asyncio.run(_process())


@celery_app.task(bind=True)
def process_full_pipeline(self, task_id: str, video_path: str, options: dict):
    """
    完整处理流程
    1. 提取音频
    2. 转写字幕
    3. 翻译（可选）
    4. TTS配音（可选）
    5. 合成视频
    """
    import asyncio
    
    async def _process():
        try:
            # Step 1: 提取音频
            self.update_state(state="PROCESSING", meta={"progress": 10, "step": "提取音频"})
            audio_result = await call_service(
                f"{settings.BACKEND_API_URL}/extract-audio",
                {"video_path": video_path}
            )
            audio_path = audio_result.get("audio_path")
            
            # Step 2: 转写
            self.update_state(state="PROCESSING", meta={"progress": 30, "step": "转写字幕"})
            transcribe_result = await call_service(
                f"{settings.WHISPER_API_URL}/transcribe",
                {
                    "audio_path": audio_path,
                    "language": options.get("language", "auto"),
                    "model": options.get("model", "large-v3")
                }
            )
            segments = transcribe_result.get("segments", [])
            
            # Step 3: 翻译（可选）
            if options.get("translate"):
                self.update_state(state="PROCESSING", meta={"progress": 50, "step": "翻译字幕"})
                translate_result = await call_service(
                    f"{settings.TRANSLATE_API_URL}/translate",
                    {
                        "segments": segments,
                        "source_lang": options.get("source_lang", "auto"),
                        "target_lang": options.get("target_lang", "zh")
                    }
                )
                segments = translate_result.get("segments", [])
            
            # Step 4: TTS配音（可选）
            audio_paths = []
            if options.get("tts"):
                self.update_state(state="PROCESSING", meta={"progress": 70, "step": "生成配音"})
                for segment in segments:
                    tts_result = await call_service(
                        f"{settings.TTS_API_URL}/synthesize",
                        {
                            "text": segment.get("text", ""),
                            "voice": options.get("voice", "default")
                        }
                    )
                    audio_paths.append(tts_result.get("audio_path"))
            
            # Step 5: 合成视频
            self.update_state(state="PROCESSING", meta={"progress": 90, "step": "合成视频"})
            compose_result = await call_service(
                f"{settings.BACKEND_API_URL}/compose-video",
                {
                    "video_path": video_path,
                    "audio_paths": audio_paths,
                    "subtitle_path": None
                }
            )
            
            self.update_state(state="PROCESSING", meta={"progress": 100})
            
            return {
                "status": "completed",
                "result": {
                    "segments": segments,
                    "output_video": compose_result.get("output_path")
                }
            }
        except Exception as e:
            return {
                "status": "failed",
                "error": str(e)
            }
    
    return asyncio.run(_process())

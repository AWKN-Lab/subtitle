"""
应用配置
"""
from pydantic_settings import BaseSettings
from typing import Optional
from functools import lru_cache


class Settings(BaseSettings):
    # 应用配置
    APP_NAME: str = "智影字幕通 Web 版"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True
    
    # 数据库配置
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/subtitle_web"
    
    # Redis 配置
    REDIS_URL: str = "redis://localhost:6379/0"
    
    # JWT 配置
    JWT_SECRET_KEY: str = "your-secret-key-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7天
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    
    # 邮箱配置
    SMTP_HOST: str = "smtp.qq.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = ""
    
    # 文件存储配置
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE: int = 2 * 1024 * 1024 * 1024  # 2GB
    ALLOWED_VIDEO_EXTENSIONS: list = ["mp4", "mov", "mkv", "avi", "m4v", "webm"]
    ALLOWED_AUDIO_EXTENSIONS: list = ["mp3", "wav", "m4a", "flac", "ogg"]
    
    # Python 服务配置
    WHISPER_API_URL: str = "http://localhost:19002"
    BACKEND_API_URL: str = "http://localhost:19003"
    TRANSLATE_API_URL: str = "http://localhost:19004"
    TTS_API_URL: str = "http://localhost:19005"
    SPEAKER_API_URL: str = "http://localhost:19006"
    
    # FFmpeg 配置
    FFMPEG_PATH: str = "ffmpeg"
    FFPROBE_PATH: str = "ffprobe"
    
    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

"""
Pydantic 模型
"""
from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from uuid import UUID
from app.models.models import TaskStatus, TaskType, FileType


# ==================== 用户相关 ====================

class UserRegister(BaseModel):
    """用户注册"""
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=50)
    code: str = Field(..., min_length=6, max_length=6)


class UserLogin(BaseModel):
    """用户登录"""
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    """用户响应"""
    id: UUID
    email: str
    nickname: Optional[str]
    avatar_url: Optional[str]
    is_verified: bool
    created_at: datetime
    
    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    """令牌响应"""
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse


class SendCodeRequest(BaseModel):
    """发送验证码请求"""
    email: EmailStr
    purpose: str = "register"  # register, reset_password


# ==================== 文件相关 ====================

class FileResponse(BaseModel):
    """文件响应"""
    id: UUID
    filename: str
    original_name: Optional[str]
    file_size: Optional[int]
    mime_type: Optional[str]
    file_type: FileType
    created_at: datetime
    
    class Config:
        from_attributes = True


class FileUploadResponse(BaseModel):
    """文件上传响应"""
    file_id: UUID
    filename: str
    file_size: int
    message: str


# ==================== 任务相关 ====================

class TaskCreate(BaseModel):
    """创建任务"""
    input_file_id: UUID
    task_type: TaskType
    options: Optional[Dict[str, Any]] = {}


class TaskResponse(BaseModel):
    """任务响应"""
    id: UUID
    task_type: TaskType
    status: TaskStatus
    progress: int
    options: Dict[str, Any]
    result: Dict[str, Any]
    error_message: Optional[str]
    created_at: datetime
    updated_at: Optional[datetime]
    completed_at: Optional[datetime]
    
    class Config:
        from_attributes = True


class TaskListResponse(BaseModel):
    """任务列表响应"""
    tasks: List[TaskResponse]
    total: int


# ==================== 业务 API ====================

class TranscribeRequest(BaseModel):
    """转写请求"""
    file_id: UUID
    language: Optional[str] = "auto"
    model: Optional[str] = "large-v3"
    enable_diarization: Optional[bool] = False


class TranscribeResponse(BaseModel):
    """转写响应"""
    segments: List[Dict[str, Any]]
    language: str
    duration: float


class TranslateRequest(BaseModel):
    """翻译请求"""
    segments: List[Dict[str, Any]]
    source_lang: str
    target_lang: str


class TranslateResponse(BaseModel):
    """翻译响应"""
    segments: List[Dict[str, Any]]


class TTSRequest(BaseModel):
    """TTS请求"""
    text: str
    voice: Optional[str] = "default"
    speed: Optional[float] = 1.0
    speaker_audio: Optional[str] = None  # 克隆音频路径


class TTSResponse(BaseModel):
    """TTS响应"""
    audio_url: str
    duration: float


# ==================== 通用响应 ====================

class MessageResponse(BaseModel):
    """消息响应"""
    message: str
    success: bool = True


class ErrorResponse(BaseModel):
    """错误响应"""
    detail: str
    error_code: Optional[str] = None

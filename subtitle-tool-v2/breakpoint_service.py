"""
断点恢复服务 - 配音任务持久化恢复
在浏览器关闭后可以恢复未完成的配音任务

使用方法：
1. 运行：python breakpoint_service.py
2. 服务地址：http://localhost:9005
"""

import os
import json
import time
import hashlib
from pathlib import Path
from typing import List, Dict, Optional, Any
from dataclasses import dataclass, asdict
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import datetime

logger = logger = __import__('logging').getLogger(__name__)

app = FastAPI(title="Breakpoint Persistence API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:18080",
        "http://127.0.0.1:18080",
        "tauri://localhost",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==================== 配置 ====================

BREAKPOINT_DIR = Path(__file__).parent / ".breakpoints"
BREAKPOINT_DIR.mkdir(exist_ok=True)

# 断点有效期（7天）
BREAKPOINT_EXPIRY_DAYS = 7

# ==================== 数据模型 ====================

@dataclass
class SegmentBreakpoint:
    """单个字幕段的断点状态"""
    segment_id: str
    text: str
    start_time: float
    end_time: float
    voice: str
    audio_path: str
    status: str  # "pending" | "synthesizing" | "completed" | "failed"
    error_message: str = ""

@dataclass
class DubbingBreakpoint:
    """整个配音任务的断点状态"""
    task_id: str
    video_path: str
    source_lang: str
    target_lang: str
    engine: str
    created_at: str
    updated_at: str
    total_segments: int
    completed_segments: int
    segments: List[SegmentBreakpoint]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> 'DubbingBreakpoint':
        return cls(**data)

class SaveBreakpointRequest(BaseModel):
    """保存断点请求"""
    task_id: str
    video_path: str
    source_lang: str
    target_lang: str
    engine: str
    segments: List[Dict[str, Any]]

class SaveBreakpointResponse(BaseModel):
    """保存断点响应"""
    success: bool
    task_id: str
    message: str

class LoadBreakpointRequest(BaseModel):
    """加载断点请求"""
    task_id: str

class LoadBreakpointResponse(BaseModel):
    """加载断点响应"""
    success: bool
    task_id: str
    has_breakpoint: bool
    breakpoint: Optional[DubbingBreakpoint] = None
    resume_from_index: int = 0
    message: str = ""

class ClearBreakpointRequest(BaseModel):
    """清理断点请求"""
    task_id: str

class ClearBreakpointResponse(BaseModel):
    """清理断点响应"""
    success: bool
    task_id: str
    message: str

class ListBreakpointsResponse(BaseModel):
    """列出所有断点响应"""
    success: bool
    breakpoints: List[Dict[str, Any]]
    count: int


# ==================== 工具函数 ====================

def get_task_file_path(task_id: str) -> Path:
    """获取任务断点文件路径"""
    return BREAKPOINT_DIR / f"{task_id}.json"

def hash_task_id(video_path: str, target_lang: str) -> str:
    """根据视频路径和目标语言生成任务ID"""
    content = f"{video_path}:{target_lang}"
    return hashlib.md5(content.encode()).hexdigest()[:16]

def clean_expired_breakpoints():
    """清理过期的断点文件"""
    now = time.time()
    expiry_seconds = BREAKPOINT_EXPIRY_DAYS * 24 * 3600

    for file_path in BREAKPOINT_DIR.glob("*.json"):
        try:
            file_age = now - file_path.stat().st_mtime
            if file_age > expiry_seconds:
                logger.info(f"清理过期断点: {file_path.name}")
                file_path.unlink()
        except Exception as e:
            logger.warning(f"清理断点失败 {file_path.name}: {e}")

def load_breakpoint(task_id: str) -> Optional[DubbingBreakpoint]:
    """加载断点"""
    file_path = get_task_file_path(task_id)
    if not file_path.exists():
        return None

    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        return DubbingBreakpoint.from_dict(data)
    except Exception as e:
        logger.error(f"加载断点失败 {task_id}: {e}")
        return None

def save_breakpoint(data: DubbingBreakpoint) -> bool:
    """保存断点"""
    file_path = get_task_file_path(data.task_id)
    try:
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(data.to_dict(), f, ensure_ascii=False, indent=2)
        return True
    except Exception as e:
        logger.error(f"保存断点失败 {data.task_id}: {e}")
        return False


# ==================== API 端点 ====================

@app.get("/")
async def root():
    """服务信息"""
    return {
        "service": "Breakpoint Persistence API",
        "version": "1.0.0",
        "status": "running"
    }


@app.get("/health")
async def health():
    """健康检查"""
    # 清理过期断点
    clean_expired_breakpoints()

    breakpoint_files = list(BREAKPOINT_DIR.glob("*.json"))
    return {
        "status": "healthy",
        "breakpoint_count": len(breakpoint_files),
        "expiry_days": BREAKPOINT_EXPIRY_DAYS
    }


@app.post("/save")
async def save_breakpoint_api(req: SaveBreakpointRequest):
    """
    保存断点

    输入:
    - task_id: 任务ID（可选，自动生成）
    - video_path: 视频路径
    - source_lang: 源语言
    - target_lang: 目标语言
    - engine: TTS 引擎
    - segments: 字幕段状态列表

    输出:
    - success: 是否成功
    - task_id: 任务ID
    - message: 消息
    """
    try:
        # 如果没有提供 task_id，自动生成
        task_id = req.task_id
        if not task_id:
            task_id = hash_task_id(req.video_path, req.target_lang)

        # 计算已完成段数
        completed_count = sum(
            1 for seg in req.segments
            if seg.get("status") == "completed"
        )

        # 构建断点数据
        now = datetime.now().isoformat()
        segment_breakpoints = [
            SegmentBreakpoint(
                segment_id=seg.get("id", f"seg-{i}"),
                text=seg.get("text", ""),
                start_time=seg.get("start_time", 0),
                end_time=seg.get("end_time", 0),
                voice=seg.get("voice", ""),
                audio_path=seg.get("audio_path", ""),
                status=seg.get("status", "pending"),
                error_message=seg.get("error_message", "")
            )
            for i, seg in enumerate(req.segments)
        ]

        breakpoint_data = DubbingBreakpoint(
            task_id=task_id,
            video_path=req.video_path,
            source_lang=req.source_lang,
            target_lang=req.target_lang,
            engine=req.engine,
            created_at=now,
            updated_at=now,
            total_segments=len(req.segments),
            completed_segments=completed_count,
            segments=segment_breakpoints
        )

        # 保存断点
        if save_breakpoint(breakpoint_data):
            return SaveBreakpointResponse(
                success=True,
                task_id=task_id,
                message=f"断点已保存（{completed_count}/{len(req.segments)} 完成）"
            )
        else:
            raise HTTPException(status_code=500, detail="保存断点失败")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"保存断点异常: {e}")
        raise HTTPException(status_code=500, detail=f"保存断点异常: {str(e)}")


@app.post("/load")
async def load_breakpoint_api(req: LoadBreakpointRequest):
    """
    加载断点

    输入:
    - task_id: 任务ID

    输出:
    - success: 是否成功
    - task_id: 任务ID
    - has_breakpoint: 是否有断点
    - breakpoint: 断点数据（如果有）
    - resume_from_index: 从第几段恢复（0 表示从头开始）
    - message: 消息
    """
    try:
        if not req.task_id:
            return LoadBreakpointResponse(
                success=False,
                task_id="",
                has_breakpoint=False,
                message="task_id 不能为空"
            )

        breakpoint_data = load_breakpoint(req.task_id)

        if breakpoint_data:
            # 找到第一个未完成的段索引
            resume_from_index = 0
            for i, seg in enumerate(breakpoint_data.segments):
                if seg.status != "completed":
                    resume_from_index = i
                    break

            return LoadBreakpointResponse(
                success=True,
                task_id=req.task_id,
                has_breakpoint=True,
                breakpoint=breakpoint_data,
                resume_from_index=resume_from_index,
                message=f"找到断点，从第 {resume_from_index + 1} 段恢复"
            )
        else:
            return LoadBreakpointResponse(
                success=False,
                task_id=req.task_id,
                has_breakpoint=False,
                resume_from_index=0,
                message="未找到断点"
            )

    except Exception as e:
        logger.error(f"加载断点异常: {e}")
        raise HTTPException(status_code=500, detail=f"加载断点异常: {str(e)}")


@app.post("/clear")
async def clear_breakpoint_api(req: ClearBreakpointRequest):
    """
    清理断点

    输入:
    - task_id: 任务ID（空字符串表示清理所有）

    输出:
    - success: 是否成功
    - task_id: 任务ID
    - message: 消息
    """
    try:
        if req.task_id:
            # 清理指定任务
            file_path = get_task_file_path(req.task_id)
            if file_path.exists():
                file_path.unlink()
                return ClearBreakpointResponse(
                    success=True,
                    task_id=req.task_id,
                    message="断点已清理"
                )
            else:
                return ClearBreakpointResponse(
                    success=True,
                    task_id=req.task_id,
                    message="断点不存在"
                )
        else:
            # 清理所有断点
            count = 0
            for file_path in BREAKPOINT_DIR.glob("*.json"):
                file_path.unlink()
                count += 1
            return ClearBreakpointResponse(
                success=True,
                task_id="all",
                message=f"已清理 {count} 个断点"
            )

    except Exception as e:
        logger.error(f"清理断点异常: {e}")
        raise HTTPException(status_code=500, detail=f"清理断点异常: {str(e)}")


@app.get("/list")
async def list_breakpoints_api():
    """
    列出所有断点

    输出:
    - success: 是否成功
    - breakpoints: 断点列表
    - count: 断点数量
    """
    try:
        clean_expired_breakpoints()

        breakpoints = []
        for file_path in BREAKPOINT_DIR.glob("*.json"):
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                breakpoints.append({
                    "task_id": data.get("task_id", ""),
                    "video_path": data.get("video_path", ""),
                    "target_lang": data.get("target_lang", ""),
                    "engine": data.get("engine", ""),
                    "created_at": data.get("created_at", ""),
                    "total_segments": data.get("total_segments", 0),
                    "completed_segments": data.get("completed_segments", 0),
                    "progress_percent": round(
                        data.get("completed_segments", 0) / max(data.get("total_segments", 1), 1) * 100, 1
                    )
                })
            except Exception:
                continue

        # 按更新时间排序（最新的在前）
        breakpoints.sort(key=lambda x: x.get("created_at", ""), reverse=True)

        return ListBreakpointsResponse(
            success=True,
            breakpoints=breakpoints,
            count=len(breakpoints)
        )

    except Exception as e:
        logger.error(f"列出断点异常: {e}")
        raise HTTPException(status_code=500, detail=f"列出断点异常: {str(e)}")


# ==================== 启动 ====================

if __name__ == "__main__":
    import uvicorn

    print("=" * 60)
    print("Breakpoint Persistence API - 断点恢复服务")
    print("=" * 60)
    print(f"服务地址：http://localhost:9005")
    print(f"断点目录：{BREPOINT_DIR}")
    print(f"断点有效期：{BREAKPOINT_EXPIRY_DAYS} 天")
    print("=" * 60)

    uvicorn.run(app, host="0.0.0.0", port=9005, reload=False)
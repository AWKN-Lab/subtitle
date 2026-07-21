"""
异步任务管理器 - 为长耗时操作提供异步状态追踪
参考 CapCut Mate 的 gen_video + gen_video_status 模式
"""
import uuid
import threading
import time
from enum import Enum
from typing import Any, Optional, Callable, Dict
from dataclasses import dataclass, field, asdict


class JobStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


@dataclass
class Job:
    id: str
    type: str                    # "merge-audio" | "compose-video" | "tts-batch"
    status: JobStatus = JobStatus.PENDING
    progress: int = 0            # 0-100
    message: str = ""
    result: Optional[Any] = None
    error: Optional[str] = None
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "type": self.type,
            "status": self.status.value,
            "progress": self.progress,
            "message": self.message,
            "result": self.result,
            "error": self.error,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }


class JobManager:
    """线程安全的内存任务管理器"""

    def __init__(self):
        self._jobs: Dict[str, Job] = {}
        self._lock = threading.Lock()

    def create(self, job_type: str, metadata: Dict[str, Any] = None) -> str:
        """创建新任务，返回 job_id"""
        job_id = str(uuid.uuid4())
        job = Job(
            id=job_id,
            type=job_type,
            metadata=metadata or {}
        )
        with self._lock:
            self._jobs[job_id] = job
        return job_id

    def get(self, job_id: str) -> Optional[Job]:
        """获取任务状态"""
        with self._lock:
            return self._jobs.get(job_id)

    def update(self, job_id: str, status: JobStatus = None, progress: int = None,
              message: str = None, result: Any = None, error: str = None):
        """更新任务状态"""
        with self._lock:
            if job_id not in self._jobs:
                return
            job = self._jobs[job_id]
            if status is not None:
                job.status = status
            if progress is not None:
                job.progress = max(0, min(100, progress))
            if message is not None:
                job.message = message
            if result is not None:
                job.result = result
            if error is not None:
                job.error = error
            job.updated_at = time.time()

    def run_async(self, job_id: str, target: Callable, *args, **kwargs):
        """
        在后台线程中执行任务，自动更新状态
        target 函数签名: func(update_fn, *args)
        update_fn 签名: update_fn(progress: int, message: str)
        """
        def worker():
            try:
                self.update(job_id, status=JobStatus.RUNNING, progress=0, message="开始执行...")

                def progress_callback(progress: int, message: str = ""):
                    self.update(job_id, progress=progress, message=message)

                result = target(progress_callback, *args, **kwargs)
                self.update(job_id, status=JobStatus.COMPLETED, progress=100,
                           message="完成", result=result)
            except Exception as e:
                self.update(job_id, status=JobStatus.FAILED,
                           error=f"{type(e).__name__}: {str(e)}")

        thread = threading.Thread(target=worker, daemon=True)
        thread.start()

    def list_jobs(self, job_type: str = None, limit: int = 50) -> list:
        """列出最近的任务"""
        with self._lock:
            jobs = list(self._jobs.values())
        if job_type:
            jobs = [j for j in jobs if j.type == job_type]
        # 按时间倒序
        jobs.sort(key=lambda j: j.updated_at, reverse=True)
        return [j.to_dict() for j in jobs[:limit]]


# 全局单例
jobs = JobManager()

"""
Task Log API v1 - 任务处理日志实时推送
通过 SSE (Server-Sent Events) 实时推送任务处理日志
"""

import asyncio
import json
import threading
from datetime import datetime
from typing import Dict, Optional, Set
from collections import defaultdict
from enum import Enum

from fastapi import APIRouter, HTTPException, Depends, Request
from fastapi.responses import StreamingResponse
from sse_starlette.sse import EventSourceResponse

router = APIRouter(prefix="/task", tags=["task-log"])


class LogLevel(str, Enum):
    INFO = "info"
    WARNING = "warning"
    ERROR = "error"
    SUCCESS = "success"


class TaskLogEntry:
    def __init__(
        self,
        task_id: int,
        level: LogLevel,
        message: str,
        timestamp: Optional[str] = None,
        step: Optional[str] = None,
    ):
        self.task_id = task_id
        self.level = level
        self.message = message
        self.timestamp = timestamp or datetime.now().isoformat()
        self.step = step

    def to_dict(self) -> dict:
        return {
            "task_id": self.task_id,
            "level": self.level.value,
            "message": self.message,
            "timestamp": self.timestamp,
            "step": self.step,
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False)


class LogStore:
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._init()
        return cls._instance

    def _init(self):
        self._logs: Dict[int, list] = defaultdict(list)
        self._log_lock = threading.Lock()
        self._subscribers: Dict[int, Set[asyncio.Queue]] = defaultdict(set)

    def add_log(self, task_id: int, level: LogLevel, message: str, step: Optional[str] = None) -> TaskLogEntry:
        entry = TaskLogEntry(task_id=task_id, level=level, message=message, step=step)
        with self._log_lock:
            self._logs[task_id].append(entry)
        self._notify_subscribers(task_id, entry)
        return entry

    def get_logs(self, task_id: int, limit: int = 100) -> list[TaskLogEntry]:
        with self._log_lock:
            logs = self._logs.get(task_id, [])
            return logs[-limit:] if limit > 0 else logs

    def clear_logs(self, task_id: int):
        with self._log_lock:
            if task_id in self._logs:
                del self._logs[task_id]

    def subscribe(self, task_id: int, queue: asyncio.Queue):
        with self._log_lock:
            self._subscribers[task_id].add(queue)

    def unsubscribe(self, task_id: int, queue: asyncio.Queue):
        with self._log_lock:
            if task_id in self._subscribers:
                self._subscribers[task_id].discard(queue)

    def _notify_subscribers(self, task_id: int, entry: TaskLogEntry):
        with self._log_lock:
            for queue in self._subscribers.get(task_id, set()):
                try:
                    queue.put_nowait(entry)
                except Exception:
                    pass


log_store = LogStore()


def emit_task_log(
    task_id: int,
    level: LogLevel,
    message: str,
    step: Optional[str] = None,
):
    log_store.add_log(task_id, level, message, step)


def get_optional_user_id(request: Request) -> Optional[int]:
    from src.api.v1.auth import verify_jwt

    authorization = request.headers.get("authorization")
    token = request.query_params.get("token")

    actual_token = None
    if authorization:
        if not authorization.startswith("Bearer "):
            return None
        actual_token = authorization[7:]
    elif token:
        actual_token = token

    if not actual_token:
        return None

    try:
        payload = verify_jwt(actual_token)
        if payload:
            return int(payload["sub"])
    except Exception:
        pass

    return None


async def log_event_generator(task_id: int, token: Optional[str] = None):
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    log_store.subscribe(task_id, queue)

    heartbeat_count = 0
    max_heartbeats = 60

    try:
        existing_logs = log_store.get_logs(task_id, limit=500)
        for log_entry in existing_logs:
            yield {
                "event": "log",
                "data": log_entry.to_json(),
            }

        while heartbeat_count < max_heartbeats:
            try:
                entry = await asyncio.wait_for(queue.get(), timeout=1.0)
                heartbeat_count = 0
                yield {
                    "event": "log",
                    "data": entry.to_json(),
                }
            except asyncio.TimeoutError:
                heartbeat_count += 1
                if heartbeat_count % 30 == 0:
                    yield {
                        "event": "heartbeat",
                        "data": json.dumps({
                            "timestamp": datetime.now().isoformat(),
                            "task_id": task_id,
                        }),
                    }
    except Exception as e:
        yield {
            "event": "error",
            "data": json.dumps({"error": str(e)}),
        }
    finally:
        log_store.unsubscribe(task_id, queue)


@router.get("/{task_id}/logs/stream")
async def stream_task_logs(
    task_id: int,
    token: Optional[str] = None,
    user_id: Optional[int] = Depends(get_optional_user_id),
):
    from src.database.connection import get_connection

    with get_connection() as conn:
        cursor = conn.cursor()
        if user_id:
            cursor.execute(
                "SELECT id FROM processing_job WHERE id = ? AND user_id = ?",
                (task_id, user_id),
            )
        else:
            cursor.execute(
                "SELECT id FROM processing_job WHERE id = ?",
                (task_id,),
            )
        row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="任务不存在")

    return EventSourceResponse(
        log_event_generator(task_id, token),
        media_type="text/event-stream",
    )


@router.get("/{task_id}/logs")
async def get_task_logs(
    task_id: int,
    limit: int = 100,
    user_id: Optional[int] = Depends(get_optional_user_id),
):
    from src.database.connection import get_connection

    with get_connection() as conn:
        cursor = conn.cursor()
        if user_id:
            cursor.execute(
                "SELECT user_id FROM processing_job WHERE id = ?",
                (task_id,),
            )
            row = cursor.fetchone()
            if row and row["user_id"] != user_id:
                raise HTTPException(status_code=403, detail="无权限访问此任务")

    logs = log_store.get_logs(task_id, limit=limit)
    return {
        "task_id": task_id,
        "logs": [log.to_dict() for log in logs],
        "count": len(logs),
    }


@router.post("/{task_id}/logs")
async def create_task_log(
    task_id: int,
    level: LogLevel,
    message: str,
    step: Optional[str] = None,
    user_id: Optional[int] = Depends(get_optional_user_id),
):
    from src.database.connection import get_connection

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id FROM processing_job WHERE id = ?",
            (task_id,),
        )
        row = cursor.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="任务不存在")

    entry = emit_task_log(task_id, level, message, step)
    return entry.to_dict()
from __future__ import annotations

import json
import multiprocessing as mp
import os
import queue
import threading
import time
import traceback
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Callable


class WhisperEngineError(RuntimeError):
    pass


class WhisperEngineCancelled(WhisperEngineError):
    pass


class WhisperEngineRestarted(WhisperEngineError):
    pass


@dataclass(frozen=True)
class WhisperEngineConfig:
    model_name: str
    model_dir: str
    threads: int


@dataclass(frozen=True)
class WhisperEngineSnapshot:
    status: str
    ready: bool
    reason: str | None
    generation: int
    process_pid: int | None
    active_job_id: str | None
    restart_count: int
    model_name: str
    model_dir: str


def _json_default(value: Any) -> Any:
    if hasattr(value, "item"):
        try:
            return value.item()
        except Exception:
            pass
    if hasattr(value, "tolist"):
        try:
            return value.tolist()
        except Exception:
            pass
    return str(value)


def _serializable_result(value: Any) -> Any:
    return json.loads(json.dumps(value, ensure_ascii=False, default=_json_default))


def whisper_worker_main(
    request_queue: Any,
    result_queue: Any,
    state_queue: Any,
    config_payload: dict[str, Any],
) -> None:
    config = WhisperEngineConfig(**config_payload)
    try:
        import torch
        import whisper

        torch.set_num_threads(max(1, config.threads))
        model = whisper.load_model(config.model_name, download_root=config.model_dir)
        state_queue.put(
            {
                "status": "ready",
                "pid": os.getpid(),
                "device": "cuda" if torch.cuda.is_available() else "cpu",
            }
        )
    except BaseException as error:
        state_queue.put(
            {
                "status": "model_error",
                "pid": os.getpid(),
                "reason": f"{type(error).__name__}: {error}",
                "traceback": traceback.format_exc(limit=20),
            }
        )
        return

    while True:
        request = request_queue.get()
        command = request.get("command")
        if command == "shutdown":
            return
        if command != "transcribe":
            continue

        job_id = str(request.get("job_id") or "")
        try:
            result = model.transcribe(
                str(request["audio_path"]),
                **dict(request.get("kwargs") or {}),
            )
            result_queue.put(
                {
                    "job_id": job_id,
                    "status": "succeeded",
                    "result": _serializable_result(result),
                }
            )
        except BaseException as error:
            result_queue.put(
                {
                    "job_id": job_id,
                    "status": "failed",
                    "error": f"{type(error).__name__}: {error}",
                    "traceback": traceback.format_exc(limit=20),
                }
            )


class WhisperProcessEngine:
    """Single-model process engine with hard cancellation by process replacement."""

    def __init__(
        self,
        config: WhisperEngineConfig,
        *,
        worker_target: Callable[..., None] = whisper_worker_main,
        start_method: str = "spawn",
    ) -> None:
        self.config = config
        self._worker_target = worker_target
        self._context = mp.get_context(start_method)
        self._lifecycle_lock = threading.RLock()
        self._execution_lock = threading.Lock()
        self._process: Any | None = None
        self._request_queue: Any | None = None
        self._result_queue: Any | None = None
        self._state_queue: Any | None = None
        self._status = "stopped"
        self._reason: str | None = None
        self._generation = 0
        self._restart_count = 0
        self._active_job_id: str | None = None
        self._cancelled_jobs: dict[str, float] = {}

    def _cleanup_cancelled_locked(self) -> None:
        cutoff = time.monotonic() - 3600
        self._cancelled_jobs = {
            job_id: created_at
            for job_id, created_at in self._cancelled_jobs.items()
            if created_at >= cutoff
        }

    def _refresh_state_locked(self) -> None:
        if self._state_queue is not None:
            while True:
                try:
                    message = self._state_queue.get_nowait()
                except queue.Empty:
                    break
                status = str(message.get("status") or "unknown")
                self._status = status
                self._reason = str(message.get("reason") or "") or None

        if self._process is not None and not self._process.is_alive():
            if self._status not in {"model_error", "stopped"}:
                self._status = "crashed"
                self._reason = f"Whisper 推理进程已退出，exit={self._process.exitcode}"

    def _terminate_locked(self) -> None:
        process = self._process
        request_queue = self._request_queue
        if process is not None and process.is_alive():
            try:
                if request_queue is not None:
                    request_queue.put_nowait({"command": "shutdown"})
                process.join(timeout=1)
            except Exception:
                pass
        if process is not None and process.is_alive():
            process.terminate()
            process.join(timeout=10)
        if process is not None and process.is_alive():
            process.kill()
            process.join(timeout=5)

        for runtime_queue in (
            self._request_queue,
            self._result_queue,
            self._state_queue,
        ):
            try:
                if runtime_queue is not None:
                    runtime_queue.close()
                    runtime_queue.join_thread()
            except Exception:
                pass
        self._process = None
        self._request_queue = None
        self._result_queue = None
        self._state_queue = None

    def _spawn_locked(self, *, is_restart: bool) -> None:
        self._terminate_locked()
        self._generation += 1
        if is_restart:
            self._restart_count += 1
        self._status = "loading"
        self._reason = None
        self._active_job_id = None
        self._request_queue = self._context.Queue(maxsize=2)
        self._result_queue = self._context.Queue(maxsize=2)
        self._state_queue = self._context.Queue(maxsize=4)
        self._process = self._context.Process(
            target=self._worker_target,
            args=(
                self._request_queue,
                self._result_queue,
                self._state_queue,
                asdict(self.config),
            ),
            name=f"zhiying-whisper-engine-{self._generation}",
            daemon=True,
        )
        self._process.start()

    def start(self, wait: bool = False, timeout_seconds: float = 300) -> WhisperEngineSnapshot:
        with self._lifecycle_lock:
            self._refresh_state_locked()
            if self._process is None or not self._process.is_alive():
                self._spawn_locked(is_restart=self._generation > 0)
        if wait:
            self.wait_ready(timeout_seconds)
        return self.snapshot()

    def wait_ready(self, timeout_seconds: float = 300) -> WhisperEngineSnapshot:
        deadline = time.monotonic() + timeout_seconds
        while time.monotonic() < deadline:
            snapshot = self.snapshot()
            if snapshot.ready:
                return snapshot
            if snapshot.status in {"model_error", "crashed", "stopped"}:
                raise WhisperEngineError(snapshot.reason or snapshot.status)
            time.sleep(0.1)
        raise TimeoutError(f"Whisper 模型在 {timeout_seconds:.0f} 秒内未就绪")

    def snapshot(self) -> WhisperEngineSnapshot:
        with self._lifecycle_lock:
            self._cleanup_cancelled_locked()
            self._refresh_state_locked()
            pid = self._process.pid if self._process is not None and self._process.is_alive() else None
            return WhisperEngineSnapshot(
                status=self._status,
                ready=self._status == "ready" and pid is not None,
                reason=self._reason,
                generation=self._generation,
                process_pid=pid,
                active_job_id=self._active_job_id,
                restart_count=self._restart_count,
                model_name=self.config.model_name,
                model_dir=self.config.model_dir,
            )

    def restart(self, reason: str = "manual_restart", wait: bool = False) -> WhisperEngineSnapshot:
        with self._lifecycle_lock:
            self._reason = reason
            self._spawn_locked(is_restart=True)
        if wait:
            self.wait_ready()
        return self.snapshot()

    def cancel(self, job_id: str) -> dict[str, Any]:
        normalized = job_id.strip()
        if not normalized:
            raise ValueError("job_id 不能为空")
        with self._lifecycle_lock:
            self._cleanup_cancelled_locked()
            self._cancelled_jobs[normalized] = time.monotonic()
            active = self._active_job_id == normalized
            generation_before = self._generation
            if active:
                self._spawn_locked(is_restart=True)
            return {
                "job_id": normalized,
                "active": active,
                "cancelled": True,
                "generation_before": generation_before,
                "generation_after": self._generation,
            }

    def transcribe(
        self,
        *,
        job_id: str,
        audio_path: Path,
        kwargs: dict[str, Any],
        ready_timeout_seconds: float = 300,
    ) -> dict[str, Any]:
        normalized = job_id.strip()
        if not normalized:
            raise ValueError("job_id 不能为空")
        canonical_audio = audio_path.expanduser().resolve(strict=True)
        if not canonical_audio.is_file():
            raise FileNotFoundError(canonical_audio)

        self.start(wait=True, timeout_seconds=ready_timeout_seconds)
        with self._execution_lock:
            with self._lifecycle_lock:
                self._cleanup_cancelled_locked()
                if normalized in self._cancelled_jobs:
                    self._cancelled_jobs.pop(normalized, None)
                    raise WhisperEngineCancelled(f"转写任务已取消: {normalized}")
                self._refresh_state_locked()
                if self._status != "ready" or self._process is None or not self._process.is_alive():
                    raise WhisperEngineError(self._reason or "Whisper 推理进程未就绪")
                generation = self._generation
                request_queue = self._request_queue
                result_queue = self._result_queue
                process = self._process
                self._active_job_id = normalized

            if request_queue is None or result_queue is None:
                raise WhisperEngineError("Whisper 推理队列未初始化")
            request_queue.put(
                {
                    "command": "transcribe",
                    "job_id": normalized,
                    "audio_path": str(canonical_audio),
                    "kwargs": kwargs,
                }
            )

            try:
                while True:
                    with self._lifecycle_lock:
                        cancelled = normalized in self._cancelled_jobs
                        generation_changed = generation != self._generation
                    if cancelled:
                        raise WhisperEngineCancelled(f"转写任务已取消: {normalized}")
                    if generation_changed:
                        raise WhisperEngineRestarted(f"Whisper 推理进程已替换: {normalized}")
                    if process is None or not process.is_alive():
                        raise WhisperEngineError(
                            f"Whisper 推理进程异常退出: exit={getattr(process, 'exitcode', None)}"
                        )
                    try:
                        message = result_queue.get(timeout=0.2)
                    except queue.Empty:
                        continue
                    if str(message.get("job_id") or "") != normalized:
                        raise WhisperEngineError("Whisper 返回了不匹配的任务结果")
                    if message.get("status") == "succeeded":
                        result = message.get("result")
                        if not isinstance(result, dict):
                            raise WhisperEngineError("Whisper 返回结果不是对象")
                        return result
                    raise WhisperEngineError(
                        str(message.get("error") or "Whisper 推理失败")
                    )
            finally:
                with self._lifecycle_lock:
                    if self._active_job_id == normalized:
                        self._active_job_id = None
                    self._cancelled_jobs.pop(normalized, None)

    def shutdown(self) -> None:
        with self._lifecycle_lock:
            self._status = "stopped"
            self._reason = None
            self._active_job_id = None
            self._terminate_locked()

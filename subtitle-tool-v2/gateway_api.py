"""智影字幕通本地 Gateway。

提供单一 HTTP 入口、会话令牌、能力聚合、SQLite Job/Artifact 状态和
核心 Worker 代理。Gateway 只监听回环地址，业务接口要求 X-Subtitle-Session。
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import sqlite3
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator, Literal, Optional

import httpx
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field


TERMINAL_JOB_STATES = {"cancelled", "succeeded", "failed", "interrupted"}
ACTIVE_JOB_STATES = {"queued", "preparing", "running", "cancelling"}
ALLOWED_JOB_STATES = ACTIVE_JOB_STATES | TERMINAL_JOB_STATES
ALLOWED_JOB_TYPES = {"transcribe", "translate", "translate_quality"}
SESSION_HEADER = "X-Subtitle-Session"
GATEWAY_HOST = "127.0.0.1"
GATEWAY_PORT = int(os.getenv("SUBTITLE_TOOL_GATEWAY_PORT", "19001"))
SESSION_TOKEN = os.getenv("SUBTITLE_TOOL_SESSION_TOKEN", "").strip()
INSTANCE_ID = os.getenv("SUBTITLE_TOOL_RUNTIME_ID", uuid.uuid4().hex)
WORKSPACE_ROOT = Path(
    os.getenv(
        "SUBTITLE_TOOL_WORKSPACE_ROOT",
        str(Path.home() / "Documents" / "智影字幕通"),
    )
).expanduser()
RUNTIME_ROOT = WORKSPACE_ROOT / ".runtime"
DATABASE_PATH = Path(
    os.getenv("SUBTITLE_TOOL_GATEWAY_DB", str(RUNTIME_ROOT / "gateway.sqlite3"))
).expanduser()
ARTIFACT_ROOT = WORKSPACE_ROOT / "artifacts"

SERVICE_URLS = {
    "whisper": os.getenv("SUBTITLE_TOOL_WHISPER_URL", "http://127.0.0.1:19002").rstrip("/"),
    "backend": os.getenv("SUBTITLE_TOOL_BACKEND_URL", "http://127.0.0.1:19003").rstrip("/"),
    "translate": os.getenv("SUBTITLE_TOOL_TRANSLATE_URL", "http://127.0.0.1:19004").rstrip("/"),
    "tts": os.getenv("SUBTITLE_TOOL_TTS_URL", "http://127.0.0.1:19005").rstrip("/"),
    "speaker": os.getenv("SUBTITLE_TOOL_SPEAKER_URL", "http://127.0.0.1:19006").rstrip("/"),
}
SERVICE_HEALTH_PATHS = {
    "whisper": "/health",
    "backend": "/",
    "translate": "/health",
    "tts": "/health",
    "speaker": "/health",
}


class JobCreateRequest(BaseModel):
    type: Literal["transcribe", "translate", "translate_quality"]
    input_refs: list[str] = Field(default_factory=list)
    payload: dict[str, Any] = Field(default_factory=dict)
    resumable: bool = False


class ArtifactRegisterRequest(BaseModel):
    path: str
    kind: str = "source"
    project_id: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class GatewayStore:
    def __init__(self, database_path: Path):
        self.database_path = database_path
        self._write_lock = threading.RLock()
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        ARTIFACT_ROOT.mkdir(parents=True, exist_ok=True)
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.database_path, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=30000")
        return connection

    def _initialize(self) -> None:
        with self._write_lock, self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS jobs (
                    job_id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    status TEXT NOT NULL,
                    progress REAL NOT NULL DEFAULT 0,
                    stage TEXT NOT NULL,
                    input_refs_json TEXT NOT NULL,
                    output_refs_json TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    error_json TEXT,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    cancel_requested INTEGER NOT NULL DEFAULT 0,
                    resumable INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS artifacts (
                    artifact_id TEXT PRIMARY KEY,
                    project_id TEXT,
                    kind TEXT NOT NULL,
                    path TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    metadata_json TEXT NOT NULL,
                    created_at REAL NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
                CREATE INDEX IF NOT EXISTS idx_artifacts_project ON artifacts(project_id);
                """
            )
            now = time.time()
            connection.execute(
                """
                UPDATE jobs
                SET status='interrupted', stage='runtime_restarted', updated_at=?,
                    error_json=?
                WHERE status IN ('queued','preparing','running','cancelling')
                """,
                (
                    now,
                    json.dumps(
                        {
                            "error_code": "RUNTIME_RESTARTED",
                            "message": "Gateway 重启时任务仍处于活动状态",
                        },
                        ensure_ascii=False,
                    ),
                ),
            )
            connection.commit()

    @staticmethod
    def _decode_job(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "job_id": row["job_id"],
            "type": row["type"],
            "status": row["status"],
            "progress": row["progress"],
            "stage": row["stage"],
            "input_refs": json.loads(row["input_refs_json"]),
            "output_refs": json.loads(row["output_refs_json"]),
            "payload": json.loads(row["payload_json"]),
            "error": json.loads(row["error_json"]) if row["error_json"] else None,
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "cancel_requested": bool(row["cancel_requested"]),
            "resumable": bool(row["resumable"]),
        }

    @staticmethod
    def _decode_artifact(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "artifact_id": row["artifact_id"],
            "project_id": row["project_id"],
            "kind": row["kind"],
            "path": row["path"],
            "size_bytes": row["size_bytes"],
            "metadata": json.loads(row["metadata_json"]),
            "created_at": row["created_at"],
        }

    def create_job(self, request: JobCreateRequest) -> dict[str, Any]:
        if request.type not in ALLOWED_JOB_TYPES:
            raise ValueError(f"unsupported job type: {request.type}")
        now = time.time()
        job_id = uuid.uuid4().hex
        with self._write_lock, self._connect() as connection:
            connection.execute(
                """
                INSERT INTO jobs (
                    job_id,type,status,progress,stage,input_refs_json,output_refs_json,
                    payload_json,error_json,created_at,updated_at,cancel_requested,resumable
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    job_id,
                    request.type,
                    "queued",
                    0,
                    "waiting",
                    json.dumps(request.input_refs, ensure_ascii=False),
                    "[]",
                    json.dumps(request.payload, ensure_ascii=False),
                    None,
                    now,
                    now,
                    0,
                    int(request.resumable),
                ),
            )
            connection.commit()
        return self.get_job(job_id)

    def get_job(self, job_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM jobs WHERE job_id=?", (job_id,)
            ).fetchone()
        if row is None:
            raise KeyError(job_id)
        return self._decode_job(row)

    def list_jobs(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [self._decode_job(row) for row in rows]

    def update_job(
        self,
        job_id: str,
        *,
        status: Optional[str] = None,
        progress: Optional[float] = None,
        stage: Optional[str] = None,
        output_refs: Optional[list[str]] = None,
        error: Optional[dict[str, Any]] = None,
        cancel_requested: Optional[bool] = None,
    ) -> dict[str, Any]:
        if status is not None and status not in ALLOWED_JOB_STATES:
            raise ValueError(f"invalid job status: {status}")
        updates: list[str] = ["updated_at=?"]
        values: list[Any] = [time.time()]
        if status is not None:
            updates.append("status=?")
            values.append(status)
        if progress is not None:
            updates.append("progress=?")
            values.append(max(0.0, min(1.0, float(progress))))
        if stage is not None:
            updates.append("stage=?")
            values.append(stage)
        if output_refs is not None:
            updates.append("output_refs_json=?")
            values.append(json.dumps(output_refs, ensure_ascii=False))
        if error is not None:
            updates.append("error_json=?")
            values.append(json.dumps(error, ensure_ascii=False))
        if cancel_requested is not None:
            updates.append("cancel_requested=?")
            values.append(int(cancel_requested))
        values.append(job_id)
        with self._write_lock, self._connect() as connection:
            cursor = connection.execute(
                f"UPDATE jobs SET {', '.join(updates)} WHERE job_id=?", values
            )
            if cursor.rowcount == 0:
                raise KeyError(job_id)
            connection.commit()
        return self.get_job(job_id)

    def register_artifact(self, request: ArtifactRegisterRequest) -> dict[str, Any]:
        raw_path = Path(request.path).expanduser()
        canonical = raw_path.resolve(strict=True)
        if not canonical.is_file():
            raise ValueError(f"artifact path is not a file: {canonical}")
        stat = canonical.stat()
        artifact_id = uuid.uuid4().hex
        now = time.time()
        with self._write_lock, self._connect() as connection:
            connection.execute(
                """
                INSERT INTO artifacts (
                    artifact_id,project_id,kind,path,size_bytes,metadata_json,created_at
                ) VALUES (?,?,?,?,?,?,?)
                """,
                (
                    artifact_id,
                    request.project_id,
                    request.kind.strip() or "source",
                    str(canonical),
                    stat.st_size,
                    json.dumps(request.metadata, ensure_ascii=False),
                    now,
                ),
            )
            connection.commit()
        return self.get_artifact(artifact_id)

    def create_json_artifact(
        self,
        *,
        job_id: str,
        kind: str,
        payload: Any,
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        job_dir = ARTIFACT_ROOT / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        path = job_dir / f"{kind}-{uuid.uuid4().hex}.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        return self.register_artifact(
            ArtifactRegisterRequest(
                path=str(path),
                kind=kind,
                metadata=metadata or {},
            )
        )

    def get_artifact(self, artifact_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM artifacts WHERE artifact_id=?", (artifact_id,)
            ).fetchone()
        if row is None:
            raise KeyError(artifact_id)
        return self._decode_artifact(row)


STORE = GatewayStore(DATABASE_PATH)
TASKS: dict[str, asyncio.Task[None]] = {}
TASKS_LOCK = asyncio.Lock()


def gateway_error(status_code: int, error_code: str, message: str, **extra: Any) -> HTTPException:
    detail = {"error_code": error_code, "message": message}
    detail.update(extra)
    return HTTPException(status_code=status_code, detail=detail)


def require_session(request: Request) -> None:
    if not SESSION_TOKEN:
        raise gateway_error(
            503,
            "SESSION_TOKEN_MISSING",
            "Gateway 未配置会话令牌",
        )
    supplied = request.headers.get(SESSION_HEADER, "")
    if not secrets.compare_digest(supplied, SESSION_TOKEN):
        raise gateway_error(401, "INVALID_SESSION", "本地会话令牌无效")


async def probe_service(name: str) -> dict[str, Any]:
    url = f"{SERVICE_URLS[name]}{SERVICE_HEALTH_PATHS[name]}"
    try:
        async with httpx.AsyncClient(timeout=1.5, trust_env=False) as client:
            response = await client.get(url)
        payload: dict[str, Any]
        try:
            payload = response.json()
        except ValueError:
            payload = {}
        return {
            "status": payload.get("status", "ready" if response.is_success else "unavailable"),
            "ready": bool(payload.get("ready", response.is_success)),
            "http_status": response.status_code,
            "provider": payload.get("provider"),
            "data_leaves_device": payload.get("data_leaves_device"),
            "reason": None if response.is_success else f"HTTP {response.status_code}",
        }
    except Exception as error:
        return {
            "status": "unreachable",
            "ready": False,
            "http_status": None,
            "provider": None,
            "data_leaves_device": None,
            "reason": str(error),
        }


async def post_json(service: str, path: str, payload: dict[str, Any]) -> Any:
    async with httpx.AsyncClient(timeout=300, trust_env=False) as client:
        response = await client.post(f"{SERVICE_URLS[service]}{path}", json=payload)
    if not response.is_success:
        try:
            detail = response.json().get("detail")
        except Exception:
            detail = response.text[:500]
        raise RuntimeError(f"{service} HTTP {response.status_code}: {detail}")
    return response.json()


async def transcribe_artifact(artifact: dict[str, Any], payload: dict[str, Any]) -> Any:
    path = Path(artifact["path"])
    if not path.is_file():
        raise RuntimeError(f"输入产物文件不存在: {path}")
    data = {
        "language": str(payload.get("language") or ""),
        "orientation": str(payload.get("orientation") or ""),
    }
    with path.open("rb") as source:
        files = {"audio": (path.name, source, "application/octet-stream")}
        async with httpx.AsyncClient(timeout=7200, trust_env=False) as client:
            response = await client.post(
                f"{SERVICE_URLS['whisper']}/transcribe",
                data=data,
                files=files,
            )
    if not response.is_success:
        try:
            detail = response.json().get("detail")
        except Exception:
            detail = response.text[:500]
        raise RuntimeError(f"whisper HTTP {response.status_code}: {detail}")
    return response.json()


async def execute_job(job_id: str) -> None:
    try:
        job = await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="preparing",
            progress=0.05,
            stage="validating_inputs",
        )
        if job["cancel_requested"]:
            await asyncio.to_thread(
                STORE.update_job,
                job_id,
                status="cancelled",
                progress=0,
                stage="cancelled_before_start",
            )
            return

        await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="running",
            progress=0.15,
            stage="worker_request",
        )

        if job["type"] == "transcribe":
            if len(job["input_refs"]) != 1:
                raise RuntimeError("transcribe 任务必须提供一个 input artifact")
            artifact = await asyncio.to_thread(STORE.get_artifact, job["input_refs"][0])
            result = await transcribe_artifact(artifact, job["payload"])
            kind = "transcription"
        elif job["type"] == "translate":
            result = await post_json("translate", "/translate-subtitles", job["payload"])
            kind = "translation"
        elif job["type"] == "translate_quality":
            result = await post_json("translate", "/translate-quality", job["payload"])
            kind = "translation-quality"
        else:
            raise RuntimeError(f"未实现的任务类型: {job['type']}")

        latest = await asyncio.to_thread(STORE.get_job, job_id)
        if latest["cancel_requested"]:
            await asyncio.to_thread(
                STORE.update_job,
                job_id,
                status="cancelled",
                progress=latest["progress"],
                stage="discarded_after_cancel",
            )
            return

        artifact = await asyncio.to_thread(
            STORE.create_json_artifact,
            job_id=job_id,
            kind=kind,
            payload=result,
            metadata={"job_type": job["type"]},
        )
        await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="succeeded",
            progress=1.0,
            stage="completed",
            output_refs=[artifact["artifact_id"]],
        )
    except asyncio.CancelledError:
        await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="cancelled",
            stage="request_cancelled",
            cancel_requested=True,
        )
        raise
    except Exception as error:
        await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="failed",
            stage="failed",
            error={
                "error_code": "JOB_EXECUTION_FAILED",
                "message": str(error),
                "type": type(error).__name__,
            },
        )
    finally:
        async with TASKS_LOCK:
            TASKS.pop(job_id, None)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    if not SESSION_TOKEN:
        print("[Gateway] SUBTITLE_TOOL_SESSION_TOKEN 未配置，业务接口将拒绝请求")
    print(
        f"[Gateway] instance={INSTANCE_ID} host={GATEWAY_HOST} port={GATEWAY_PORT} "
        f"db={DATABASE_PATH}"
    )
    yield
    async with TASKS_LOCK:
        tasks = list(TASKS.values())
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)


app = FastAPI(
    title="智影字幕通 Local Gateway",
    version="1.3.0",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:18080",
        "http://127.0.0.1:18080",
        "tauri://localhost",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", SESSION_HEADER],
)


@app.middleware("http")
async def authenticate(request: Request, call_next):
    if request.url.path != "/v1/health":
        try:
            require_session(request)
        except HTTPException as error:
            return JSONResponse(status_code=error.status_code, content={"detail": error.detail})
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/v1/health")
async def health():
    return {
        "status": "alive",
        "ready": bool(SESSION_TOKEN),
        "instance_id": INSTANCE_ID,
        "version": "1.3.0",
    }


@app.get("/v1/capabilities")
async def capabilities():
    results = await asyncio.gather(
        *(probe_service(name) for name in SERVICE_URLS),
        return_exceptions=False,
    )
    capabilities_map = {
        name: result for name, result in zip(SERVICE_URLS.keys(), results)
    }
    return {
        "gateway": {
            "status": "ready",
            "ready": True,
            "instance_id": INSTANCE_ID,
            "data_leaves_device": False,
        },
        "services": capabilities_map,
    }


@app.post("/v1/artifacts/register")
async def register_artifact(request: ArtifactRegisterRequest):
    try:
        return await asyncio.to_thread(STORE.register_artifact, request)
    except FileNotFoundError:
        raise gateway_error(404, "ARTIFACT_NOT_FOUND", "文件不存在")
    except ValueError as error:
        raise gateway_error(422, "INVALID_ARTIFACT", str(error))


@app.get("/v1/artifacts/{artifact_id}")
async def get_artifact(artifact_id: str):
    try:
        return await asyncio.to_thread(STORE.get_artifact, artifact_id)
    except KeyError:
        raise gateway_error(404, "ARTIFACT_NOT_FOUND", "产物不存在")


@app.post("/v1/jobs")
async def create_job(request: JobCreateRequest):
    try:
        job = await asyncio.to_thread(STORE.create_job, request)
    except ValueError as error:
        raise gateway_error(422, "INVALID_JOB", str(error))
    task = asyncio.create_task(execute_job(job["job_id"]))
    async with TASKS_LOCK:
        TASKS[job["job_id"]] = task
    return job


@app.get("/v1/jobs")
async def list_jobs(limit: int = 50):
    return {"jobs": await asyncio.to_thread(STORE.list_jobs, max(1, min(limit, 200)))}


@app.get("/v1/jobs/{job_id}")
async def get_job(job_id: str):
    try:
        return await asyncio.to_thread(STORE.get_job, job_id)
    except KeyError:
        raise gateway_error(404, "JOB_NOT_FOUND", "任务不存在")


@app.post("/v1/jobs/{job_id}/cancel")
async def cancel_job(job_id: str):
    try:
        job = await asyncio.to_thread(STORE.get_job, job_id)
    except KeyError:
        raise gateway_error(404, "JOB_NOT_FOUND", "任务不存在")
    if job["status"] in TERMINAL_JOB_STATES:
        return job
    await asyncio.to_thread(
        STORE.update_job,
        job_id,
        status="cancelling",
        stage="cancel_requested",
        cancel_requested=True,
    )
    async with TASKS_LOCK:
        task = TASKS.get(job_id)
        if task is not None:
            task.cancel()
    return await asyncio.to_thread(STORE.get_job, job_id)


@app.get("/v1/jobs/{job_id}/events")
async def job_events(job_id: str):
    try:
        await asyncio.to_thread(STORE.get_job, job_id)
    except KeyError:
        raise gateway_error(404, "JOB_NOT_FOUND", "任务不存在")

    async def stream() -> AsyncIterator[str]:
        previous = ""
        while True:
            job = await asyncio.to_thread(STORE.get_job, job_id)
            serialized = json.dumps(job, ensure_ascii=False, separators=(",", ":"))
            if serialized != previous:
                yield f"event: job\ndata: {serialized}\n\n"
                previous = serialized
            if job["status"] in TERMINAL_JOB_STATES:
                break
            await asyncio.sleep(0.5)

    return StreamingResponse(stream(), media_type="text/event-stream")


@app.post("/v1/asr/transcribe")
async def proxy_transcribe(
    audio: UploadFile = File(...),
    language: Optional[str] = Form(None),
    orientation: Optional[str] = Form(None),
):
    data = {
        "language": language or "",
        "orientation": orientation or "",
    }
    files = {
        "audio": (
            audio.filename or "audio.wav",
            audio.file,
            audio.content_type or "application/octet-stream",
        )
    }
    try:
        async with httpx.AsyncClient(timeout=7200, trust_env=False) as client:
            response = await client.post(
                f"{SERVICE_URLS['whisper']}/transcribe",
                data=data,
                files=files,
            )
    except Exception as error:
        raise gateway_error(502, "WHISPER_UNREACHABLE", str(error))
    try:
        body = response.json()
    except ValueError:
        body = {"detail": response.text[:500]}
    if not response.is_success:
        return JSONResponse(status_code=response.status_code, content=body)
    return body


@app.post("/v1/translate/subtitles")
async def proxy_translate(request: Request):
    payload = await request.json()
    try:
        return await post_json("translate", "/translate-subtitles", payload)
    except Exception as error:
        raise gateway_error(502, "TRANSLATE_FAILED", str(error))


@app.post("/v1/translate/quality")
async def proxy_translate_quality(request: Request):
    payload = await request.json()
    try:
        return await post_json("translate", "/translate-quality", payload)
    except Exception as error:
        raise gateway_error(502, "TRANSLATE_QUALITY_FAILED", str(error))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=GATEWAY_HOST, port=GATEWAY_PORT, reload=False)

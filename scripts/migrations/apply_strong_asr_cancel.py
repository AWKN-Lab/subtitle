from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WHISPER = ROOT / "subtitle-tool-v2" / "whisper_api.py"


def read() -> str:
    return WHISPER.read_text(encoding="utf-8").replace("\r\n", "\n")


def write(content: str) -> None:
    WHISPER.write_text(content, encoding="utf-8", newline="\n")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f"expected one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def main() -> None:
    text = read()
    text = replace_once(
        text,
        '''import asyncio
import os
import re
import tempfile
import threading
import uuid
from pathlib import Path
from typing import BinaryIO, Optional

import torch
import whisper
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
''',
        '''import asyncio
import os
import re
import secrets
import tempfile
import uuid
from pathlib import Path
from typing import BinaryIO, Optional

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from whisper_process_engine import (
    WhisperEngineCancelled,
    WhisperEngineConfig,
    WhisperEngineError,
    WhisperEngineRestarted,
    WhisperProcessEngine,
)
''',
        "Whisper imports",
    )

    text = replace_once(
        text,
        '''WHISPER_TEMP_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_AUDIO_SUFFIXES = {''',
        '''WHISPER_TEMP_DIR.mkdir(parents=True, exist_ok=True)
WHISPER_PORT = _env_int("SUBTITLE_TOOL_WHISPER_PORT", 19002, 1024, 65535)
WORKER_CONTROL_HEADER = "X-Subtitle-Worker-Control"
WORKER_CONTROL_TOKEN = os.getenv(
    "SUBTITLE_TOOL_WORKER_CONTROL_TOKEN",
    os.getenv("SUBTITLE_TOOL_SESSION_TOKEN", ""),
).strip()
ENGINE = WhisperProcessEngine(
    WhisperEngineConfig(
        model_name=WHISPER_MODEL,
        model_dir=str(WHISPER_MODEL_DIR),
        threads=WHISPER_THREADS,
    )
)

ALLOWED_AUDIO_SUFFIXES = {''',
        "engine configuration",
    )
    text = replace_once(
        text,
        '''torch.set_num_threads(WHISPER_THREADS)

app = FastAPI(title="Whisper API", version="2.0.0")''',
        '''app = FastAPI(title="Whisper API", version="2.1.0")''',
        "parent torch configuration",
    )

    old_model = '''model = None
model_loaded = False
model_load_error: Optional[str] = None
model_load_lock = threading.Lock()
inference_lock = threading.Lock()


def load_model():
    """幂等加载 Whisper 模型，并保存真实失败原因。"""
    global model, model_loaded, model_load_error

    if model_loaded and model is not None:
        return model

    with model_load_lock:
        if model_loaded and model is not None:
            return model
        try:
            print(
                f"[Whisper] 加载模型={WHISPER_MODEL}, threads={WHISPER_THREADS}, "
                f"device={'cuda' if torch.cuda.is_available() else 'cpu'}"
            )
            model = whisper.load_model(
                WHISPER_MODEL, download_root=str(WHISPER_MODEL_DIR)
            )
            model_loaded = True
            model_load_error = None
            print(f"[Whisper] 模型加载完成: {WHISPER_MODEL}")
        except Exception as error:
            model = None
            model_loaded = False
            model_load_error = f"{type(error).__name__}: {error}"
            print(f"[Whisper] 模型加载失败: {model_load_error}")
        return model


def capability_state() -> dict:
    if model_loaded and model is not None:
        status = "ready"
        reason = None
    elif model_load_error:
        status = "model_error"
        reason = model_load_error
    else:
        status = "loading"
        reason = "模型正在加载"

    return {
        "id": "asr.whisper",
        "status": status,
        "ready": status == "ready",
        "reason": reason,
        "model": WHISPER_MODEL,
        "model_dir": str(WHISPER_MODEL_DIR),
        "threads": WHISPER_THREADS,
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "max_upload_mb": WHISPER_MAX_UPLOAD_MB,
        "data_leaves_device": False,
        "segmentation": "whisper_native",
    }
'''
    new_model = '''def load_model():
    """启动受管模型进程；失败原因通过 capability_state 暴露。"""
    try:
        return ENGINE.start(wait=True, timeout_seconds=300)
    except Exception as error:
        print(f"[Whisper] 模型进程启动失败: {type(error).__name__}: {error}")
        return None


def capability_state() -> dict:
    snapshot = ENGINE.snapshot()
    return {
        "id": "asr.whisper",
        "status": snapshot.status,
        "ready": snapshot.ready,
        "reason": snapshot.reason,
        "model": snapshot.model_name,
        "model_dir": snapshot.model_dir,
        "threads": WHISPER_THREADS,
        "device": "managed_process",
        "process_pid": snapshot.process_pid,
        "generation": snapshot.generation,
        "restart_count": snapshot.restart_count,
        "active_job_id": snapshot.active_job_id,
        "strong_cancel": True,
        "max_upload_mb": WHISPER_MAX_UPLOAD_MB,
        "data_leaves_device": False,
        "segmentation": "whisper_native",
    }


def require_worker_control_token(supplied: Optional[str]) -> None:
    if not WORKER_CONTROL_TOKEN:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "WORKER_CONTROL_TOKEN_MISSING",
                "message": "Whisper Worker 未配置控制令牌",
            },
        )
    if not supplied or not secrets.compare_digest(supplied, WORKER_CONTROL_TOKEN):
        raise HTTPException(
            status_code=401,
            detail={"code": "INVALID_WORKER_CONTROL_TOKEN", "message": "Worker 控制令牌无效"},
        )
'''
    text = replace_once(text, old_model, new_model, "model lifecycle")

    old_inference = '''def run_inference(audio_path: Path, language: Optional[str]):
    if model is None:
        raise RuntimeError("Whisper 模型未加载")

    kwargs = {
        "task": "transcribe",
        "verbose": False,
        "fp16": torch.cuda.is_available(),
        "beam_size": WHISPER_BEAM_SIZE,
        "best_of": WHISPER_BEAM_SIZE,
        "no_speech_threshold": 0.6,
        "logprob_threshold": -1.0,
        "compression_ratio_threshold": 2.4,
        "condition_on_previous_text": False,
    }
    if language:
        kwargs["language"] = language

    with inference_lock:
        return model.transcribe(str(audio_path), **kwargs)
'''
    new_inference = '''def run_inference(audio_path: Path, language: Optional[str], job_id: str):
    kwargs = {
        "task": "transcribe",
        "verbose": False,
        "fp16": False,
        "beam_size": WHISPER_BEAM_SIZE,
        "best_of": WHISPER_BEAM_SIZE,
        "no_speech_threshold": 0.6,
        "logprob_threshold": -1.0,
        "compression_ratio_threshold": 2.4,
        "condition_on_previous_text": False,
    }
    if language:
        kwargs["language"] = language
    return ENGINE.transcribe(job_id=job_id, audio_path=audio_path, kwargs=kwargs)
'''
    text = replace_once(text, old_inference, new_inference, "process inference")

    text = replace_once(
        text,
        '''async def transcribe_upload(
    audio: UploadFile,
    language: Optional[str],
    orientation: Optional[str],
):''',
        '''async def transcribe_upload(
    audio: UploadFile,
    language: Optional[str],
    orientation: Optional[str],
    job_id: Optional[str],
):''',
        "transcribe upload signature",
    )
    text = replace_once(
        text,
        '''    suffix = safe_audio_suffix(audio.filename)
    temp_path = WHISPER_TEMP_DIR / f"subtitle-tool-asr-{uuid.uuid4().hex}{suffix}"
''',
        '''    normalized_job_id = (job_id or uuid.uuid4().hex).strip()
    if not normalized_job_id:
        raise HTTPException(status_code=422, detail="job_id 不能为空")
    suffix = safe_audio_suffix(audio.filename)
    temp_path = WHISPER_TEMP_DIR / f"subtitle-tool-asr-{normalized_job_id}-{uuid.uuid4().hex}{suffix}"
''',
        "job identifier",
    )
    text = replace_once(
        text,
        '''        result = await asyncio.to_thread(run_inference, temp_path, language)
        segments = normalize_segments(result)
''',
        '''        result = await asyncio.to_thread(
            run_inference, temp_path, language, normalized_job_id
        )
        segments = normalize_segments(result)
''',
        "engine invocation",
    )
    text = replace_once(
        text,
        '''            "model": WHISPER_MODEL,
        }
    except HTTPException:
        raise
    except Exception as error:
''',
        '''            "model": WHISPER_MODEL,
            "job_id": normalized_job_id,
            "engine_generation": ENGINE.snapshot().generation,
        }
    except (WhisperEngineCancelled, WhisperEngineRestarted) as error:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "ASR_CANCELLED",
                "message": str(error),
                "job_id": normalized_job_id,
            },
        ) from error
    except HTTPException:
        raise
    except WhisperEngineError as error:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "ASR_ENGINE_FAILED",
                "message": str(error),
                "job_id": normalized_job_id,
            },
        ) from error
    except Exception as error:
''',
        "engine errors",
    )

    text = replace_once(
        text,
        '''@app.on_event("startup")
async def startup_event():
    asyncio.create_task(asyncio.to_thread(load_model))


@app.get("/")''',
        '''@app.on_event("startup")
async def startup_event():
    asyncio.create_task(asyncio.to_thread(load_model))


@app.on_event("shutdown")
async def shutdown_event():
    await asyncio.to_thread(ENGINE.shutdown)


@app.get("/")''',
        "engine shutdown",
    )
    text = replace_once(
        text,
        '''@app.post("/load-model")
async def load_model_endpoint():
    await asyncio.to_thread(load_model)
    capability = capability_state()
''',
        '''@app.post("/load-model")
async def load_model_endpoint():
    await asyncio.to_thread(ENGINE.restart, "load_model_endpoint", True)
    capability = capability_state()
''',
        "load model endpoint",
    )

    endpoint_anchor = '''@app.post("/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    language: Optional[str] = None,
    orientation: Optional[str] = None,
):
    return await transcribe_upload(audio, language, orientation)


@app.post("/transcribe-with-progress")
async def transcribe_with_progress(
    audio: UploadFile = File(...),
    language: Optional[str] = None,
    orientation: Optional[str] = None,
):
    """兼容旧接口；进度事件将在统一 Job 系统中提供。"""
    return await transcribe_upload(audio, language, orientation)
'''
    endpoint_replacement = '''@app.post("/control/jobs/{job_id}/cancel")
async def cancel_transcription(
    job_id: str,
    worker_control: Optional[str] = Header(None, alias=WORKER_CONTROL_HEADER),
):
    require_worker_control_token(worker_control)
    result = await asyncio.to_thread(ENGINE.cancel, job_id)
    return {**result, "engine": capability_state()}


@app.post("/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    language: Optional[str] = Form(None),
    orientation: Optional[str] = Form(None),
    job_id: Optional[str] = Form(None),
):
    return await transcribe_upload(audio, language, orientation, job_id)


@app.post("/transcribe-with-progress")
async def transcribe_with_progress(
    audio: UploadFile = File(...),
    language: Optional[str] = Form(None),
    orientation: Optional[str] = Form(None),
    job_id: Optional[str] = Form(None),
):
    """兼容旧接口；进度事件将在统一 Job 系统中提供。"""
    return await transcribe_upload(audio, language, orientation, job_id)
'''
    text = replace_once(text, endpoint_anchor, endpoint_replacement, "cancel endpoint")

    text = replace_once(
        text,
        '''    print("服务地址：http://localhost:19002")
    print("=" * 60)
    uvicorn.run(app, host="127.0.0.1", port=19002, reload=False)
''',
        '''    print(f"服务地址：http://localhost:{WHISPER_PORT}")
    print("=" * 60)
    uvicorn.run(app, host="127.0.0.1", port=WHISPER_PORT, reload=False)
''',
        "dynamic Whisper port",
    )

    for forbidden in ("model.transcribe", "inference_lock", "model_load_lock"):
        if forbidden in text:
            raise AssertionError(f"legacy in-process inference remains: {forbidden}")
    write(text)
    print("strong ASR cancellation migration applied")


if __name__ == "__main__":
    main()

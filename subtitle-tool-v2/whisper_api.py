"""本地 Whisper 转写 API。

核心约束：
- 上传内容按块写入系统临时目录，禁止整文件读入内存。
- 模型加载与推理运行于工作线程，避免阻塞 FastAPI 事件循环。
- 使用 Whisper 原生时间段，不做等分时间轴的二次断句。
"""

from __future__ import annotations

import asyncio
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

try:
    from opencc import OpenCC

    cc = OpenCC("t2s")
    HAS_OPENCC = True
except ImportError:
    cc = None
    HAS_OPENCC = False
    print("[Whisper] opencc 未安装，繁简转换不可用")


def _env_int(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.getenv(name, str(default))
    try:
        value = int(raw)
    except ValueError:
        value = default
    return max(minimum, min(maximum, value))


CPU_COUNT = os.cpu_count() or 2
DEFAULT_THREADS = max(1, min(8, CPU_COUNT - 1))
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base").strip() or "base"
WHISPER_MODEL_DIR = Path(
    os.getenv("WHISPER_MODEL_DIR", str(Path.home() / ".cache" / "whisper"))
).expanduser()
WHISPER_MODEL_DIR.mkdir(parents=True, exist_ok=True)
WHISPER_THREADS = _env_int("WHISPER_THREADS", DEFAULT_THREADS, 1, max(1, CPU_COUNT))
WHISPER_MAX_UPLOAD_MB = _env_int("WHISPER_MAX_UPLOAD_MB", 2048, 1, 4096)
WHISPER_MAX_UPLOAD_BYTES = WHISPER_MAX_UPLOAD_MB * 1024 * 1024
WHISPER_CHUNK_BYTES = _env_int("WHISPER_UPLOAD_CHUNK_MB", 1, 1, 16) * 1024 * 1024
WHISPER_BEAM_SIZE = _env_int("WHISPER_BEAM_SIZE", 3, 1, 10)
WHISPER_TEMP_DIR = Path(
    os.getenv(
        "WHISPER_TEMP_DIR",
        str(Path(tempfile.gettempdir()) / "subtitle-tool-whisper"),
    )
).expanduser()
WHISPER_TEMP_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_AUDIO_SUFFIXES = {
    ".aac",
    ".flac",
    ".m4a",
    ".mp3",
    ".mp4",
    ".ogg",
    ".opus",
    ".wav",
    ".webm",
    ".wma",
}

torch.set_num_threads(WHISPER_THREADS)

app = FastAPI(title="Whisper API", version="2.0.0")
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

model = None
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


def to_simplified_chinese(text: str) -> str:
    if HAS_OPENCC and cc is not None:
        try:
            return cc.convert(text)
        except Exception:
            return text
    return text


def is_silent_segment(text: str) -> bool:
    if not text or not text.strip():
        return True
    cleaned = re.sub(r"[\s\d\.\,\-\!\?\，\。\、\；\：\"\'\(\)\（\）]+", "", text)
    if len(cleaned) <= 1:
        return True
    filler_words = {"嗯", "啊", "呃", "额", "唔", "噢", "哦", "哈", "嘿", "嘘", "嗯嗯", "啊啊"}
    return cleaned in filler_words


def detect_non_chinese(text: str):
    chinese_chars = re.findall(r"[\u4e00-\u9fff]", text)
    total_chars = len(re.findall(r"[\u4e00-\u9fff\w]", text))
    if total_chars == 0:
        return None, 0.0
    non_chinese_ratio = 1 - (len(chinese_chars) / total_chars)
    if non_chinese_ratio > 0.5:
        latin_chars = re.findall(
            r"[a-zA-ZàâäéèêëïîôùûüÿçœæÀÂÄÉÈÊËÏÎÔÙÛÜŸÇŒÆ]+",
            text,
        )
        if latin_chars:
            language = "fr" if any(char in text for char in "àâäéèêëïîôùûüÿçœæ") else "en"
            return language, non_chinese_ratio
    return None, non_chinese_ratio


def safe_audio_suffix(filename: Optional[str]) -> str:
    suffix = Path(filename or "audio.wav").suffix.lower()
    if suffix not in ALLOWED_AUDIO_SUFFIXES:
        raise HTTPException(status_code=415, detail=f"不支持的音频格式: {suffix or '无扩展名'}")
    return suffix


def copy_upload_to_path(source: BinaryIO, destination: Path, max_bytes: int) -> int:
    """按块复制上传文件；超过限制时立即终止并删除半成品。"""
    source.seek(0)
    total = 0
    try:
        with destination.open("xb") as output:
            while True:
                chunk = source.read(WHISPER_CHUNK_BYTES)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"音频文件超过 {WHISPER_MAX_UPLOAD_MB} MB 限制",
                    )
                output.write(chunk)
        if total == 0:
            raise HTTPException(status_code=400, detail="上传的音频文件为空")
        return total
    except Exception:
        destination.unlink(missing_ok=True)
        raise


def run_inference(audio_path: Path, language: Optional[str]):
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


def normalize_segments(result: dict) -> list[dict]:
    segments: list[dict] = []
    for index, segment in enumerate(result.get("segments", [])):
        text = str(segment.get("text", "")).strip()
        if is_silent_segment(text):
            continue
        text = to_simplified_chinese(text)
        detected_language, _ = detect_non_chinese(text)
        normalized = {
            "id": f"sub-{segment.get('id', index)}",
            "startTime": round(float(segment.get("start", 0)), 2),
            "endTime": round(float(segment.get("end", 0)), 2),
            "sourceText": text,
            "status": "raw",
        }
        if normalized["endTime"] < normalized["startTime"]:
            raise RuntimeError(f"Whisper 返回非法时间轴: {normalized['id']}")
        if detected_language:
            normalized["detectedLanguage"] = detected_language
            normalized["needsTranslation"] = True
        segments.append(normalized)
    return segments


async def transcribe_upload(
    audio: UploadFile,
    language: Optional[str],
    orientation: Optional[str],
):
    capability = capability_state()
    if not capability["ready"]:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "WHISPER_UNAVAILABLE",
                "message": capability["reason"],
                "capability": capability,
            },
        )

    suffix = safe_audio_suffix(audio.filename)
    temp_path = WHISPER_TEMP_DIR / f"subtitle-tool-asr-{uuid.uuid4().hex}{suffix}"
    try:
        size = await asyncio.to_thread(
            copy_upload_to_path,
            audio.file,
            temp_path,
            WHISPER_MAX_UPLOAD_BYTES,
        )
        print(
            f"[Whisper] 接收文件={audio.filename}, size={size}, "
            f"language={language or 'auto'}, orientation={orientation or 'none'}"
        )
        result = await asyncio.to_thread(run_inference, temp_path, language)
        segments = normalize_segments(result)
        return {
            "success": True,
            "text": result.get("text", ""),
            "segments": segments,
            "language": result.get("language", language or "unknown"),
            "segmentation": "whisper_native",
            "requested_orientation": orientation,
            "model": WHISPER_MODEL,
        }
    except HTTPException:
        raise
    except Exception as error:
        print(f"[Whisper] 转写失败: {type(error).__name__}: {error}")
        raise HTTPException(status_code=500, detail=f"转写失败: {error}") from error
    finally:
        temp_path.unlink(missing_ok=True)


@app.on_event("startup")
async def startup_event():
    asyncio.create_task(asyncio.to_thread(load_model))


@app.get("/")
async def root():
    capability = capability_state()
    return {
        "message": "Whisper API 服务",
        "version": "2.0.0",
        "status": capability["status"],
        "ready": capability["ready"],
    }


@app.get("/health")
async def health():
    capability = capability_state()
    return {
        "status": capability["status"],
        "ready": capability["ready"],
        "capability": capability,
    }


@app.get("/ready")
async def ready():
    capability = capability_state()
    if not capability["ready"]:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "WHISPER_UNAVAILABLE",
                "message": capability["reason"],
                "capability": capability,
            },
        )
    return {"status": "ready", "capability": capability}


@app.get("/capabilities")
async def capabilities():
    capability = capability_state()
    return {capability["id"]: capability}


@app.post("/load-model")
async def load_model_endpoint():
    await asyncio.to_thread(load_model)
    capability = capability_state()
    if not capability["ready"]:
        raise HTTPException(status_code=503, detail=capability)
    return {"status": "ready", "capability": capability}


@app.post("/transcribe")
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


if __name__ == "__main__":
    import uvicorn

    print("=" * 60)
    print(
        f"Whisper API v2.0 | model={WHISPER_MODEL} | threads={WHISPER_THREADS} | "
        f"temp={WHISPER_TEMP_DIR}"
    )
    print("服务地址：http://localhost:19002")
    print("=" * 60)
    uvicorn.run(app, host="127.0.0.1", port=19002, reload=False)

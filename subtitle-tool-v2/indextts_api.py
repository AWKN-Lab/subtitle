#!/usr/bin/env python3
"""
IndexTTS2 API Service v2
零样本声音克隆 + 情感控制 TTS 服务
端口：9882

核心设计：
- /synthesize 返回 JSON {audio_path}，不返回音频流
- 全局 tts_lock 保证推理串行
- asyncio.to_thread 避免阻塞事件循环
- WAV 完整性校验
"""

import os
import sys
import uuid
import base64
import time
import wave
import gc
from pathlib import Path
from typing import List, Dict, Optional, Any
from functools import partial
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from fastapi.responses import FileResponse
import asyncio

INDEX_TTS_BASE = Path(__file__).parent.parent / "index-tts-250908" / "index-tts"
sys.path.insert(0, str(INDEX_TTS_BASE))

try:
    from indextts.infer_v2 import IndexTTS2
    MODEL_AVAILABLE = True
except Exception as e:
    print(f"[IndexTTS] 模型导入失败: {e}")
    MODEL_AVAILABLE = False

app = FastAPI(title="IndexTTS2 API Service", version="2.0")

OUTPUT_DIR = Path("output") / "tts"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

tts_engine = None
cloned_voices = {}
executor = ThreadPoolExecutor(max_workers=1)
tts_lock = asyncio.Lock()

SERVICE_STATE = {
    "ready": False,
    "busy": False,
    "current_job": None,
    "last_error": None,
}


class CloneVoiceRequest(BaseModel):
    ref_audio_b64: str
    prompt_text: str = ""
    voice_name: str = ""


class SynthesizeRequest(BaseModel):
    text: str
    voice_id: str = ""
    ref_audio_b64: str = ""
    emo_text: str = ""
    emo_vector: List[float] = []
    job_id: Optional[str] = None
    segment_id: Optional[str] = None
    speaker_id: Optional[str] = None
    output_path: Optional[str] = None


class SynthesizeBatchRequest(BaseModel):
    segments: List[Dict[str, Any]]
    voice_id: str = ""
    ref_audio_b64: str = ""
    async_mode: bool = False


def get_wav_duration(path: str) -> float:
    with wave.open(path, "rb") as wf:
        return wf.getnframes() / float(wf.getframerate())


def validate_wav(path: str) -> dict:
    if not os.path.exists(path):
        return {"ok": False, "error": "文件不存在", "file_size": 0, "duration": 0}

    file_size = os.path.getsize(path)
    if file_size < 1024:
        return {"ok": False, "error": f"音频文件过小，可能是错误 JSON，size={file_size}", "file_size": file_size, "duration": 0}

    try:
        duration = get_wav_duration(path)
    except Exception as e:
        return {"ok": False, "error": f"WAV 校验失败: {e}", "file_size": file_size, "duration": 0}

    if duration <= 0:
        return {"ok": False, "error": "音频时长异常", "file_size": file_size, "duration": duration}

    return {"ok": True, "error": "", "file_size": file_size, "duration": duration}


def clear_gpu_cache():
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:
        pass
    try:
        if tts_engine is not None:
            tts_engine.cache_spk_cond = None
            tts_engine.cache_emo_cond = None
            tts_engine.cache_spk_audio_prompt = None
            tts_engine.cache_emo_audio_prompt = None
            tts_engine.cache_s2mel_style = None
            tts_engine.cache_s2mel_prompt = None
            tts_engine.cache_mel = None
    except Exception:
        pass


def init_tts():
    global tts_engine
    if tts_engine is not None:
        return

    if not MODEL_AVAILABLE:
        raise Exception("IndexTTS2 模型不可用")

    try:
        index_tts_dir = Path(__file__).parent.parent / "index-tts-250908" / "index-tts"
        model_dir = index_tts_dir / "checkpoints"
        cfg_path = model_dir / "config.yaml"

        if not cfg_path.exists():
            raise Exception(f"配置文件不存在: {cfg_path}")

        glut_python_dir = index_tts_dir / ".glut"
        original_path = os.environ.get("PATH", "")
        glut_scripts = glut_python_dir / "Scripts"
        if glut_scripts.exists():
            os.environ["PATH"] = str(glut_scripts) + ";" + str(glut_python_dir) + ";" + original_path

        tts_engine = IndexTTS2(
            cfg_path=str(cfg_path),
            model_dir=str(model_dir),
            is_fp16=True,
            use_cuda_kernel=False
        )
        SERVICE_STATE["ready"] = True
        print("[IndexTTS] 引擎初始化成功")
    except Exception as e:
        SERVICE_STATE["last_error"] = str(e)
        print(f"[IndexTTS] 引擎初始化失败: {e}")
        raise


@app.get("/status")
async def status():
    try:
        init_tts()
    except Exception:
        pass

    return {
        "success": True,
        "ready": SERVICE_STATE["ready"],
        "busy": SERVICE_STATE["busy"],
        "current_job": SERVICE_STATE["current_job"],
        "last_error": SERVICE_STATE["last_error"],
        "cloned_voices": len(cloned_voices),
        "model_available": MODEL_AVAILABLE,
    }


@app.get("/voices")
async def get_voices():
    voices = []
    for voice_id, info in cloned_voices.items():
        voices.append({
            "id": voice_id,
            "name": info.get("name", voice_id),
            "type": "cloned"
        })
    return {"voices": voices}


@app.post("/clone-voice")
async def clone_voice(req: CloneVoiceRequest):
    try:
        init_tts()

        voice_id = str(uuid.uuid4())[:8]
        ref_audio_path = OUTPUT_DIR / f"ref_{voice_id}.wav"

        audio_data = base64.b64decode(req.ref_audio_b64)
        with open(ref_audio_path, "wb") as f:
            f.write(audio_data)

        cloned_voices[voice_id] = {
            "name": req.voice_name or f"克隆声音_{voice_id}",
            "ref_audio_path": str(ref_audio_path),
            "emo_vector": []
        }

        print(f"[IndexTTS] 声音克隆成功: {voice_id} -> {req.voice_name}")

        return {
            "success": True,
            "voice_id": voice_id,
            "voice_name": cloned_voices[voice_id]["name"],
        }
    except Exception as e:
        print(f"[IndexTTS] 克隆失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/synthesize")
async def synthesize(req: SynthesizeRequest):
    async with tts_lock:
        start_ts = time.time()

        job_id = req.job_id or "default_job"
        segment_id = req.segment_id or f"seg_{uuid.uuid4().hex[:8]}"
        speaker_id = req.speaker_id or "speaker"

        SERVICE_STATE["busy"] = True
        SERVICE_STATE["current_job"] = {
            "job_id": job_id,
            "segment_id": segment_id,
            "speaker_id": speaker_id,
        }
        SERVICE_STATE["last_error"] = None

        try:
            init_tts()

            if not req.text or not req.text.strip():
                raise ValueError("text 为空")

            if req.output_path:
                output_path = Path(req.output_path)
                output_path.parent.mkdir(parents=True, exist_ok=True)
            else:
                out_dir = OUTPUT_DIR / job_id
                out_dir.mkdir(parents=True, exist_ok=True)
                safe_speaker = str(speaker_id).replace("/", "_").replace("\\", "_")
                output_path = out_dir / f"{segment_id}_{safe_speaker}_{int(time.time() * 1000)}.wav"

            kwargs = {
                "text": req.text,
                "output_path": str(output_path)
            }

            if req.voice_id in cloned_voices:
                kwargs["spk_audio_prompt"] = cloned_voices[req.voice_id]["ref_audio_path"]
            elif req.ref_audio_b64:
                ref_path = OUTPUT_DIR / f"temp_ref_{uuid.uuid4()}.wav"
                audio_data = base64.b64decode(req.ref_audio_b64)
                with open(ref_path, "wb") as f:
                    f.write(audio_data)
                kwargs["spk_audio_prompt"] = str(ref_path)

            if req.emo_text:
                kwargs["use_emo_text"] = True
                kwargs["emo_text"] = req.emo_text
            elif req.emo_vector:
                kwargs["emo_vector"] = req.emo_vector

            infer_fn = partial(tts_engine.infer, **kwargs)
            await asyncio.get_event_loop().run_in_executor(executor, infer_fn)

            clear_gpu_cache()

            check = validate_wav(str(output_path))
            if not check["ok"]:
                raise RuntimeError(check["error"])

            return {
                "success": True,
                "job_id": job_id,
                "segment_id": segment_id,
                "speaker_id": speaker_id,
                "audio_path": str(output_path.resolve()),
                "file_size": check["file_size"],
                "duration": check["duration"],
                "elapsed_ms": int((time.time() - start_ts) * 1000),
            }

        except Exception as e:
            SERVICE_STATE["last_error"] = str(e)
            print(f"[IndexTTS] 合成失败: {e}")
            return {
                "success": False,
                "job_id": job_id,
                "segment_id": segment_id,
                "speaker_id": speaker_id,
                "audio_path": "",
                "error": str(e),
                "elapsed_ms": int((time.time() - start_ts) * 1000),
            }

        finally:
            clear_gpu_cache()
            SERVICE_STATE["busy"] = False
            SERVICE_STATE["current_job"] = None


@app.post("/synthesize-batch")
async def synthesize_batch(req: SynthesizeBatchRequest):
    async with tts_lock:
        try:
            init_tts()

            results = []
            ref_audio_path = None

            if req.voice_id in cloned_voices:
                ref_audio_path = cloned_voices[req.voice_id]["ref_audio_path"]
            elif req.ref_audio_b64:
                ref_path = OUTPUT_DIR / f"batch_ref_{uuid.uuid4()}.wav"
                audio_data = base64.b64decode(req.ref_audio_b64)
                with open(ref_path, "wb") as f:
                    f.write(audio_data)
                ref_audio_path = str(ref_path)

            for i, segment in enumerate(req.segments):
                text = segment.get("text", "")
                if not text:
                    continue

                output_path = OUTPUT_DIR / f"batch_{i}_{uuid.uuid4().hex[:8]}.wav"

                kwargs = {
                    "spk_audio_prompt": ref_audio_path,
                    "text": text,
                    "output_path": str(output_path)
                }

                if "emo_text" in segment:
                    kwargs["use_emo_text"] = True
                    kwargs["emo_text"] = segment["emo_text"]

                infer_fn = partial(tts_engine.infer, **kwargs)
                await asyncio.get_event_loop().run_in_executor(executor, infer_fn)

                check = validate_wav(str(output_path))

                results.append({
                    "index": i,
                    "text": text,
                    "audio_path": str(output_path),
                    "filename": output_path.name,
                    "success": check["ok"],
                    "file_size": check["file_size"],
                    "duration": check["duration"],
                    "error": check["error"] if not check["ok"] else "",
                })

            return {"success": True, "results": results}

        except Exception as e:
            print(f"[IndexTTS] 批量合成失败: {e}")
            raise HTTPException(status_code=500, detail=str(e))


@app.get("/download")
async def download_audio(path: str):
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="文件不存在")

    check = validate_wav(path)
    if not check["ok"]:
        raise HTTPException(status_code=400, detail=check["error"])

    return FileResponse(
        path,
        media_type="audio/wav",
        filename=os.path.basename(path),
    )


@app.delete("/voice/{voice_id}")
async def delete_voice(voice_id: str):
    if voice_id in cloned_voices:
        ref_path = cloned_voices[voice_id].get("ref_audio_path")
        if ref_path and os.path.exists(ref_path):
            os.remove(ref_path)
        del cloned_voices[voice_id]
        return {"success": True}
    raise HTTPException(status_code=404, detail="声音不存在")


if __name__ == "__main__":
    import uvicorn

    os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

    print("=" * 60)
    print("IndexTTS2 API Service v2")
    print("端口: 9882")
    print("模型路径:", Path(__file__).parent.parent / "index-tts-250908" / "index-tts" / "checkpoints")
    print("=" * 60 + "\n")

    print("[IndexTTS] 服务已启动，模型将在首次请求时加载")
    uvicorn.run(app, host="0.0.0.0", port=9882)

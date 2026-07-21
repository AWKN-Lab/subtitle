"""
说话人识别服务 v2.0
基于 SoniTranslate 的最佳实践，集成 WhisperX + pyannote.audio
支持真实多人说话人识别和 word-level speaker 分配
"""

import os
import gc
import uuid
import asyncio
import tempfile
from pathlib import Path
from typing import Optional, Dict, List, Tuple
from fastapi import FastAPI, UploadFile, File, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import torch

# 尝试导入 pyannote.audio 和 whisperx
PYANNOTE_AVAILABLE = False
WHISPERX_AVAILABLE = False
Pipeline = None
whisperx = None

try:
    import whisperx
    WHISPERX_AVAILABLE = True
    print("[WhisperX] WhisperX 已导入")
except ImportError:
    print("[WhisperX] whisperx 未安装")

try:
    from pyannote.audio import Pipeline
    PYANNOTE_AVAILABLE = True
    print("[pyannote] pyannote.audio 已导入")
except ImportError:
    print("[pyannote] pyannote.audio 未安装，说话人识别能力不可用")

app = FastAPI(title="Speaker Diarization API v2", version="2.1.0")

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

# 全局变量
diarize_pipeline = None
whisper_model = None
align_model = None
pipeline_loaded = False
whisperx_loaded = False
diarize_load_error: Optional[str] = None
whisperx_load_error: Optional[str] = None
temp_dir = Path(os.getenv("SPEAKER_TEMP_DIR", str(Path(tempfile.gettempdir()) / "subtitle-tool-speaker")))
temp_dir.mkdir(parents=True, exist_ok=True)

# 配置
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
COMPUTE_TYPE = "float16" if torch.cuda.is_available() else "int8"

class DiarizationResult(BaseModel):
    success: bool
    speakers: list
    segments: list
    total_speakers: int

class AudioUrlRequest(BaseModel):
    audio_url: str
    min_speakers: int = 1
    max_speakers: int = 5

class WordLevelSegment(BaseModel):
    word: str
    start: float
    end: float
    speaker: Optional[str] = None

class SegmentWithSpeaker(BaseModel):
    start: float
    end: float
    text: str
    speaker: str
    words: List[WordLevelSegment] = []

def get_hf_token() -> Optional[str]:
    """获取 HuggingFace token"""
    return os.getenv("HUGGING_FACE_TOKEN") or os.getenv("HF_TOKEN")

def load_diarize_pipeline():
    """加载 pyannote 模型；失败时记录真实原因，不生成模拟结果。"""
    global diarize_pipeline, pipeline_loaded, diarize_load_error

    if pipeline_loaded and diarize_pipeline is not None:
        return diarize_pipeline
    if not PYANNOTE_AVAILABLE:
        diarize_load_error = "pyannote.audio 未安装"
        pipeline_loaded = False
        return None

    token = get_hf_token()
    if not token:
        diarize_load_error = "未设置 HF_TOKEN 或 HUGGING_FACE_TOKEN"
        pipeline_loaded = False
        return None

    model_id = os.getenv("PYANNOTE_MODEL_ID", "pyannote/speaker-diarization-3.1")
    try:
        print(f"正在加载 pyannote 模型: {model_id}")
        try:
            diarize_pipeline = Pipeline.from_pretrained(model_id, token=token)
        except TypeError:
            diarize_pipeline = Pipeline.from_pretrained(model_id, use_auth_token=token)
        diarize_pipeline.to(torch.device(DEVICE))
        pipeline_loaded = True
        diarize_load_error = None
        print("pyannote 说话人识别模型加载完成")
    except Exception as error:
        diarize_pipeline = None
        pipeline_loaded = False
        diarize_load_error = f"模型加载失败: {type(error).__name__}: {error}"
        print(diarize_load_error)
    return diarize_pipeline

def load_whisperx_models():
    """按需加载 WhisperX；失败状态进入能力注册表。"""
    global whisper_model, align_model, whisperx_loaded, whisperx_load_error

    if whisperx_loaded:
        return True
    if not WHISPERX_AVAILABLE:
        whisperx_load_error = "whisperx 未安装"
        return False
    if not get_hf_token():
        whisperx_load_error = "未设置 HF_TOKEN 或 HUGGING_FACE_TOKEN"
        return False

    try:
        print("正在加载 WhisperX 模型")
        whisper_model = whisperx.load_model(
            os.getenv("WHISPERX_MODEL", "large-v3"),
            device=DEVICE,
            compute_type=COMPUTE_TYPE,
        )
        align_model, _ = whisperx.load_align_model(
            language_code=os.getenv("WHISPERX_ALIGN_LANGUAGE", "zh"),
            device=DEVICE,
        )
        whisperx_loaded = True
        whisperx_load_error = None
        return True
    except TypeError:
        try:
            align_model, _ = whisperx.load_align_model(language="zh", device=DEVICE)
            whisperx_loaded = whisper_model is not None
            whisperx_load_error = None if whisperx_loaded else "WhisperX 模型未加载"
            return whisperx_loaded
        except Exception as error:
            whisperx_load_error = f"模型加载失败: {type(error).__name__}: {error}"
            whisperx_loaded = False
            return False
    except Exception as error:
        whisperx_load_error = f"模型加载失败: {type(error).__name__}: {error}"
        whisperx_loaded = False
        return False

def assign_word_speakers_pyannote(diarize_segments, whisper_result):
    """
    使用 pyannote 的 diarization 结果为 WhisperX 的 word-level 结果分配 speaker

    基于 SoniTranslate 的实现:
    - diarize_segments: pyannote 的 diarization 结果
    - whisper_result: WhisperX 识别结果（word-level）
    """
    if whisper_result is None or "segments" not in whisper_result:
        return whisper_result

    try:
        # 使用 whisperx.assign_word_speakers 分配 speaker
        result_diarize = whisperx.assign_word_speakers(diarize_segments, whisper_result)

        missing_speaker_count = sum(
            1
            for segment in result_diarize.get("segments", [])
            if not segment.get("speaker")
        )
        if missing_speaker_count:
            raise RuntimeError(
                f"WhisperX 返回 {missing_speaker_count} 个缺少说话人标签的片段"
            )

        return result_diarize
    except Exception as error:
        raise RuntimeError(f"WhisperX 说话人分配失败: {error}") from error

def reencode_speakers(result: Dict) -> Dict:
    """
    将 pyannote 的原始 speaker 标签（如 SPEAKER_00, SPEAKER_01）重新编码为连续的 SPEAKER_XX 格式

    基于 SoniTranslate 的 reencode_speakers 函数
    """
    speaker_mapping = {}
    counter = 0

    for segment in result.get("segments", []):
        old_speaker = segment.get("speaker")
        if not old_speaker:
            raise RuntimeError("说话人片段缺少 speaker 标签")
        if old_speaker not in speaker_mapping:
            speaker_mapping[old_speaker] = f"SPEAKER_{counter:02d}"
            counter += 1
        segment["speaker"] = speaker_mapping[old_speaker]

    return result

def get_capability_state() -> Dict:
    if pipeline_loaded and diarize_pipeline is not None:
        state = "ready"
        reason = None
    elif not PYANNOTE_AVAILABLE:
        state = "dependency_missing"
        reason = diarize_load_error or "pyannote.audio 未安装"
    elif not get_hf_token():
        state = "configuration_missing"
        reason = diarize_load_error or "未配置 Hugging Face 令牌"
    elif diarize_load_error:
        state = "model_error"
        reason = diarize_load_error
    else:
        state = "loading"
        reason = "模型正在加载"

    return {
        "id": "diarization.pyannote",
        "status": state,
        "ready": state == "ready",
        "reason": reason,
        "device": DEVICE,
        "model": os.getenv("PYANNOTE_MODEL_ID", "pyannote/speaker-diarization-3.1"),
        "data_leaves_device": False,
        "whisperx": {
            "available": WHISPERX_AVAILABLE,
            "loaded": whisperx_loaded,
            "reason": whisperx_load_error,
        },
    }


@app.on_event("startup")
async def startup_event():
    """启动后在线程中加载模型，避免阻塞事件循环。"""
    asyncio.create_task(asyncio.to_thread(load_diarize_pipeline))
    asyncio.create_task(asyncio.to_thread(load_whisperx_models))


@app.get("/")
async def root():
    capability = get_capability_state()
    return {
        "message": "Speaker Diarization API v2.1",
        "status": capability["status"],
        "ready": capability["ready"],
    }


@app.get("/health")
async def health():
    capability = get_capability_state()
    return {
        "status": "ready" if capability["ready"] else capability["status"],
        "ready": capability["ready"],
        "capability": capability,
    }


@app.get("/ready")
async def ready():
    capability = get_capability_state()
    if not capability["ready"]:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "DIARIZATION_UNAVAILABLE",
                "message": capability["reason"],
                "capability": capability,
            },
        )
    return {"status": "ready", "capability": capability}


@app.get("/capabilities")
async def capabilities():
    capability = get_capability_state()
    return {capability["id"]: capability}

@app.post("/diarize", response_model=DiarizationResult)
async def diarize(
    audio: UploadFile = File(...),
    min_speakers: int = Query(1, ge=1, le=12),
    max_speakers: int = Query(5, ge=1, le=12)
):
    """
    说话人识别 v2 - 使用 WhisperX + pyannote 进行精确说话人分离

    支持：
    - Word-level speaker 分配
    - 多说话人识别（最多 12 个）
    - 自动 speaker 标签重编码
    """
    global diarize_pipeline, whisper_model, align_model

    if min_speakers > max_speakers:
        raise HTTPException(status_code=422, detail="min_speakers 不能大于 max_speakers")
    if not pipeline_loaded:
        await asyncio.to_thread(load_diarize_pipeline)
    capability = get_capability_state()
    if not capability["ready"]:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "DIARIZATION_UNAVAILABLE",
                "message": capability["reason"],
                "capability": capability,
            },
        )

    file_id = str(uuid.uuid4())
    file_ext = Path(audio.filename or "audio.wav").suffix or ".wav"
    temp_path = temp_dir / f"diarize_{file_id}{file_ext}"

    try:
        # 保存上传的音频
        with open(temp_path, "wb") as f:
            f.write(await audio.read())

        # Step 1: 使用 WhisperX 进行语音识别（获取 word-level 时间戳）
        if whisperx_loaded and whisper_model is not None:
            print("[WhisperX] 进行语音识别...")
            audio_np = await asyncio.to_thread(whisperx.load_audio, temp_path)
            result = await asyncio.to_thread(whisper_model.transcribe, audio_np, language="zh", batch_size=16)

            # 对齐 word-level 时间戳
            if align_model is not None:
                result = await asyncio.to_thread(whisperx.align, result["segments"], align_model, audio_np, DEVICE)
            print(f"[WhisperX] 识别完成：{len(result.get('segments', []))} 个片段")
        else:
            print("[Warning] WhisperX 未加载，跳过识别")
            result = None

        # Step 2: 使用 pyannote 进行说话人识别
        print("[pyannote] 进行说话人识别...")
        diarize_segments = await asyncio.to_thread(
            diarize_pipeline,
            temp_path,
            min_speakers=min_speakers,
            max_speakers=max_speakers,
        )
        print(f"[pyannote] 说话人识别完成")

        # Step 3: 如果有 WhisperX 结果，分配 speaker 到 word-level
        if result is not None:
            result_diarize = assign_word_speakers_pyannote(diarize_segments, result)
            result_diarize = reencode_speakers(result_diarize)
        else:
            # 没有 WhisperX 结果，直接使用 pyannote 的结果
            segments = []
            speaker_map = {}
            for turn, _, original_speaker in diarize_segments.itertracks(yield_label=True):
                if original_speaker not in speaker_map:
                    speaker_map[original_speaker] = len(speaker_map)
                speaker_id = speaker_map[original_speaker]
                segments.append({
                    "speaker": f"SPEAKER_{speaker_id:02d}",
                    "start": round(turn.start, 2),
                    "end": round(turn.end, 2),
                    "text": "",
                    "words": [],
                })

            result_diarize = {"segments": segments}

        # 转换为响应格式
        speakers_list = []
        segments_list = []
        speaker_ids = set()

        for seg in result_diarize.get("segments", []):
            speaker = seg.get("speaker")
            if not speaker:
                raise RuntimeError("说话人识别结果缺少 speaker 标签")
            speaker_ids.add(speaker)
            segments_list.append({
                "speaker_id": int(speaker.split("_")[1]) if "_" in speaker else 0,
                "speaker": speaker,
                "start_time": round(seg.get("start", 0), 2),
                "end_time": round(seg.get("end", 0), 2),
                "text": seg.get("text", ""),
                "words": seg.get("words", [])
            })

        # 构建 speaker 列表
        for i, spk in enumerate(sorted(speaker_ids)):
            speakers_list.append({
                "id": i,
                "original_label": spk,
                "start_time": min([s["start_time"] for s in segments_list if s["speaker"] == spk], default=0),
                "end_time": max([s["end_time"] for s in segments_list if s["speaker"] == spk], default=0),
                "duration": 0
            })

        # 计算每个 speaker 的 duration
        for spk in speakers_list:
            spk["duration"] = spk["end_time"] - spk["start_time"]

        print(f"说话人识别完成：{len(speakers_list)} 个说话人，{len(segments_list)} 个片段")
        return DiarizationResult(
            success=True,
            speakers=speakers_list,
            segments=segments_list,
            total_speakers=len(speakers_list)
        )

    except Exception as e:
        print(f"说话人识别失败：{e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"说话人识别失败：{str(e)}")
    finally:
        if temp_path.exists():
            temp_path.unlink()
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

@app.post("/diarize-url", response_model=DiarizationResult)
async def diarize_url(request: AudioUrlRequest):
    """通过 URL 进行说话人识别；默认关闭，避免本地服务成为任意 URL 下载器。"""
    if os.getenv("ALLOW_REMOTE_AUDIO_URLS", "").lower() not in {"1", "true", "yes"}:
        raise HTTPException(
            status_code=403,
            detail={
                "code": "REMOTE_AUDIO_URL_DISABLED",
                "message": "远程音频 URL 功能默认关闭，请改用文件上传",
            },
        )
    if request.min_speakers > request.max_speakers:
        raise HTTPException(status_code=422, detail="min_speakers 不能大于 max_speakers")
    if not pipeline_loaded:
        await asyncio.to_thread(load_diarize_pipeline)
    capability = get_capability_state()
    if not capability["ready"]:
        raise HTTPException(
            status_code=503,
            detail={"code": "DIARIZATION_UNAVAILABLE", "message": capability["reason"]},
        )

    import requests
    file_id = str(uuid.uuid4())
    temp_path = temp_dir / f"diarize_url_{file_id}.wav"

    try:
        response = await asyncio.to_thread(requests.get, request.audio_url, timeout=60)
        response.raise_for_status()
        with open(temp_path, "wb") as f:
            f.write(response.content)

        diarize_segments = await asyncio.to_thread(
            diarize_pipeline,
            temp_path,
            min_speakers=request.min_speakers,
            max_speakers=request.max_speakers,
        )

        speakers = {}
        segments = []
        speaker_map = {}
        for turn, _, speaker in diarize_segments.itertracks(yield_label=True):
            if speaker not in speaker_map:
                sid = len(speaker_map)
                speaker_map[speaker] = sid
                speakers[sid] = {"id": sid, "original_label": speaker, "start_time": turn.start, "end_time": turn.end, "duration": turn.end - turn.start}
            else:
                sid = speaker_map[speaker]
                speakers[sid]["end_time"] = max(speakers[sid]["end_time"], turn.end)
                speakers[sid]["duration"] = speakers[sid]["end_time"] - speakers[sid]["start_time"]
            segments.append({"speaker_id": sid, "start_time": round(turn.start, 2), "end_time": round(turn.end, 2), "duration": round(turn.end - turn.start, 2)})

        speakers_list = list(speakers.values())
        return DiarizationResult(success=True, speakers=speakers_list, segments=segments, total_speakers=len(speakers_list))

    except Exception as e:
        print(f"说话人识别失败：{e}")
        raise HTTPException(status_code=500, detail=f"说话人识别失败：{str(e)}")
    finally:
        if temp_path.exists():
            temp_path.unlink()

@app.get("/models-status")
async def models_status():
    return get_capability_state()


@app.post("/load-models")
async def load_models():
    await asyncio.gather(
        asyncio.to_thread(load_diarize_pipeline),
        asyncio.to_thread(load_whisperx_models),
    )
    capability = get_capability_state()
    return {"ready": capability["ready"], "capability": capability}

if __name__ == "__main__":
    import uvicorn
    print("=" * 60)
    print(f"说话人识别服务 v2.0 | Device: {DEVICE}")
    print(f"pyannote.audio: {'已安装' if PYANNOTE_AVAILABLE else '未安装'}")
    print(f"WhisperX: {'已安装' if WHISPERX_AVAILABLE else '未安装'}")
    print(f"服务地址：http://localhost:19006")
    print("=" * 60)
    uvicorn.run(app, host="0.0.0.0", port=19006, reload=False)
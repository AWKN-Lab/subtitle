"""
时间适配服务 - 多级策略适配翻译文本时长
参考 ZastTranslate time_sync.py 实现

Level 1: LLM 强制简洁 (aggressive_cps=9 char/sec)
Level 2: 二次 LLM 精简（超长段再压缩 70%）
Level 3: TTS 双通道速度控制 (max 1.25x)
Level 4: fade-out 截断（作为安全网）

使用方法：
1. 运行：python time_sync.py
2. 服务地址：http://localhost:9003
"""

import os
import json
import logging
from typing import List, Dict, Optional, Any, Tuple
from dataclasses import dataclass
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import numpy as np

logger = logging.getLogger(__name__)

app = FastAPI(title="Time Sync API", version="1.0.0")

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

# ==================== 常量配置 ====================

# 字符速率（char/sec）- 用于估算翻译后文本时长
AGGRESSIVE_CPS = 9  # 强制简洁模式下的字符速率

# 速度控制
MAX_SPEED_FACTOR = 1.25  # 最大加速倍数
MIN_SPEED_FACTOR = 0.8   # 最小减速倍数

# 时长容差
TOLERANCE_TOO_LONG = 0.15  # 150ms，超过则认为太长
TOLERANCE_TOO_SHORT = 0.1  # 100ms，超过则认为太短

# 最小 segment 时长（忽略过短的段）
MIN_SEGMENT_DURATION = 0.3

# Fade-out 时间（用于截断时的平滑淡出）
FADE_OUT_DURATION = 0.08  # 80ms


# ==================== LLM 配置 ====================

class LLMConfig:
    KIMI_API_KEY = os.getenv("KIMI_API_KEY", "")
    KIMI_BASE_URL = "https://api.moonshot.cn/v1"
    KIMI_MODEL = "moonshot-v1-8k"

    MINIMAX_API_KEY = os.getenv("MINIMAX_API_KEY", "")
    MINIMAX_BASE_URL = "https://api.minimax.chat/v1"
    MINIMAX_MODEL = "MiniMax-Text-01"

    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    OPENAI_BASE_URL = "https://api.openai.com/v1"
    OPENAI_MODEL = "gpt-4o-mini"

    @classmethod
    def get_available_provider(cls) -> Optional[str]:
        if cls.KIMI_API_KEY:
            return "kimi"
        if cls.MINIMAX_API_KEY:
            return "minimax"
        if cls.OPENAI_API_KEY:
            return "openai"
        return None

llm_config = LLMConfig()


# ==================== 数据模型 ====================

class Segment(BaseModel):
    """字幕段"""
    id: str
    start: float
    end: float
    duration: float
    text: str
    max_chars: Optional[int] = None  # 可选的最大字符数限制

class AdaptTimingRequest(BaseModel):
    """时间适配请求"""
    segments: List[Segment]
    target_lang: str = "en"
    tts_engine: str = "edge"  # edge / piper / minimax

class AdaptTimingResponse(BaseModel):
    """时间适配响应"""
    success: bool
    segments: List[Dict[str, Any]]
    provider: str


# ==================== 核心逻辑 ====================

def compute_effective_durations(segments: List[Dict]) -> List[Dict]:
    """
    计算每个 segment 的有效时长（考虑全局间隙）

    策略：
    1. 如果下一个 segment 有间隙，可以借用
    2. 如果当前 segment 太短，最小使用 strict_duration
    3. 避免"前面太紧但后面很空"的问题
    """
    for i, seg in enumerate(segments):
        strict_duration = seg["duration"]

        # 计算与下一个 segment 的间隙
        if i + 1 < len(segments):
            gap_1 = segments[i + 1]["start"] - seg["end"]
            # 如果下一个 segment 也有空间，可以再借用
            next_duration = segments[i + 1]["end"] - segments[i + 1]["start"]
            next_min_needed = next_duration * 0.5  # 假设下一个 segment 至少需要 50% 的时长
            next_slack = next_duration - next_min_needed
            available = max(0, gap_1 + next_slack)
        else:
            gap_1 = 0
            available = 0

        # effective_duration 至少是 strict_duration，最多可以借用后续间隙
        seg["effective_duration"] = strict_duration + min(available, strict_duration * 0.2)
        seg["gap_after"] = gap_1

    return segments


def calculate_target_chars(duration: float, cps: float = AGGRESSIVE_CPS) -> int:
    """根据时长计算目标字符数"""
    return int(duration * cps)


def llm_shorten_text(text: str, max_chars: int, target_lang: str) -> str:
    """使用 LLM 精简文本到目标长度"""
    import requests

    provider = llm_config.get_available_provider()
    if not provider:
        return text[:max_chars]  # 回退到简单截断

    lang_names = {
        "en": "English", "zh": "Chinese", "ja": "Japanese", "ko": "Korean",
        "vi": "Vietnamese", "th": "Thai", "fr": "French", "de": "German",
        "es": "Spanish", "pt": "Portuguese", "ru": "Russian"
    }
    lang_name = lang_names.get(target_lang, target_lang)

    prompt = f"""将以下{lang_name}文本精简到 {max_chars} 个字符以内。

要求：
- 保留核心意思
- 去除冗余表达
- 口语化
- 可以使用缩写

原文：{text}

精简后（不超过 {max_chars} 字符）："""

    headers = {"Content-Type": "application/json"}

    if provider == "kimi":
        url = f"{llm_config.KIMI_BASE_URL}/chat/completions"
        headers["Authorization"] = f"Bearer {llm_config.KIMI_API_KEY}"
        model = llm_config.KIMI_MODEL
    elif provider == "minimax":
        url = f"{llm_config.MINIMAX_BASE_URL}/text/chatcompletion_v2"
        headers["Authorization"] = f"Bearer {llm_config.MINIMAX_API_KEY}"
        model = llm_config.MINIMAX_MODEL
    else:
        url = f"{llm_config.OPENAI_BASE_URL}/chat/completions"
        headers["Authorization"] = f"Bearer {llm_config.OPENAI_API_KEY}"
        model = llm_config.OPENAI_MODEL

    try:
        response = requests.post(
            url,
            headers=headers,
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": "你是一个专业的翻译助手。"},
                    {"role": "user", "content": prompt}
                ],
                "temperature": 0.3,
                "max_tokens": 500,
            },
            timeout=30
        )
        result = response.json()
        shortened = result["choices"][0]["message"]["content"].strip()
        return shortened if shortened else text[:max_chars]
    except Exception as e:
        logger.warning(f"[TimeSync] LLM 精简失败: {e}")
        return text[:max_chars]


def apply_fadeout(audio_samples: np.ndarray, sr: int, fade_duration: float = FADE_OUT_DURATION) -> np.ndarray:
    """应用淡出效果"""
    fade_samples = int(fade_duration * sr)
    if len(audio_samples) < fade_samples:
        return audio_samples

    fade = np.linspace(1.0, 0.0, fade_samples, dtype=np.float32)
    audio_samples[-fade_samples:] *= fade
    return audio_samples


def sync_segment_timing(
    text: str,
    original_duration: float,
    target_duration: float,
    target_lang: str,
    tts_engine: str = "edge"
) -> Dict[str, Any]:
    """
    同步单个 segment 的时长

    返回:
    {
        "text": str,           # 最终文本
        "duration": float,     # 最终时长
        "speed_factor": float, # 速度因子
        "overflow": float,     # 超出量（负数表示不足）
        "method": str,         # 采用的方法
    }
    """

    # Step 1: 计算目标字符数
    target_chars = calculate_target_chars(target_duration)

    # Step 2: 如果文本太长，尝试 LLM 精简
    current_text = text
    if len(text) > target_chars:
        current_text = llm_shorten_text(text, int(target_chars * 0.9), target_lang)

    # Step 3: 估算当前文本在目标语速下的时长
    estimated_cps = len(current_text) / original_duration if original_duration > 0 else AGGRESSIVE_CPS
    estimated_duration = len(current_text) / estimated_cps if estimated_cps > 0 else original_duration

    # Step 4: 如果仍然超出，应用速度控制
    speed_factor = 1.0
    final_duration = estimated_duration
    overflow = final_duration - target_duration
    method = "original"

    if overflow > TOLERANCE_TOO_LONG:
        # 需要加速
        required_speed = estimated_duration / target_duration
        speed_factor = min(required_speed, MAX_SPEED_FACTOR)

        if speed_factor > 1.02:  # 只有当需要明显加速时才应用
            method = f"speed_up_{speed_factor:.2f}x"
            final_duration = estimated_duration / speed_factor
            overflow = final_duration - target_duration

    # Step 5: 如果仍然超出（超过容差），应用 fade-out 截断
    if overflow > TOLERANCE_TOO_LONG:
        method = f"{method}+fadeout"
        final_duration = target_duration
        overflow = 0  # 截断后正好等于目标时长

    # Step 6: 如果时长不足（负数 overflow），记录但不做处理
    if overflow < -TOLERANCE_TOO_SHORT:
        method = f"{method}+padding"
        final_duration = target_duration  # 保持目标时长，静音填充

    return {
        "text": current_text,
        "duration": final_duration,
        "speed_factor": speed_factor,
        "overflow": overflow,
        "method": method,
        "target_chars": target_chars,
    }


# ==================== 批量处理 ====================

def adapt_timing_batch(
    segments: List[Dict],
    target_lang: str,
    tts_engine: str = "edge"
) -> List[Dict]:
    """批量处理时间适配"""

    # Step 1: 计算 effective durations
    segments = compute_effective_durations(segments)

    # Step 2: 逐个 segment 处理
    results = []
    for seg in segments:
        result = sync_segment_timing(
            text=seg.get("text", ""),
            original_duration=seg.get("duration", seg.get("end", 0) - seg.get("start", 0)),
            target_duration=seg.get("effective_duration", seg.get("duration", 0)),
            target_lang=target_lang,
            tts_engine=tts_engine,
        )

        results.append({
            "id": seg.get("id", ""),
            "start": seg.get("start", 0),
            "end": seg.get("end", 0),
            "text": result["text"],
            "duration": result["duration"],
            "speed_factor": result["speed_factor"],
            "method": result["method"],
            "overflow": result["overflow"],
        })

    return results


# ==================== API 端点 ====================

@app.get("/")
async def root():
    """服务信息"""
    provider = llm_config.get_available_provider()
    return {
        "service": "Time Sync API",
        "version": "1.0.0",
        "llm_provider": provider or "none",
        "status": "running" if provider else "limited",
    }


@app.get("/health")
async def health():
    """健康检查"""
    provider = llm_config.get_available_provider()
    return {
        "status": "healthy" if provider else "degraded",
        "llm_provider": provider or "none",
        "config": {
            "aggressive_cps": AGGRESSIVE_CPS,
            "max_speed_factor": MAX_SPEED_FACTOR,
            "tolerance_too_long": TOLERANCE_TOO_LONG,
        }
    }


@app.post("/adapt-timing")
async def adapt_timing(req: AdaptTimingRequest):
    """
    时间适配接口

    输入:
    - segments: [{ "id": "1", "start": 0.0, "end": 2.5, "duration": 2.5, "text": "Hello" }, ...]
    - target_lang: 目标语言
    - tts_engine: TTS 引擎 (edge / piper / minimax)

    输出:
    - segments: [{ "id": "1", "text": "...", "duration": 2.3, "speed_factor": 1.1, "method": "..." }, ...]
    """
    try:
        provider = llm_config.get_available_provider()

        if not req.segments:
            return AdaptTimingResponse(success=True, segments=[], provider=provider or "none")

        # 转换输入格式
        input_segments = []
        for seg in req.segments:
            input_segments.append({
                "id": seg.id,
                "start": seg.start,
                "end": seg.end,
                "duration": seg.duration,
                "text": seg.text,
            })

        # 执行时间适配
        results = adapt_timing_batch(input_segments, req.target_lang, req.tts_engine)

        return AdaptTimingResponse(
            success=True,
            segments=results,
            provider=provider or "none"
        )

    except Exception as e:
        logger.error(f"[TimeSync] 时间适配失败: {str(e)}")
        raise HTTPException(status_code=500, detail=f"时间适配失败: {str(e)}")


@app.post("/calculate-effective-durations")
async def calculate_effective_durations_api(segments: List[Dict]):
    """
    仅计算 effective durations，不做文本精简

    用于预览时间轴调整
    """
    try:
        results = compute_effective_durations(segments)
        return {"success": True, "segments": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ==================== 启动 ====================

if __name__ == "__main__":
    import uvicorn

    provider = llm_config.get_available_provider()
    print("=" * 60)
    print("Time Sync API - 时间适配服务")
    print("=" * 60)
    print(f"服务地址：http://localhost:9003")
    print(f"LLM 提供者：{provider or '无 (将使用简单截断)'}")
    print(f"AGGRESSIVE_CPS: {AGGRESSIVE_CPS} char/sec")
    print(f"MAX_SPEED_FACTOR: {MAX_SPEED_FACTOR}x")
    print("=" * 60)

    uvicorn.run(app, host="0.0.0.0", port=9003, reload=False)
"""
字幕智能切割服务 - NLP + LLM 语义断句
在标点断句基础上，使用 LLM 对超长段落进行语义切割

使用方法：
1. 运行：python subtitle_split.py
2. 服务地址：http://localhost:9004
"""

import os
import re
import logging
from typing import List, Dict, Optional, Any
from dataclasses import dataclass
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import requests

logger = logging.getLogger(__name__)

app = FastAPI(title="Subtitle Split API", version="1.0.0")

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

# ==================== 语言配置 ====================

LANGUAGE_NAMES = {
    "en": "English", "zh": "Chinese", "ja": "Japanese", "ko": "Korean",
    "vi": "Vietnamese", "th": "Thai", "id": "Indonesian", "ms": "Malay",
    "fil": "Filipino", "ru": "Russian", "fr": "French", "de": "German",
    "es": "Spanish", "pt": "Portuguese", "it": "Italian", "hi": "Hindi",
}

# ==================== 数据模型 ====================

class WordLevelSegment(BaseModel):
    """词级字幕段（WhisperX 输出）"""
    word: str
    start: float
    end: float

class Segment(BaseModel):
    """字幕段"""
    id: str
    start: float
    end: float
    text: str
    words: Optional[List[WordLevelSegment]] = None  # 可选的词级数据

class SplitRequest(BaseModel):
    """智能切割请求"""
    segments: List[Segment]
    source_lang: str = "zh"
    max_chars_per_segment: int = 20  # 每段最大字符数

class SplitResponse(BaseModel):
    """智能切割响应"""
    success: bool
    segments: List[Dict[str, Any]]
    provider: str
    split_count: int  # 切割的段落数


# ==================== 核心逻辑 ====================

def split_by_punctuation(text: str, max_chars: int = 20) -> List[str]:
    """
    基于标点符号断句（继承 whisper_api.py 的逻辑）
    """
    punct_pattern = re.compile(r'[，。！？、；：,\.!?;:]+')
    parts = []
    current = ""
    i = 0

    while i < len(text):
        char = text[i]
        current += char

        is_punct = punct_pattern.search(char)

        if is_punct:
            if current.strip():
                parts.append(current.strip())
            current = ""
        elif len(current) >= max_chars:
            found_punct = False
            for j in range(i + 1, len(text)):
                if punct_pattern.search(text[j]):
                    found_punct = True
                    break

            if found_punct:
                if current[:-1].strip():
                    parts.append(current[:-1].strip())
                current = ""
            else:
                if current.strip():
                    parts.append(current.strip())
                current = ""

        i += 1

    if current.strip():
        parts.append(current.strip())

    return parts if parts else [text]


def split_by_word_timing(
    words: List[Dict[str, Any]],
    max_chars: int = 20,
    min_gap: float = 0.3
) -> List[Dict[str, Any]]:
    """
    基于 WhisperX 词级时间戳断句（参考 VideoLingo split_lines.py）

    策略：
    1. 词间 gaps >= 0.3s 视为句子边界
    2. 标点本身单独成段
    3. 超长段落按字符数截断

    Args:
        words: WhisperX word-level 列表 [{word, start, end}, ...]
        max_chars: 每段最大字符数
        min_gap: 句子边界最小间隔（秒）

    Returns:
        断句后的片段 [{start, end, text, words}, ...]
    """
    if not words:
        return []

    segments = []
    current_text = ""
    current_words = []
    current_start = words[0]["start"]
    last_end = words[0]["end"]

    for i, w in enumerate(words):
        word = w.get("word", "")
        start = w.get("start", 0)
        end = w.get("end", start + 0.5)

        # 检测词间间隔（句子边界）
        gap = start - last_end
        is_sentence_boundary = gap >= min_gap

        # 检测标点词
        is_punct = len(word) == 1 and re.match(r'^[,.!?;:\s。！？、；：]+$', word)

        current_text += word
        current_words.append(w)

        # 句子边界：间隔足够大 或 遇到句号/问号/感叹号
        if is_sentence_boundary or (is_punct and current_text.strip()):
            # 保存当前段
            if current_text.strip():
                segments.append({
                    "start": round(current_start, 2),
                    "end": round(last_end, 2),
                    "text": current_text.strip(),
                    "words": current_words.copy(),
                    "word_count": len(current_words)
                })

            # 重置
            current_text = "" if is_punct else word
            current_words = [] if is_punct else [w]
            current_start = start if not is_punct else start
            last_end = end

        # 超长段落：按字符数截断
        elif len(current_text) > max_chars * 2:
            # 找到合适断点（标点或中点）
            mid_point = len(current_words) // 2
            split_at = mid_point

            for j in range(mid_point, len(current_words)):
                if re.match(r'^[,.!?;:\s。！？、；：]+$', current_words[j].get("word", "")):
                    split_at = j + 1
                    break

            # 保存前半
            if current_text[:sum(len(w.get("word", "")) for w in current_words[:split_at])].strip():
                seg_start = current_words[0]["start"]
                seg_end = current_words[split_at - 1]["end"]
                seg_text = "".join(w.get("word", "") for w in current_words[:split_at]).strip()
                if seg_text:
                    segments.append({
                        "start": round(seg_start, 2),
                        "end": round(seg_end, 2),
                        "text": seg_text,
                        "words": current_words[:split_at],
                        "word_count": split_at
                    })

            # 重置后半
            current_words = current_words[split_at:]
            current_text = "".join(w.get("word", "") for w in current_words)
            current_start = current_words[0]["start"] if current_words else start
            last_end = current_words[-1]["end"] if current_words else end

        else:
            last_end = end

    # 保存最后一段
    if current_text.strip() and current_words:
        segments.append({
            "start": round(current_start, 2),
            "end": round(last_end, 2),
            "text": current_text.strip(),
            "words": current_words,
            "word_count": len(current_words)
        })

    return segments


def split_long_segments_llm(segments: List[Dict], max_chars: int, target_lang: str) -> List[Dict]:
    """
    使用 LLM 对超长段落进行语义切割

    策略：
    1. 识别超过 max_chars 的段落
    2. 对每个超长段落，使用 LLM 进行语义断句
    3. 保持时间戳按比例分配
    """
    provider = llm_config.get_available_provider()
    if not provider:
        # 没有 LLM，回退到简单截断
        return split_segments_simple(segments, max_chars)

    lang_name = LANGUAGE_NAMES.get(target_lang, target_lang)

    # 构建 Prompt
    segments_text = "\n".join([
        f"[{i}] {seg['text']}" for i, seg in enumerate(segments) if len(seg.get("text", "")) > max_chars
    ])

    prompt = f"""你是一个专业的翻译助手。请将以下超过 {max_chars} 字符的句子进行语义断句。

要求：
- 每个短句不超过 {max_chars} 字符
- 保持原意完整
- 句子边界清晰，适合作为字幕
- 输出 JSON 格式：{{"原编号": ["短句1", "短句2", ...], ...}}

{segments_text}

请断句并输出 JSON："""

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
                    {"role": "system", "content": f"你是一个专业的{lang_name}翻译助手。"},
                    {"role": "user", "content": prompt}
                ],
                "temperature": 0.3,
                "max_tokens": 4000,
            },
            timeout=60
        )
        result = response.json()
        split_result = result["choices"][0]["message"]["content"].strip()

        # 解析 JSON
        import json
        if "```json" in split_result:
            start = split_result.find("```json") + 7
            end = split_result.find("```", start)
            split_result = split_result[start:end]
        elif "```" in split_result:
            start = split_result.find("```") + 3
            end = split_result.find("```", start)
            split_result = split_result[start:end]

        splits = json.loads(split_result.strip())
        return splits
    except Exception as e:
        logger.warning(f"[SubtitleSplit] LLM 断句失败: {e}")
        return {}


def split_segments_simple(segments: List[Dict], max_chars: int) -> List[Dict]:
    """
    简单断句（无 LLM 回退）
    按标点符号和最大字符数强制断句
    """
    result = []
    sub_counter = 0

    for seg in segments:
        text = seg.get("text", "")
        start = seg.get("start", 0)
        end = seg.get("end", 0)
        duration = end - start

        if len(text) <= max_chars:
            sub_counter += 1
            result.append({
                "id": f"sub-{sub_counter}",
                "start": round(start, 2),
                "end": round(end, 2),
                "text": text,
                "duration": round(duration, 2),
            })
        else:
            # 需要断句
            parts = split_by_punctuation(text, max_chars)
            time_per_part = duration / len(parts)

            for i, part in enumerate(parts):
                part = part.strip()
                if not part:
                    continue
                sub_counter += 1
                result.append({
                    "id": f"sub-{sub_counter}",
                    "start": round(start + time_per_part * i, 2),
                    "end": round(start + time_per_part * (i + 1), 2),
                    "text": part,
                    "duration": round(time_per_part, 2),
                })

    return result


def adapt_timing_proportional(segments: List[Dict], original_duration: float) -> List[Dict]:
    """
    按比例调整时间轴，保持总时长不变
    """
    total_duration = sum(seg.get("duration", 0) for seg in segments)
    if total_duration == 0:
        return segments

    scale = original_duration / total_duration if total_duration > 0 else 1.0

    result = []
    current_time = 0
    for seg in segments:
        seg_duration = seg.get("duration", 0) * scale
        result.append({
            "id": seg.get("id", ""),
            "start": round(current_time, 2),
            "end": round(current_time + seg_duration, 2),
            "text": seg.get("text", ""),
            "duration": round(seg_duration, 2),
        })
        current_time += seg_duration

    return result


# ==================== API 端点 ====================

@app.get("/")
async def root():
    """服务信息"""
    provider = llm_config.get_available_provider()
    return {
        "service": "Subtitle Split API",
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
            "max_chars_default": 20,
        }
    }


@app.post("/split")
async def split_subtitles(req: SplitRequest):
    """
    智能断句接口

    输入:
    - segments: [{ "id": "1", "start": 0.0, "end": 2.5, "text": "Hello" }, ...]
    - source_lang: 源语言代码
    - max_chars_per_segment: 每段最大字符数（默认 20）

    输出:
    - segments: 断句后的字幕段
    - provider: LLM 提供者
    - split_count: 被断开的段落数
    """
    try:
        provider = llm_config.get_available_provider()

        if not req.segments:
            return SplitResponse(success=True, segments=[], provider=provider or "none", split_count=0)

        # 转换输入格式
        input_segments = []
        for seg in req.segments:
            input_segments.append({
                "id": seg.id,
                "start": seg.start,
                "end": seg.end,
                "text": seg.text,
                "duration": seg.end - seg.start,
            })

        # 计算总时长（用于比例调整）
        total_duration = sum(seg.get("duration", 0) for seg in input_segments)

        # 检查是否有词级数据，优先使用 WhisperX 词级边界断句
        has_word_data = any(
            seg.get("words") and len(seg.get("words", [])) > 3
            for seg in input_segments
        )

        if has_word_data:
            # 使用 WhisperX 词级边界断句（更精准）
            after_word_split = []
            for seg in input_segments:
                words = seg.get("words", [])
                if words and len(words) > 3:
                    # 使用词级断句
                    word_segments = split_by_word_timing(
                        words,
                        max_chars=req.max_chars_per_segment,
                        min_gap=0.3
                    )
                    for i, ws in enumerate(word_segments):
                        after_word_split.append({
                            "id": f"{seg['id']}-w{i}",
                            "start": ws["start"],
                            "end": ws["end"],
                            "text": ws["text"],
                            "duration": ws["end"] - ws["start"],
                            "words": ws.get("words", []),
                            "word_count": ws.get("word_count", 0)
                        })
                else:
                    # 无词级数据，回退到标点断句
                    after_word_split.append(seg)

            after_punct_split = after_word_split
        else:
            # 回退到标点断句
            for seg in input_segments:
                text = seg.get("text", "")
                if len(text) <= req.max_chars_per_segment:
                    after_punct_split.append(seg)
                else:
                    # 需要断句
                    parts = split_by_punctuation(text, req.max_chars_per_segment)
                    sub_counter = 0
                    sub_duration = (seg["end"] - seg["start"]) / len(parts)
                    for i, part in enumerate(parts):
                        part = part.strip()
                        if not part:
                            continue
                        sub_counter += 1
                        after_punct_split.append({
                            "id": f"{seg['id']}-p{i}",
                            "start": round(seg["start"] + sub_duration * i, 2),
                            "end": round(seg["start"] + sub_duration * (i + 1), 2),
                            "text": part,
                            "duration": round(sub_duration, 2),
                        })

        # 检查是否还有超长段落
        long_segments = [seg for seg in after_punct_split if len(seg.get("text", "")) > req.max_chars_per_segment]

        if long_segments and provider:
            # 有超长段落且有 LLM，进行语义断句
            try:
                llm_splits = split_long_segments_llm(long_segments, req.max_chars_per_segment, req.source_lang)

                # 合并 LLM 断句结果
                llm_split_ids = set()
                for original_idx, splits in llm_splits.items():
                    try:
                        idx = int(original_idx)
                        original_seg = long_segments[idx]
                        seg_duration = (original_seg["end"] - original_seg["start"]) / len(splits)

                        for i, part in enumerate(splits):
                            llm_split_ids.add(f"{original_seg['id']}-s{i}")
                            after_punct_split.append({
                                "id": f"{original_seg['id']}-s{i}",
                                "start": round(original_seg["start"] + seg_duration * i, 2),
                                "end": round(original_seg["start"] + seg_duration * (i + 1), 2),
                                "text": part.strip(),
                                "duration": round(seg_duration, 2),
                            })
                    except (ValueError, IndexError):
                        continue

                # 移除被 LLM 处理的超长段落（已按标点断开的部分）
                after_punct_split = [
                    seg for seg in after_punct_split
                    if seg["id"] not in llm_split_ids and len(seg.get("text", "")) <= req.max_chars_per_segment
                ]
            except Exception as e:
                logger.warning(f"[SubtitleSplit] LLM 断句异常: {e}")
                # LLM 失败，保留标点断句结果

        # 按时间排序
        after_punct_split.sort(key=lambda x: x["start"])

        # 重新计算时间轴（保持总时长不变）
        if after_punct_split:
            new_total = sum(seg.get("duration", 0) for seg in after_punct_split)
            if new_total > 0 and abs(new_total - total_duration) > 0.1:
                after_punct_split = adapt_timing_proportional(after_punct_split, total_duration)

        # 统计断句数量
        original_count = len(req.segments)
        final_count = len(after_punct_split)

        return SplitResponse(
            success=True,
            segments=after_punct_split,
            provider=provider or "none",
            split_count=final_count - original_count
        )

    except Exception as e:
        logger.error(f"[SubtitleSplit] 断句失败: {str(e)}")
        raise HTTPException(status_code=500, detail=f"断句失败: {str(e)}")


# ==================== 启动 ====================

if __name__ == "__main__":
    import uvicorn

    provider = llm_config.get_available_provider()
    print("=" * 60)
    print("Subtitle Split API - 字幕智能切割服务")
    print("=" * 60)
    print(f"服务地址：http://localhost:9004")
    print(f"LLM 提供者：{provider or '无 (将使用简单断句)'}")
    print("=" * 60)

    uvicorn.run(app, host="0.0.0.0", port=9004, reload=False)
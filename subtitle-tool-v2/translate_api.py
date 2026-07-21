"""
翻译 API 服务 - MiniMax LLM
字幕翻译专用，服务器无 GPU，全部走在线 LLM API

使用方法：
1. 设置环境变量：MINIMAX_API_KEY
2. 运行：python translate_api.py
3. 服务地址：http://localhost:19004
"""

import os
import json
import asyncio
import requests as http_requests
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

MINIMAX_API_KEY = os.environ.get("MINIMAX_API_KEY", "")
MINIMAX_API_URL = os.environ.get("MINIMAX_API_URL", "https://api.minimaxi.com/v1/text/chatcompletion_v2")
MINIMAX_CHAT_URL = os.environ.get("MINIMAX_CHAT_URL", "https://api.minimaxi.com/v1/chat/completions")

app = FastAPI(title="Translate API", version="3.1.0")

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

LANGUAGE_CODES = {
    "en": "English",
    "zh": "Chinese",
    "ja": "Japanese",
    "ko": "Korean",
    "vi": "Vietnamese",
    "th": "Thai",
    "id": "Indonesian",
    "ms": "Malay",
    "tl": "Filipino",
    "ru": "Russian",
    "fr": "French",
    "de": "German",
    "es": "Spanish",
    "pt": "Portuguese",
    "it": "Italian",
    "hi": "Hindi",
    "ar": "Arabic",
    "tr": "Turkish",
    "nl": "Dutch",
    "pl": "Polish",
    "uk": "Ukrainian",
}

class TranslationRequest(BaseModel):
    texts: List[str]
    source_lang: str
    target_lang: str = "zh"

class TranslationSegment(BaseModel):
    id: str
    start_time: float
    end_time: float
    source_text: str
    translated_text: str

class SubtitleTranslationRequest(BaseModel):
    segments: List[dict]
    source_lang: str
    target_lang: str = "zh"
    max_chars_per_line: int = 40

class TranslationResult(BaseModel):
    success: bool
    translations: List[str]
    source_lang: str
    target_lang: str

class SubtitleTranslationResult(BaseModel):
    success: bool
    segments: List[TranslationSegment]
    source_lang: str
    target_lang: str
    total_count: int

class TranslateQualityRequest(BaseModel):
    segments: List[dict]
    target_lang: str = "en"
    source_lang: str = "zh"
    enable_context: bool = True
    enable_reflection: bool = True

class TranslateQualityResponse(BaseModel):
    success: bool
    segments: List[dict]
    provider: str
    total_count: int


def _call_llm(system_prompt: str, user_prompt: str, temperature: float = 0.3) -> str:
    if not MINIMAX_API_KEY:
        raise HTTPException(status_code=503, detail="未设置 MINIMAX_API_KEY 环境变量")

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {MINIMAX_API_KEY}",
    }

    data = {
        "model": os.environ.get("MINIMAX_TEXT_MODEL", "MiniMax-M2.7"),
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
        "max_tokens": 4000,
    }

    try:
        resp = http_requests.post(MINIMAX_CHAT_URL, headers=headers, json=data, timeout=60)
        resp.raise_for_status()
        result = resp.json()
        return result["choices"][0]["message"]["content"]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"LLM API 调用失败: {str(e)}")


def _parse_json_response(text: str) -> dict:
    if "```json" in text:
        start = text.find("```json") + 7
        end = text.find("```", start)
        text = text[start:end]
    elif "```" in text:
        start = text.find("```") + 3
        end = text.find("```", start)
        text = text[start:end]
    return json.loads(text.strip())


def translate_texts(texts: List[str], from_code: str, to_code: str = "zh") -> List[str]:
    if not texts:
        return []

    from_name = LANGUAGE_CODES.get(from_code, from_code)
    to_name = LANGUAGE_CODES.get(to_code, to_code)

    non_empty_indices = [i for i, t in enumerate(texts) if t and t.strip()]
    if not non_empty_indices:
        return [""] * len(texts)

    indexed_payload = {
        str(index + 1): texts[index].strip()
        for index in non_empty_indices
    }
    indexed_lines = json.dumps(indexed_payload, ensure_ascii=False)

    system_prompt = f"你是一个专业的翻译助手。将文本从{from_name}翻译为{to_name}。只输出 JSON，不要其他内容。"
    user_prompt = f"""请将以下文本翻译为{to_name}。

待翻译文本（JSON 格式，key 为序号）：
{indexed_lines}

输出 JSON 格式：{{"1": "翻译1", "2": "翻译2", ...}}
要求：
- 逐条翻译，保留原意
- 口语化、自然流畅
- 不添加、不删除、不解释
- 保持原文语气和风格"""

    result_text = _call_llm(system_prompt, user_prompt)

    try:
        translations_map = _parse_json_response(result_text)
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        raise HTTPException(status_code=502, detail=f"翻译服务返回非 JSON 结果: {error}")

    if not isinstance(translations_map, dict):
        raise HTTPException(status_code=502, detail="翻译服务返回结果必须是 JSON 对象")

    missing_keys = [str(index + 1) for index in non_empty_indices if str(index + 1) not in translations_map]
    if missing_keys:
        raise HTTPException(
            status_code=502,
            detail=f"翻译服务返回结果不完整，缺少 {len(missing_keys)} 条",
        )

    invalid_keys = [
        str(index + 1)
        for index in non_empty_indices
        if not isinstance(translations_map[str(index + 1)], str)
    ]
    if invalid_keys:
        raise HTTPException(
            status_code=502,
            detail=f"翻译服务返回字段类型错误，共 {len(invalid_keys)} 条",
        )

    return [
        translations_map[str(i + 1)] if i in non_empty_indices else ""
        for i in range(len(texts))
    ]

@app.get("/")
async def root():
    ready = bool(MINIMAX_API_KEY)
    return {
        "message": "Translate API 服务 (MiniMax LLM)",
        "version": "3.1.0",
        "status": "ready" if ready else "configuration_missing",
        "ready": ready,
        "provider": "minimax",
        "data_leaves_device": True,
    }


@app.get("/health")
async def health():
    ready = bool(MINIMAX_API_KEY)
    return {
        "status": "ready" if ready else "configuration_missing",
        "ready": ready,
        "provider": "minimax",
        "api_key_configured": ready,
        "data_leaves_device": True,
    }


@app.get("/ready")
async def ready():
    if not MINIMAX_API_KEY:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "TRANSLATION_PROVIDER_NOT_CONFIGURED",
                "message": "未设置 MINIMAX_API_KEY 环境变量",
            },
        )
    return {"status": "ready", "provider": "minimax", "data_leaves_device": True}


@app.get("/capabilities")
async def capabilities():
    ready = bool(MINIMAX_API_KEY)
    return {
        "translate.minimax": {
            "status": "ready" if ready else "configuration_missing",
            "ready": ready,
            "provider": "minimax",
            "data_leaves_device": True,
            "reason": None if ready else "未设置 MINIMAX_API_KEY 环境变量",
        }
    }

@app.get("/languages")
async def get_languages():
    return {
        "languages": [
            {"code": code, "name": name}
            for code, name in LANGUAGE_CODES.items()
        ]
    }


@app.post("/translate")
async def translate(request: TranslationRequest):
    if not request.texts:
        return TranslationResult(
            success=True,
            translations=[],
            source_lang=request.source_lang,
            target_lang=request.target_lang,
        )
    try:
        translations = await asyncio.to_thread(
            translate_texts,
            request.texts,
            request.source_lang,
            request.target_lang,
        )
        return TranslationResult(
            success=True,
            translations=translations,
            source_lang=request.source_lang,
            target_lang=request.target_lang,
        )
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"翻译失败：{error}")

@app.post("/translate-subtitles")
async def translate_subtitles(request: SubtitleTranslationRequest):
    if not request.segments:
        return SubtitleTranslationResult(
            success=True,
            segments=[],
            source_lang=request.source_lang,
            target_lang=request.target_lang,
            total_count=0,
        )

    try:
        source_texts = [seg.get("sourceText", seg.get("source_text", "")) for seg in request.segments]
        segment_ids = [str(seg.get("id", i)) for i, seg in enumerate(request.segments)]
        start_times = [float(seg.get("startTime", seg.get("start_time", 0))) for seg in request.segments]
        end_times = [float(seg.get("endTime", seg.get("end_time", 0))) for seg in request.segments]

        translations = await asyncio.to_thread(
            translate_texts,
            source_texts,
            request.source_lang,
            request.target_lang,
        )
        if len(translations) != len(request.segments):
            raise HTTPException(status_code=502, detail="翻译结果数量与输入字幕不一致")

        translated_segments = [
            TranslationSegment(
                id=seg_id,
                start_time=round(start, 2),
                end_time=round(end, 2),
                source_text=source,
                translated_text=translated,
            )
            for seg_id, start, end, source, translated in zip(
                segment_ids,
                start_times,
                end_times,
                source_texts,
                translations,
            )
        ]
        return SubtitleTranslationResult(
            success=True,
            segments=translated_segments,
            source_lang=request.source_lang,
            target_lang=request.target_lang,
            total_count=len(translated_segments),
        )
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"字幕翻译失败：{error}")

@app.post("/translate-quality")
async def translate_quality(req: TranslateQualityRequest):
    try:
        if not req.segments:
            return TranslateQualityResponse(
                success=True,
                segments=[],
                provider="minimax-direct",
                total_count=0,
            )

        from_name = LANGUAGE_CODES.get(req.source_lang, req.source_lang)
        to_name = LANGUAGE_CODES.get(req.target_lang, req.target_lang)

        indexed_payload = {
            str(index + 1): segment.get("origin", segment.get("sourceText", ""))
            for index, segment in enumerate(req.segments)
        }
        indexed_lines = json.dumps(indexed_payload, ensure_ascii=False)

        system_prompt = f"你是一个专业的翻译助手。"
        user_prompt = f"""请将以下{from_name}文本直译为{to_name}。

直译要求：
- 逐句翻译，保留原意
- 不添加、不删除、不解释
- 保持原文的语气和风格
- 口语化、自然流畅

待翻译文本（JSON 格式，key 为序号）：
{indexed_lines}

请将以上文本翻译为{to_name}，输出 JSON 格式：
{{"1": "翻译1", "2": "翻译2", ...}}"""

        result_text = await asyncio.to_thread(_call_llm, system_prompt, user_prompt)

        try:
            translations = _parse_json_response(result_text)
        except (json.JSONDecodeError, TypeError, ValueError) as error:
            raise HTTPException(status_code=502, detail=f"解析翻译结果失败: {error}")
        if not isinstance(translations, dict):
            raise HTTPException(status_code=502, detail="高质量翻译结果必须是 JSON 对象")

        expected_keys = [str(index + 1) for index in range(len(req.segments))]
        missing_keys = [key for key in expected_keys if key not in translations]
        if missing_keys:
            raise HTTPException(
                status_code=502,
                detail=f"高质量翻译结果不完整，缺少 {len(missing_keys)} 条",
            )

        output_segments = []
        for i, seg in enumerate(req.segments):
            idx = str(i + 1)
            origin = seg.get("origin", seg.get("sourceText", ""))
            direct = translations[idx]
            if not isinstance(direct, str):
                raise HTTPException(status_code=502, detail=f"第 {idx} 条翻译结果类型错误")

            output_segments.append({
                "id": str(seg.get("id", i)),
                "start": float(seg.get("start", 0)),
                "end": float(seg.get("end", 0)),
                "origin": origin,
                "direct": direct,
                "reflect": "未启用独立反思步骤",
                "free": direct,
            })

        return TranslateQualityResponse(
            success=True,
            segments=output_segments,
            provider="minimax-direct",
            total_count=len(output_segments),
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"高质量翻译失败：{str(e)}")


if __name__ == "__main__":
    import uvicorn
    print("=" * 60)
    print("Translate API 服务 (MiniMax LLM)")
    print("=" * 60)
    print(f"服务地址：http://localhost:19004")
    print(f"翻译引擎：MiniMax LLM API")
    print(f"API Key：{'已配置' if MINIMAX_API_KEY else '未配置'}")
    print("=" * 60)

    uvicorn.run(app, host="0.0.0.0", port=19004, reload=False)

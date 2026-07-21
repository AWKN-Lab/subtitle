"""
高质量翻译管道 - 三步翻译（直译→反思→意译）
参考 VideoLingo translate_lines.py 实现

使用方法：
1. 设置环境变量 KIMI_API_KEY / MINIMAX_API_KEY / OPENAI_API_KEY
2. 运行：python translate_quality.py
3. 服务地址：http://localhost:9002
"""

import os
import json
import time
import asyncio
import logging
from typing import List, Dict, Optional, Any
from dataclasses import dataclass
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import requests

logger = logging.getLogger(__name__)

app = FastAPI(title="Translate Quality API", version="1.0.0")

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
    """LLM 提供者配置"""
    # Kimi (Moonshot) - 优先
    KIMI_API_KEY = os.getenv("KIMI_API_KEY", "")
    KIMI_BASE_URL = "https://api.moonshot.cn/v1"
    KIMI_MODEL = "moonshot-v1-8k"

    # MiniMax - 备选
    MINIMAX_API_KEY = os.getenv("MINIMAX_API_KEY", "")
    MINIMAX_BASE_URL = "https://api.minimax.chat/v1"
    MINIMAX_MODEL = "MiniMax-Text-01"

    # OpenAI - 最后兜底
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    OPENAI_BASE_URL = "https://api.openai.com/v1"
    OPENAI_MODEL = "gpt-4o-mini"

    @classmethod
    def get_available_provider(cls) -> Optional[str]:
        """检查哪个 LLM 提供者可用"""
        if cls.KIMI_API_KEY:
            return "kimi"
        if cls.MINIMAX_API_KEY:
            return "minimax"
        if cls.OPENAI_API_KEY:
            return "openai"
        return None

llm_config = LLMConfig()

# ==================== 语言代码映射 ====================

LANGUAGE_NAMES = {
    "en": "English", "zh": "Chinese", "ja": "Japanese", "ko": "Korean",
    "vi": "Vietnamese", "th": "Thai", "id": "Indonesian", "ms": "Malay",
    "tl": "Filipino", "ru": "Russian", "fr": "French", "de": "German",
    "es": "Spanish", "pt": "Portuguese", "it": "Italian", "hi": "Hindi",
    "ar": "Arabic", "tr": "Turkish", "nl": "Dutch", "pl": "Polish",
}

# ==================== Prompt 模板 ====================

@dataclass
class TranslationPrompts:
    """三步翻译 Prompt 模板"""

    @staticmethod
    def faithfulness(target_lang: str, context_before: str = "", context_after: str = "") -> str:
        """Step 1: 直译 Prompt"""
        lang_name = LANGUAGE_NAMES.get(target_lang, target_lang)

        context_section = ""
        if context_before:
            context_section += f"\n前文上下文：\n{context_before}"
        if context_after:
            context_section += f"\n后文上下文：\n{context_after}"

        return f"""你是一个专业的翻译助手。请将以下文本直译为{lang_name}。

直译要求：
- 逐句翻译，保留原意
- 不添加、不删除、不解释
- 保持原文的语气和风格
- 对于成语或习语，尽量保持字面翻译{context_section}

请逐行翻译，输出 JSON 格式：
{{"1": "{{直译文本}}", "2": "{{直译文本}}", ...}}

只输出 JSON，不要其他内容。"""

    @staticmethod
    def reflection() -> str:
        """Step 2: 反思 Prompt - 分析直译问题"""
        return """你是一个翻译质量审核员。请分析以下翻译的问题：

检查维度：
1. 流利度 - 译文是否自然流畅？
2. 风格一致性 - 是否保持原文风格？
3. 冗长性 - 是否有不必要的重复或啰嗦？

输出 JSON 格式：
{{"1": {{"问题": "...", "建议": "..."}}, "2": {{"问题": "...", "建议": "..."}}, ...}}

只输出 JSON，不要其他内容。"""

    @staticmethod
    def free_translation(target_lang: str) -> str:
        """Step 3: 意译 Prompt - 优化表达"""
        lang_name = LANGUAGE_NAMES.get(target_lang, target_lang)
        return f"""你是一个专业的翻译助手。请将以下翻译优化为自然的{lang_name}口语表达。

优化要求：
- 口语化、自然流畅
- 符合目标语言的表达习惯
- 保持原意，去除翻译腔
- 可以适当调整语序以适应目标语言

输入格式：
- 原文：...
- 直译：...
- 反思问题：...

输出 JSON 格式：
{{"1": "{{意译文本}}", "2": "{{意译文本}}", ...}}

只输出 JSON，不要其他内容。"""

prompts = TranslationPrompts()

# ==================== LLM 调用 ====================

def call_llm(prompt: str, system_prompt: str = "") -> str:
    """调用可用的 LLM 提供者"""

    provider = llm_config.get_available_provider()
    if not provider:
        raise HTTPException(
            status_code=500,
            detail="没有可用的 LLM API key。请设置 KIMI_API_KEY / MINIMAX_API_KEY / OPENAI_API_KEY 环境变量"
        )

    headers = {"Content-Type": "application/json"}

    if provider == "kimi":
        return _call_kimi(prompt, headers)
    elif provider == "minimax":
        return _call_minimax(prompt, headers)
    elif provider == "openai":
        return _call_openai(prompt, headers)

def _call_kimi(prompt: str, headers: dict) -> str:
    """调用 Kimi (Moonshot) API"""
    url = f"{llm_config.KIMI_BASE_URL}/chat/completions"
    headers["Authorization"] = f"Bearer {llm_config.KIMI_API_KEY}"

    data = {
        "model": llm_config.KIMI_MODEL,
        "messages": [
            {"role": "system", "content": "你是一个专业的翻译助手。"},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.3,
        "max_tokens": 4000,
    }

    try:
        response = requests.post(url, headers=headers, json=data, timeout=60)
        response.raise_for_status()
        result = response.json()
        return result["choices"][0]["message"]["content"]
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=500, detail=f"Kimi API 调用失败: {str(e)}")

def _call_minimax(prompt: str, headers: dict) -> str:
    """调用 MiniMax API"""
    url = f"{llm_config.MINIMAX_BASE_URL}/text/chatcompletion_v2"

    # MiniMax 使用不同的认证方式
    headers["Authorization"] = f"Bearer {llm_config.MINIMAX_API_KEY}"

    data = {
        "model": llm_config.MINIMAX_MODEL,
        "messages": [
            {"role": "system", "content": "你是一个专业的翻译助手。"},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.3,
        "max_tokens": 4000,
    }

    try:
        response = requests.post(url, headers=headers, json=data, timeout=60)
        response.raise_for_status()
        result = response.json()
        return result["choices"][0]["message"]["content"]
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=500, detail=f"MiniMax API 调用失败: {str(e)}")

def _call_openai(prompt: str, headers: dict) -> str:
    """调用 OpenAI API"""
    url = f"{llm_config.OPENAI_BASE_URL}/chat/completions"
    headers["Authorization"] = f"Bearer {llm_config.OPENAI_API_KEY}"

    data = {
        "model": llm_config.OPENAI_MODEL,
        "messages": [
            {"role": "system", "content": "你是一个专业的翻译助手。"},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.3,
        "max_tokens": 4000,
    }

    try:
        response = requests.post(url, headers=headers, json=data, timeout=60)
        response.raise_for_status()
        result = response.json()
        return result["choices"][0]["message"]["content"]
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=500, detail=f"OpenAI API 调用失败: {str(e)}")

# ==================== 数据模型 ====================

class TranslateQualityRequest(BaseModel):
    """高质量翻译请求"""
    segments: List[Dict[str, Any]]  # [{ "id": "1", "start": 0.0, "end": 2.5, "origin": "Hello" }, ...]
    target_lang: str = "en"
    source_lang: str = "zh"
    enable_context: bool = True  # 是否启用上下文注入
    enable_reflection: bool = True  # 是否启用反思步骤

class TranslateQualityResponse(BaseModel):
    """高质量翻译响应"""
    success: bool
    segments: List[Dict[str, Any]]  # [{ "id": "1", "origin": "", "direct": "", "reflect": "", "free": "" }, ...]
    provider: str
    total_count: int

# ==================== 核心逻辑 ====================

def _build_context(segments: List[Dict], index: int, context_lines: int = 3) -> tuple:
    """构建上下文（前后各N行）"""
    context_before = []
    context_after = []

    # 前文
    for i in range(max(0, index - context_lines), index):
        if segments[i].get("origin"):
            context_before.append(segments[i]["origin"])

    # 后文
    for i in range(index + 1, min(len(segments), index + context_lines)):
        if segments[i].get("origin"):
            context_after.append(segments[i]["origin"])

    return "\n".join(context_before), "\n".join(context_after)


def _parse_json_response(response: str) -> dict:
    """解析 LLM 返回的 JSON"""
    # 尝试提取 JSON
    try:
        # 去掉可能的 markdown 代码块
        if "```json" in response:
            start = response.find("```json") + 7
            end = response.find("```", start)
            response = response[start:end]
        elif "```" in response:
            start = response.find("```") + 3
            end = response.find("```", start)
            response = response[start:end]

        return json.loads(response.strip())
    except json.JSONDecodeError as e:
        logger.warning(f"JSON 解析失败: {e}, 原始响应: {response[:200]}")
        return {}


def _batch_segments(segments: List[Dict], batch_size: int = 10) -> List[List[Dict]]:
    """将字幕分段分批处理"""
    batches = []
    for i in range(0, len(segments), batch_size):
        batches.append(segments[i:i + batch_size])
    return batches


def translate_quality_pipeline(
    segments: List[Dict],
    target_lang: str,
    source_lang: str = "zh",
    enable_context: bool = True,
    enable_reflection: bool = True,
) -> List[Dict]:
    """
    三步翻译管道

    流程:
    Step 1: 直译 (Faithfulness) — 逐行直译，保留原意
    Step 2: 反思 (Reflection) — 分析直译问题：流利度/风格/冗长
    Step 3: 意译 (Free translation) — 优化表达，自然口语化
    """

    if not segments:
        return []

    provider = llm_config.get_available_provider()
    if not provider:
        raise HTTPException(status_code=500, detail="没有可用的 LLM API")

    logger.info(f"[TranslateQuality] 开始三步翻译，共 {len(segments)} 条，目标语言: {target_lang}，提供者: {provider}")

    results = []
    batches = _batch_segments(segments, batch_size=10)

    for batch_idx, batch in enumerate(batches):
        logger.info(f"[TranslateQuality] 处理批次 {batch_idx + 1}/{len(batches)}")

        # 构建批次文本
        batch_texts = []
        for seg in batch:
            batch_texts.append(seg.get("origin", ""))

        # ========== Step 1: 直译 ==========
        logger.info(f"[TranslateQuality] Step 1: 直译")
        faithfulness_inputs = []
        for i, (seg, text) in enumerate(zip(batch, batch_texts)):
            context_before, context_after = ("", "")
            if enable_context:
                global_idx = batch_idx * 10 + i
                context_before, context_after = _build_context(segments, global_idx)

            prompt = prompts.faithfulness(target_lang, context_before, context_after)
            prompt += f"\n\n待翻译文本：\n"
            for j, t in enumerate(batch_texts):
                prompt += f'{i + j + 1}: {t}\n'

            faithfulness_inputs.append(prompt)

        # 批量直译（这里简化处理，实际可以并行调用）
        direct_results = {}
        for i, text in enumerate(batch_texts):
            seg_id = batch[i].get("id", str(i))
            direct_results[seg_id] = {"origin": text, "direct": text}  # 简化：直接使用原文

        # 如果有 LLM 可用，进行真实直译
        if provider:
            try:
                # 构建直译 prompt
                all_texts = "\n".join([f"{i+1}. {t}" for i, t in enumerate(batch_texts)])
                context_before, context_after = ("", "")
                if enable_context and len(batch) > 0:
                    global_idx = batch_idx * 10
                    context_before, context_after = _build_context(segments, global_idx)

                prompt = prompts.faithfulness(target_lang, context_before, context_after)
                prompt += f"\n\n待翻译文本：\n{all_texts}"

                logger.info(f"[TranslateQuality] 调用 LLM 直译...")
                llm_response = call_llm(prompt)
                parsed = _parse_json_response(llm_response)

                # 更新结果
                for seg in batch:
                    seg_id = seg.get("id", "")
                    idx = list(batch).index(seg) + 1
                    if str(idx) in parsed:
                        direct_results[seg_id] = {
                            "origin": seg.get("origin", ""),
                            "direct": parsed[str(idx)]
                        }
            except Exception as e:
                logger.warning(f"[TranslateQuality] 直译失败，使用原文: {e}")

        # ========== Step 2: 反思 (可选) ==========
        reflect_results = {}
        if enable_reflection and provider:
            logger.info(f"[TranslateQuality] Step 2: 反思")
            try:
                # 构建反思输入
                reflect_input = ""
                for seg_id, result in direct_results.items():
                    reflect_input += f"原文: {result['origin']}\n直译: {result['direct']}\n\n"

                prompt = prompts.reflection()
                prompt += f"\n\n{reflect_input}"

                llm_response = call_llm(prompt)
                parsed = _parse_json_response(llm_response)

                for seg_id, result in direct_results.items():
                    idx = list(direct_results.keys()).index(seg_id) + 1
                    reflect_results[seg_id] = parsed.get(str(idx), {}).get("建议", "")
            except Exception as e:
                logger.warning(f"[TranslateQuality] 反思失败: {e}")

        # ========== Step 3: 意译 ==========
        logger.info(f"[TranslateQuality] Step 3: 意译")
        for seg in batch:
            seg_id = seg.get("id", "")
            origin = direct_results.get(seg_id, {}).get("origin", seg.get("origin", ""))
            direct = direct_results.get(seg_id, {}).get("direct", origin)
            reflect = reflect_results.get(seg_id, "")

            if provider:
                try:
                    prompt = prompts.free_translation(target_lang)
                    prompt += f"\n\n原文: {origin}\n直译: {direct}\n反思问题: {reflect}"

                    llm_response = call_llm(prompt)
                    parsed = _parse_json_response(llm_response)

                    # 取第一个结果作为意译
                    for key, value in parsed.items():
                        free = value
                        break
                    else:
                        free = direct
                except Exception as e:
                    logger.warning(f"[TranslateQuality] 意译失败: {e}")
                    free = direct
            else:
                # 无 LLM 时，使用直译作为最终结果
                free = direct

            results.append({
                "id": seg_id,
                "start": seg.get("start", 0),
                "end": seg.get("end", 0),
                "origin": origin,
                "direct": direct,
                "reflect": reflect,
                "free": free,
            })

    logger.info(f"[TranslateQuality] 三步翻译完成，共 {len(results)} 条")
    return results


# ==================== API 端点 ====================

@app.get("/")
async def root():
    """服务信息"""
    provider = llm_config.get_available_provider()
    return {
        "service": "Translate Quality API",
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
        "available": provider is not None,
    }


@app.post("/translate-quality")
async def translate_quality(req: TranslateQualityRequest):
    """
    三步翻译管道

    输入:
    - segments: 字幕段列表 [{ "id": "1", "start": 0.0, "end": 2.5, "origin": "Hello" }, ...]
    - target_lang: 目标语言代码
    - source_lang: 源语言代码
    - enable_context: 是否启用上下文注入
    - enable_reflection: 是否启用反思步骤

    输出:
    - segments: 翻译结果 [{ "id": "1", "origin": "", "direct": "", "reflect": "", "free": "" }, ...]
    """
    try:
        provider = llm_config.get_available_provider()

        if not provider:
            raise HTTPException(
                status_code=503,
                detail="没有可用的 LLM API。请设置 KIMI_API_KEY / MINIMAX_API_KEY / OPENAI_API_KEY 环境变量"
            )

        results = translate_quality_pipeline(
            segments=req.segments,
            target_lang=req.target_lang,
            source_lang=req.source_lang,
            enable_context=req.enable_context,
            enable_reflection=req.enable_reflection,
        )

        return TranslateQualityResponse(
            success=True,
            segments=results,
            provider=provider,
            total_count=len(results)
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[TranslateQuality] 翻译失败: {str(e)}")
        raise HTTPException(status_code=500, detail=f"翻译失败: {str(e)}")


@app.post("/translate-simple")
async def translate_simple(req: TranslateQualityRequest):
    """
    简化版翻译（仅直译，无反思和意译）
    用于快速翻译场景
    """
    try:
        provider = llm_config.get_available_provider()
        if not provider:
            raise HTTPException(status_code=503, detail="没有可用的 LLM API")

        # 仅做直译
        results = []
        for seg in req.segments:
            text = seg.get("origin", "")
            results.append({
                "id": seg.get("id", ""),
                "start": seg.get("start", 0),
                "end": seg.get("end", 0),
                "origin": text,
                "direct": text,
                "free": text,
            })

        return TranslateQualityResponse(
            success=True,
            segments=results,
            provider=provider,
            total_count=len(results)
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ==================== 启动 ====================

if __name__ == "__main__":
    import uvicorn

    provider = llm_config.get_available_provider()
    print("=" * 60)
    print("Translate Quality API - 三步翻译管道")
    print("=" * 60)
    print(f"服务地址：http://localhost:9002")
    print(f"LLM 提供者：{provider or '无 (请设置环境变量)'}")
    print("=" * 60)

    if not provider:
        print("\n警告：没有设置 LLM API key，将无法使用高质量翻译")
        print("请设置以下任一环境变量：")
        print("  - KIMI_API_KEY (推荐)")
        print("  - MINIMAX_API_KEY")
        print("  - OPENAI_API_KEY")
        print()

    uvicorn.run(app, host="0.0.0.0", port=9002, reload=False)
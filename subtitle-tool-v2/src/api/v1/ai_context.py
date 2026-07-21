import json
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection

router = APIRouter(prefix="/ai", tags=["ai"])


class ContextUpdate(BaseModel):
    session_id: str
    context_json: dict


class IntentMatch(BaseModel):
    intent: str
    confidence: float
    params: dict = {}
    suggested_action: str


LANG_OPTIONS = {
    "zh": "中文",
    "en": "英语",
    "ja": "日语",
    "ko": "韩语",
    "fr": "法语",
    "de": "德语",
    "es": "西班牙语",
    "ru": "俄语",
    "pt": "葡萄牙语",
    "it": "意大利语",
    "th": "泰语",
    "vi": "越南语",
    "tl": "菲律宾语",
    "id": "印尼语",
    "ms": "马来语",
    "hi": "印地语",
    "ar": "阿拉伯语",
}

INTENT_TEMPLATES = [
    {"pattern": ["翻译", "转成", "变成"], "intent": "translate", "extract_lang": True},
    {"pattern": ["配音", "声音", "朗读"], "intent": "dubbing", "extract_voice": True},
    {"pattern": ["字幕", "加字", "文字"], "intent": "subtitle"},
    {"pattern": ["继续", "上次", "刚才"], "intent": "resume_last"},
    {"pattern": ["批量", "多个", "一起"], "intent": "batch"},
    {"pattern": ["导出", "下载", "保存"], "intent": "export"},
    {"pattern": ["帮助", "怎么", "如何"], "intent": "help"},
]


async def get_optional_user_id(authorization: Optional[str] = Header(None)) -> Optional[int]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    from src.api.v1.auth import verify_jwt
    payload = verify_jwt(authorization[7:])
    if not payload:
        return None
    user_id = payload.get("sub")
    return int(user_id) if user_id else None


@router.get("/context")
async def get_context(
    session_id: str,
    user_id: int = Depends(require_auth_async),
):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT context_json FROM ai_conversation_context WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        ).fetchone()
    if not row:
        return {"context": None}
    try:
        return {"context": json.loads(row["context_json"])}
    except (json.JSONDecodeError, TypeError):
        return {"context": None}


@router.post("/context")
async def update_context(
    update: ContextUpdate,
    user_id: int = Depends(require_auth_async),
):
    with get_connection() as conn:
        conn.execute(
            """INSERT INTO ai_conversation_context (user_id, session_id, context_json, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id, session_id) DO UPDATE SET
                context_json = excluded.context_json,
                updated_at = CURRENT_TIMESTAMP""",
            (user_id, update.session_id, json.dumps(update.context_json, ensure_ascii=False)),
        )
        conn.commit()
    return {"success": True}


@router.get("/context/last-task")
async def get_last_task_context(user_id: int = Depends(require_auth_async)):
    with get_connection() as conn:
        row = conn.execute(
            """SELECT pj.id, pj.project_id, pj.status, pj.progress, vp.name
            FROM processing_job pj
            LEFT JOIN video_project vp ON pj.project_id = vp.id
            WHERE pj.user_id = ? AND pj.status IN ('pending', 'processing')
            ORDER BY pj.updated_at DESC
            LIMIT 1""",
            (user_id,),
        ).fetchone()
    if not row:
        return {"task": None}
    return {"task": dict(row)}


@router.post("/parse-intent")
async def parse_intent(
    text: str,
    user_id: Optional[int] = Depends(get_optional_user_id),
):
    text_lower = text.lower()
    matches: List[IntentMatch] = []

    for template in INTENT_TEMPLATES:
        matched_keywords = [p for p in template["pattern"] if p in text_lower]
        if matched_keywords:
            confidence = min(1.0, len(matched_keywords) / len(template["pattern"]) + 0.3)
            params = {}

            if template.get("extract_lang"):
                for lang_code, lang_name in LANG_OPTIONS.items():
                    if lang_name in text or lang_code in text:
                        params["target_lang"] = lang_code
                        break

            matches.append(
                IntentMatch(
                    intent=template["intent"],
                    confidence=confidence,
                    params=params,
                    suggested_action=_get_suggested_action(template["intent"], params),
                )
            )

    matches.sort(key=lambda x: x.confidence, reverse=True)

    if user_id:
        try:
            with get_connection() as conn:
                conn.execute(
                    "INSERT INTO ai_intent_log (user_id, input_text, matched_intent, confidence) VALUES (?, ?, ?, ?)",
                    (user_id, text, matches[0].intent if matches else None, matches[0].confidence if matches else 0),
                )
                conn.commit()
        except Exception:
            pass

    return {
        "matches": matches[:3],
        "top_match": matches[0] if matches else None,
        "fallback_suggestions": _get_fallback_suggestions() if not matches else None,
    }


def _get_suggested_action(intent: str, params: dict) -> str:
    actions = {
        "translate": f"开始翻译到 {params.get('target_lang', '目标语言')}",
        "dubbing": "开始生成配音",
        "subtitle": "开始生成字幕",
        "resume_last": "继续上次任务",
        "batch": "进入批量处理模式",
        "export": "导出当前项目",
        "help": "显示帮助信息",
    }
    return actions.get(intent, "执行操作")


def _get_fallback_suggestions() -> List[str]:
    return [
        "你可以说：『把这段视频翻译成英语』",
        "或者：『给这个视频生成配音』",
        "也可以：『继续处理上次那个视频』",
    ]

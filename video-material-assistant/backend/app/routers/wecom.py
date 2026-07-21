from fastapi import APIRouter, Request, Response
from ..utils.crypto import verify_wecom_signature, decrypt_message
from ..services.wecom_service import handle_callback
from ..utils.exceptions import ForbiddenError

router = APIRouter()


@router.get("/callback")
async def callback_verify(
    msg_signature: str,
    timestamp: str,
    nonce: str,
    echostr: str,
):
    if not verify_wecom_signature(timestamp, nonce, msg_signature):
        raise ForbiddenError(message="签名验证失败")
    from ..config import Settings
    settings = Settings()
    plaintext = decrypt_message(settings.WECOM_AES_KEY, echostr)
    return Response(content=plaintext, media_type="text/plain")


@router.post("/callback")
async def callback_event(
    msg_signature: str,
    timestamp: str,
    nonce: str,
    request: Request,
):
    body = (await request.body()).decode("utf-8")
    result = await handle_callback(
        msg_signature=msg_signature,
        timestamp=timestamp,
        nonce=nonce,
        body=body,
    )
    return Response(content=result or "success", media_type="text/plain")

import asyncio
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Optional

from ..config import Settings
from ..database import get_session_local
from ..models.raw_message import RawMessage
from ..utils.crypto import verify_wecom_signature, decrypt_message
from ..utils.wecom import get_access_token, sync_msg, send_msg


def _get_settings():
    return Settings()


async def handle_callback(
    msg_signature: str,
    timestamp: str,
    nonce: str,
    body: Optional[str] = None,
) -> str:
    if not verify_wecom_signature(timestamp, nonce, msg_signature):
        raise ValueError("signature verification failed")

    if body:
        return await _handle_event_callback(body)

    return ""


async def _handle_event_callback(body: str) -> str:
    settings = _get_settings()
    root = ET.fromstring(body)
    encrypt_node = root.find("Encrypt")
    if encrypt_node is None or encrypt_node.text is None:
        return "success"

    encrypted = encrypt_node.text
    plaintext = decrypt_message(settings.WECOM_AES_KEY, encrypted)
    xml_root = ET.fromstring(plaintext)

    token_node = xml_root.find("Token")
    token = token_node.text if token_node is not None else None

    if not token:
        return "success"

    access_token = await get_access_token(settings.WECOM_CORP_ID, settings.WECOM_KF_SECRET)

    cursor = None
    has_more = 1
    while has_more:
        result = await sync_msg(
            access_token=access_token,
            cursor=cursor,
            token=token,
            limit=1000,
            open_kfid=settings.WECOM_OPEN_KFID,
        )
        if result.get("errcode", 0) != 0:
            break

        msg_list = result.get("msg_list", [])
        for msg in msg_list:
            await _save_and_trigger(msg)

        has_more = result.get("has_more", 0)
        cursor = result.get("next_cursor")

    return "success"


async def _save_and_trigger(msg: dict):
    msg_id = msg.get("msgid", "")
    if not msg_id:
        return

    SessionLocal = get_session_local()
    with SessionLocal() as db:
        existing = db.query(RawMessage).filter(RawMessage.msg_id == msg_id).first()
        if existing:
            return

        send_time_val = msg.get("send_time")
        if isinstance(send_time_val, int):
            send_time = datetime.fromtimestamp(send_time_val, tz=timezone.utc)
        elif isinstance(send_time_val, str):
            send_time = datetime.fromisoformat(send_time_val)
        else:
            send_time = datetime.now(timezone.utc)

        raw_msg = RawMessage(
            msg_id=msg_id,
            source="wecom_kf",
            open_kfid=msg.get("open_kfid", ""),
            external_userid=msg.get("external_userid", ""),
            msg_type=msg.get("msgtype", ""),
            send_time=send_time,
            raw_payload=msg,
            parse_status="pending",
        )
        db.add(raw_msg)
        db.commit()
        db.refresh(raw_msg)

    asyncio.create_task(_trigger_parse(raw_msg.id))


async def _trigger_parse(raw_msg_id: int):
    from ..tasks.parse_message import parse_and_store
    await parse_and_store(raw_msg_id)


async def sync_kf_message(cursor: Optional[str] = None, token: Optional[str] = None) -> dict:
    settings = _get_settings()
    access_token = await get_access_token(settings.WECOM_CORP_ID, settings.WECOM_KF_SECRET)
    return await sync_msg(
        access_token=access_token,
        cursor=cursor,
        token=token,
        limit=1000,
        open_kfid=settings.WECOM_OPEN_KFID,
    )


async def send_miniprogram_card(
    external_userid: str,
    open_kfid: str,
    appid: str,
    title: str,
    thumb_media_id: str,
    pagepath: str,
) -> dict:
    settings = _get_settings()
    access_token = await get_access_token(settings.WECOM_CORP_ID, settings.WECOM_KF_SECRET)
    content = {
        "appid": appid,
        "title": title,
        "thumb_media_id": thumb_media_id,
        "pagepath": pagepath,
    }
    return await send_msg(access_token, external_userid, open_kfid, "miniprogram", content)


async def send_text_message(
    external_userid: str,
    open_kfid: str,
    text: str,
) -> dict:
    settings = _get_settings()
    access_token = await get_access_token(settings.WECOM_CORP_ID, settings.WECOM_KF_SECRET)
    content = {"content": text}
    return await send_msg(access_token, external_userid, open_kfid, "text", content)

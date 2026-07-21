import hmac
import hashlib
import base64
import json
import time
import logging

from ..database import get_session_local
from ..models.material import Material
from ..models.reply_log import ReplyLog
from ..utils.wecom import get_access_token, send_msg

logger = logging.getLogger(__name__)


def _get_settings():
    from ..config import Settings
    return Settings()


def _generate_short_token(material_code: str, jwt_secret: str) -> str:
    header = base64.urlsafe_b64encode(
        json.dumps({"alg": "HS256", "typ": "JWT"}).encode()
    ).rstrip(b"=").decode()
    payload = base64.urlsafe_b64encode(
        json.dumps({"code": material_code, "exp": int(time.time()) + 86400}).encode()
    ).rstrip(b"=").decode()
    signing_input = f"{header}.{payload}"
    signature = hmac.new(
        jwt_secret.encode(), signing_input.encode(), hashlib.sha256
    ).digest()
    sig = base64.urlsafe_b64encode(signature).rstrip(b"=").decode()
    return f"{signing_input}.{sig}"


async def send_mini_program_card(material_code: str, external_userid: str, open_kfid: str):
    settings = _get_settings()
    db = get_session_local()()
    try:
        material = db.query(Material).filter(Material.material_code == material_code).first()
        if not material:
            logger.error(f"material not found: {material_code}")
            return

        short_token = _generate_short_token(material_code, settings.JWT_SECRET)
        pagepath = f"pages/material-detail/index?code={material_code}&token={short_token}"

        access_token = await get_access_token(settings.WECOM_CORP_ID, settings.WECOM_KF_SECRET)

        content = {
            "appid": settings.MINI_APPID,
            "title": "文案已保存，点击查看",
            "thumb_media_id": settings.CARD_THUMB_MEDIA_ID,
            "pagepath": pagepath,
        }

        result = await send_msg(access_token, external_userid, open_kfid, "miniprogram", content)

        errcode = result.get("errcode", 0)
        errmsg = result.get("errmsg", "ok")

        if errcode == 0:
            reply_log = ReplyLog(
                material_code=material_code,
                msg_id=result.get("msgid"),
                open_kfid=open_kfid,
                external_userid=external_userid,
                msg_type="miniprogram",
                pagepath=pagepath,
                status="sent",
            )
            material.reply_status = "sent"
        else:
            last_retry = db.query(ReplyLog).filter(
                ReplyLog.material_code == material_code,
                ReplyLog.status == "failed",
            ).order_by(ReplyLog.id.desc()).first()

            retry_count = (last_retry.retry_count + 1) if last_retry else 1

            reply_log = ReplyLog(
                material_code=material_code,
                msg_id=result.get("msgid"),
                open_kfid=open_kfid,
                external_userid=external_userid,
                msg_type="miniprogram",
                pagepath=pagepath,
                status="failed",
                error_code=errcode,
                error_message=errmsg,
                retry_count=retry_count,
            )
            material.reply_status = "reply_failed"

        db.add(reply_log)
        db.commit()

    except Exception as e:
        logger.error(f"send_mini_program_card failed: {e}")
        try:
            material = db.query(Material).filter(Material.material_code == material_code).first()
            if material:
                material.reply_status = "reply_failed"
                db.commit()
        except Exception:
            db.rollback()
    finally:
        db.close()

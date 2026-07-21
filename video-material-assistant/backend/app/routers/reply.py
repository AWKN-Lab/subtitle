import asyncio

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.reply_log import ReplyLog
from ..tasks.send_card import send_mini_program_card
from ..utils.exceptions import NotFoundError

router = APIRouter()


class SendCardRequest(BaseModel):
    material_code: str
    external_userid: str
    open_kfid: str
    title_type: Optional[str] = "default"


@router.post("/reply/miniprogram-card")
async def send_card(body: SendCardRequest):
    asyncio.create_task(
        send_mini_program_card(body.material_code, body.external_userid, body.open_kfid)
    )
    return {"ok": True, "material_code": body.material_code}


@router.post("/reply/retry/{material_code}")
async def retry_card(material_code: str, db: Session = Depends(get_db)):
    last_log = (
        db.query(ReplyLog)
        .filter(
            ReplyLog.material_code == material_code,
            ReplyLog.status == "failed",
        )
        .order_by(ReplyLog.id.desc())
        .first()
    )

    if not last_log:
        raise NotFoundError(message="没有找到失败的回复记录")

    asyncio.create_task(
        send_mini_program_card(material_code, last_log.external_userid, last_log.open_kfid)
    )
    return {"ok": True}

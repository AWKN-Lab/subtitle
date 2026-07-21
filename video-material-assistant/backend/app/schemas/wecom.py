from pydantic import BaseModel
from typing import Optional


class CallbackQuery(BaseModel):
    msg_signature: str
    timestamp: str
    nonce: str
    echostr: Optional[str] = None


class SyncMsgRequest(BaseModel):
    cursor: Optional[str] = None
    token: Optional[str] = None
    limit: int = 1000
    open_kfid: Optional[str] = None


class SendCardRequest(BaseModel):
    material_code: str
    external_userid: str
    open_kfid: str
    title_type: Optional[str] = "default"

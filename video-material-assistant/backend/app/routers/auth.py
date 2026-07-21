import json
import time
import base64
import hmac
import hashlib
from typing import Optional

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import Settings
from ..database import get_db
from ..models.user import User
from ..utils.exceptions import ValidationError

router = APIRouter()


class LoginRequest(BaseModel):
    code: str


def _get_settings():
    return Settings()


def _create_jwt(openid: str, jwt_secret: str) -> str:
    header = base64.urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()).decode().rstrip("=")
    exp = int(time.time()) + 86400 * 7
    payload = base64.urlsafe_b64encode(json.dumps({"openid": openid, "exp": exp}).encode()).decode().rstrip("=")
    signature = hmac.new(
        jwt_secret.encode(),
        f"{header}.{payload}".encode(),
        hashlib.sha256,
    ).digest()
    sig = base64.urlsafe_b64encode(signature).decode().rstrip("=")
    return f"{header}.{payload}.{sig}"


@router.post("/auth/login")
async def login(body: LoginRequest, db: Session = Depends(get_db)):
    settings = _get_settings()
    url = (
        f"https://api.weixin.qq.com/sns/jscode2session"
        f"?appid={settings.MINI_APPID}"
        f"&secret={settings.MINI_SECRET}"
        f"&js_code={body.code}"
        f"&grant_type=authorization_code"
    )

    async with httpx.AsyncClient() as client:
        resp = await client.get(url)
        data = resp.json()

    if "errcode" in data and data["errcode"] != 0:
        raise ValidationError(message=f"微信登录失败: {data.get('errmsg', '')}")

    openid = data.get("openid")
    session_key = data.get("session_key")
    unionid = data.get("unionid")

    if not openid:
        raise ValidationError(message="微信登录失败: 未获取到openid")

    user = db.query(User).filter(User.openid == openid).first()
    if not user:
        user = User(openid=openid, unionid=unionid)
        db.add(user)
        db.commit()
        db.refresh(user)

    token = _create_jwt(openid, settings.JWT_SECRET)

    return {"openid": openid, "token": token}

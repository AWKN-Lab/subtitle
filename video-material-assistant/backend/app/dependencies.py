import json
import base64
import hmac
import hashlib
from fastapi import Depends, Header
from sqlalchemy.orm import Session

from .config import Settings
from .database import get_db
from .models.user import User
from .utils.exceptions import AuthError


def _get_settings():
    return Settings()


def get_current_user(
    authorization: str = Header(default=""),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise AuthError(message="未提供认证令牌")

    token = authorization[7:]
    settings = _get_settings()

    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise AuthError(message="无效的认证令牌")

        signing_input = f"{parts[0]}.{parts[1]}"
        expected_sig = base64.urlsafe_b64encode(
            hmac.new(settings.JWT_SECRET.encode(), signing_input.encode(), hashlib.sha256).digest()
        ).rstrip(b"=").decode()

        if expected_sig != parts[2]:
            raise AuthError(message="认证令牌验证失败")

        payload_bytes = base64.urlsafe_b64decode(parts[1] + "==")
        payload_data = json.loads(payload_bytes)

        import time
        if payload_data.get("exp", 0) < time.time():
            raise AuthError(message="认证令牌已过期")

        openid = payload_data.get("openid")
        if not openid:
            raise AuthError(message="无效的认证令牌")

        user = db.query(User).filter(User.openid == openid).first()
        if not user:
            raise AuthError(message="用户不存在")

        return user

    except AuthError:
        raise
    except Exception:
        raise AuthError(message="认证令牌验证失败")

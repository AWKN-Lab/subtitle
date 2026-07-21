import os
import secrets
import hashlib
from datetime import datetime, timedelta
from typing import Optional

import jwt
from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel, Field

from src.database.connection import get_connection
from src.services.sms_service import sms_service
from src.services.wechat_oauth import wechat_oauth_service

router = APIRouter(prefix="/auth", tags=["auth"])

JWT_SECRET = os.environ.get("JWT_SECRET", secrets.token_hex(32))
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_SECONDS = 86400


def hash_password(password: str) -> str:
    salt = "subtitle_tool_v2"
    combined = f"{salt}{password}".encode()
    return hashlib.sha256(combined).hexdigest()


def create_jwt(user_id: int, role: str = "user") -> str:
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": datetime.utcnow(),
        "exp": datetime.utcnow() + timedelta(seconds=JWT_EXPIRE_SECONDS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def verify_jwt(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None


def verify_token(token: str) -> Optional[int]:
    payload = verify_jwt(token)
    if payload and "sub" in payload:
        try:
            return int(payload["sub"])
        except (ValueError, TypeError):
            return None
    return None


async def require_auth_async(authorization: Optional[str] = Header(None)) -> int:
    if not authorization:
        raise HTTPException(status_code=401, detail="缺少 Authorization header")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization 格式错误，应为 Bearer <token>")
    token = authorization[7:]
    payload = verify_jwt(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Token 无效或已过期")
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token 格式异常")
    return int(user_id)


def require_auth(authorization: Optional[str] = Header(None)) -> int:
    if not authorization:
        raise HTTPException(status_code=401, detail="缺少 Authorization header")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization 格式错误，应为 Bearer <token>")
    token = authorization[7:]
    payload = verify_jwt(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Token 无效或已过期")
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token 格式异常")
    return int(user_id)


async def require_admin_async(authorization: Optional[str] = Header(None)) -> int:
    if not authorization:
        raise HTTPException(status_code=401, detail="缺少 Authorization header")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization 格式错误，应为 Bearer <token>")
    token = authorization[7:]
    payload = verify_jwt(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Token 无效或已过期")
    if payload.get("role") != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token 格式异常")
    return int(user_id)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=50)
    password: str = Field(..., min_length=1, max_length=100)


class LoginResponse(BaseModel):
    token: str
    user_id: int
    role: str
    expires_in: int


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    password: str = Field(..., min_length=6, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=20)
    nickname: Optional[str] = Field(default=None, max_length=50)


class RegisterResponse(BaseModel):
    user_id: int
    username: str
    role: str


class PhoneLoginRequest(BaseModel):
    phone: str = Field(..., min_length=1, max_length=20)
    code: str = Field(..., min_length=1, max_length=10)


class SendCodeRequest(BaseModel):
    phone: str = Field(..., min_length=1, max_length=20)
    code_type: int = Field(default=1)


class WechatCallbackRequest(BaseModel):
    code: str = Field(..., min_length=1)
    state: str = Field(..., min_length=1)


@router.post("/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    with get_connection() as conn:
        cursor = conn.cursor()
        password_hash = hash_password(request.password)
        cursor.execute(
            "SELECT id, role FROM user_account WHERE username = ? AND password_hash = ?",
            (request.username, password_hash),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=401, detail="用户名或密码错误")

        user_id = row["id"]
        role = row["role"] if row["role"] else "user"
        token = create_jwt(user_id, role)
        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE user_account SET last_login_at = ? WHERE id = ?",
            (now, user_id),
        )
        conn.commit()

        return LoginResponse(token=token, user_id=user_id, role=role, expires_in=JWT_EXPIRE_SECONDS)


@router.post("/register", response_model=RegisterResponse)
async def register(request: RegisterRequest):
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM user_account WHERE username = ?", (request.username,))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="用户名已存在")

        if request.phone:
            cursor.execute("SELECT id FROM user_account WHERE phone = ?", (request.phone,))
            if cursor.fetchone():
                raise HTTPException(status_code=400, detail="手机号已注册")

        password_hash = hash_password(request.password)
        cursor.execute(
            "INSERT INTO user_account (username, password_hash, phone, nickname, role) VALUES (?, ?, ?, ?, 'user')",
            (request.username, password_hash, request.phone, request.nickname or request.username),
        )
        conn.commit()
        user_id = cursor.lastrowid

        return RegisterResponse(user_id=user_id, username=request.username, role="user")


@router.get("/me")
async def get_current_user(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, username, phone, nickname, avatar_url, role, vip_level, balance, created_at, last_login_at FROM user_account WHERE id = ?",
            (user_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="用户不存在")
        return {
            "id": row["id"],
            "username": row["username"],
            "phone": row["phone"],
            "nickname": row["nickname"],
            "avatar_url": row["avatar_url"],
            "role": row["role"],
            "vip_level": row["vip_level"],
            "balance": row["balance"],
            "created_at": row["created_at"],
            "last_login_at": row["last_login_at"],
        }


@router.post("/send-code")
async def send_code(request: SendCodeRequest):
    result = sms_service.send_code(request.phone, request.code_type)
    if result.get("code") != 200:
        raise HTTPException(status_code=result["code"], detail=result["message"])
    return {"message": result["message"]}


@router.post("/login-phone", response_model=LoginResponse)
async def login_phone(request: PhoneLoginRequest):
    if not sms_service.verify_code(request.phone, request.code):
        raise HTTPException(status_code=401, detail="验证码错误或已过期")

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, role FROM user_account WHERE phone = ?", (request.phone,))
        row = cursor.fetchone()

        if not row:
            username = f"u_{request.phone[-4:]}"
            cursor.execute(
                "INSERT INTO user_account (username, password_hash, phone, nickname, role) VALUES (?, '', ?, ?, 'user')",
                (username, request.phone, username),
            )
            conn.commit()
            user_id = cursor.lastrowid
            role = "user"
        else:
            user_id = row["id"]
            role = row["role"] if row["role"] else "user"

        token = create_jwt(user_id, role)
        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE user_account SET last_login_at = ? WHERE id = ?",
            (now, user_id),
        )
        conn.commit()

        return LoginResponse(token=token, user_id=user_id, role=role, expires_in=JWT_EXPIRE_SECONDS)


@router.get("/wechat-qrcode")
async def wechat_qrcode():
    result = wechat_oauth_service.get_qrcode_url()
    return result


@router.post("/wechat-callback")
async def wechat_callback(request: WechatCallbackRequest):
    result = wechat_oauth_service.handle_callback(request.code, request.state)
    if result.get("code") != 200:
        raise HTTPException(status_code=result.get("code", 400), detail=result.get("message", "微信授权失败"))

    openid = result["openid"]
    nickname = result.get("nickname", "")
    avatar_url = result.get("avatar_url", "")

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, role FROM user_account WHERE wechat_openid = ?", (openid,))
        row = cursor.fetchone()

        if not row:
            username = f"wx_{openid[:8]}"
            cursor.execute(
                "INSERT INTO user_account (username, password_hash, nickname, avatar_url, wechat_openid, role) VALUES (?, '', ?, ?, ?, 'user')",
                (username, nickname, avatar_url, openid),
            )
            conn.commit()
            user_id = cursor.lastrowid
            role = "user"
        else:
            user_id = row["id"]
            role = row["role"] if row["role"] else "user"
            cursor.execute(
                "UPDATE user_account SET last_login_at = ?, avatar_url = COALESCE(NULLIF(?, ''), avatar_url) WHERE id = ?",
                (datetime.now().isoformat(), avatar_url, user_id),
            )
            conn.commit()

        token = create_jwt(user_id, role)
        return {
            "token": token,
            "user_id": user_id,
            "role": role,
            "expires_in": JWT_EXPIRE_SECONDS,
        }

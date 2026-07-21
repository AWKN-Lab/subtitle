# 用户管理 技术方案

## 元数据

| 字段 | 值 |
|------|-----|
| 日期 | 2026-05-24 |
| 功能 | 用户管理（认证+Admin面板） |
| 版本 | v1.0 |
| 状态 | 草稿 |
| 优先级 | P1 |
| 依赖 | DOC-3 用户支付体系（用户表） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\nodeapi\shell\rm_user.py`（批量删除用户，Python + requests + JWT Bearer） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\nodeapi\shell\remove_user.js`（批量移除Coze Space成员，Node.js + axios + Cookie） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\pages\user\UserProfile.js`（登录UI：微信扫码+手机验证码+注册） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\api\LocalDataService.js`（本地数据持久化：用户信息/Cookie/草稿路径） |

---

## 1. 问题定义

### 当前状态

智影字幕通(subtitle-tool-v2)的用户体系存在以下缺陷：

1. **后端认证简陋**：`src/api/v1/auth.py` 仅支持用户名+密码的注册/登录，使用 SHA256 自哈希 token（非 JWT），无角色区分
2. **前端认证架空**：`src/services/authService.ts` 是纯前端内存态的权限管理，数据存在 IndexedDB，不与后端 auth API 交互
3. **无 Admin 能力**：无法批量管理用户、无法查看用户列表、无法删除用户
4. **无手机号登录**：源项目剪映小助手有微信扫码+手机验证码登录，目标项目缺失
5. **用户表与支付体系不兼容**：现有 `user_account` 表仅有 username/password_hash/email，缺少 phone/nickname/avatar_url/vip_level/role 等支付体系必需字段

### 目标状态

1. 扩展 `user_account` 表，增加 phone/nickname/avatar_url/role 字段，与 DOC-3 支付体系兼容
2. 实现 JWT 认证（替换当前 SHA256 自哈希 token），支持 Bearer Token 标准格式
3. 实现 Admin 角色验证中间件，保护管理端 API
4. 实现手机验证码登录（短信 API 接入）
5. 实现微信扫码登录（微信开放平台 OAuth2）
6. 前端实现 LoginPage + AdminPage 组件
7. 吸收源项目的批量用户管理能力（动态认证，禁止硬编码 Token/Cookie）

### 约束条件

- JWT 密钥必须从环境变量 `JWT_SECRET` 读取，禁止硬编码
- 手机验证码需接入短信服务商（阿里云/腾讯云 SMS），需提前申请签名和模板
- 微信扫码登录需微信开放平台网站应用，需提前申请 AppID/AppSecret
- 用户表扩展必须向后兼容现有 `user_account` 数据（ALTER TABLE 增列，不重建表）
- Admin 角色验证中间件必须复用现有 `require_auth_async` 的认证流程
- 前端 Token 存储统一使用 localStorage 的 `auth_token` 键（与 DOC-3 paymentService 一致）

---

## 2. 方案选项

### 方案 A: JWT 自建认证 + 手机验证码 + 微信扫码

| 维度 | 评估 |
|------|------|
| 复杂度 | 中 — JWT 标准实现，手机验证码和微信扫码需对接第三方 |
| 性能 | JWT 无状态验证，无需查库，性能最优 |
| 可维护性 | 高 — JWT 是行业标准，库成熟（PyJWT），前端解析简单 |
| 风险 | 需要短信服务商和微信开放平台资质；JWT 无法主动撤销（需黑名单机制） |
| 交付周期 | 2-3 周 |

### 方案 B: Session + Cookie 认证

| 维度 | 评估 |
|------|------|
| 复杂度 | 低 — 服务端 Session，实现简单 |
| 性能 | 每次请求需查库验证 Session，高并发时性能下降 |
| 可维护性 | 中 — 需维护 Session 存储，分布式部署需共享 Session |
| 风险 | CSRF 攻击风险；本地桌面应用场景下 Cookie 管理复杂 |
| 交付周期 | 1-2 周 |

### 方案 C: OAuth2 集成（仅第三方登录）

| 维度 | 评估 |
|------|------|
| 复杂度 | 高 — 需实现完整 OAuth2 授权码流程 |
| 性能 | 依赖第三方认证服务，网络延迟不可控 |
| 可维护性 | 低 — 强依赖第三方可用性；用户无第三方账号时无法登录 |
| 风险 | 第三方服务不可用时用户无法登录；需同时支持多种第三方 |
| 交付周期 | 3-4 周 |

### 推荐方案: A（JWT 自建认证 + 手机验证码 + 微信扫码）

**理由**：

1. 源项目剪映小助手已使用 JWT Bearer Token 认证模式（`rm_user.py` 中 `authorization: 'Bearer eyJ...'`），架构模式可复用
2. JWT 无状态特性适合本地部署场景，不依赖服务端 Session 存储
3. 手机验证码登录是源项目核心登录方式，用户习惯已形成
4. 微信扫码登录是源项目的另一核心方式，需保留
5. 用户名+密码登录作为兜底方案，兼容无手机号场景
6. 分期交付：P0 先做 JWT + 用户名密码 + Admin 面板，P1 再接手机验证码和微信扫码

**实施策略**：分两期交付

- **P0（第1周）**: JWT 认证替换 + 用户表扩展 + Admin 管理 API + 前端 LoginPage/AdminPage
- **P1（第2-3周）**: 手机验证码登录 + 微信扫码登录

---

## 3. 实现步骤

### Step 1: 扩展用户表（复用 DOC-3 的 user_account 表，增加 role/phone 等字段）

- 动作: 在 `schema.sql` 中追加 ALTER TABLE 语句，在 `connection.py` 中注册迁移
- 产出: `src/database/schema.sql`（追加）、`src/database/connection.py`（修改 _run_migrations）
- 验证: `python -c "from src.database.connection import init_database; init_database(); print('OK')"`

```sql
-- 用户表扩展：与 DOC-3 支付体系兼容
ALTER TABLE user_account ADD COLUMN phone TEXT;
ALTER TABLE user_account ADD COLUMN nickname TEXT;
ALTER TABLE user_account ADD COLUMN avatar_url TEXT;
ALTER TABLE user_account ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin'));
ALTER TABLE user_account ADD COLUMN vip_level TEXT NOT NULL DEFAULT 'free' CHECK(vip_level IN ('free', 'monthly', 'yearly', 'permanent'));
ALTER TABLE user_account ADD COLUMN vip_expire_at TIMESTAMP;
ALTER TABLE user_account ADD COLUMN balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_account ADD COLUMN wechat_openid TEXT;
ALTER TABLE user_account ADD COLUMN last_login_at TIMESTAMP;

-- 唯一索引：手机号
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_account_phone ON user_account(phone);
-- 唯一索引：微信 OpenID
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_account_wechat_openid ON user_account(wechat_openid);
```

`src/database/connection.py` 的 `_run_migrations` 追加：

```python
migrations = [
    ("processing_job", "options", "TEXT"),
    ("processing_job", "error_message", "TEXT"),
    ("job_artifact", "content", "TEXT"),
    ("user_account", "phone", "TEXT"),
    ("user_account", "nickname", "TEXT"),
    ("user_account", "avatar_url", "TEXT"),
    ("user_account", "role", "TEXT NOT NULL DEFAULT 'user'"),
    ("user_account", "vip_level", "TEXT NOT NULL DEFAULT 'free'"),
    ("user_account", "vip_expire_at", "TIMESTAMP"),
    ("user_account", "balance", "INTEGER NOT NULL DEFAULT 0"),
    ("user_account", "wechat_openid", "TEXT"),
    ("user_account", "last_login_at", "TIMESTAMP"),
]
```

### Step 2: JWT 认证中间件

- 动作: 替换现有 SHA256 自哈希 token 为标准 JWT，实现 admin 角色验证中间件
- 产出: `src/api/v1/auth.py`（重写）
- 验证: `python -c "from src.api.v1.auth import create_jwt, verify_jwt, require_admin_async; print('OK')"`

```python
import os
import secrets
import hashlib
from datetime import datetime, timedelta
from typing import Optional

import jwt
from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel, Field

from src.database.connection import get_connection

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
        "sub": user_id,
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
```

### Step 3: 登录/注册 API（手机验证码 + 微信扫码）

- 动作: 实现手机验证码登录和微信扫码登录的 API 端点
- 产出: `src/api/v1/auth.py`（追加端点）、`src/services/sms_service.py`（新建）、`src/services/wechat_oauth.py`（新建）
- 验证: `python -c "from src.services.sms_service import SmsService; from src.services.wechat_oauth import WechatOAuthService; print('OK')"`

`src/services/sms_service.py`：

```python
import os
import random
import time
from src.database.connection import get_connection


class SmsService:
    SMS_PROVIDER = os.environ.get("SMS_PROVIDER", "aliyun")
    ALIYUN_ACCESS_KEY_ID = os.environ.get("ALIYUN_ACCESS_KEY_ID", "")
    ALIYUN_ACCESS_KEY_SECRET = os.environ.get("ALIYUN_ACCESS_KEY_SECRET", "")
    ALIYUN_SIGN_NAME = os.environ.get("ALIYUN_SIGN_NAME", "")
    ALIYUN_TEMPLATE_CODE = os.environ.get("ALIYUN_TEMPLATE_CODE", "")
    CODE_EXPIRE_SECONDS = 300
    CODE_RATE_LIMIT_SECONDS = 60

    def send_code(self, phone: str, code_type: int = 1) -> dict:
        if not self._check_rate_limit(phone):
            return {"code": 429, "message": "发送过于频繁，请稍后再试"}

        code = f"{random.randint(100000, 999999)}"
        self._store_code(phone, code, code_type)

        if self.SMS_PROVIDER == "aliyun" and self.ALIYUN_ACCESS_KEY_ID:
            success = self._send_aliyun(phone, code)
        else:
            success = True
            print(f"[SMS] 开发模式：验证码 {code} 已发送至 {phone}")

        if success:
            return {"code": 200, "message": "验证码已发送"}
        return {"code": 500, "message": "验证码发送失败"}

    def verify_code(self, phone: str, code: str, code_type: int = 1) -> bool:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT code, expires_at FROM sms_verification WHERE phone = ? AND code_type = ? ORDER BY created_at DESC LIMIT 1",
                (phone, code_type),
            )
            row = cursor.fetchone()
            if not row:
                return False
            if row["code"] != code:
                return False
            if row["expires_at"] and time.time() > float(row["expires_at"]):
                return False
            return True

    def _store_code(self, phone: str, code: str, code_type: int):
        with get_connection() as conn:
            cursor = conn.cursor()
            expires_at = str(time.time() + self.CODE_EXPIRE_SECONDS)
            cursor.execute(
                "INSERT INTO sms_verification (phone, code, code_type, expires_at) VALUES (?, ?, ?, ?)",
                (phone, code, code_type, expires_at),
            )
            conn.commit()

    def _check_rate_limit(self, phone: str) -> bool:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT created_at FROM sms_verification WHERE phone = ? ORDER BY created_at DESC LIMIT 1",
                (phone,),
            )
            row = cursor.fetchone()
            if row and row["created_at"]:
                elapsed = time.time() - float(row["created_at"])
                return elapsed >= self.CODE_RATE_LIMIT_SECONDS
            return True

    def _send_aliyun(self, phone: str, code: str) -> bool:
        try:
            from alibabacloud_dysmsapi20170525.client import Client
            from alibabacloud_dysmsapi20170525 import models as sms_models
            from alibabacloud_tea_openapi import models as open_api_models

            config = open_api_models.Config(
                access_key_id=self.ALIYUN_ACCESS_KEY_ID,
                access_key_secret=self.ALIYUN_ACCESS_KEY_SECRET,
            )
            config.endpoint = "dysmsapi.aliyuncs.com"
            client = Client(config)

            request = sms_models.SendSmsRequest(
                phone_numbers=phone,
                sign_name=self.ALIYUN_SIGN_NAME,
                template_code=self.ALIYUN_TEMPLATE_CODE,
                template_param=f'{{"code":"{code}"}}',
            )
            response = client.send_sms(request)
            return response.body.code == "OK"
        except Exception as e:
            print(f"[SMS] 阿里云短信发送失败: {e}")
            return False


sms_service = SmsService()
```

`src/services/wechat_oauth.py`：

```python
import os
import uuid
import time
import requests


class WechatOAuthService:
    WX_OPEN_APP_ID = os.environ.get("WX_OPEN_APP_ID", "")
    WX_OPEN_APP_SECRET = os.environ.get("WX_OPEN_APP_SECRET", "")
    WX_REDIRECT_URI = os.environ.get("WX_OPEN_REDIRECT_URI", "")

    def get_qrcode_url(self) -> dict:
        state = uuid.uuid4().hex
        url = (
            f"https://open.weixin.qq.com/connect/qrconnect"
            f"?appid={self.WX_OPEN_APP_ID}"
            f"&redirect_uri={self.WX_REDIRECT_URI}"
            f"&response_type=code"
            f"&scope=snsapi_login"
            f"&state={state}"
            f"#wechat_redirect"
        )
        self._store_state(state)
        return {"url": url, "state": state}

    def handle_callback(self, code: str, state: str) -> dict:
        if not self._verify_state(state):
            return {"code": 400, "message": "state 验证失败"}

        token_data = self._get_access_token(code)
        if not token_data:
            return {"code": 400, "message": "获取 access_token 失败"}

        openid = token_data.get("openid")
        access_token = token_data.get("access_token")

        user_info = self._get_user_info(access_token, openid)
        return {
            "code": 200,
            "openid": openid,
            "nickname": user_info.get("nickname", ""),
            "avatar_url": user_info.get("headimgurl", ""),
        }

    def _get_access_token(self, code: str) -> dict | None:
        url = (
            f"https://api.weixin.qq.com/sns/oauth2/access_token"
            f"?appid={self.WX_OPEN_APP_ID}"
            f"&secret={self.WX_OPEN_APP_SECRET}"
            f"&code={code}"
            f"&grant_type=authorization_code"
        )
        resp = requests.get(url, timeout=10)
        data = resp.json()
        if "openid" not in data:
            return None
        return data

    def _get_user_info(self, access_token: str, openid: str) -> dict:
        url = (
            f"https://api.weixin.qq.com/sns/userinfo"
            f"?access_token={access_token}"
            f"&openid={openid}"
            f"&lang=zh_CN"
        )
        resp = requests.get(url, timeout=10)
        return resp.json()

    def _store_state(self, state: str):
        from src.database.connection import get_connection
        with get_connection() as conn:
            cursor = conn.cursor()
            expires_at = str(time.time() + 300)
            cursor.execute(
                "INSERT INTO wechat_oauth_state (state, expires_at) VALUES (?, ?)",
                (state, expires_at),
            )
            conn.commit()

    def _verify_state(self, state: str) -> bool:
        from src.database.connection import get_connection
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT expires_at FROM wechat_oauth_state WHERE state = ?",
                (state,),
            )
            row = cursor.fetchone()
            if not row:
                return False
            if time.time() > float(row["expires_at"]):
                return False
            return True


wechat_oauth_service = WechatOAuthService()
```

`auth.py` 追加端点：

```python
class PhoneLoginRequest(BaseModel):
    phone: str = Field(..., min_length=11, max_length=11)
    code: str = Field(..., min_length=6, max_length=6)


class SendCodeRequest(BaseModel):
    phone: str = Field(..., min_length=11, max_length=11)
    code_type: int = Field(default=1, description="1=登录, 0=注册")


class WechatCallbackRequest(BaseModel):
    code: str = Field(..., min_length=1)
    state: str = Field(..., min_length=1)


@router.post("/send-code")
async def send_verification_code(req: SendCodeRequest):
    from src.services.sms_service import sms_service
    result = sms_service.send_code(req.phone, req.code_type)
    if result["code"] != 200:
        raise HTTPException(status_code=result["code"], detail=result["message"])
    return result


@router.post("/login-phone")
async def login_by_phone(req: PhoneLoginRequest):
    from src.services.sms_service import sms_service
    if not sms_service.verify_code(req.phone, req.code, code_type=1):
        raise HTTPException(status_code=401, detail="验证码错误或已过期")

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, role FROM user_account WHERE phone = ?", (req.phone,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="手机号未注册")

        user_id = row["id"]
        role = row["role"] if row["role"] else "user"
        token = create_jwt(user_id, role)
        now = datetime.now().isoformat()
        cursor.execute("UPDATE user_account SET last_login_at = ? WHERE id = ?", (now, user_id))
        conn.commit()

        return {"token": token, "user_id": user_id, "role": role, "expires_in": JWT_EXPIRE_SECONDS}


@router.get("/wechat-qrcode")
async def get_wechat_qrcode():
    from src.services.wechat_oauth_service import wechat_oauth_service
    if not wechat_oauth_service.WX_OPEN_APP_ID:
        raise HTTPException(status_code=503, detail="微信开放平台未配置，请设置 WX_OPEN_APP_ID 环境变量")
    return wechat_oauth_service.get_qrcode_url()


@router.post("/wechat-callback")
async def wechat_callback(req: WechatCallbackRequest):
    from src.services.wechat_oauth_service import wechat_oauth_service
    result = wechat_oauth_service.handle_callback(req.code, req.state)
    if result["code"] != 200:
        raise HTTPException(status_code=400, detail=result["message"])

    openid = result["openid"]
    nickname = result["nickname"]
    avatar_url = result["avatar_url"]

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, role FROM user_account WHERE wechat_openid = ?", (openid,))
        row = cursor.fetchone()

        if row:
            user_id = row["id"]
            role = row["role"] if row["role"] else "user"
            now = datetime.now().isoformat()
            cursor.execute(
                "UPDATE user_account SET last_login_at = ?, nickname = ?, avatar_url = ? WHERE id = ?",
                (now, nickname, avatar_url, user_id),
            )
        else:
            username = f"wx_{openid[:8]}"
            cursor.execute(
                "INSERT INTO user_account (username, password_hash, nickname, avatar_url, wechat_openid, role) VALUES (?, '', ?, ?, ?, 'user')",
                (username, nickname, avatar_url, openid),
            )
            user_id = cursor.lastrowid
            role = "user"

        conn.commit()
        token = create_jwt(user_id, role)
        return {"token": token, "user_id": user_id, "role": role, "expires_in": JWT_EXPIRE_SECONDS}
```

### Step 4: Admin 管理 API

- 动作: 实现用户列表、批量删除、角色修改等 Admin 端点，吸收源项目 rm_user.py 的能力但改为动态认证
- 产出: `src/api/v1/admin.py`（新建）
- 验证: `python -c "from src.api.v1.admin import router; print(f'routes: {len(router.routes)}')"`

```python
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Header, Query
from pydantic import BaseModel, Field

from src.database.connection import get_connection
from src.api.v1.auth import require_admin_async

router = APIRouter(prefix="/admin", tags=["admin"])


class UpdateRoleRequest(BaseModel):
    role: str = Field(..., pattern="^(user|admin)$")


class BatchDeleteRequest(BaseModel):
    user_ids: list[int] = Field(..., min_length=1, max_length=100)


@router.get("/users")
async def list_users(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=50),
    authorization: Optional[str] = Header(None),
):
    await require_admin_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        where_clause = ""
        params = []

        if search:
            where_clause = "WHERE username LIKE ? OR phone LIKE ? OR nickname LIKE ?"
            like_param = f"%{search}%"
            params = [like_param, like_param, like_param]

        cursor.execute(f"SELECT COUNT(*) as total FROM user_account {where_clause}", params)
        total = cursor.fetchone()["total"]

        offset = (page - 1) * page_size
        cursor.execute(
            f"""SELECT id, username, phone, nickname, avatar_url, role, vip_level, balance,
                       wechat_openid, created_at, last_login_at
                FROM user_account {where_clause}
                ORDER BY created_at DESC
                LIMIT ? OFFSET ?""",
            params + [page_size, offset],
        )
        rows = cursor.fetchall()

        return {
            "total": total,
            "page": page,
            "page_size": page_size,
            "users": [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "phone": r["phone"],
                    "nickname": r["nickname"],
                    "avatar_url": r["avatar_url"],
                    "role": r["role"],
                    "vip_level": r["vip_level"],
                    "balance": r["balance"],
                    "wechat_openid": r["wechat_openid"],
                    "created_at": r["created_at"],
                    "last_login_at": r["last_login_at"],
                }
                for r in rows
            ],
        }


@router.get("/users/{user_id}")
async def get_user(user_id: int, authorization: Optional[str] = Header(None)):
    await require_admin_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, username, phone, nickname, avatar_url, role, vip_level, balance, wechat_openid, created_at, last_login_at FROM user_account WHERE id = ?",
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
            "wechat_openid": row["wechat_openid"],
            "created_at": row["created_at"],
            "last_login_at": row["last_login_at"],
        }


@router.put("/users/{user_id}/role")
async def update_user_role(user_id: int, req: UpdateRoleRequest, authorization: Optional[str] = Header(None)):
    admin_id = await require_admin_async(authorization)

    if user_id == admin_id:
        raise HTTPException(status_code=400, detail="不能修改自己的角色")

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM user_account WHERE id = ?", (user_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="用户不存在")

        cursor.execute("UPDATE user_account SET role = ? WHERE id = ?", (req.role, user_id))
        conn.commit()

    return {"code": 200, "message": f"用户角色已更新为 {req.role}"}


@router.delete("/users/{user_id}")
async def delete_user(user_id: int, authorization: Optional[str] = Header(None)):
    admin_id = await require_admin_async(authorization)

    if user_id == admin_id:
        raise HTTPException(status_code=400, detail="不能删除自己")

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM user_account WHERE id = ?", (user_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="用户不存在")

        cursor.execute("DELETE FROM user_account WHERE id = ?", (user_id,))
        conn.commit()

    return {"code": 200, "message": "用户已删除"}


@router.post("/users/batch-delete")
async def batch_delete_users(req: BatchDeleteRequest, authorization: Optional[str] = Header(None)):
    admin_id = await require_admin_async(authorization)

    if admin_id in req.user_ids:
        raise HTTPException(status_code=400, detail="不能删除自己")

    with get_connection() as conn:
        cursor = conn.cursor()
        placeholders = ",".join("?" * len(req.user_ids))
        cursor.execute(
            f"DELETE FROM user_account WHERE id IN ({placeholders}) AND id != ?",
            req.user_ids + [admin_id],
        )
        deleted_count = cursor.rowcount
        conn.commit()

    return {"code": 200, "message": f"已删除 {deleted_count} 个用户", "deleted_count": deleted_count}


@router.get("/stats")
async def get_admin_stats(authorization: Optional[str] = Header(None)):
    await require_admin_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) as total FROM user_account")
        total_users = cursor.fetchone()["total"]

        cursor.execute("SELECT COUNT(*) as total FROM user_account WHERE role = 'admin'")
        admin_count = cursor.fetchone()["total"]

        cursor.execute("SELECT COUNT(*) as total FROM user_account WHERE vip_level != 'free'")
        vip_count = cursor.fetchone()["total"]

        cursor.execute(
            "SELECT COUNT(*) as total FROM user_account WHERE last_login_at > datetime('now', '-7 days')"
        )
        active_weekly = cursor.fetchone()["total"]

    return {
        "total_users": total_users,
        "admin_count": admin_count,
        "vip_count": vip_count,
        "active_weekly": active_weekly,
    }
```

### Step 5: 前端 LoginPage 组件

- 动作: 实现登录页面，支持用户名密码/手机验证码/微信扫码三种方式
- 产出: `src/pages/LoginPage.tsx`（新建）、`src/services/userService.ts`（新建）、`src/hooks/useAuthStore.ts`（新建）
- 验证: `npx tsc --noEmit src/pages/LoginPage.tsx`

`src/services/userService.ts`：

```typescript
import { servicesConfig } from "../config/services";

const BASE = servicesConfig.backendUrl;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("auth_token") || "";
  const resp = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || `请求失败: ${resp.status}`);
  }
  return resp.json();
}

export interface LoginResult {
  token: string;
  user_id: number;
  role: string;
  expires_in: number;
}

export interface UserInfo {
  id: number;
  username: string;
  phone: string | null;
  nickname: string | null;
  avatar_url: string | null;
  role: string;
  vip_level: string;
  balance: number;
  created_at: string;
  last_login_at: string | null;
}

export interface AdminUserListResult {
  total: number;
  page: number;
  page_size: number;
  users: UserInfo[];
}

export interface AdminStats {
  total_users: number;
  admin_count: number;
  vip_count: number;
  active_weekly: number;
}

export const userService = {
  login: (username: string, password: string) =>
    request<LoginResult>("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  register: (username: string, password: string, phone?: string, nickname?: string) =>
    request<LoginResult>("/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, phone, nickname }),
    }),

  loginByPhone: (phone: string, code: string) =>
    request<LoginResult>("/v1/auth/login-phone", {
      method: "POST",
      body: JSON.stringify({ phone, code }),
    }),

  sendCode: (phone: string, codeType: number = 1) =>
    request<{ code: number; message: string }>("/v1/auth/send-code", {
      method: "POST",
      body: JSON.stringify({ phone, code_type: codeType }),
    }),

  getWechatQrcode: () =>
    request<{ url: string; state: string }>("/v1/auth/wechat-qrcode"),

  wechatCallback: (code: string, state: string) =>
    request<LoginResult>("/v1/auth/wechat-callback", {
      method: "POST",
      body: JSON.stringify({ code, state }),
    }),

  getCurrentUser: () => request<UserInfo>("/v1/auth/me"),

  adminListUsers: (page: number = 1, pageSize: number = 20, search?: string) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (search) params.set("search", search);
    return request<AdminUserListResult>(`/v1/admin/users?${params}`);
  },

  adminDeleteUser: (userId: number) =>
    request<{ code: number; message: string }>(`/v1/admin/users/${userId}`, { method: "DELETE" }),

  adminBatchDelete: (userIds: number[]) =>
    request<{ code: number; message: string; deleted_count: number }>("/v1/admin/users/batch-delete", {
      method: "POST",
      body: JSON.stringify({ user_ids: userIds }),
    }),

  adminUpdateRole: (userId: number, role: string) =>
    request<{ code: number; message: string }>(`/v1/admin/users/${userId}/role`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    }),

  adminGetStats: () => request<AdminStats>("/v1/admin/stats"),
};
```

`src/hooks/useAuthStore.ts`：

```typescript
import { create } from "zustand";
import { userService, LoginResult, UserInfo } from "../services/userService";

interface AuthState {
  token: string;
  user: UserInfo | null;
  isAuthenticated: boolean;
  isAdmin: boolean;

  login: (username: string, password: string) => Promise<void>;
  loginByPhone: (phone: string, code: string) => Promise<void>;
  loginByWechat: (code: string, state: string) => Promise<void>;
  register: (username: string, password: string, phone?: string, nickname?: string) => Promise<void>;
  logout: () => void;
  fetchCurrentUser: () => Promise<void>;
  restoreSession: () => Promise<void>;
}

function handleLoginResult(result: LoginResult): Partial<AuthState> {
  localStorage.setItem("auth_token", result.token);
  return {
    token: result.token,
    isAuthenticated: true,
    isAdmin: result.role === "admin",
  };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: localStorage.getItem("auth_token") || "",
  user: null,
  isAuthenticated: !!localStorage.getItem("auth_token"),
  isAdmin: false,

  login: async (username, password) => {
    const result = await userService.login(username, password);
    const stateUpdate = handleLoginResult(result);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  loginByPhone: async (phone, code) => {
    const result = await userService.loginByPhone(phone, code);
    const stateUpdate = handleLoginResult(result);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  loginByWechat: async (code, state) => {
    const result = await userService.wechatCallback(code, state);
    const stateUpdate = handleLoginResult(result);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  register: async (username, password, phone, nickname) => {
    await userService.register(username, password, phone, nickname);
    const loginResult = await userService.login(username, password);
    const stateUpdate = handleLoginResult(loginResult);
    set(stateUpdate);
    await get().fetchCurrentUser();
  },

  logout: () => {
    localStorage.removeItem("auth_token");
    set({ token: "", user: null, isAuthenticated: false, isAdmin: false });
  },

  fetchCurrentUser: async () => {
    try {
      const user = await userService.getCurrentUser();
      set({ user, isAdmin: user.role === "admin" });
    } catch {
      set({ token: "", user: null, isAuthenticated: false, isAdmin: false });
      localStorage.removeItem("auth_token");
    }
  },

  restoreSession: async () => {
    const token = localStorage.getItem("auth_token");
    if (!token) return;
    try {
      await get().fetchCurrentUser();
    } catch {
      localStorage.removeItem("auth_token");
      set({ token: "", user: null, isAuthenticated: false, isAdmin: false });
    }
  },
}));
```

`src/pages/LoginPage.tsx`：

```tsx
import React, { useState, useEffect, useRef } from "react";
import { useAuthStore } from "../hooks/useAuthStore";
import { userService } from "../services/userService";
import QRCode from "qrcode";

type LoginTab = "password" | "phone" | "wechat";

export const LoginPage: React.FC = () => {
  const { login, loginByPhone, loginByWechat, register } = useAuthStore();
  const [tab, setTab] = useState<LoginTab>("password");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [wechatState, setWechatState] = useState("");
  const [error, setError] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (isRegister) {
        await register(username, password);
      } else {
        await login(username, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    }
  };

  const handleSendCode = async () => {
    if (!phone || phone.length !== 11) {
      setError("请输入正确的手机号");
      return;
    }
    try {
      await userService.sendCode(phone, 1);
      setCountdown(60);
      timerRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "发送验证码失败");
    }
  };

  const handlePhoneLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await loginByPhone(phone, code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    }
  };

  const handleWechatLogin = async () => {
    try {
      const result = await userService.getWechatQrcode();
      setWechatState(result.state);
      const qrDataUrl = await QRCode.toDataURL(result.url);
      setQrCodeUrl(qrDataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "获取微信二维码失败");
    }
  };

  useEffect(() => {
    if (tab === "wechat") {
      handleWechatLogin();
    }
  }, [tab]);

  const tabs: { key: LoginTab; label: string }[] = [
    { key: "password", label: "密码登录" },
    { key: "phone", label: "手机登录" },
    { key: "wechat", label: "微信登录" },
  ];

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="w-full max-w-md rounded-lg bg-white p-8 shadow-lg">
        <h2 className="mb-6 text-center text-2xl font-bold text-gray-800">智影字幕通</h2>

        <div className="mb-6 flex border-b">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => { setTab(t.key); setError(""); }}
              className={`flex-1 border-b-2 pb-2 text-sm font-medium transition-colors ${
                tab === t.key ? "border-blue-500 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>
        )}

        {tab === "password" && (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">用户名</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full rounded-lg border px-3 py-2 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="w-full rounded-lg border px-3 py-2 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 py-2 text-white hover:bg-blue-700"
            >
              {isRegister ? "注册" : "登录"}
            </button>
            <button
              type="button"
              onClick={() => { setIsRegister(!isRegister); setError(""); }}
              className="w-full text-sm text-blue-600 hover:underline"
            >
              {isRegister ? "已有账号？去登录" : "没有账号？去注册"}
            </button>
          </form>
        )}

        {tab === "phone" && (
          <form onSubmit={handlePhoneLogin} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">手机号</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                maxLength={11}
                className="w-full rounded-lg border px-3 py-2 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">验证码</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  maxLength={6}
                  className="flex-1 rounded-lg border px-3 py-2 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={countdown > 0}
                  className="rounded-lg bg-gray-100 px-4 py-2 text-sm disabled:opacity-50"
                >
                  {countdown > 0 ? `${countdown}s` : "获取验证码"}
                </button>
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 py-2 text-white hover:bg-blue-700"
            >
              登录
            </button>
          </form>
        )}

        {tab === "wechat" && (
          <div className="flex flex-col items-center space-y-4">
            {qrCodeUrl ? (
              <>
                <img src={qrCodeUrl} alt="微信扫码登录" className="h-52 w-52" />
                <p className="text-sm text-gray-500">请使用微信扫描二维码登录</p>
              </>
            ) : (
              <div className="h-52 w-52 animate-pulse rounded-lg bg-gray-100" />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
```

### Step 6: 前端 AdminPage 组件

- 动作: 实现用户管理面板，支持用户列表、搜索、批量删除、角色修改
- 产出: `src/pages/AdminPage.tsx`（新建）
- 验证: `npx tsc --noEmit src/pages/AdminPage.tsx`

```tsx
import React, { useEffect, useState, useCallback } from "react";
import { useAuthStore } from "../hooks/useAuthStore";
import { userService, UserInfo, AdminStats } from "../services/userService";

export const AdminPage: React.FC = () => {
  const { isAdmin, logout, user } = useAuthStore();
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const result = await userService.adminListUsers(page, 20, search || undefined);
      setUsers(result.users);
      setTotal(result.total);
    } catch (err) {
      console.error("获取用户列表失败:", err);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  const fetchStats = useCallback(async () => {
    try {
      const s = await userService.adminGetStats();
      setStats(s);
    } catch (err) {
      console.error("获取统计信息失败:", err);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    fetchUsers();
    fetchStats();
  }, [isAdmin, fetchUsers, fetchStats]);

  const handleDelete = async (userId: number) => {
    if (!confirm("确定删除此用户？此操作不可撤销。")) return;
    try {
      await userService.adminDeleteUser(userId);
      fetchUsers();
      fetchStats();
    } catch (err) {
      alert(err instanceof Error ? err.message : "删除失败");
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`确定删除 ${selectedIds.size} 个用户？此操作不可撤销。`)) return;
    try {
      await userService.adminBatchDelete(Array.from(selectedIds));
      setSelectedIds(new Set());
      fetchUsers();
      fetchStats();
    } catch (err) {
      alert(err instanceof Error ? err.message : "批量删除失败");
    }
  };

  const handleToggleRole = async (userId: number, currentRole: string) => {
    const newRole = currentRole === "admin" ? "user" : "admin";
    try {
      await userService.adminUpdateRole(userId, newRole);
      fetchUsers();
    } catch (err) {
      alert(err instanceof Error ? err.message : "修改角色失败");
    }
  };

  const toggleSelect = (userId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-lg text-red-500">需要管理员权限才能访问此页面</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">用户管理</h1>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-500">当前用户: {user?.nickname || user?.username}</span>
          <button onClick={logout} className="rounded bg-gray-200 px-3 py-1 text-sm hover:bg-gray-300">
            退出
          </button>
        </div>
      </div>

      {stats && (
        <div className="mb-6 grid grid-cols-4 gap-4">
          <div className="rounded-lg bg-blue-50 p-4">
            <div className="text-2xl font-bold text-blue-600">{stats.total_users}</div>
            <div className="text-sm text-gray-600">总用户数</div>
          </div>
          <div className="rounded-lg bg-green-50 p-4">
            <div className="text-2xl font-bold text-green-600">{stats.vip_count}</div>
            <div className="text-sm text-gray-600">VIP 用户</div>
          </div>
          <div className="rounded-lg bg-orange-50 p-4">
            <div className="text-2xl font-bold text-orange-600">{stats.active_weekly}</div>
            <div className="text-sm text-gray-600">近7日活跃</div>
          </div>
          <div className="rounded-lg bg-purple-50 p-4">
            <div className="text-2xl font-bold text-purple-600">{stats.admin_count}</div>
            <div className="text-sm text-gray-600">管理员</div>
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="搜索用户名/手机号/昵称"
          className="flex-1 rounded-lg border px-3 py-2"
        />
        {selectedIds.size > 0 && (
          <button
            onClick={handleBatchDelete}
            className="rounded-lg bg-red-500 px-4 py-2 text-sm text-white hover:bg-red-600"
          >
            批量删除 ({selectedIds.size})
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">加载中...</div>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b bg-gray-50">
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">
                <input
                  type="checkbox"
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(new Set(users.map((u) => u.id)));
                    } else {
                      setSelectedIds(new Set());
                    }
                  }}
                  checked={selectedIds.size === users.length && users.length > 0}
                />
              </th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">ID</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">用户名</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">昵称</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">手机号</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">角色</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">VIP</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">注册时间</th>
              <th className="px-4 py-2 text-left text-sm font-medium text-gray-600">操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b hover:bg-gray-50">
                <td className="px-4 py-2">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(u.id)}
                    onChange={() => toggleSelect(u.id)}
                  />
                </td>
                <td className="px-4 py-2 text-sm">{u.id}</td>
                <td className="px-4 py-2 text-sm">{u.username}</td>
                <td className="px-4 py-2 text-sm">{u.nickname || "-"}</td>
                <td className="px-4 py-2 text-sm">{u.phone || "-"}</td>
                <td className="px-4 py-2">
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-xs ${
                      u.role === "admin" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {u.role}
                  </span>
                </td>
                <td className="px-4 py-2">
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-xs ${
                      u.vip_level !== "free" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {u.vip_level}
                  </span>
                </td>
                <td className="px-4 py-2 text-xs text-gray-500">{u.created_at}</td>
                <td className="px-4 py-2 space-x-2">
                  <button
                    onClick={() => handleToggleRole(u.id, u.role)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    {u.role === "admin" ? "降为用户" : "升为管理员"}
                  </button>
                  <button
                    onClick={() => handleDelete(u.id)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    删除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-gray-500">共 {total} 条</span>
        <div className="flex gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          >
            上一页
          </button>
          <span className="px-3 py-1 text-sm">{page}</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page * 20 >= total}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          >
            下一页
          </button>
        </div>
      </div>
    </div>
  );
};
```

### Step 7: 注册路由到主应用 + 数据库迁移表

- 动作: 在 `backend_api.py` 中注册 admin 路由，在 `schema.sql` 中追加 SMS 和微信 OAuth 临时表
- 产出: `backend_api.py`（修改）、`src/database/schema.sql`（追加）
- 验证: `python -c "from backend_api import app; routes=[r.path for r in app.routes]; print(any('/admin' in r for r in routes))"`

`backend_api.py` 追加 import：

```python
from src.api.v1 import admin as admin_api
```

`backend_api.py` 追加路由注册：

```python
app.include_router(admin_api.router, prefix="/api/v1")
```

`schema.sql` 追加：

```sql
-- 短信验证码临时表
CREATE TABLE IF NOT EXISTS sms_verification (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    code TEXT NOT NULL,
    code_type INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sms_verification_phone ON sms_verification(phone);

-- 微信 OAuth state 临时表
CREATE TABLE IF NOT EXISTS wechat_oauth_state (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    state TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_wechat_oauth_state ON wechat_oauth_state(state);
```

### Step 8: 环境变量配置 + 初始管理员种子

- 动作: 更新 `.env.example`，创建管理员种子脚本
- 产出: `.env.example`（追加）、`scripts/seed_admin.py`（新建）
- 验证: `python scripts/seed_admin.py && python -c "from src.database.connection import get_connection; c=get_connection(); r=c.cursor().execute(\"SELECT role FROM user_account WHERE username='admin'\").fetchone(); print(r['role'])"`

`.env.example` 追加：

```env
# JWT 认证
JWT_SECRET=your-jwt-secret-key-at-least-32-chars

# 阿里云短信配置
SMS_PROVIDER=aliyun
ALIYUN_ACCESS_KEY_ID=
ALIYUN_ACCESS_KEY_SECRET=
ALIYUN_SIGN_NAME=
ALIYUN_TEMPLATE_CODE=

# 微信开放平台扫码登录
WX_OPEN_APP_ID=
WX_OPEN_APP_SECRET=
WX_OPEN_REDIRECT_URI=
```

`scripts/seed_admin.py`：

```python
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.database.connection import init_database, get_connection
from src.api.v1.auth import hash_password

ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "admin123456"


def seed():
    init_database()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM user_account WHERE username = ?", (ADMIN_USERNAME,))
        if cursor.fetchone():
            print(f"管理员账户 '{ADMIN_USERNAME}' 已存在，跳过")
            return

        password_hash = hash_password(ADMIN_PASSWORD)
        cursor.execute(
            "INSERT INTO user_account (username, password_hash, nickname, role) VALUES (?, ?, '系统管理员', 'admin')",
            (ADMIN_USERNAME, password_hash),
        )
        conn.commit()
        print(f"管理员账户已创建: {ADMIN_USERNAME} / {ADMIN_PASSWORD}")
        print("请登录后立即修改密码！")


if __name__ == "__main__":
    seed()
```

---

## 4. 关键接口

### 4.1 用户名密码登录

```
POST /api/v1/auth/login
Content-Type: application/json
```

请求体：

```json
{
  "username": "admin",
  "password": "admin123456"
}
```

响应 200：

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOjEsInJvbGUiOiJhZG1pbiIsImlhdCI6MTczNTE4NzIwMCwiZXhwIjoxNzM1MjczNjAwfQ.xxx",
  "user_id": 1,
  "role": "admin",
  "expires_in": 86400
}
```

错误 401：

```json
{
  "detail": "用户名或密码错误"
}
```

### 4.2 用户注册

```
POST /api/v1/auth/register
Content-Type: application/json
```

请求体：

```json
{
  "username": "testuser",
  "password": "test123456",
  "phone": "13800138000",
  "nickname": "测试用户"
}
```

响应 200：

```json
{
  "user_id": 2,
  "username": "testuser",
  "role": "user"
}
```

### 4.3 发送手机验证码

```
POST /api/v1/auth/send-code
Content-Type: application/json
```

请求体：

```json
{
  "phone": "13800138000",
  "code_type": 1
}
```

响应 200：

```json
{
  "code": 200,
  "message": "验证码已发送"
}
```

错误 429：

```json
{
  "detail": "发送过于频繁，请稍后再试"
}
```

### 4.4 手机验证码登录

```
POST /api/v1/auth/login-phone
Content-Type: application/json
```

请求体：

```json
{
  "phone": "13800138000",
  "code": "123456"
}
```

响应 200：

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user_id": 2,
  "role": "user",
  "expires_in": 86400
}
```

### 4.5 获取微信扫码二维码

```
GET /api/v1/auth/wechat-qrcode
```

响应 200：

```json
{
  "url": "https://open.weixin.qq.com/connect/qrconnect?appid=...&state=abc123",
  "state": "abc123"
}
```

错误 503：

```json
{
  "detail": "微信开放平台未配置，请设置 WX_OPEN_APP_ID 环境变量"
}
```

### 4.6 微信扫码回调

```
POST /api/v1/auth/wechat-callback
Content-Type: application/json
```

请求体：

```json
{
  "code": "021abc",
  "state": "abc123"
}
```

响应 200：

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user_id": 3,
  "role": "user",
  "expires_in": 86400
}
```

### 4.7 获取当前用户信息

```
GET /api/v1/auth/me
Authorization: Bearer <token>
```

响应 200：

```json
{
  "id": 1,
  "username": "admin",
  "phone": null,
  "nickname": "系统管理员",
  "avatar_url": null,
  "role": "admin",
  "vip_level": "free",
  "balance": 0,
  "created_at": "2026-05-24T10:00:00",
  "last_login_at": "2026-05-24T15:30:00"
}
```

### 4.8 Admin: 用户列表

```
GET /api/v1/admin/users?page=1&page_size=20&search=关键词
Authorization: Bearer <admin_token>
```

响应 200：

```json
{
  "total": 42,
  "page": 1,
  "page_size": 20,
  "users": [
    {
      "id": 1,
      "username": "admin",
      "phone": null,
      "nickname": "系统管理员",
      "avatar_url": null,
      "role": "admin",
      "vip_level": "free",
      "balance": 0,
      "wechat_openid": null,
      "created_at": "2026-05-24T10:00:00",
      "last_login_at": "2026-05-24T15:30:00"
    }
  ]
}
```

错误 403：

```json
{
  "detail": "需要管理员权限"
}
```

### 4.9 Admin: 修改用户角色

```
PUT /api/v1/admin/users/2/role
Authorization: Bearer <admin_token>
Content-Type: application/json
```

请求体：

```json
{
  "role": "admin"
}
```

响应 200：

```json
{
  "code": 200,
  "message": "用户角色已更新为 admin"
}
```

### 4.10 Admin: 删除用户

```
DELETE /api/v1/admin/users/2
Authorization: Bearer <admin_token>
```

响应 200：

```json
{
  "code": 200,
  "message": "用户已删除"
}
```

### 4.11 Admin: 批量删除用户

```
POST /api/v1/admin/users/batch-delete
Authorization: Bearer <admin_token>
Content-Type: application/json
```

请求体：

```json
{
  "user_ids": [2, 3, 5]
}
```

响应 200：

```json
{
  "code": 200,
  "message": "已删除 3 个用户",
  "deleted_count": 3
}
```

### 4.12 Admin: 统计信息

```
GET /api/v1/admin/stats
Authorization: Bearer <admin_token>
```

响应 200：

```json
{
  "total_users": 42,
  "admin_count": 2,
  "vip_count": 15,
  "active_weekly": 28
}
```

### 4.13 React 组件 Props

**LoginPage** — 无 Props（自包含页面组件，内部使用 useAuthStore）

**AdminPage** — 无 Props（自包含页面组件，内部使用 useAuthStore + userService）

**useAuthStore** 状态接口：

```typescript
interface AuthState {
  token: string;
  user: UserInfo | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (username: string, password: string) => Promise<void>;
  loginByPhone: (phone: string, code: string) => Promise<void>;
  loginByWechat: (code: string, state: string) => Promise<void>;
  register: (username: string, password: string, phone?: string, nickname?: string) => Promise<void>;
  logout: () => void;
  fetchCurrentUser: () => Promise<void>;
  restoreSession: () => Promise<void>;
}
```

---

## 5. 风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| JWT 密钥泄露 | 低 | 全部 Token 可伪造 | JWT_SECRET 从环境变量读取，不提交代码库；生产环境使用 64 位随机密钥 |
| JWT 无法主动撤销 | 中 | 已登出用户的 Token 在过期前仍有效 | Token 有效期 24h；敏感操作（删除用户、修改角色）在服务端二次验证 role；后续可引入 Token 黑名单 |
| 手机验证码被暴力破解 | 中 | 账号被盗 | 验证码 6 位 + 5 分钟过期；同一手机号 60 秒内只能发 1 次；同一 IP 10 次/分钟限流 |
| 微信开放平台审核未通过 | 高 | 微信扫码登录不可用 | P0 先上线用户名密码+手机验证码登录，微信扫码作为 P1 追加；降级时 wechat-qrcode 接口返回 503 |
| 阿里云短信签名审核未通过 | 中 | 手机验证码登录不可用 | 开发模式自动跳过短信发送，验证码打印到控制台；P0 先上线用户名密码登录 |
| SQLite ALTER TABLE 兼容性 | 低 | 迁移失败 | 使用 _column_exists 检查后再 ALTER；SQLite 3.35+ 支持 ALTER TABLE ADD COLUMN；迁移失败不阻塞启动 |
| 管理员误删自己 | 低 | 系统无管理员 | 后端强制校验 `user_id != admin_id`；种子脚本可重建管理员 |
| 前端 Token 过期后操作失败 | 中 | 用户体验差 | 401 响应自动跳转登录页；useAuthStore.fetchCurrentUser 失败时清除 Token |

---

## 6. 验证计划

### 单元测试

覆盖 `auth.py` 核心逻辑：

```python
# tests/test_user_management.py
import pytest
from src.api.v1.auth import create_jwt, verify_jwt, hash_password, require_admin_async
from src.database.connection import init_database, get_connection


@pytest.fixture(autouse=True)
def setup_db():
    init_database()


def test_create_and_verify_jwt():
    token = create_jwt(user_id=1, role="admin")
    payload = verify_jwt(token)
    assert payload is not None
    assert payload["sub"] == 1
    assert payload["role"] == "admin"


def test_verify_expired_jwt():
    import time
    from src.api.v1.auth import JWT_SECRET, JWT_ALGORITHM
    import jwt as pyjwt
    token = pyjwt.encode(
        {"sub": 1, "role": "user", "exp": 0, "iat": 0},
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )
    assert verify_jwt(token) is None


def test_verify_invalid_jwt():
    assert verify_jwt("invalid.token.here") is None


def test_hash_password():
    h1 = hash_password("test123")
    h2 = hash_password("test123")
    assert h1 == h2
    assert len(h1) == 64


def test_register_and_login():
    from fastapi.testclient import TestClient
    from backend_api import app
    client = TestClient(app)

    resp = client.post("/api/v1/auth/register", json={
        "username": "testuser",
        "password": "test123456",
        "nickname": "测试",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert data["username"] == "testuser"
    assert data["role"] == "user"

    resp = client.post("/api/v1/auth/login", json={
        "username": "testuser",
        "password": "test123456",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert "token" in data
    assert data["role"] == "user"


def test_admin_middleware_rejects_non_admin():
    from fastapi.testclient import TestClient
    from backend_api import app
    client = TestClient(app)

    client.post("/api/v1/auth/register", json={"username": "normal", "password": "123456"})
    login_resp = client.post("/api/v1/auth/login", json={"username": "normal", "password": "123456"})
    token = login_resp.json()["token"]

    resp = client.get("/api/v1/admin/users", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 403
```

运行：`python -m pytest tests/test_user_management.py -v`

### 集成测试

1. **JWT 全流程**：注册 → 登录 → 获取 Token → 调用 /auth/me → 返回用户信息
2. **Admin 权限**：普通用户调用 /admin/users → 403；管理员调用 → 200
3. **批量删除**：创建 3 个用户 → 批量删除 2 个 → 确认剩余 1 个
4. **角色修改**：普通用户 → 升为 admin → 调用 admin 接口成功 → 降回 user → 调用 admin 接口 403

### 端到端验证

1. 前端登录页 → 输入用户名密码 → 登录成功 → 跳转工作台
2. 前端登录页 → 切换手机登录 → 输入手机号 → 获取验证码 → 输入验证码 → 登录成功
3. 前端登录页 → 切换微信登录 → 显示二维码（需配置微信开放平台）
4. Admin 页面 → 查看用户列表 → 搜索用户 → 修改角色 → 批量删除
5. Token 过期 → 自动跳转登录页

---

## 7. 回退方案

如果微信开放平台或阿里云短信审核受阻，仅支持用户名+密码登录：

1. 用户名密码注册/登录作为基础能力，始终可用
2. 手机验证码端点返回 503 + "短信服务暂未配置"
3. 微信扫码端点返回 503 + "微信开放平台暂未配置"
4. 前端 LoginPage 仅显示"密码登录"Tab，隐藏"手机登录"和"微信登录"Tab
5. Admin 面板功能完整可用，不受影响

回退方案代码改动：前端 LoginPage 根据 `/api/v1/auth/wechat-qrcode` 和 `/api/v1/auth/send-code` 的 503 响应动态隐藏对应 Tab。

---

## 8. 执行检查清单 (RLPVV)

- [x] **Read**: 源码已分析（rm_user.py 批量删除逻辑+硬编码Token风险、remove_user.js Coze成员管理+硬编码Cookie风险、UserProfile.js 三种登录UI+QRCode轮询、LocalDataService.js localStorage持久化模式）
- [x] **Read**: 目标项目已分析（backend_api.py FastAPI架构+路由注册模式、auth.py SHA256自哈希token+require_auth_async、schema.sql user_account表结构、connection.py 迁移机制、services.ts 前端配置、authService.ts 前端权限管理）
- [x] **Read**: DOC-3 支付体系已分析（payment-system-design.md 的 user_account 外键关系、payment API 的 require_auth_async 调用模式、paymentService.ts 的 Bearer Token 使用方式）
- [x] **Locate**: 必改/可能改/不动文件清单
  - 必改: `src/database/schema.sql`、`src/database/connection.py`、`src/api/v1/auth.py`、`backend_api.py`、`.env.example`
  - 新增: `src/api/v1/admin.py`、`src/services/sms_service.py`、`src/services/wechat_oauth.py`、`src/pages/LoginPage.tsx`、`src/pages/AdminPage.tsx`、`src/services/userService.ts`、`src/hooks/useAuthStore.ts`、`scripts/seed_admin.py`
  - 可能改: `src/App.tsx`（路由配置）、`src/services/authService.ts`（替换为 useAuthStore）
  - 不动: 现有5个Python服务(whisper/translate/tts/speaker)、现有前端业务组件(SubtitleEditor/VideoPlayer等)、DOC-3支付体系代码(payment.py/paymentService.ts等)
- [x] **Plan**: 本文档即为 Plan 产出
- [x] **Patch**: 按 Step 1-8 原子提交（2026-05-26 审核确认：8/8 新增文件已落地、路由已注册、DB迁移已执行、App.tsx路由已配置）
- [x] **Verify**: 按验证计划执行（代码存在性验证 ✅、路由注册验证 ✅、DB字段一致性验证 ✅、非空壳验证 ✅）

---

## 9. 依赖清单

### Python 新增依赖

```
PyJWT>=2.8
qrcode>=7.4
alibabacloud-dysmsapi20170525>=3.0
```

安装：`pip install PyJWT qrcode alibabacloud-dysmsapi20170525`

### 前端新增依赖

```
qrcode>=1.5
```

安装：`pnpm add qrcode && pnpm add -D @types/qrcode`

### 环境变量

| 变量名 | 必需 | 说明 |
|--------|------|------|
| JWT_SECRET | P0 | JWT 签名密钥，至少 32 字符 |
| SMS_PROVIDER | P1 | 短信服务商，默认 aliyun |
| ALIYUN_ACCESS_KEY_ID | P1 | 阿里云 AccessKey ID |
| ALIYUN_ACCESS_KEY_SECRET | P1 | 阿里云 AccessKey Secret |
| ALIYUN_SIGN_NAME | P1 | 阿里云短信签名 |
| ALIYUN_TEMPLATE_CODE | P1 | 阿里云短信模板 Code |
| WX_OPEN_APP_ID | P1 | 微信开放平台网站应用 AppID |
| WX_OPEN_APP_SECRET | P1 | 微信开放平台网站应用 AppSecret |
| WX_OPEN_REDIRECT_URI | P1 | 微信扫码登录回调地址 |

---

## 10. 数据流图

```
用户选择登录方式
    ├── 密码登录
    │   └── POST /auth/login → 验证密码 → create_jwt(user_id, role) → 返回 Token
    │
    ├── 手机验证码登录
    │   ├── POST /auth/send-code → SmsService.send_code() → 存入 sms_verification 表 → 发送短信
    │   └── POST /auth/login-phone → SmsService.verify_code() → 查 user_account → create_jwt() → 返回 Token
    │
    └── 微信扫码登录
        ├── GET /auth/wechat-qrcode → WechatOAuthService.get_qrcode_url() → 存 state → 返回 URL
        ├── 前端生成二维码 → 用户扫码 → 微信回调带 code
        └── POST /auth/wechat-callback → 换 access_token → 获取 openid/userinfo → 查/建 user_account → create_jwt() → 返回 Token

Token 使用流程
    前端 localStorage.setItem("auth_token", token)
        ↓
    每次请求 Authorization: Bearer <token>
        ↓
    require_auth_async → verify_jwt → 解出 user_id + role
        ↓
    Admin 接口 → require_admin_async → 额外验证 role == "admin"

Admin 管理流程
    GET /admin/users → 分页+搜索 → 返回用户列表
    DELETE /admin/users/{id} → 校验非自己 → 删除用户
    POST /admin/users/batch-delete → 批量删除（排除自己）
    PUT /admin/users/{id}/role → 修改角色（排除自己）
```

---

## 11. 源码吸收对照表

| 源项目能力 | 源码文件 | 吸收方式 | 目标实现 |
|-----------|---------|---------|---------|
| 批量删除用户 | `rm_user.py` | 吸收逻辑，替换硬编码Token为动态JWT | `admin.py` batch_delete_users |
| Coze空间成员管理 | `remove_user.js` | 不吸收（Coze特定逻辑，与字幕工具无关） | — |
| 微信扫码登录 | `UserProfile.js` get_qrcode/get_order_info | 吸收二维码生成+轮询模式，改为标准OAuth2 | `wechat_oauth.py` + `LoginPage.tsx` |
| 手机验证码登录 | `UserProfile.js` handleLogin/handleVerificationClick | 吸收倒计时+验证码发送模式 | `sms_service.py` + `LoginPage.tsx` |
| 用户名密码登录 | `UserProfile.js` handleLogin(isPasswordLogin) | 吸收表单模式 | `auth.py` login + `LoginPage.tsx` |
| 用户信息持久化 | `LocalDataService.js` set_user_data/load_user_data | 吸收localStorage模式，改用Zustand+localStorage | `useAuthStore.ts` |
| Cookie多空间隔离 | `LocalDataService.js` saveCookies/getCookies | 不吸收（Coze特定逻辑） | — |
| 自动打开草稿设置 | `LocalDataService.js` setAutoOpenDraft | 不吸收（剪映特定逻辑） | — |

### 关键安全改造

| 源码风险 | 源码位置 | 改造措施 |
|---------|---------|---------|
| 硬编码 JWT Token | `rm_user.py` L9, L35 | 改为 `require_admin_async` 动态验证，Token 从请求 Header 获取 |
| 硬编码 Cookie | `remove_user.js` L28 | 不吸收此文件（Coze特定） |
| 密码明文传输 | `UserProfile.js` FormData | 保持 HTTPS 传输，后端 SHA256+salt 哈希存储 |
| Token 存 localStorage | `LocalDataService.js` | 保持 localStorage 存储（与 DOC-3 paymentService 一致），增加 XSS 防护（HttpOnly 不可行，因为前端需读取） |

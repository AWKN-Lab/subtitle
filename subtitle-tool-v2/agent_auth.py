"""
Agent认证与权限控制模块
提供API Key认证、RBAC权限控制、速率限制和审计日志功能
"""

import os
import time
import json
import ipaddress
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Callable, Optional
from collections import defaultdict
from functools import wraps

from fastapi import Request, HTTPException, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp


class AgentRole(str, Enum):
    """Agent角色枚举"""
    ADMIN = "admin"
    OPERATOR = "operator"
    VIEWER = "viewer"


class Permission(str, Enum):
    """权限枚举"""
    READ = "read"
    WRITE = "write"
    DELETE = "delete"
    ADMIN = "admin"


# 角色权限映射表
ROLE_PERMISSIONS: dict[AgentRole, list[Permission]] = {
    AgentRole.ADMIN: [Permission.READ, Permission.WRITE, Permission.DELETE, Permission.ADMIN],
    AgentRole.OPERATOR: [Permission.READ, Permission.WRITE],
    AgentRole.VIEWER: [Permission.READ],
}

# 默认API密钥配置（开发环境使用）
DEFAULT_API_KEYS: dict[str, AgentRole] = {
    "admin-key-123": AgentRole.ADMIN,
    "operator-key-456": AgentRole.OPERATOR,
    "viewer-key-789": AgentRole.VIEWER,
}

# 从环境变量读取额外密钥，格式: API_KEY_1=role1,API_KEY_2=role2
_EXTRA_KEYS_ENV = os.environ.get("AGENT_API_KEYS", "")


def _load_env_api_keys() -> dict[str, AgentRole]:
    """从环境变量加载API密钥"""
    keys: dict[str, AgentRole] = {}
    if not _EXTRA_KEYS_ENV:
        return keys
    for pair in _EXTRA_KEYS_ENV.split(","):
        pair = pair.strip()
        if "=" not in pair:
            continue
        key, role_str = pair.split("=", 1)
        key = key.strip()
        role_str = role_str.strip().lower()
        try:
            role = AgentRole(role_str)
            keys[key] = role
        except ValueError:
            continue
    return keys


# 合并默认密钥和环境变量密钥
API_KEYS: dict[str, AgentRole] = {**DEFAULT_API_KEYS, **_load_env_api_keys()}

# 速率限制配置
RATE_LIMIT_REQUESTS = 60
RATE_LIMIT_WINDOW_SECONDS = 60

# 审计日志文件路径
AUDIT_LOG_DIR = Path(__file__).parent / "logs"
AUDIT_LOG_FILE = AUDIT_LOG_DIR / "agent_audit.log"

# 确保日志目录存在
AUDIT_LOG_DIR.mkdir(parents=True, exist_ok=True)

# 内存中的请求计数器: {api_key: [(timestamp, count)]}
_request_counts: dict[str, list[float]] = defaultdict(list)


def _cleanup_old_requests(api_key: str) -> None:
    """清理过期的请求记录"""
    now = time.time()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    _request_counts[api_key] = [ts for ts in _request_counts[api_key] if ts > cutoff]


def check_rate_limit(api_key: str) -> bool:
    """
    检查API密钥是否超出速率限制
    :param api_key: API密钥
    :return: True表示未超限，False表示已超限
    """
    _cleanup_old_requests(api_key)
    current_count = len(_request_counts[api_key])
    if current_count >= RATE_LIMIT_REQUESTS:
        return False
    _request_counts[api_key].append(time.time())
    return True


def get_client_ip(request: Request) -> str:
    """
    获取客户端真实IP地址
    :param request: FastAPI请求对象
    :return: IP地址字符串
    """
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real_ip = request.headers.get("X-Real-IP")
    if real_ip:
        return real_ip.strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def write_audit_log(
    timestamp: str,
    client_ip: str,
    api_key: str,
    role: str,
    method: str,
    path: str,
    operation: str,
    result: str,
    status_code: int,
    detail: Optional[str] = None,
) -> None:
    """
    写入审计日志
    :param timestamp: ISO格式时间戳
    :param client_ip: 客户端IP
    :param api_key: API密钥（脱敏显示前8位）
    :param role: 角色
    :param method: HTTP方法
    :param path: 请求路径
    :param operation: 操作描述
    :param result: 结果（success/failure）
    :param status_code: HTTP状态码
    :param detail: 额外详情
    """
    masked_key = f"{api_key[:8]}..." if len(api_key) > 8 else api_key
    log_entry = {
        "timestamp": timestamp,
        "client_ip": client_ip,
        "api_key": masked_key,
        "role": role,
        "method": method,
        "path": path,
        "operation": operation,
        "result": result,
        "status_code": status_code,
    }
    if detail:
        log_entry["detail"] = detail

    try:
        with open(AUDIT_LOG_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(log_entry, ensure_ascii=False) + "\n")
    except Exception:
        pass


def require_permission(required_permission: Permission) -> Callable:
    """
    装饰器：要求指定权限
    :param required_permission: 需要的权限
    :return: 装饰器函数
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def async_wrapper(*args, **kwargs):
            request: Optional[Request] = kwargs.get("request")
            if not request and args:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            if not request:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="无法获取请求对象",
                )
            api_key = request.headers.get("X-API-Key", "")
            role = API_KEYS.get(api_key)
            if not role:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="无效的API密钥",
                )
            permissions = ROLE_PERMISSIONS.get(role, [])
            if required_permission not in permissions:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"权限不足：需要 {required_permission.value} 权限",
                )
            return await func(*args, **kwargs)

        @wraps(func)
        def sync_wrapper(*args, **kwargs):
            request: Optional[Request] = kwargs.get("request")
            if not request and args:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            if not request:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="无法获取请求对象",
                )
            api_key = request.headers.get("X-API-Key", "")
            role = API_KEYS.get(api_key)
            if not role:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="无效的API密钥",
                )
            permissions = ROLE_PERMISSIONS.get(role, [])
            if required_permission not in permissions:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"权限不足：需要 {required_permission.value} 权限",
                )
            return func(*args, **kwargs)

        return async_wrapper if func.__code__.co_flags & 0x80 else sync_wrapper
    return decorator


class AgentAuthMiddleware(BaseHTTPMiddleware):
    """
    Agent认证中间件
    对MCP/A2A端点进行API Key认证、RBAC权限校验、速率限制和审计日志记录
    """

    def __init__(
        self,
        app: ASGIApp,
        protected_paths: Optional[list[str]] = None,
        exempt_paths: Optional[list[str]] = None,
    ) -> None:
        """
        初始化中间件
        :param app: ASGI应用
        :param protected_paths: 需要保护的路径前缀列表，默认保护 /mcp 和 /a2a
        :param exempt_paths: 豁免认证的路径前缀列表
        """
        super().__init__(app)
        self.protected_paths = protected_paths or ["/mcp", "/a2a"]
        self.exempt_paths = exempt_paths or ["/mcp/health", "/a2a/health"]

    def _is_protected_path(self, path: str) -> bool:
        """判断路径是否需要认证保护"""
        for exempt in self.exempt_paths:
            if path.startswith(exempt):
                return False
        for protected in self.protected_paths:
            if path.startswith(protected):
                return True
        return False

    async def dispatch(self, request: Request, call_next: Callable) -> JSONResponse:
        """
        处理请求：认证、限流、审计
        :param request: FastAPI请求对象
        :param call_next: 下一个中间件/路由处理函数
        :return: 响应对象
        """
        path = request.url.path
        method = request.method
        client_ip = get_client_ip(request)
        now = datetime.now(timezone.utc)
        timestamp = now.isoformat()

        # 非保护路径直接放行
        if not self._is_protected_path(path):
            return await call_next(request)

        # 1. 检查API Key
        api_key = request.headers.get("X-API-Key", "")
        if not api_key:
            write_audit_log(
                timestamp=timestamp,
                client_ip=client_ip,
                api_key="",
                role="none",
                method=method,
                path=path,
                operation="auth_check",
                result="failure",
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="缺少X-API-Key请求头",
            )
            return JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={"detail": "未提供API密钥，请在请求头中设置 X-API-Key"},
            )

        # 2. 验证API Key有效性
        role = API_KEYS.get(api_key)
        if not role:
            write_audit_log(
                timestamp=timestamp,
                client_ip=client_ip,
                api_key=api_key,
                role="unknown",
                method=method,
                path=path,
                operation="auth_check",
                result="failure",
                status_code=status.HTTP_403_FORBIDDEN,
                detail="API密钥无效",
            )
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={"detail": "API密钥无效或已过期"},
            )

        # 3. 速率限制检查
        if not check_rate_limit(api_key):
            write_audit_log(
                timestamp=timestamp,
                client_ip=client_ip,
                api_key=api_key,
                role=role.value,
                method=method,
                path=path,
                operation="rate_limit",
                result="failure",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"超出速率限制：每{RATE_LIMIT_WINDOW_SECONDS}秒最多{RATE_LIMIT_REQUESTS}次请求",
            )
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={
                    "detail": "请求过于频繁，请稍后再试",
                    "limit": RATE_LIMIT_REQUESTS,
                    "window_seconds": RATE_LIMIT_WINDOW_SECONDS,
                },
            )

        # 将认证信息存入请求状态，供后续使用
        request.state.agent_role = role
        request.state.agent_api_key = api_key

        # 4. 执行请求
        try:
            response = await call_next(request)
            result = "success"
            status_code = response.status_code
        except HTTPException as exc:
            result = "failure"
            status_code = exc.status_code
            response = JSONResponse(
                status_code=exc.status_code,
                content={"detail": exc.detail},
            )
        except Exception as exc:
            result = "failure"
            status_code = status.HTTP_500_INTERNAL_SERVER_ERROR
            response = JSONResponse(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                content={"detail": f"内部服务器错误: {str(exc)}"},
            )

        # 5. 记录审计日志
        write_audit_log(
            timestamp=timestamp,
            client_ip=client_ip,
            api_key=api_key,
            role=role.value,
            method=method,
            path=path,
            operation=f"{method.lower()}_{path.replace('/', '_').strip('_')}",
            result=result,
            status_code=status_code,
        )

        return response


def get_current_role(request: Request) -> AgentRole:
    """
    获取当前请求的角色（用于路由内部）
    :param request: FastAPI请求对象
    :return: AgentRole角色
    """
    role: Optional[AgentRole] = getattr(request.state, "agent_role", None)
    if not role:
        api_key = request.headers.get("X-API-Key", "")
        role = API_KEYS.get(api_key)
    if not role:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="未认证或API密钥无效",
        )
    return role


def has_permission(request: Request, permission: Permission) -> bool:
    """
    检查当前请求是否拥有指定权限
    :param request: FastAPI请求对象
    :param permission: 需要检查的权限
    :return: 是否拥有权限
    """
    try:
        role = get_current_role(request)
        return permission in ROLE_PERMISSIONS.get(role, [])
    except HTTPException:
        return False


def require_role(*roles: AgentRole) -> Callable:
    """
    装饰器：要求指定角色之一
    :param roles: 允许的角色列表
    :return: 装饰器函数
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def async_wrapper(*args, **kwargs):
            request: Optional[Request] = kwargs.get("request")
            if not request and args:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            if not request:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="无法获取请求对象",
                )
            current_role = get_current_role(request)
            if current_role not in roles:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"需要以下角色之一: {', '.join(r.value for r in roles)}",
                )
            return await func(*args, **kwargs)

        @wraps(func)
        def sync_wrapper(*args, **kwargs):
            request: Optional[Request] = kwargs.get("request")
            if not request and args:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            if not request:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="无法获取请求对象",
                )
            current_role = get_current_role(request)
            if current_role not in roles:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"需要以下角色之一: {', '.join(r.value for r in roles)}",
                )
            return func(*args, **kwargs)

        return async_wrapper if func.__code__.co_flags & 0x80 else sync_wrapper
    return decorator

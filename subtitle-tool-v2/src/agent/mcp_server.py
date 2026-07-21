"""
MCP Server - Model Context Protocol 适配层
支持AI Agent通过JSON-RPC 2.0调用后端服务
"""
import json
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Depends, Header, Request
from pydantic import BaseModel

from src.database.connection import get_connection


def get_user_id_from_auth(authorization: str = Header(None)) -> int:
    """从Authorization header获取user_id"""
    if not authorization:
        raise HTTPException(status_code=401, detail="缺少Authorization header")
    
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization格式错误，应为Bearer <token>")
    
    token = authorization[7:]
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT user_id FROM auth_token WHERE token = ? AND expires_at > datetime('now')",
            (token,)
        )
        row = cursor.fetchone()
        
    if not row:
        raise HTTPException(status_code=401, detail="Token无效或已过期")
    
    return row["user_id"]


router = APIRouter(prefix="/mcp", tags=["mcp"])


class JSONRPCRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: Optional[Any] = None
    method: str
    params: Optional[Dict[str, Any]] = None


class JSONRPCResponse(BaseModel):
    jsonrpc: str = "2.0"
    id: Optional[Any] = None
    result: Optional[Any] = None
    error: Optional[Dict[str, Any]] = None


def jsonrpc_error(code: int, message: str, id: Optional[Any] = None) -> Dict:
    """构建JSON-RPC错误响应"""
    return {
        "jsonrpc": "2.0",
        "error": {"code": code, "message": message},
        "id": id
    }


def jsonrpc_result(result: Any, id: Optional[Any] = None) -> Dict:
    """构建JSON-RPC成功响应"""
    return {
        "jsonrpc": "2.0",
        "result": result,
        "id": id
    }


METHODS = {}


def register_method(name: str):
    """注册MCP方法的装饰器"""
    def decorator(func):
        METHODS[name] = func
        return func
    return decorator


@register_method("jobs.create")
def jobs_create(user_id: int, params: Dict) -> Dict:
    """创建任务"""
    steps = params.get("steps", [])
    if not steps:
        raise ValueError("steps不能为空")
    
    options = params.get("options", {})
    project_id = options.get("project_id", 0)
    
    with get_connection() as conn:
        cursor = conn.cursor()
        now = datetime.now().isoformat()
        steps_json = json.dumps(steps)
        
        cursor.execute(
            """
            INSERT INTO processing_job (user_id, project_id, steps, status, progress, created_at, updated_at)
            VALUES (?, ?, ?, 'pending', 0, ?, ?)
            """,
            (user_id, project_id, steps_json, now, now)
        )
        conn.commit()
        job_id = cursor.lastrowid
        
        return {
            "job_id": job_id,
            "status": "pending",
            "created_at": now
        }


@register_method("jobs.get")
def jobs_get(user_id: int, params: Dict) -> Dict:
    """查询任务"""
    job_id = params.get("job_id")
    if not job_id:
        raise ValueError("job_id不能为空")
    
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, project_id, steps, status, progress, created_at, updated_at, user_id
            FROM processing_job WHERE id = ?
            """,
            (job_id,)
        )
        row = cursor.fetchone()
        
        if not row:
            raise ValueError("任务不存在")
        
        if row["user_id"] != user_id:
            raise ValueError("无权限访问此任务")
        
        return {
            "job_id": row["id"],
            "project_id": row["project_id"] if row["project_id"] != 0 else None,
            "status": row["status"],
            "progress": row["progress"],
            "steps": json.loads(row["steps"]) if row["steps"] else [],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"]
        }


@register_method("jobs.list")
def jobs_list(user_id: int, params: Dict) -> Dict:
    """列出用户的所有任务"""
    limit = params.get("limit", 10)
    offset = params.get("offset", 0)
    status_filter = params.get("status")
    
    with get_connection() as conn:
        cursor = conn.cursor()
        
        if status_filter:
            cursor.execute(
                """
                SELECT id, project_id, steps, status, progress, created_at, updated_at
                FROM processing_job 
                WHERE user_id = ? AND status = ?
                ORDER BY created_at DESC
                LIMIT ? OFFSET ?
                """,
                (user_id, status_filter, limit, offset)
            )
        else:
            cursor.execute(
                """
                SELECT id, project_id, steps, status, progress, created_at, updated_at
                FROM processing_job 
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT ? OFFSET ?
                """,
                (user_id, limit, offset)
            )
        
        rows = cursor.fetchall()
        
        jobs = [
            {
                "job_id": row["id"],
                "project_id": row["project_id"] if row["project_id"] != 0 else None,
                "status": row["status"],
                "progress": row["progress"],
                "steps": json.loads(row["steps"]) if row["steps"] else [],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"]
            }
            for row in rows
        ]
        
        return {"jobs": jobs, "count": len(jobs)}


@register_method("jobs.cancel")
def jobs_cancel(user_id: int, params: Dict) -> Dict:
    """取消任务"""
    job_id = params.get("job_id")
    if not job_id:
        raise ValueError("job_id不能为空")
    
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, status, user_id FROM processing_job WHERE id = ?",
            (job_id,)
        )
        row = cursor.fetchone()
        
        if not row:
            raise ValueError("任务不存在")
        
        if row["user_id"] != user_id:
            raise ValueError("无权限取消此任务")
        
        if row["status"] in ("completed", "failed", "cancelled"):
            raise ValueError(f"任务已是{row['status']}状态，无法取消")
        
        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE processing_job SET status = 'cancelled', updated_at = ? WHERE id = ?",
            (now, job_id)
        )
        conn.commit()
        
        return {"job_id": job_id, "status": "cancelled"}


@router.post("")
async def mcp_handler(
    request: Request,
    user_id: int = Depends(get_user_id_from_auth)
):
    """
    MCP JSON-RPC 2.0 端点
    """
    body = await request.json()
    
    jsonrpc_request = JSONRPCRequest(**body)
    
    if jsonrpc_request.jsonrpc != "2.0":
        return jsonrpc_error(-32600, "Invalid Request", jsonrpc_request.id)
    
    method_name = jsonrpc_request.method
    params = jsonrpc_request.params or {}
    
    if method_name not in METHODS:
        return jsonrpc_error(-32601, f"Method not found: {method_name}", jsonrpc_request.id)
    
    try:
        result = METHODS[method_name](user_id, params)
        return jsonrpc_result(result, jsonrpc_request.id)
    except ValueError as e:
        return jsonrpc_error(-32602, str(e), jsonrpc_request.id)
    except Exception as e:
        return jsonrpc_error(-32603, f"Internal error: {str(e)}", jsonrpc_request.id)
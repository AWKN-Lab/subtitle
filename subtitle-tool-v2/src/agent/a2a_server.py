"""
A2A Server - Agent-to-Agent 通信协议适配层
支持AI Agent间的任务委托和通信
"""
import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Depends, Header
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


router = APIRouter(prefix="/a2a", tags=["a2a"])


class A2ATaskRequest(BaseModel):
    agent_id: str
    action: str
    params: dict = {}
    callback_url: Optional[str] = None


class A2ATaskResponse(BaseModel):
    task_id: str
    agent_id: str
    action: str
    status: str
    created_at: str


@router.post("/tasks", response_model=A2ATaskResponse)
async def create_a2a_task(
    request: A2ATaskRequest,
    user_id: int = Depends(get_user_id_from_auth)
):
    """
    创建A2A任务
    AI Agent可以通过此端点委托其他Agent执行任务
    """
    with get_connection() as conn:
        cursor = conn.cursor()
        now = datetime.now().isoformat()
        
        steps = [request.action]
        options = {
            "agent_id": request.agent_id,
            "params": request.params,
            "callback_url": request.callback_url
        }
        steps_json = json.dumps(steps)
        options_json = json.dumps(options)
        
        cursor.execute(
            """
            INSERT INTO processing_job (user_id, project_id, steps, status, progress, created_at, updated_at)
            VALUES (?, ?, ?, 'pending', 0, ?, ?)
            """,
            (user_id, 0, steps_json, now, now)
        )
        conn.commit()
        job_id = cursor.lastrowid
        
        cursor.execute(
            """
            INSERT INTO audit_log (user_id, action, resource, details, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, f"a2a.create_task:{request.agent_id}", f"job:{job_id}", options_json, now)
        )
        conn.commit()
        
        return A2ATaskResponse(
            task_id=str(job_id),
            agent_id=request.agent_id,
            action=request.action,
            status="pending",
            created_at=now
        )


@router.get("/tasks/{task_id}", response_model=A2ATaskResponse)
async def get_a2a_task(
    task_id: int,
    user_id: int = Depends(get_user_id_from_auth)
):
    """
    查询A2A任务状态
    """
    with get_connection() as conn:
        cursor = conn.cursor()
        
        cursor.execute(
            """
            SELECT id, steps, status, created_at FROM processing_job WHERE id = ?
            """,
            (task_id,)
        )
        row = cursor.fetchone()
        
        if not row:
            raise HTTPException(status_code=404, detail="任务不存在")
        
        if row["user_id"] != user_id:
            raise HTTPException(status_code=403, detail="无权限访问此任务")
        
        steps = json.loads(row["steps"]) if row["steps"] else []
        action = steps[0] if steps else "unknown"
        
        options = {}
        if row["options"]:
            try:
                options = json.loads(row["options"])
            except:
                pass
        
        return A2ATaskResponse(
            task_id=str(row["id"]),
            agent_id=options.get("agent_id", "unknown"),
            action=action,
            status=row["status"],
            created_at=row["created_at"]
        )
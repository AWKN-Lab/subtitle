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

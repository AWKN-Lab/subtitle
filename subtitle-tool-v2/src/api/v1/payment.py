import os
from datetime import datetime
from fastapi import APIRouter, HTTPException, Header, Request, Response
from pydantic import BaseModel, Field
from typing import Optional

from src.database.connection import get_connection
from src.api.v1.auth import require_auth_async
from src.services.payment.config import PaymentConfig
from src.services.payment.order_service import OrderService
from src.services.payment.wechat_pay import WechatPayService
from src.services.payment.alipay_pay import AlipayPayService

router = APIRouter(prefix="/payment", tags=["payment"])

config = PaymentConfig()
order_service = OrderService(config)
wx_service = WechatPayService(config)
alipay_service = AlipayPayService(config)


class CreateOrderRequest(BaseModel):
    product_id: int = Field(..., gt=0)
    pay_channel: str = Field(..., pattern="^(wechat|alipay)$")


class RedeemCodeRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=64)


class WithdrawRequest(BaseModel):
    amount_fen: int = Field(..., gt=0)
    alipay_account: str = Field(..., min_length=1, max_length=100)
    real_name: str = Field(..., min_length=1, max_length=50)


@router.get("/products")
async def get_products():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, name, type, price_fen, duration_days, description, sort_order FROM vip_product WHERE is_active = 1 ORDER BY sort_order"
        )
        rows = cursor.fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "type": r["type"],
                "price_fen": r["price_fen"],
                "price_yuan": r["price_fen"] / 100,
                "duration_days": r["duration_days"],
                "description": r["description"],
            }
            for r in rows
        ]


@router.post("/create-order")
async def create_order(req: CreateOrderRequest, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    order = order_service.create_order(user_id, req.product_id, req.pay_channel)

    if req.pay_channel == "wechat":
        try:
            wx_result = wx_service.create_native_order(
                out_trade_no=order["out_trade_no"],
                amount_fen=order["amount_fen"],
                description=order["product_name"],
            )
            return {
                "order_info": {"out_trade_no": order["out_trade_no"]},
                "img_b64": wx_result["img_b64"],
                "pay_channel": "wechat",
            }
        except RuntimeError as e:
            raise HTTPException(status_code=503, detail=str(e))

    elif req.pay_channel == "alipay":
        try:
            ali_result = alipay_service.create_precreate_order(
                out_trade_no=order["out_trade_no"],
                amount_fen=order["amount_fen"],
                subject=order["product_name"],
            )
            return {
                "order_info": {"out_trade_no": order["out_trade_no"]},
                "img_b64": ali_result["img_b64"],
                "pay_channel": "alipay",
            }
        except RuntimeError as e:
            raise HTTPException(status_code=503, detail=str(e))


@router.get("/order/{out_trade_no}")
async def query_order(out_trade_no: str, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)
    order = order_service.query_order(out_trade_no)
    if not order:
        raise HTTPException(status_code=404, detail="订单不存在")
    return order


@router.post("/callback/wechat")
async def wechat_callback(request: Request):
    xml_body = await request.body()
    data = wx_service.verify_callback(xml_body.decode("utf-8"))
    if not data:
        return Response(content="<xml><return_code><![CDATA[FAIL]]></return_code></xml>", media_type="application/xml")

    if data.get("result_code") == "SUCCESS":
        out_trade_no = data["out_trade_no"]
        transaction_id = data["transaction_id"]
        order_service.mark_order_paid(out_trade_no, transaction_id, "wechat")

    return Response(content="<xml><return_code><![CDATA[SUCCESS]]></return_code></xml>", media_type="application/xml")


@router.post("/callback/alipay")
async def alipay_callback(request: Request):
    form_data = await request.form()
    params = {k: v for k, v in form_data.items()}

    if not alipay_service.verify_callback(params):
        return Response(content="fail", media_type="text/plain")

    trade_status = params.get("trade_status")
    if trade_status == "TRADE_SUCCESS":
        out_trade_no = params["out_trade_no"]
        trade_no = params["trade_no"]
        order_service.mark_order_paid(out_trade_no, trade_no, "alipay")

    return Response(content="success", media_type="text/plain")


@router.post("/redeem")
async def redeem_code(req: RedeemCodeRequest, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, amount_fen, vip_product_id, status, expires_at FROM activation_code WHERE code = ?",
            (req.code,)
        )
        code_row = cursor.fetchone()

        if not code_row:
            raise HTTPException(status_code=404, detail="兑换码不存在")
        if code_row["status"] != "unused":
            raise HTTPException(status_code=400, detail="兑换码已使用或已失效")
        if code_row["expires_at"] and datetime.fromisoformat(code_row["expires_at"]) < datetime.now():
            raise HTTPException(status_code=400, detail="兑换码已过期")

        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE activation_code SET status = 'used', used_by = ?, used_at = ? WHERE id = ? AND status = 'unused'",
            (user_id, now, code_row["id"])
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=409, detail="兑换码已被其他用户使用")

        if code_row["vip_product_id"]:
            cursor.execute(
                "SELECT type, duration_days FROM vip_product WHERE id = ?",
                (code_row["vip_product_id"],)
            )
            product = cursor.fetchone()
            if product:
                order_service._activate_vip(cursor, user_id, product["type"], product["duration_days"])

        cursor.execute("SELECT id, balance_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()
        amount = code_row["amount_fen"]

        if wallet:
            new_balance = wallet["balance_fen"] + amount
            cursor.execute(
                "UPDATE user_wallet SET balance_fen = ?, total_income_fen = total_income_fen + ?, updated_at = ? WHERE user_id = ?",
                (new_balance, amount, now, user_id)
            )
        else:
            new_balance = amount
            cursor.execute(
                "INSERT INTO user_wallet (user_id, balance_fen, total_income_fen) VALUES (?, ?, ?)",
                (user_id, amount, amount)
            )

        cursor.execute(
            "INSERT INTO wallet_transaction (user_id, type, amount_fen, balance_after_fen, description) VALUES (?, 'activation_code', ?, ?, ?)",
            (user_id, amount, new_balance, f"兑换码充值{amount}分")
        )

        conn.commit()

    return {"code": 200, "message": "兑换成功", "amount_fen": amount}


@router.get("/wallet")
async def get_wallet(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT balance_fen, total_income_fen, total_withdraw_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()

        if not wallet:
            return {"balance_fen": 0, "balance_yuan": 0, "total_income_fen": 0, "total_withdraw_fen": 0}

        return {
            "balance_fen": wallet["balance_fen"],
            "balance_yuan": wallet["balance_fen"] / 100,
            "total_income_fen": wallet["total_income_fen"],
            "total_withdraw_fen": wallet["total_withdraw_fen"],
        }


@router.get("/wallet/transactions")
async def get_wallet_transactions(
    begin: int = 0,
    count: int = 20,
    authorization: Optional[str] = Header(None),
):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT type, amount_fen, balance_after_fen, description, created_at FROM wallet_transaction WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (user_id, count, begin)
        )
        rows = cursor.fetchall()
        return [
            {
                "type": r["type"],
                "amount_fen": r["amount_fen"],
                "amount_yuan": r["amount_fen"] / 100,
                "balance_after_fen": r["balance_after_fen"],
                "description": r["description"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]


@router.post("/withdraw")
async def apply_withdraw(req: WithdrawRequest, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT balance_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()

        if not wallet or wallet["balance_fen"] < req.amount_fen:
            raise HTTPException(status_code=400, detail="余额不足")

        cursor.execute(
            "INSERT INTO withdraw_request (user_id, amount_fen, alipay_account, real_name) VALUES (?, ?, ?, ?)",
            (user_id, req.amount_fen, req.alipay_account, req.real_name)
        )

        new_balance = wallet["balance_fen"] - req.amount_fen
        cursor.execute(
            "UPDATE user_wallet SET balance_fen = ?, total_withdraw_fen = total_withdraw_fen + ?, updated_at = ? WHERE user_id = ?",
            (new_balance, req.amount_fen, datetime.now().isoformat(), user_id)
        )
        cursor.execute(
            "INSERT INTO wallet_transaction (user_id, type, amount_fen, balance_after_fen, description) VALUES (?, 'withdraw', ?, ?, ?)",
            (user_id, req.amount_fen, new_balance, f"提现申请{req.amount_fen}分至{req.alipay_account}")
        )
        conn.commit()

    return {"code": 200, "message": "提现申请已提交"}


@router.get("/vip-status")
async def get_vip_status(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT vip_type, expire_at, activated_at FROM user_vip WHERE user_id = ?", (user_id,))
        vip = cursor.fetchone()

        if not vip:
            return {"vip_type": "free", "expire_at": None, "is_active": False}

        is_active = True
        if vip["vip_type"] != "permanent" and vip["expire_at"]:
            is_active = datetime.fromisoformat(vip["expire_at"]) > datetime.now()

        return {
            "vip_type": vip["vip_type"] if is_active else "free",
            "expire_at": vip["expire_at"],
            "is_active": is_active,
        }


@router.get("/referral/info")
async def get_referral_info(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT COUNT(*) as total FROM referral_relation WHERE referrer_id = ?",
            (user_id,)
        )
        total_count = cursor.fetchone()["total"]

        cursor.execute(
            "SELECT commission_rate FROM referral_relation WHERE referrer_id = ? LIMIT 1",
            (user_id,)
        )
        rate_row = cursor.fetchone()
        commission_rate = rate_row["commission_rate"] if rate_row else 20

    return {
        "referral_link": f"?ref={user_id}",
        "total_referees": total_count,
        "commission_rate": commission_rate,
    }


@router.get("/referral/users")
async def get_referral_users(
    begin: int = 0,
    count: int = 20,
    authorization: Optional[str] = Header(None),
):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """SELECT rr.created_at, ua.username, rr.commission_rate
               FROM referral_relation rr
               JOIN user_account ua ON rr.referee_id = ua.id
               WHERE rr.referrer_id = ?
               ORDER BY rr.created_at DESC
               LIMIT ? OFFSET ?""",
            (user_id, count, begin)
        )
        rows = cursor.fetchall()
        return [
            {
                "username": r["username"],
                "commission_rate": r["commission_rate"],
                "joined_at": r["created_at"],
            }
            for r in rows
        ]

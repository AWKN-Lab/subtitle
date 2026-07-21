import uuid
from datetime import datetime, timedelta
from src.database.connection import get_connection
from src.services.payment.config import PaymentConfig


class OrderService:
    def __init__(self, config: PaymentConfig | None = None):
        self.config = config or PaymentConfig()

    def generate_trade_no(self) -> str:
        now = datetime.now()
        date_str = now.strftime("%Y%m%d%H%M%S")
        short_uuid = uuid.uuid4().hex[:8]
        return f"ZY{date_str}{short_uuid}"

    def create_order(self, user_id: int, product_id: int, pay_channel: str) -> dict:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, name, price_fen, type, duration_days FROM vip_product WHERE id = ? AND is_active = 1",
                (product_id,)
            )
            product = cursor.fetchone()
            if not product:
                raise ValueError(f"商品不存在或已下架: product_id={product_id}")

            out_trade_no = self.generate_trade_no()
            expired_at = datetime.now() + timedelta(seconds=self.config.order_timeout_seconds)

            cursor.execute(
                """INSERT INTO payment_order
                   (out_trade_no, user_id, product_id, amount_fen, pay_channel, status, expired_at)
                   VALUES (?, ?, ?, ?, ?, 'pending', ?)""",
                (out_trade_no, user_id, product_id, product["price_fen"], pay_channel, expired_at.isoformat())
            )
            conn.commit()

            return {
                "out_trade_no": out_trade_no,
                "amount_fen": product["price_fen"],
                "product_name": product["name"],
                "product_type": product["type"],
                "expired_at": expired_at.isoformat(),
            }

    def query_order(self, out_trade_no: str) -> dict | None:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM payment_order WHERE out_trade_no = ?",
                (out_trade_no,)
            )
            row = cursor.fetchone()
            if not row:
                return None
            return {
                "out_trade_no": row["out_trade_no"],
                "status": row["status"],
                "amount_fen": row["amount_fen"],
                "pay_channel": row["pay_channel"],
                "paid_at": row["paid_at"],
                "created_at": row["created_at"],
            }

    def mark_order_paid(self, out_trade_no: str, transaction_id: str, channel: str) -> bool:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT status, product_id, user_id FROM payment_order WHERE out_trade_no = ?",
                (out_trade_no,)
            )
            order = cursor.fetchone()
            if not order or order["status"] != "pending":
                return False

            now = datetime.now().isoformat()
            tx_column = "wx_transaction_id" if channel == "wechat" else "alipay_trade_no"
            cursor.execute(
                f"""UPDATE payment_order
                    SET status = 'paid', {tx_column} = ?, paid_at = ?, updated_at = ?
                    WHERE out_trade_no = ? AND status = 'pending'""",
                (transaction_id, now, now, out_trade_no)
            )
            if cursor.rowcount == 0:
                return False

            cursor.execute(
                "SELECT type, duration_days FROM vip_product WHERE id = ?",
                (order["product_id"],)
            )
            product = cursor.fetchone()

            self._activate_vip(cursor, order["user_id"], product["type"], product["duration_days"])
            self._add_wallet_from_purchase(cursor, order["user_id"], order["product_id"])

            conn.commit()
            return True

    def expire_stale_orders(self) -> int:
        with get_connection() as conn:
            cursor = conn.cursor()
            now = datetime.now().isoformat()
            cursor.execute(
                """UPDATE payment_order
                    SET status = 'expired', updated_at = ?
                    WHERE status = 'pending' AND expired_at < ?""",
                (now, now)
            )
            conn.commit()
            return cursor.rowcount

    def _activate_vip(self, cursor, user_id: int, vip_type: str, duration_days: int):
        cursor.execute("SELECT id, vip_type, expire_at FROM user_vip WHERE user_id = ?", (user_id,))
        existing = cursor.fetchone()

        now = datetime.now()
        if existing and existing["vip_type"] != "free" and existing["expire_at"]:
            current_expire = datetime.fromisoformat(existing["expire_at"])
            if current_expire > now:
                base = current_expire
            else:
                base = now
        else:
            base = now

        if vip_type == "permanent":
            expire_at = "2099-12-31T23:59:59"
        else:
            expire_at = (base + timedelta(days=duration_days)).isoformat()

        if existing:
            cursor.execute(
                "UPDATE user_vip SET vip_type = ?, expire_at = ?, updated_at = ? WHERE user_id = ?",
                (vip_type, expire_at, now.isoformat(), user_id)
            )
        else:
            cursor.execute(
                "INSERT INTO user_vip (user_id, vip_type, expire_at, activated_at) VALUES (?, ?, ?, ?)",
                (user_id, vip_type, expire_at, now.isoformat())
            )

    def _add_wallet_from_purchase(self, cursor, user_id: int, product_id: int):
        cursor.execute("SELECT price_fen FROM vip_product WHERE id = ?", (product_id,))
        product = cursor.fetchone()
        if not product:
            return

        cursor.execute("SELECT id, balance_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()
        amount = product["price_fen"]

        if wallet:
            new_balance = wallet["balance_fen"] + amount
            cursor.execute(
                "UPDATE user_wallet SET balance_fen = ?, total_income_fen = total_income_fen + ?, updated_at = ? WHERE user_id = ?",
                (new_balance, amount, datetime.now().isoformat(), user_id)
            )
        else:
            new_balance = amount
            cursor.execute(
                "INSERT INTO user_wallet (user_id, balance_fen, total_income_fen) VALUES (?, ?, ?)",
                (user_id, amount, amount)
            )

        cursor.execute(
            "INSERT INTO wallet_transaction (user_id, type, amount_fen, balance_after_fen, description) VALUES (?, 'recharge', ?, ?, ?)",
            (user_id, amount, new_balance, f"购买VIP商品充值{amount}分")
        )

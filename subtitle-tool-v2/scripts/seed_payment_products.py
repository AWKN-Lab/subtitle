import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.database.connection import init_database, get_connection

SEED_PRODUCTS = [
    {"name": "普通月卡 VIP", "type": "monthly", "price_fen": 4800, "duration_days": 30, "description": "月卡会员，30天VIP权益", "sort_order": 1},
    {"name": "优惠年卡 SVIP", "type": "yearly", "price_fen": 19900, "duration_days": 365, "description": "年卡会员，365天VIP权益", "sort_order": 2},
    {"name": "至尊永久卡", "type": "permanent", "price_fen": 49900, "duration_days": 0, "description": "永久会员，一次购买终身享受", "sort_order": 3},
]


def seed():
    init_database()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM vip_product")
        count = cursor.fetchone()[0]
        if count > 0:
            print(f"VIP商品已存在({count}条)，跳过种子数据")
            return

        for p in SEED_PRODUCTS:
            cursor.execute(
                "INSERT INTO vip_product (name, type, price_fen, duration_days, description, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
                (p["name"], p["type"], p["price_fen"], p["duration_days"], p["description"], p["sort_order"])
            )
        conn.commit()
        print(f"已插入 {len(SEED_PRODUCTS)} 条VIP商品种子数据")


if __name__ == "__main__":
    seed()

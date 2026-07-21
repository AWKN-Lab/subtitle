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

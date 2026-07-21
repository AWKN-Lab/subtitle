import sys
sys.path.insert(0, ".")
from src.database.connection import init_database, get_connection
init_database()
with get_connection() as conn:
    c = conn.cursor()
    c.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    tables = [r["name"] for r in c.fetchall()]
    print("Tables:", tables)
    payment_tables = [t for t in tables if t in ("vip_product","payment_order","user_vip","user_wallet","wallet_transaction","activation_code","referral_relation","withdraw_request")]
    print("Payment tables:", payment_tables, f"({len(payment_tables)}/8)")

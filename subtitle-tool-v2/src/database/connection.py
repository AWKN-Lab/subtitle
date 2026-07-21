import sqlite3
import os
from contextlib import contextmanager
from pathlib import Path

DB_PATH = os.path.join(os.path.dirname(__file__), "subtitle_tool.db")

_connection = None


def _get_connection() -> sqlite3.Connection:
    global _connection
    if _connection is None:
        _connection = sqlite3.connect(DB_PATH, check_same_thread=False)
        _connection.row_factory = sqlite3.Row
    return _connection


@contextmanager
def get_connection():
    conn = _get_connection()
    try:
        yield conn
    finally:
        pass


def _column_exists(cursor, table: str, column: str) -> bool:
    cursor.execute(f"PRAGMA table_info({table})")
    columns = [row[1] for row in cursor.fetchall()]
    return column in columns


def _run_migrations(conn):
    cursor = conn.cursor()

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
        ("vip_product", "description", "TEXT"),
        ("payment_order", "updated_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP"),
        ("user_vip", "updated_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP"),
        ("withdraw_request", "completed_at", "TIMESTAMP"),
    ]

    for table, column, col_type in migrations:
        if not _column_exists(cursor, table, column):
            cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_type}")
            print(f"[DB] Migrated: {table}.{column}")

    conn.commit()

    _new_tables = [
        """CREATE TABLE IF NOT EXISTS user_preference (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
            preferred_source_lang TEXT DEFAULT 'auto',
            preferred_target_lang TEXT DEFAULT 'en',
            preferred_engine TEXT DEFAULT 'edge',
            preferred_voice TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id)
        )""",
        """CREATE TABLE IF NOT EXISTS task_thumbnail (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT NOT NULL,
            thumbnail_path TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(task_id)
        )""",
        """CREATE TABLE IF NOT EXISTS engine_health_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            engine_id TEXT NOT NULL,
            language TEXT,
            status TEXT NOT NULL CHECK(status IN ('available', 'unavailable', 'degraded')),
            latency_ms INTEGER,
            success_rate REAL,
            checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )""",
    ]

    for stmt in _new_tables:
        try:
            cursor.execute(stmt)
        except sqlite3.OperationalError:
            pass

    try:
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_engine_health_engine ON engine_health_log(engine_id, checked_at)")
    except sqlite3.OperationalError:
        pass

    _ai_tables = [
        """CREATE TABLE IF NOT EXISTS ai_conversation_context (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            session_id TEXT NOT NULL,
            context_json TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
            UNIQUE(user_id, session_id)
        )""",
        """CREATE TABLE IF NOT EXISTS ai_intent_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            input_text TEXT NOT NULL,
            matched_intent TEXT,
            confidence REAL,
            handled BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )""",
    ]

    for stmt in _ai_tables:
        try:
            cursor.execute(stmt)
        except sqlite3.OperationalError:
            pass

    for idx_stmt in [
        "CREATE INDEX IF NOT EXISTS idx_ai_context_user ON ai_conversation_context(user_id, updated_at)",
        "CREATE INDEX IF NOT EXISTS idx_ai_intent_user ON ai_intent_log(user_id, created_at)",
    ]:
        try:
            cursor.execute(idx_stmt)
        except sqlite3.OperationalError:
            pass

    _audio_tables = [
        """CREATE TABLE IF NOT EXISTS voice_preview (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            voice_id TEXT NOT NULL,
            engine_id TEXT NOT NULL,
            language TEXT NOT NULL,
            preview_path TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(voice_id, engine_id, language)
        )""",
        """CREATE TABLE IF NOT EXISTS audio_postprocess_job (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            source_audio_path TEXT NOT NULL,
            output_audio_path TEXT,
            process_type TEXT NOT NULL CHECK(process_type IN ('normalize', 'denoise', 'mix')),
            status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'done', 'failed')),
            params_json TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
        )""",
    ]

    for stmt in _audio_tables:
        try:
            cursor.execute(stmt)
        except sqlite3.OperationalError:
            pass

    for idx_stmt in [
        "CREATE INDEX IF NOT EXISTS idx_voice_preview_lookup ON voice_preview(voice_id, engine_id, language)",
        "CREATE INDEX IF NOT EXISTS idx_audio_postprocess_user ON audio_postprocess_job(user_id, status)",
    ]:
        try:
            cursor.execute(idx_stmt)
        except sqlite3.OperationalError:
            pass

    _payment_tables = [
        """CREATE TABLE IF NOT EXISTS vip_product (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('monthly', 'yearly', 'permanent')),
            price_fen INTEGER NOT NULL,
            duration_days INTEGER NOT NULL,
            description TEXT,
            is_active INTEGER DEFAULT 1,
            sort_order INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS payment_order (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            out_trade_no TEXT NOT NULL UNIQUE,
            user_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            amount_fen INTEGER NOT NULL,
            pay_channel TEXT NOT NULL CHECK(pay_channel IN ('wechat', 'alipay', 'activation_code')),
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'expired', 'refunded')),
            wx_transaction_id TEXT,
            alipay_trade_no TEXT,
            paid_at TIMESTAMP,
            expired_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
            FOREIGN KEY (product_id) REFERENCES vip_product(id)
        )""",
        """CREATE TABLE IF NOT EXISTS user_vip (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE,
            vip_type TEXT NOT NULL DEFAULT 'free' CHECK(vip_type IN ('free', 'monthly', 'yearly', 'permanent')),
            expire_at TIMESTAMP,
            activated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
        )""",
        """CREATE TABLE IF NOT EXISTS user_wallet (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE,
            balance_fen INTEGER NOT NULL DEFAULT 0,
            total_income_fen INTEGER NOT NULL DEFAULT 0,
            total_withdraw_fen INTEGER NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
        )""",
        """CREATE TABLE IF NOT EXISTS wallet_transaction (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('recharge', 'consume', 'withdraw', 'commission', 'activation_code')),
            amount_fen INTEGER NOT NULL,
            balance_after_fen INTEGER NOT NULL,
            related_order_no TEXT,
            description TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
        )""",
        """CREATE TABLE IF NOT EXISTS activation_code (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL UNIQUE,
            amount_fen INTEGER NOT NULL,
            vip_product_id INTEGER,
            created_by INTEGER,
            used_by INTEGER,
            used_at TIMESTAMP,
            status TEXT NOT NULL DEFAULT 'unused' CHECK(status IN ('unused', 'used', 'disabled')),
            expires_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (created_by) REFERENCES user_account(id) ON DELETE SET NULL,
            FOREIGN KEY (used_by) REFERENCES user_account(id) ON DELETE SET NULL,
            FOREIGN KEY (vip_product_id) REFERENCES vip_product(id) ON DELETE SET NULL
        )""",
        """CREATE TABLE IF NOT EXISTS referral_relation (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            referrer_id INTEGER NOT NULL,
            referee_id INTEGER NOT NULL,
            commission_rate INTEGER NOT NULL DEFAULT 20,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (referrer_id) REFERENCES user_account(id) ON DELETE CASCADE,
            FOREIGN KEY (referee_id) REFERENCES user_account(id) ON DELETE CASCADE,
            UNIQUE(referee_id)
        )""",
        """CREATE TABLE IF NOT EXISTS withdraw_request (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            amount_fen INTEGER NOT NULL,
            alipay_account TEXT NOT NULL,
            real_name TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'completed')),
            reviewed_at TIMESTAMP,
            completed_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
        )""",
    ]

    for stmt in _payment_tables:
        try:
            cursor.execute(stmt)
        except sqlite3.OperationalError:
            pass

    for idx_stmt in [
        "CREATE INDEX IF NOT EXISTS idx_payment_order_user_id ON payment_order(user_id)",
        "CREATE INDEX IF NOT EXISTS idx_payment_order_status ON payment_order(status)",
        "CREATE INDEX IF NOT EXISTS idx_payment_order_out_trade_no ON payment_order(out_trade_no)",
        "CREATE INDEX IF NOT EXISTS idx_wallet_transaction_user_id ON wallet_transaction(user_id)",
        "CREATE INDEX IF NOT EXISTS idx_activation_code_code ON activation_code(code)",
        "CREATE INDEX IF NOT EXISTS idx_referral_relation_referrer_id ON referral_relation(referrer_id)",
        "CREATE INDEX IF NOT EXISTS idx_withdraw_request_user_id ON withdraw_request(user_id)",
    ]:
        try:
            cursor.execute(idx_stmt)
        except sqlite3.OperationalError:
            pass

    conn.commit()


def init_database():
    schema_path = os.path.join(os.path.dirname(__file__), "schema.sql")
    if not os.path.exists(schema_path):
        raise FileNotFoundError(f"Schema file not found: {schema_path}")

    with open(schema_path, "r", encoding="utf-8") as f:
        schema_sql = f.read()

    create_section = []
    index_section = []
    in_migration = False

    for line in schema_sql.split("\n"):
        stripped = line.strip()
        if stripped.startswith("-- 迁移脚本"):
            in_migration = True
            continue
        if in_migration:
            continue
        if stripped.startswith("CREATE INDEX"):
            index_section.append(line)
        elif stripped.startswith("CREATE TABLE"):
            create_section.append(line)
        elif not stripped.startswith("ALTER TABLE"):
            if create_section and create_section[-1].endswith(";"):
                index_section.append(line)
            else:
                create_section.append(line)

    conn = _get_connection()
    cursor = conn.cursor()

    for stmt in "\n".join(create_section).split(";"):
        stmt = stmt.strip()
        if stmt:
            try:
                cursor.execute(stmt)
            except sqlite3.OperationalError:
                pass

    for stmt in "\n".join(index_section).split(";"):
        stmt = stmt.strip()
        if stmt and stmt.startswith("CREATE"):
            try:
                cursor.execute(stmt)
            except sqlite3.OperationalError:
                pass

    conn.commit()

    _run_migrations(conn)

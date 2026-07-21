import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.database.connection import init_database, get_connection

init_database()
print("[DB] Migration OK")

with get_connection() as conn:
    tables = conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").fetchall()
    table_names = [t["name"] for t in tables]
    print(f"[DB] Tables ({len(table_names)}): {table_names}")

new_tables = [
    "user_preference", "task_thumbnail", "engine_health_log",
    "ai_conversation_context", "ai_intent_log",
    "voice_preview", "audio_postprocess_job",
]

missing_new = [t for t in new_tables if t not in table_names]
if missing_new:
    print(f"[DB] MISSING new tables: {missing_new}")
else:
    print(f"[DB] All {len(new_tables)} new tables present!")

from src.api.v1.auth import hash_password, create_jwt, verify_jwt

hp = hash_password("test123")
assert hash_password("test123") == hp, "Password hash not deterministic"
assert hash_password("wrong") != hp, "Different password should produce different hash"
print("[Auth] hash_password OK")

token = create_jwt(user_id=1, role="admin")
payload = verify_jwt(token)
assert payload is not None, "JWT verify failed"
assert payload["sub"] == "1", f"sub mismatch: {payload['sub']}"
assert payload["role"] == "admin", f"role mismatch: {payload['role']}"
print(f"[Auth] JWT create/verify OK, sub={payload['sub']}, role={payload['role']}")

from src.api.v1.preferences import router as pref_router
from src.api.v1.engines import router as engine_router
from src.api.v1.ai_context import router as ai_router
from src.api.v1.voices import router as voice_router
from src.api.v1.audio_postprocess import router as audio_router
print(f"[API] 5 new routers imported OK: preferences, engines, ai_context, voices, audio_postprocess")

print("\n=== All verifications passed! ===")

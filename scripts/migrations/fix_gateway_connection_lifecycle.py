"""修复 Gateway SQLite 生命周期与本地 WebView 预检兼容性。"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "subtitle-tool-v2" / "gateway_api.py"

source = TARGET.read_text(encoding="utf-8")
source = source.replace(
    "from contextlib import asynccontextmanager\n",
    "from contextlib import asynccontextmanager, closing\n",
    1,
)
source = source.replace(
    "with self._write_lock, self._connect() as connection:",
    "with self._write_lock, closing(self._connect()) as connection:",
)
source = source.replace(
    "with self._connect() as connection:",
    "with closing(self._connect()) as connection:",
)
source = source.replace(
    '''        "tauri://localhost",
    ],''',
    '''        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ],''',
    1,
)
source = source.replace(
    '''async def authenticate(request: Request, call_next):
    if request.url.path != "/v1/health":''',
    '''async def authenticate(request: Request, call_next):
    if request.method != "OPTIONS" and request.url.path != "/v1/health":''',
    1,
)

if "closing(self._connect())" not in source:
    raise RuntimeError("SQLite connection lifecycle patch was not applied")
if "with self._connect() as connection:" in source:
    raise RuntimeError("unclosed SQLite connection context remains")
if 'request.method != "OPTIONS"' not in source:
    raise RuntimeError("CORS preflight bypass was not applied")
if '"http://tauri.localhost"' not in source:
    raise RuntimeError("Tauri WebView origin was not added")

TARGET.write_text(source, encoding="utf-8")
print("gateway connection and CORS lifecycle fixed")

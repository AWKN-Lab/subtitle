"""验证 Local Gateway、Job、Artifact 与前端单入口契约。"""

from __future__ import annotations

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GATEWAY = ROOT / "subtitle-tool-v2" / "gateway_api.py"
RUNTIME = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "runtime.rs"
ASR = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "asr.rs"
AI = ROOT / "subtitle-tool-v2" / "src" / "services" / "aiService.ts"
CLIENT = ROOT / "subtitle-tool-v2" / "src" / "services" / "gatewayService.ts"
RUNTIME_CLIENT = ROOT / "subtitle-tool-v2" / "src" / "services" / "runtimeService.ts"


def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise AssertionError(f"missing {label}: {needle}")


def forbid(text: str, needle: str, label: str) -> None:
    if needle in text:
        raise AssertionError(f"forbidden {label}: {needle}")


def main() -> None:
    gateway = GATEWAY.read_text(encoding="utf-8")
    runtime = RUNTIME.read_text(encoding="utf-8")
    asr = ASR.read_text(encoding="utf-8")
    ai = AI.read_text(encoding="utf-8")
    client = CLIENT.read_text(encoding="utf-8")
    runtime_client = RUNTIME_CLIENT.read_text(encoding="utf-8")
    ast.parse(gateway, filename=str(GATEWAY))

    require(gateway, 'SESSION_HEADER = "X-Subtitle-Session"', "session header")
    require(gateway, "secrets.compare_digest", "constant-time token compare")
    require(gateway, 'GATEWAY_HOST = "127.0.0.1"', "loopback binding")
    require(gateway, 'request.method != "OPTIONS"', "CORS preflight bypass")
    require(gateway, '"http://tauri.localhost"', "Tauri WebView origin")
    require(gateway, '"https://tauri.localhost"', "secure Tauri WebView origin")
    require(gateway, "CREATE TABLE IF NOT EXISTS jobs", "job table")
    require(gateway, "CREATE TABLE IF NOT EXISTS artifacts", "artifact table")
    require(gateway, "journal_mode=WAL", "SQLite WAL")
    require(gateway, "closing(self._connect())", "deterministic SQLite close")
    forbid(gateway, "with self._connect() as connection:", "leaked SQLite context")
    require(gateway, "status='interrupted'", "restart recovery")
    require(gateway, '@app.post("/v1/jobs")', "job creation")
    require(gateway, '@app.post("/v1/jobs/{job_id}/cancel")', "job cancellation")
    require(gateway, '@app.get("/v1/jobs/{job_id}/events")', "job events")
    require(gateway, '@app.post("/v1/artifacts/register")', "artifact registration")
    require(gateway, '@app.get("/v1/capabilities")', "capability aggregation")
    require(gateway, '@app.post("/v1/asr/transcribe")', "ASR proxy")
    require(gateway, '@app.post("/v1/translate/subtitles")', "translation proxy")
    forbid(gateway, 'host="0.0.0.0"', "public binding")

    require(runtime, 'id: "gateway"', "gateway process spec")
    require(runtime, 'script: "gateway_api.py"', "gateway process entry")
    require(runtime, "generate_secure_hex(32)", "secure session generation")
    require(runtime, 'env("SUBTITLE_TOOL_SESSION_TOKEN"', "session injection")
    require(runtime, 'gateway_url: gateway_ready.then', "gateway discovery")
    require(runtime, "session_token: gateway_ready.then_some", "session discovery")
    require(runtime, "Gateway 端口", "external gateway conflict")

    require(asr, 'const SESSION_HEADER: &str = "X-Subtitle-Session"', "Rust session header")
    require(asr, "session_token: Option<String>", "ASR session token")
    require(asr, ".header(SESSION_HEADER, token)", "ASR authenticated upload")

    require(ai, "getGatewaySession", "desktop gateway discovery")
    require(ai, 'gatewayFetch("/v1/asr/transcribe"', "browser ASR gateway")
    require(ai, 'gatewayFetch("/v1/translate/subtitles"', "translation gateway")
    forbid(ai, "servicesConfig.whisperUrl", "direct Whisper config")
    forbid(ai, "servicesConfig.translateUrl", "direct translation config")

    for endpoint in (
        '"/v1/capabilities"',
        '"/v1/artifacts/register"',
        '"/v1/jobs"',
    ):
        require(client, endpoint, f"gateway client endpoint {endpoint}")
    require(client, "export async function cancelJob", "gateway cancel client")
    require(client, "}/cancel`", "gateway cancel endpoint")
    require(runtime_client, "gatewayUrl?: string", "runtime gateway URL type")
    require(runtime_client, "sessionToken?: string", "runtime session token type")

    print("gateway contracts passed")


if __name__ == "__main__":
    main()

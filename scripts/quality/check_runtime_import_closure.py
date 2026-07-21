from __future__ import annotations

import ast
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "subtitle-tool-v2"
BACKEND = APP / "backend_api.py"
RUNTIME = APP / "src-tauri" / "src" / "runtime.rs"
ENV_EXAMPLE = APP / ".env.example"
CORE_REQUIREMENTS = APP / "requirements" / "runtime-core.in"
ASR_REQUIREMENTS = APP / "requirements" / "runtime-asr.in"
WINDOWS_LOCK = APP / "requirements" / "runtime-windows-py312.lock"

EXPECTED_CORE = {
    "fastapi": "0.139.2",
    "httpx": "0.28.1",
    "python-multipart": "0.0.32",
    "requests": "2.34.2",
    "uvicorn": "0.51.0",
}
EXPECTED_ASR = {
    "openai-whisper": "20250625",
    "torch": "2.13.0",
}
FORBIDDEN_AMBIENT_PACKAGES = {
    "argcomplete",
    "pipx",
    "platformdirs",
    "userpath",
}


def parse_pins(path: Path) -> dict[str, str]:
    pins: dict[str, str] = {}
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or line.startswith("-r "):
            continue
        if "==" not in line:
            raise AssertionError(f"runtime dependency must be exact: {path}: {line}")
        name, version = line.split("==", 1)
        normalized = name.strip().lower().replace("_", "-")
        if normalized in pins:
            raise AssertionError(f"duplicate runtime dependency: {path}: {normalized}")
        pins[normalized] = version.strip()
    return pins


def check_backend_ast() -> None:
    tree = ast.parse(BACKEND.read_text(encoding="utf-8"), filename=str(BACKEND))
    forbidden: list[str] = []
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and (node.module or "").startswith("src"):
            forbidden.append(f"from {node.module} import ...")
        elif isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name.startswith("src"):
                    forbidden.append(f"import {alias.name}")
    if forbidden:
        raise AssertionError(f"recovery backend has eager src imports: {forbidden}")

    text = BACKEND.read_text(encoding="utf-8")
    required = (
        'SUBTITLE_TOOL_BACKEND_PROFILE", "recovery"',
        'BACKEND_PROFILE not in {"recovery", "legacy"}',
        "def _register_legacy_routes()",
        "if LEGACY_BACKEND_ENABLED:\n    _register_legacy_routes()",
        '"profile": BACKEND_PROFILE',
        '"legacy_routes_enabled": LEGACY_BACKEND_ENABLED',
    )
    for token in required:
        if token not in text:
            raise AssertionError(f"backend recovery contract missing: {token}")


def check_runtime_contract() -> None:
    runtime = RUNTIME.read_text(encoding="utf-8")
    for token in (
        "fn default_autostart_service_ids()",
        'unwrap_or_else(|_| "translate".to_string())',
        "spec.required || optional.contains(spec.id)",
        "SUBTITLE_TOOL_AUTOSTART_OPTIONAL_SERVICES 包含未知服务",
    ):
        if token not in runtime:
            raise AssertionError(f"runtime autostart contract missing: {token}")

    env_text = ENV_EXAMPLE.read_text(encoding="utf-8")
    for token in (
        "SUBTITLE_TOOL_BACKEND_PROFILE=recovery",
        "SUBTITLE_TOOL_AUTOSTART_OPTIONAL_SERVICES=translate",
    ):
        if token not in env_text:
            raise AssertionError(f"environment contract missing: {token}")


def check_requirements() -> None:
    core = parse_pins(CORE_REQUIREMENTS)
    asr = parse_pins(ASR_REQUIREMENTS)
    lock = parse_pins(WINDOWS_LOCK)
    if core != EXPECTED_CORE:
        raise AssertionError(f"runtime core pins changed unexpectedly: {core}")
    if asr != EXPECTED_ASR:
        raise AssertionError(f"runtime ASR pins changed unexpectedly: {asr}")
    asr_text = ASR_REQUIREMENTS.read_text(encoding="utf-8")
    if "-r runtime-core.in" not in asr_text:
        raise AssertionError("runtime ASR profile must extend runtime core")

    required_lock = EXPECTED_CORE | EXPECTED_ASR
    for package, expected_version in required_lock.items():
        actual_version = lock.get(package)
        if actual_version != expected_version:
            raise AssertionError(
                f"Windows lock mismatch for {package}: "
                f"expected={expected_version}, actual={actual_version}"
            )
    polluted = sorted(FORBIDDEN_AMBIENT_PACKAGES & set(lock))
    if polluted:
        raise AssertionError(f"Windows lock contains runner ambient packages: {polluted}")


def check_recovery_import_smoke() -> None:
    script = r'''
import json
import sys
import backend_api
routes = sorted({route.path for route in backend_api.app.routes})
legacy_prefixes = ("/api/v1", "/mcp", "/a2a", "/sse")
legacy_routes = [path for path in routes if path.startswith(legacy_prefixes)]
src_modules = sorted(name for name in sys.modules if name == "src" or name.startswith("src."))
assert backend_api.BACKEND_PROFILE == "recovery"
assert backend_api.LEGACY_BACKEND_ENABLED is False
assert "/api/health" in routes
assert "/api/extract-audio" in routes
assert not legacy_routes, legacy_routes
assert not src_modules, src_modules
print(json.dumps({"profile": backend_api.BACKEND_PROFILE, "routes": routes}, ensure_ascii=False))
'''
    environment = os.environ.copy()
    environment["PYTHONPATH"] = str(APP)
    environment["PYTHONUTF8"] = "1"
    environment["SUBTITLE_TOOL_BACKEND_PROFILE"] = "recovery"
    completed = subprocess.run(
        [sys.executable, "-c", script],
        cwd=ROOT,
        env=environment,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=False,
    )
    if completed.returncode != 0:
        raise AssertionError(f"recovery backend import smoke failed:\n{completed.stdout}")
    payload = json.loads(completed.stdout.strip().splitlines()[-1])
    if payload.get("profile") != "recovery":
        raise AssertionError(f"unexpected recovery smoke payload: {payload}")


def main() -> None:
    check_backend_ast()
    check_runtime_contract()
    check_requirements()
    check_recovery_import_smoke()
    print("runtime import closure passed")


if __name__ == "__main__":
    main()

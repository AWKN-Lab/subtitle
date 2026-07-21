from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "subtitle-tool-v2"
RUNTIME_RS = APP / "src-tauri" / "src" / "runtime.rs"
TAURI_CONFIG = APP / "src-tauri" / "tauri.conf.json"
STAGER = ROOT / "scripts" / "packaging" / "stage_runtime_bundle.py"
VERIFIER = ROOT / "scripts" / "packaging" / "verify_runtime_bundle.py"


def require_text(text: str, token: str, label: str) -> None:
    if token not in text:
        raise AssertionError(f"missing {label}: {token}")


def run(command: list[str], expected: int = 0) -> subprocess.CompletedProcess[str]:
    completed = subprocess.run(
        command,
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=False,
    )
    if completed.returncode != expected:
        raise AssertionError(
            f"command returned {completed.returncode}, expected {expected}: {command}\n"
            f"{completed.stdout}"
        )
    return completed


def check_static_contract() -> None:
    config = json.loads(TAURI_CONFIG.read_text(encoding="utf-8"))
    expected_command = (
        "python ../scripts/packaging/verify_runtime_bundle.py "
        "--bundle runtime-bundle && npm run build"
    )
    if config["build"].get("beforeBuildCommand") != expected_command:
        raise AssertionError("Tauri production build does not gate on runtime verification")
    if config["bundle"].get("resources") != {"../runtime-bundle": "runtime"}:
        raise AssertionError("Tauri runtime resource mapping is not frozen")

    package = json.loads((APP / "package.json").read_text(encoding="utf-8"))
    require_text(
        package.get("scripts", {}).get("runtime:verify", ""),
        "verify_runtime_bundle.py",
        "runtime verification script",
    )

    runtime = RUNTIME_RS.read_text(encoding="utf-8")
    for token, label in (
        ('const RUNTIME_MANIFEST_FILE: &str = "runtime-manifest.json";', "manifest constant"),
        ('resource_dir.join("runtime")', "packaged resource candidate"),
        ("load_runtime_manifest", "manifest loader"),
        ("resolve_service_script", "manifest-driven script resolution"),
        ("configure_runtime_environment", "runtime environment wiring"),
        ('env("FFMPEG_PATH"', "bundled FFmpeg path"),
        ('env("FFPROBE_PATH"', "bundled FFprobe path"),
        ('env("WHISPER_MODEL_DIR"', "bundled Whisper model root"),
        ('runtime_root.join("python/python.exe")', "packaged Python executable"),
    ):
        require_text(runtime, token, label)

    whisper = (APP / "whisper_api.py").read_text(encoding="utf-8")
    require_text(whisper, "WHISPER_MODEL_DIR", "Whisper model directory contract")
    require_text(whisper, "download_root=str(WHISPER_MODEL_DIR)", "offline model loading")

    gitignore = (ROOT / ".gitignore").read_text(encoding="utf-8")
    require_text(
        gitignore,
        "subtitle-tool-v2/runtime-bundle/",
        "runtime staging ignore rule",
    )


def check_staging_roundtrip() -> None:
    with tempfile.TemporaryDirectory(prefix="runtime-packaging-") as raw_temp:
        temp = Path(raw_temp)
        python_dir = temp / "python-source"
        ffmpeg_dir = temp / "ffmpeg-source"
        models_dir = temp / "model-source"
        bundle = temp / "runtime-bundle"
        python_dir.mkdir()
        ffmpeg_dir.mkdir()
        models_dir.mkdir()
        (python_dir / "python.exe").write_bytes(b"fixture-python")
        (python_dir / "python312.dll").write_bytes(b"fixture-dll")
        (ffmpeg_dir / "ffmpeg.exe").write_bytes(b"fixture-ffmpeg")
        (ffmpeg_dir / "ffprobe.exe").write_bytes(b"fixture-ffprobe")
        (models_dir / "base.pt").write_bytes(b"fixture-model")

        run(
            [
                sys.executable,
                str(STAGER),
                "--source-root",
                str(APP),
                "--python-dir",
                str(python_dir),
                "--ffmpeg-dir",
                str(ffmpeg_dir),
                "--models-dir",
                str(models_dir),
                "--output",
                str(bundle),
            ]
        )
        run([sys.executable, str(VERIFIER), "--bundle", str(bundle)])

        manifest = json.loads(
            (bundle / "runtime-manifest.json").read_text(encoding="utf-8")
        )
        if manifest.get("schema_version") != 1:
            raise AssertionError("fixture manifest schema mismatch")
        if set(manifest.get("service_scripts", {})) != {
            "whisper",
            "backend",
            "translate",
            "tts",
            "speaker",
        }:
            raise AssertionError("fixture service manifest mismatch")
        if not manifest.get("files"):
            raise AssertionError("fixture manifest has no file inventory")

        target = bundle / "ffmpeg" / "ffmpeg.exe"
        target.write_bytes(target.read_bytes() + b"tamper")
        failed = subprocess.run(
            [sys.executable, str(VERIFIER), "--bundle", str(bundle)],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            check=False,
        )
        if failed.returncode == 0:
            raise AssertionError("tampered runtime bundle was accepted")


def main() -> None:
    check_static_contract()
    check_staging_roundtrip()
    print("runtime packaging contract passed")


if __name__ == "__main__":
    main()

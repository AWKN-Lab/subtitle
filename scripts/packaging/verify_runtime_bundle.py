from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

REQUIRED_SERVICES = {"whisper", "backend", "translate", "tts", "speaker"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Verify a staged runtime bundle.")
    parser.add_argument("--bundle", type=Path, default=Path("subtitle-tool-v2/runtime-bundle"))
    parser.add_argument("--skip-hash", action="store_true")
    parser.add_argument("--execute", action="store_true")
    return parser.parse_args()


def safe_relative(raw: object, label: str) -> Path:
    if not isinstance(raw, str) or not raw.strip():
        raise AssertionError(f"{label} must be a non-empty relative path")
    path = Path(raw)
    if path.is_absolute() or ".." in path.parts:
        raise AssertionError(f"{label} must stay inside the runtime bundle: {raw}")
    return path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def require_file(bundle: Path, raw: object, label: str) -> Path:
    relative = safe_relative(raw, label)
    path = (bundle / relative).resolve()
    if bundle not in path.parents or not path.is_file():
        raise AssertionError(f"{label} missing: {relative.as_posix()}")
    return path


def require_directory(bundle: Path, raw: object, label: str) -> Path:
    relative = safe_relative(raw, label)
    path = (bundle / relative).resolve()
    if bundle not in path.parents or not path.is_dir():
        raise AssertionError(f"{label} missing: {relative.as_posix()}")
    return path


def verify(bundle_path: Path, skip_hash: bool, execute: bool) -> dict[str, object]:
    bundle = bundle_path.expanduser().resolve()
    manifest_path = bundle / "runtime-manifest.json"
    if not manifest_path.is_file():
        raise AssertionError(f"runtime manifest missing: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    if manifest.get("schema_version") != 1:
        raise AssertionError(f"unsupported runtime schema: {manifest.get('schema_version')}")
    if manifest.get("platform") != "windows-x86_64":
        raise AssertionError(f"unsupported runtime platform: {manifest.get('platform')}")

    python_executable = require_file(bundle, manifest.get("python_executable"), "Python executable")
    ffmpeg_executable = require_file(bundle, manifest.get("ffmpeg_executable"), "FFmpeg executable")
    ffprobe_executable = require_file(bundle, manifest.get("ffprobe_executable"), "FFprobe executable")
    require_directory(bundle, manifest.get("model_root"), "model root")

    service_scripts = manifest.get("service_scripts")
    if not isinstance(service_scripts, dict):
        raise AssertionError("service_scripts must be an object")
    missing_services = REQUIRED_SERVICES - set(service_scripts)
    if missing_services:
        raise AssertionError(f"service scripts missing: {sorted(missing_services)}")
    for service_id, raw_path in service_scripts.items():
        require_file(bundle, raw_path, f"service script {service_id}")

    files = manifest.get("files")
    if not isinstance(files, list) or not files:
        raise AssertionError("manifest files must be a non-empty array")
    listed: set[str] = set()
    for entry in files:
        if not isinstance(entry, dict):
            raise AssertionError("manifest file entry must be an object")
        relative = safe_relative(entry.get("path"), "manifest file").as_posix()
        if relative in listed:
            raise AssertionError(f"duplicate manifest file: {relative}")
        listed.add(relative)
        path = require_file(bundle, relative, "manifest file")
        expected_size = entry.get("size")
        if not isinstance(expected_size, int) or expected_size < 0:
            raise AssertionError(f"invalid file size for {relative}")
        if path.stat().st_size != expected_size:
            raise AssertionError(f"file size mismatch: {relative}")
        expected_hash = entry.get("sha256")
        if not isinstance(expected_hash, str) or len(expected_hash) != 64:
            raise AssertionError(f"invalid sha256 for {relative}")
        if not skip_hash and sha256(path) != expected_hash.lower():
            raise AssertionError(f"file hash mismatch: {relative}")

    actual = {
        path.relative_to(bundle).as_posix()
        for path in bundle.rglob("*")
        if path.is_file() and path.name != "runtime-manifest.json"
    }
    unlisted = sorted(actual - listed)
    missing = sorted(listed - actual)
    if unlisted or missing:
        raise AssertionError(f"manifest coverage mismatch: unlisted={unlisted}, missing={missing}")

    if execute:
        commands = [
            (python_executable, ["--version"]),
            (ffmpeg_executable, ["-version"]),
            (ffprobe_executable, ["-version"]),
        ]
        for executable, arguments in commands:
            completed = subprocess.run(
                [str(executable), *arguments],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=30,
                check=False,
            )
            if completed.returncode != 0:
                raise AssertionError(f"runtime executable failed: {executable}")

    return manifest


def main() -> None:
    args = parse_args()
    manifest = verify(args.bundle, args.skip_hash, args.execute)
    print(
        "runtime bundle verified: "
        f"version={manifest.get('bundle_version')} files={len(manifest['files'])}"
    )


if __name__ == "__main__":
    main()

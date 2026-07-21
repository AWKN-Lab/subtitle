from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path

SERVICE_SCRIPTS = {
    "whisper": "whisper_api.py",
    "backend": "backend_api.py",
    "translate": "translate_api.py",
    "tts": "tts_api.py",
    "speaker": "speaker_diarization.py",
}
SOURCE_SUFFIXES = {".py", ".json", ".yaml", ".yml", ".toml", ".txt"}
IGNORED_PARTS = {
    ".git",
    ".venv",
    "venv",
    "env",
    "node_modules",
    "dist",
    "target",
    "runtime-bundle",
    "__pycache__",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Stage the self-contained Windows runtime consumed by the Tauri installer."
    )
    parser.add_argument("--source-root", type=Path, default=Path("subtitle-tool-v2"))
    parser.add_argument("--python-dir", type=Path, required=True)
    parser.add_argument("--ffmpeg-dir", type=Path, required=True)
    parser.add_argument("--models-dir", type=Path, required=True)
    parser.add_argument(
        "--output", type=Path, default=Path("subtitle-tool-v2/runtime-bundle")
    )
    parser.add_argument("--bundle-version", default="1.3.0")
    parser.add_argument("--platform", default="windows-x86_64")
    return parser.parse_args()


def require_directory(path: Path, label: str) -> Path:
    resolved = path.expanduser().resolve()
    if not resolved.is_dir():
        raise SystemExit(f"{label} directory does not exist: {resolved}")
    return resolved


def find_executable(root: Path, names: tuple[str, ...], label: str) -> Path:
    candidates: list[Path] = []
    for name in names:
        candidates.extend([root / name, root / "bin" / name])
    for candidate in candidates:
        if candidate.is_file():
            return candidate.resolve()
    raise SystemExit(f"{label} executable missing under {root}: {', '.join(names)}")


def copy_tree(source: Path, destination: Path) -> None:
    shutil.copytree(
        source,
        destination,
        symlinks=False,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.pyo"),
    )


def should_copy_source(path: Path, source_root: Path) -> bool:
    relative = path.relative_to(source_root)
    if any(part in IGNORED_PARTS for part in relative.parts):
        return False
    if path.is_dir():
        return False
    if path.parent == source_root:
        return path.suffix.lower() in SOURCE_SUFFIXES
    if relative.parts and relative.parts[0] == "src":
        return path.suffix.lower() in SOURCE_SUFFIXES
    return False


def copy_runtime_sources(source_root: Path, destination: Path) -> None:
    destination.mkdir(parents=True, exist_ok=True)
    for service_script in SERVICE_SCRIPTS.values():
        script = source_root / service_script
        if not script.is_file():
            raise SystemExit(f"required service script missing: {script}")

    copied = 0
    for source in sorted(source_root.rglob("*")):
        if not should_copy_source(source, source_root):
            continue
        relative = source.relative_to(source_root)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
        copied += 1
    if copied == 0:
        raise SystemExit("no runtime Python sources were staged")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def manifest_files(root: Path) -> list[dict[str, object]]:
    files: list[dict[str, object]] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file() or path.name == "runtime-manifest.json":
            continue
        relative = path.relative_to(root).as_posix()
        files.append(
            {
                "path": relative,
                "size": path.stat().st_size,
                "sha256": sha256(path),
            }
        )
    return files


def stage(args: argparse.Namespace) -> Path:
    source_root = require_directory(args.source_root, "source")
    python_dir = require_directory(args.python_dir, "Python")
    ffmpeg_dir = require_directory(args.ffmpeg_dir, "FFmpeg")
    models_dir = require_directory(args.models_dir, "model")
    if not any(path.is_file() for path in models_dir.rglob("*")):
        raise SystemExit(f"model directory is empty: {models_dir}")

    python_executable = find_executable(python_dir, ("python.exe",), "Python")
    ffmpeg_executable = find_executable(ffmpeg_dir, ("ffmpeg.exe",), "FFmpeg")
    ffprobe_executable = find_executable(ffmpeg_dir, ("ffprobe.exe",), "FFprobe")

    output = args.output.expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary: Path | None = Path(
        tempfile.mkdtemp(prefix=f".{output.name}-", dir=str(output.parent))
    )
    try:
        copy_tree(python_dir, temporary / "python")
        (temporary / "ffmpeg").mkdir(parents=True, exist_ok=True)
        shutil.copy2(ffmpeg_executable, temporary / "ffmpeg" / "ffmpeg.exe")
        shutil.copy2(ffprobe_executable, temporary / "ffmpeg" / "ffprobe.exe")
        copy_tree(models_dir, temporary / "models")
        copy_runtime_sources(source_root, temporary / "scripts")

        python_relative = (
            Path("python") / python_executable.relative_to(python_dir)
        ).as_posix()
        manifest = {
            "schema_version": 1,
            "bundle_version": args.bundle_version,
            "platform": args.platform,
            "python_executable": python_relative,
            "ffmpeg_executable": "ffmpeg/ffmpeg.exe",
            "ffprobe_executable": "ffmpeg/ffprobe.exe",
            "model_root": "models",
            "service_scripts": {
                service_id: f"scripts/{script}"
                for service_id, script in SERVICE_SCRIPTS.items()
            },
            "files": manifest_files(temporary),
        }
        (temporary / "runtime-manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        if output.exists():
            shutil.rmtree(output)
        os.replace(temporary, output)
        temporary = None
        return output
    finally:
        if temporary is not None and temporary.exists():
            shutil.rmtree(temporary, ignore_errors=True)


def main() -> None:
    output = stage(parse_args())
    print(f"runtime bundle staged: {output}")


if __name__ == "__main__":
    main()

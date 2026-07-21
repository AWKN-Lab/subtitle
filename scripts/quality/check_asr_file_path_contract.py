"""静态检查桌面 ASR 原始路径链路及 Whisper 流式上传契约。"""

from __future__ import annotations

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AI_SERVICE = ROOT / "subtitle-tool-v2" / "src" / "services" / "aiService.ts"
RUST_ASR = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "asr.rs"
RUST_MAIN = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "main.rs"
CARGO = ROOT / "subtitle-tool-v2" / "src-tauri" / "Cargo.toml"
WHISPER = ROOT / "subtitle-tool-v2" / "whisper_api.py"


def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise AssertionError(f"missing {label}: {needle}")


def forbid(text: str, needle: str, label: str) -> None:
    if needle in text:
        raise AssertionError(f"forbidden {label}: {needle}")


def main() -> None:
    ai = AI_SERVICE.read_text(encoding="utf-8")
    rust_asr = RUST_ASR.read_text(encoding="utf-8")
    rust_main = RUST_MAIN.read_text(encoding="utf-8")
    cargo = CARGO.read_text(encoding="utf-8")
    whisper = WHISPER.read_text(encoding="utf-8")
    ast.parse(whisper, filename=str(WHISPER))

    require(ai, 'invoke<WhisperResult>("transcribe_local_audio"', "desktop path command")
    forbid(ai, 'invoke<string>("read_temp_file"', "desktop Base64 read")
    forbid(ai, "atob(", "JavaScript Base64 decode")
    forbid(ai, '@tauri-apps/plugin-fs', "desktop full-file fallback")

    require(rust_asr, "Form::new()", "multipart form")
    require(rust_asr, '.file("audio", &audio_path)', "file-backed multipart part")
    require(rust_asr, "spawn_blocking", "blocking-worker isolation")
    require(rust_asr, "validate_local_whisper_url", "loopback URL validation")
    require(rust_asr, "parse::<IpAddr>()", "IP address parsing")
    require(rust_asr, "address.is_loopback()", "IPv4/IPv6 loopback validation")
    require(rust_asr, 'eq_ignore_ascii_case("localhost")', "localhost validation")
    require(cargo, 'features = ["blocking", "multipart", "json", "rustls-tls"]', "reqwest features")
    require(rust_main, "mod asr;", "ASR module registration")
    require(rust_main, "asr::transcribe_local_audio", "Tauri command registration")

    forbid(whisper, "await audio.read()", "whole upload read")
    forbid(whisper, "split_segments_by_orientation", "synthetic timing split")
    forbid(whisper, "torch.set_num_threads(1)", "fixed single thread")
    require(whisper, "copy_upload_to_path", "chunked upload copy")
    require(whisper, "WHISPER_CHUNK_BYTES", "configurable chunk size")
    require(whisper, "await asyncio.to_thread(run_inference", "worker-thread inference")
    require(whisper, '"segmentation": "whisper_native"', "native time segmentation")
    require(whisper, '"data_leaves_device": False', "local data disclosure")
    require(whisper, '@app.get("/ready")', "readiness endpoint")

    print("ASR local-path contracts passed")


if __name__ == "__main__":
    main()

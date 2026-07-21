"""静态检查桌面运行时进程托管契约。"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUNTIME = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "runtime.rs"
MAIN = ROOT / "subtitle-tool-v2" / "src-tauri" / "src" / "main.rs"
FRONTEND = ROOT / "subtitle-tool-v2" / "src" / "services" / "runtimeService.ts"


def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise AssertionError(f"missing {label}: {needle}")


def forbid(text: str, needle: str, label: str) -> None:
    if needle in text:
        raise AssertionError(f"forbidden {label}: {needle}")


def main() -> None:
    runtime = RUNTIME.read_text(encoding="utf-8")
    main_rs = MAIN.read_text(encoding="utf-8")
    frontend = FRONTEND.read_text(encoding="utf-8")

    for script in (
        "whisper_api.py",
        "backend_api.py",
        "translate_api.py",
        "tts_api.py",
        "speaker_diarization.py",
    ):
        require(runtime, script, f"service script {script}")

    require(runtime, "struct RuntimeSupervisor", "supervisor state")
    require(runtime, "BTreeMap<String, ManagedProcess>", "managed child registry")
    require(runtime, "process.child.try_wait()", "child liveness check")
    require(runtime, "process.child.kill()", "child termination")
    require(runtime, "impl Drop for RuntimeSupervisor", "shutdown cleanup")
    require(runtime, "probe_service", "HTTP readiness probe")
    require(runtime, "HEALTH_POLL_INTERVAL_MS", "readiness polling")
    require(runtime, '"external"', "external process state")
    require(runtime, "SUBTITLE_TOOL_RUNTIME_DIR", "runtime root override")
    require(runtime, "SUBTITLE_TOOL_PYTHON", "Python override")
    require(runtime, "SUBTITLE_TOOL_AUTOSTART", "autostart override")
    require(runtime, "CREATE_NO_WINDOW", "Windows background process flag")
    require(runtime, "spawn_blocking", "blocking work isolation")

    forbid(runtime, "timeout /t", "BAT blind wait")
    forbid(runtime, "cmd.exe", "shell-based service launch")
    forbid(runtime, "thread::sleep(Duration::from_secs(2))", "fixed two-second wait")
    forbid(runtime, "taskkill", "unscoped process termination")

    require(main_rs, "mod runtime;", "runtime module registration")
    require(main_rs, "Arc::new(runtime::RuntimeSupervisor::default())", "managed supervisor")
    require(main_rs, "runtime::start_runtime_background", "automatic startup")
    for command in (
        "runtime::start_runtime",
        "runtime::stop_runtime",
        "runtime::restart_runtime_service",
        "runtime::runtime_status",
    ):
        require(main_rs, command, f"Tauri command {command}")

    for command in (
        '"start_runtime"',
        '"stop_runtime"',
        '"restart_runtime_service"',
        '"runtime_status"',
    ):
        require(frontend, command, f"frontend command {command}")

    print("runtime supervisor contracts passed")


if __name__ == "__main__":
    main()

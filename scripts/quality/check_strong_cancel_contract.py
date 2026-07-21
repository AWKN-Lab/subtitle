from __future__ import annotations

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "subtitle-tool-v2"
ENGINE = APP / "whisper_process_engine.py"
WHISPER = APP / "whisper_api.py"
GATEWAY = APP / "gateway_api.py"
GATEWAY_CLIENT = APP / "src" / "services" / "gatewayService.ts"
AI_SERVICE = APP / "src" / "services" / "aiService.ts"
RUNTIME = APP / "src-tauri" / "src" / "runtime.rs"


def require(text: str, token: str, label: str) -> None:
    if token not in text:
        raise AssertionError(f"missing {label}: {token}")


def reject(text: str, token: str, label: str) -> None:
    if token in text:
        raise AssertionError(f"forbidden {label}: {token}")


def main() -> None:
    engine = ENGINE.read_text(encoding="utf-8")
    whisper = WHISPER.read_text(encoding="utf-8")
    gateway = GATEWAY.read_text(encoding="utf-8")
    gateway_client = GATEWAY_CLIENT.read_text(encoding="utf-8")
    ai_service = AI_SERVICE.read_text(encoding="utf-8")
    runtime = RUNTIME.read_text(encoding="utf-8")

    ast.parse(engine, filename=str(ENGINE))
    ast.parse(whisper, filename=str(WHISPER))
    ast.parse(gateway, filename=str(GATEWAY))

    for token, label in (
        ("class WhisperProcessEngine", "process engine"),
        ("self._context.Process(", "dedicated inference process"),
        ("process.terminate()", "hard process termination"),
        ("process.kill()", "termination fallback"),
        ("self._spawn_locked(is_restart=True)", "process replacement"),
        ("WhisperEngineCancelled", "cancelled caller result"),
        ("generation_changed", "generation fence"),
        ("except (EOFError, OSError, ValueError)", "queue replacement race handling"),
    ):
        require(engine, token, label)

    for token, label in (
        ("WhisperProcessEngine(", "Whisper API process engine"),
        ('WORKER_CONTROL_HEADER = "X-Subtitle-Worker-Control"', "Worker control header"),
        ("require_worker_control_token", "Worker control authentication"),
        ('@app.post("/control/jobs/{job_id}/cancel")', "Worker cancel endpoint"),
        ("ENGINE.cancel", "hard cancellation invocation"),
        ("job_id: Optional[str] = Form(None)", "Gateway job identifier"),
        ('"strong_cancel": True', "capability disclosure"),
        ("ENGINE.shutdown", "process cleanup"),
    ):
        require(whisper, token, label)
    reject(whisper, "model.transcribe", "in-process model inference")
    reject(whisper, "inference_lock", "thread-only cancellation")

    worker_cancel_position = gateway.find("worker_confirmation = await cancel_worker_job(job)")
    task_cancel_position = gateway.find("task.cancel()", worker_cancel_position)
    if worker_cancel_position < 0 or task_cancel_position < 0:
        raise AssertionError("Gateway cancellation sequence is incomplete")
    if task_cancel_position < worker_cancel_position:
        raise AssertionError("Gateway task cancellation precedes Worker confirmation")

    for token, label in (
        ('WORKER_CONTROL_HEADER = "X-Subtitle-Worker-Control"', "Gateway Worker control header"),
        ('"job_id": job_id', "Job ID propagation"),
        ("async def cancel_worker_job", "Worker cancellation client"),
        ('"CANCEL_NOT_CONFIRMED"', "truthful unconfirmed state"),
        ('stage="worker_cancel_requested"', "cancelling state"),
        ('stage="worker_cancelled"', "confirmed terminal state"),
        ("await asyncio.wait_for", "Gateway task exit fence"),
        ("def read_json_artifact", "managed JSON Artifact reader"),
        ('@app.get("/v1/artifacts/{artifact_id}/content")', "Artifact content endpoint"),
        ("canonical.is_relative_to(canonical_root)", "Artifact root boundary"),
    ):
        require(gateway, token, label)

    for token, label in (
        ("export async function getArtifactContent", "Artifact content client"),
        ("const cancelAndAbort = async", "awaited cancellation helper"),
        ("await cancelJob(jobId)", "confirmed frontend cancellation"),
        ("return cancelAndAbort()", "abort cancellation path"),
    ):
        require(gateway_client, token, label)

    for token, label in (
        ("registerArtifact({", "desktop source Artifact"),
        ("createJob({", "desktop transcription Job"),
        ('type: "transcribe"', "transcription Job type"),
        ("waitForJob(job.job_id, { signal })", "cancellable Job wait"),
        ("getArtifactContent<WhisperResult>", "Job result Artifact"),
        ('completed.status === "cancelled"', "cancelled UI truth"),
    ):
        require(ai_service, token, label)
    reject(ai_service, 'invoke<WhisperResult>("transcribe_local_audio"', "direct desktop ASR proxy")

    for token, label in (
        ('id: "gateway"', "managed Gateway service"),
        ("generate_secure_hex(32)", "runtime session token"),
        ('env("SUBTITLE_TOOL_WORKER_CONTROL_TOKEN"', "Worker control injection"),
        ("gateway_url: gateway_ready.then", "Gateway discovery"),
        ("session_token: gateway_ready.then_some", "session discovery"),
    ):
        require(runtime, token, label)

    print("strong cancellation contract passed")


if __name__ == "__main__":
    main()

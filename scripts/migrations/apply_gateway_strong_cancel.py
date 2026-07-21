from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GATEWAY = ROOT / "subtitle-tool-v2" / "gateway_api.py"


def read() -> str:
    return GATEWAY.read_text(encoding="utf-8").replace("\r\n", "\n")


def write(content: str) -> None:
    GATEWAY.write_text(content, encoding="utf-8", newline="\n")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f"expected one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def main() -> None:
    text = read()
    text = replace_once(
        text,
        '''SESSION_HEADER = "X-Subtitle-Session"
GATEWAY_HOST = "127.0.0.1"
''',
        '''SESSION_HEADER = "X-Subtitle-Session"
WORKER_CONTROL_HEADER = "X-Subtitle-Worker-Control"
GATEWAY_HOST = "127.0.0.1"
''',
        "worker control header",
    )
    text = replace_once(
        text,
        '''SESSION_TOKEN = os.getenv("SUBTITLE_TOOL_SESSION_TOKEN", "").strip()
INSTANCE_ID =''',
        '''SESSION_TOKEN = os.getenv("SUBTITLE_TOOL_SESSION_TOKEN", "").strip()
WORKER_CONTROL_TOKEN = os.getenv(
    "SUBTITLE_TOOL_WORKER_CONTROL_TOKEN", SESSION_TOKEN
).strip()
INSTANCE_ID =''',
        "worker control token",
    )

    text = replace_once(
        text,
        '''async def transcribe_artifact(artifact: dict[str, Any], payload: dict[str, Any]) -> Any:
''',
        '''async def transcribe_artifact(
    job_id: str,
    artifact: dict[str, Any],
    payload: dict[str, Any],
) -> Any:
''',
        "transcribe job identifier",
    )
    text = replace_once(
        text,
        '''    data = {
        "language": str(payload.get("language") or ""),
        "orientation": str(payload.get("orientation") or ""),
    }
''',
        '''    data = {
        "language": str(payload.get("language") or ""),
        "orientation": str(payload.get("orientation") or ""),
        "job_id": job_id,
    }
''',
        "Whisper job form",
    )

    transcribe_tail = '''    if not response.is_success:
        try:
            detail = response.json().get("detail")
        except Exception:
            detail = response.text[:500]
        raise RuntimeError(f"whisper HTTP {response.status_code}: {detail}")
    return response.json()


async def execute_job(job_id: str) -> None:
'''
    transcribe_replacement = '''    if not response.is_success:
        try:
            detail = response.json().get("detail")
        except Exception:
            detail = response.text[:500]
        raise RuntimeError(f"whisper HTTP {response.status_code}: {detail}")
    return response.json()


async def cancel_worker_job(job: dict[str, Any]) -> dict[str, Any]:
    if job.get("type") != "transcribe":
        return {"confirmed": True, "worker": "not_required"}
    if not WORKER_CONTROL_TOKEN:
        raise RuntimeError("Gateway 未配置 Worker 控制令牌")
    async with httpx.AsyncClient(timeout=30, trust_env=False) as client:
        response = await client.post(
            f"{SERVICE_URLS['whisper']}/control/jobs/{job['job_id']}/cancel",
            headers={WORKER_CONTROL_HEADER: WORKER_CONTROL_TOKEN},
        )
    if not response.is_success:
        try:
            detail = response.json().get("detail")
        except Exception:
            detail = response.text[:500]
        raise RuntimeError(f"Whisper 取消未确认 HTTP {response.status_code}: {detail}")
    payload = response.json()
    if payload.get("cancelled") is not True:
        raise RuntimeError(f"Whisper 取消未确认: {payload}")
    return {"confirmed": True, "worker": "whisper", "result": payload}


async def execute_job(job_id: str) -> None:
'''
    text = replace_once(text, transcribe_tail, transcribe_replacement, "worker cancel client")
    text = replace_once(
        text,
        '''            artifact = await asyncio.to_thread(STORE.get_artifact, job["input_refs"][0])
            result = await transcribe_artifact(artifact, job["payload"])
''',
        '''            artifact = await asyncio.to_thread(STORE.get_artifact, job["input_refs"][0])
            result = await transcribe_artifact(job_id, artifact, job["payload"])
''',
        "job-aware transcribe call",
    )

    old_cancel = '''@app.post("/v1/jobs/{job_id}/cancel")
async def cancel_job(job_id: str):
    try:
        job = await asyncio.to_thread(STORE.get_job, job_id)
    except KeyError:
        raise gateway_error(404, "JOB_NOT_FOUND", "任务不存在")
    if job["status"] in TERMINAL_JOB_STATES:
        return job
    await asyncio.to_thread(
        STORE.update_job,
        job_id,
        status="cancelling",
        stage="cancel_requested",
        cancel_requested=True,
    )
    async with TASKS_LOCK:
        task = TASKS.get(job_id)
        if task is not None:
            task.cancel()
    return await asyncio.to_thread(STORE.get_job, job_id)
'''
    new_cancel = '''@app.post("/v1/jobs/{job_id}/cancel")
async def cancel_job(job_id: str):
    try:
        job = await asyncio.to_thread(STORE.get_job, job_id)
    except KeyError:
        raise gateway_error(404, "JOB_NOT_FOUND", "任务不存在")
    if job["status"] in TERMINAL_JOB_STATES:
        return job

    await asyncio.to_thread(
        STORE.update_job,
        job_id,
        status="cancelling",
        stage="worker_cancel_requested",
        cancel_requested=True,
    )
    try:
        worker_confirmation = await cancel_worker_job(job)
    except Exception as error:
        await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="failed",
            stage="cancel_not_confirmed",
            error={
                "error_code": "CANCEL_NOT_CONFIRMED",
                "message": str(error),
                "type": type(error).__name__,
            },
        )
        raise gateway_error(
            502,
            "CANCEL_NOT_CONFIRMED",
            "Worker 未确认停止计算，任务已标记失败",
            reason=str(error),
        )

    async with TASKS_LOCK:
        task = TASKS.get(job_id)
        if task is not None:
            task.cancel()
    if task is not None:
        try:
            await asyncio.wait_for(asyncio.shield(task), timeout=15)
        except asyncio.CancelledError:
            pass
        except asyncio.TimeoutError:
            await asyncio.to_thread(
                STORE.update_job,
                job_id,
                status="failed",
                stage="gateway_cancel_timeout",
                error={
                    "error_code": "GATEWAY_CANCEL_TIMEOUT",
                    "message": "Gateway 任务在 Worker 停止后未及时退出",
                },
            )
            raise gateway_error(504, "GATEWAY_CANCEL_TIMEOUT", "Gateway 取消任务超时")

    latest = await asyncio.to_thread(STORE.get_job, job_id)
    if latest["status"] not in TERMINAL_JOB_STATES:
        latest = await asyncio.to_thread(
            STORE.update_job,
            job_id,
            status="cancelled",
            stage="worker_cancelled",
            cancel_requested=True,
        )
    latest["cancel_confirmation"] = worker_confirmation
    return latest
'''
    text = replace_once(text, old_cancel, new_cancel, "strong cancel endpoint")

    text = replace_once(
        text,
        '''    data = {
        "language": language or "",
        "orientation": orientation or "",
    }
''',
        '''    data = {
        "language": language or "",
        "orientation": orientation or "",
        "job_id": f"direct-{uuid.uuid4().hex}",
    }
''',
        "direct proxy job identifier",
    )

    if "task.cancel()\n    return" in text:
        raise AssertionError("legacy unconfirmed cancellation remains")
    if '"job_id": job_id' not in text:
        raise AssertionError("Gateway does not propagate job_id to Whisper")
    write(text)
    print("Gateway strong cancellation migration applied")


if __name__ == "__main__":
    main()

import subprocess
from pathlib import Path
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel

from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection

router = APIRouter(prefix="/audio", tags=["audio"])

OUTPUT_DIR = Path(__file__).parent.parent.parent.parent / "output"
OUTPUT_DIR.mkdir(exist_ok=True)


class NormalizeRequest(BaseModel):
    audio_path: str
    target_lufs: float = -16.0


class DenoiseRequest(BaseModel):
    audio_path: str
    strength: float = 0.5


class MixRequest(BaseModel):
    dubbed_audio_path: str
    original_video_path: str
    bgm_volume_ratio: float = 0.3


def _run_ffmpeg(cmd: list, output_path: Path, job_id: int, user_id: int):
    try:
        with get_connection() as conn:
            conn.execute(
                "UPDATE audio_postprocess_job SET status = 'processing' WHERE id = ?",
                (job_id,),
            )
            conn.commit()

        subprocess.run(cmd, check=True, capture_output=True, timeout=300)

        with get_connection() as conn:
            conn.execute(
                "UPDATE audio_postprocess_job SET status = 'done', output_audio_path = ?, completed_at = ? WHERE id = ?",
                (str(output_path), datetime.now().isoformat(), job_id),
            )
            conn.commit()
    except subprocess.CalledProcessError as e:
        err_msg = e.stderr.decode() if e.stderr else str(e)
        print(f"[Audio Postprocess] FFmpeg failed: {err_msg}")
        with get_connection() as conn:
            conn.execute(
                "UPDATE audio_postprocess_job SET status = 'failed' WHERE id = ?",
                (job_id,),
            )
            conn.commit()
    except Exception as e:
        print(f"[Audio Postprocess] Error: {e}")
        with get_connection() as conn:
            conn.execute(
                "UPDATE audio_postprocess_job SET status = 'failed' WHERE id = ?",
                (job_id,),
            )
            conn.commit()


@router.post("/normalize")
async def normalize_audio(
    req: NormalizeRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_auth_async),
):
    output_path = OUTPUT_DIR / f"normalized_{Path(req.audio_path).stem}.wav"

    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO audio_postprocess_job (user_id, source_audio_path, output_audio_path, process_type, status, params_json)
            VALUES (?, ?, ?, 'normalize', 'pending', ?)""",
            (user_id, req.audio_path, str(output_path), f'{{"target_lufs": {req.target_lufs}}}'),
        )
        conn.commit()
        job_id = cursor.lastrowid

    cmd = [
        "ffmpeg", "-i", req.audio_path,
        "-af", f"loudnorm=I={req.target_lufs}:TP=-1.5:LRA=11",
        "-y", str(output_path),
    ]

    background_tasks.add_task(_run_ffmpeg, cmd, output_path, job_id, user_id)
    return {"success": True, "job_id": job_id, "output_path": str(output_path), "status": "processing"}


@router.post("/denoise")
async def denoise_audio(
    req: DenoiseRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_auth_async),
):
    output_path = OUTPUT_DIR / f"denoised_{Path(req.audio_path).stem}.wav"
    nf_value = round(req.strength * -20, 1)

    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO audio_postprocess_job (user_id, source_audio_path, output_audio_path, process_type, status, params_json)
            VALUES (?, ?, ?, 'denoise', 'pending', ?)""",
            (user_id, req.audio_path, str(output_path), f'{{"strength": {req.strength}, "nf": {nf_value}}}'),
        )
        conn.commit()
        job_id = cursor.lastrowid

    cmd = [
        "ffmpeg", "-i", req.audio_path,
        "-af", f"afftdn=nf={nf_value}:tn=1",
        "-y", str(output_path),
    ]

    background_tasks.add_task(_run_ffmpeg, cmd, output_path, job_id, user_id)
    return {"success": True, "job_id": job_id, "output_path": str(output_path), "status": "processing"}


@router.post("/mix")
async def mix_audio(
    req: MixRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_auth_async),
):
    output_path = OUTPUT_DIR / f"mixed_{Path(req.dubbed_audio_path).stem}.wav"

    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO audio_postprocess_job (user_id, source_audio_path, output_audio_path, process_type, status, params_json)
            VALUES (?, ?, ?, 'mix', 'pending', ?)""",
            (user_id, req.dubbed_audio_path, str(output_path), f'{{"bgm_volume_ratio": {req.bgm_volume_ratio}}}'),
        )
        conn.commit()
        job_id = cursor.lastrowid

    cmd = [
        "ffmpeg", "-i", req.original_video_path, "-i", req.dubbed_audio_path,
        "-filter_complex", f"[0:a]volume={req.bgm_volume_ratio}[bgm];[bgm][1:a]amix=inputs=2:duration=first",
        "-y", str(output_path),
    ]

    background_tasks.add_task(_run_ffmpeg, cmd, output_path, job_id, user_id)
    return {"success": True, "job_id": job_id, "output_path": str(output_path), "status": "processing"}


@router.get("/postprocess/{job_id}")
async def get_postprocess_status(
    job_id: int,
    user_id: int = Depends(require_auth_async),
):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT id, status, output_audio_path, process_type, created_at, completed_at FROM audio_postprocess_job WHERE id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="任务不存在")
    return dict(row)

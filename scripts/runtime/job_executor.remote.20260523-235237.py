"""
Job Executor - 任务执行引擎
异步执行 processing_job 表中的任务 steps
"""
import json
import threading
import time
from datetime import datetime
from typing import Optional

import requests

from src.database.connection import get_connection

TTS_API_URL = "http://localhost:19005"
WHISPER_API_URL = "http://localhost:19002"
TRANSLATE_API_URL = "http://localhost:19004"
SPEAKER_API_URL = "http://localhost:19006"

VALID_ENGINES = ("edge", "piper", "mms", "gptsovits", "minimax")


class JobExecutor:
    """任务执行器 - 单例模式"""

    _instance: Optional["JobExecutor"] = None
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._running = False
                    cls._instance._thread: Optional[threading.Thread] = None
        return cls._instance

    def start(self):
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._run_loop, daemon=True)
        self._thread.start()
        print("[JobExecutor] 任务执行器已启动")

    def stop(self):
        self._running = False
        if self._thread:
            self._thread.join(timeout=5)
        print("[JobExecutor] 任务执行器已停止")

    def _run_loop(self):
        while self._running:
            try:
                self._process_pending_jobs()
            except Exception as e:
                print(f"[JobExecutor] Error: {e}")
            time.sleep(5)

    def _process_pending_jobs(self):
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT id, user_id, project_id, steps, options, progress
                FROM processing_job
                WHERE status = 'pending'
                ORDER BY created_at ASC
                LIMIT 5
                """
            )
            pending_jobs = cursor.fetchall()

        for job in pending_jobs:
            try:
                self._execute_job(job)
            except Exception as e:
                print(f"[JobExecutor] Job {job['id']} failed: {e}")
                self._update_job_status(job["id"], "failed", job["progress"], str(e))

    def _execute_job(self, job: dict):
        job_id = job["id"]
        steps = json.loads(job["steps"]) if job["steps"] else []
        options_raw = job["options"] if "options" in job.keys() else None
        options = json.loads(options_raw) if options_raw else {}

        print(f"[JobExecutor] Starting job {job_id}: {steps}")
        self._update_job_status(job_id, "processing", 0)

        total_steps = len(steps)
        for i, step in enumerate(steps):
            try:
                step_result = self._execute_step(step, options, job)
                progress = int((i + 1) / total_steps * 100)
                self._update_job_status(job_id, "processing", progress)
                print(f"[JobExecutor] Job {job_id} step {i+1}/{total_steps} done: {step}")
            except Exception as e:
                print(f"[JobExecutor] Job {job_id} step {step} failed: {e}")
                self._update_job_status(job_id, "failed", int(i / total_steps * 100), str(e))
                return

        self._update_job_status(job_id, "completed", 100)
        print(f"[JobExecutor] Job {job_id} completed")

    def _execute_step(self, step: str, options: dict, job: dict) -> dict:
        if step == "transcribe":
            return self._step_transcribe(options, job)
        elif step == "translate":
            return self._step_translate(options, job)
        elif step == "synthesize":
            return self._step_synthesize(options, job)
        elif step == "merge":
            return self._step_merge(options, job)
        elif step == "burn":
            return self._step_burn(options, job)
        else:
            raise ValueError(f"Unknown step: {step}")

    def _step_transcribe(self, options: dict, job: dict) -> dict:
        project_id = job["project_id"] if "project_id" in job.keys() else None
        if project_id == 0:
            project_id = None
        file_id = options.get("file_id") or options.get("media_file_id")

        with get_connection() as conn:
            cursor = conn.cursor()
            if project_id:
                cursor.execute(
                    "SELECT path FROM media_file WHERE id = (SELECT media_file_id FROM video_project WHERE id = ?)",
                    (project_id,)
                )
            elif file_id:
                cursor.execute(
                    "SELECT path FROM media_file WHERE id = ?",
                    (file_id,)
                )
            else:
                raise ValueError("No project_id or file_id for transcription")
            row = cursor.fetchone()

        if not row:
            target = f"project {project_id}" if project_id else f"file {file_id}"
            raise ValueError(f"No media file for {target}")

        media_path = row["path"]

        try:
            response = requests.post(
                f"{WHISPER_API_URL}/transcribe",
                files={"audio": open(media_path, "rb")},
                timeout=300
            )
            result = response.json()

            if result.get("success"):
                self._save_artifact(job["id"], "srt", result.get("text", ""))
                return {"success": True, "segments": result.get("segments", [])}
            else:
                raise Exception(result.get("error", "Transcription failed"))
        finally:
            try:
                pass
            except:
                pass

    def _step_translate(self, options: dict, job: dict) -> dict:
        target_lang = options.get("target_lang", "en")

        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT path, content FROM job_artifact
                WHERE job_id = ? AND type = 'srt'
                ORDER BY created_at DESC LIMIT 1
                """,
                (job["id"],)
            )
            row = cursor.fetchone()

        if not row:
            raise ValueError("No SRT artifact to translate")

        try:
            response = requests.post(
                f"{TRANSLATE_API_URL}/translate",
                json={
                    "texts": [row["content"]],
                    "source_lang": "zh",
                    "target_lang": target_lang
                },
                timeout=60
            )
            result = response.json()

            if result.get("success"):
                self._save_artifact(job["id"], f"srt_{target_lang}", result["translations"][0])
                return {"success": True, "translated": True}
            else:
                raise Exception(result.get("error", "Translation failed"))
        except Exception as e:
            raise Exception(f"Translation failed: {e}")

    def _step_synthesize(self, options: dict, job: dict) -> dict:
        """
        语音合成步骤 - 支持 5 种引擎 (edge/piper/mms/gptsovits/minimax)
        支持模式：
          - single: 单条合成 (/synthesize)
          - batch: 批量合成 (/synthesize-batch)
          - cloned: 克隆声音合成 (/gptsovits/synthesize-with-cloned)
          - cloned_batch: 克隆声音批量合成 (/gptsovits/synthesize-with-cloned-batch-stream)
        """
        mode = options.get("synthesize_mode", "single")
        engine = options.get("engine", "edge")
        if engine not in VALID_ENGINES:
            engine = "edge"

        if mode == "cloned":
            return self._synthesize_cloned(options, job, engine)
        elif mode == "cloned_batch":
            return self._synthesize_cloned_batch(options, job, engine)
        elif mode == "batch":
            return self._synthesize_batch(options, job, engine)
        else:
            return self._synthesize_single(options, job, engine)

    def _synthesize_single(self, options: dict, job: dict, engine: str) -> dict:
        text = options.get("text", "")
        if not text:
            srt_content = self._get_latest_artifact_content(job["id"], "srt")
            if srt_content:
                text = srt_content
            else:
                raise ValueError("No text provided for synthesis")

        voice = options.get("voice", self._default_voice_for_engine(engine))
        language = options.get("language")
        rate = options.get("rate", "+0%")
        pitch = options.get("pitch", "+0Hz")

        payload = {
            "text": text,
            "engine": engine,
            "voice": voice,
            "rate": rate,
            "pitch": pitch,
        }
        if language:
            payload["language"] = language

        try:
            response = requests.post(
                f"{TTS_API_URL}/synthesize",
                json=payload,
                timeout=120
            )
            result = response.json()

            if result.get("success"):
                self._save_artifact(job["id"], "audio", result["audio_path"])
                return {
                    "success": True,
                    "audio_path": result["audio_path"],
                    "engine": result.get("engine", engine),
                    "audio_id": result.get("audio_id"),
                }
            else:
                raise Exception(result.get("detail", result.get("error", "Synthesis failed")))
        except requests.exceptions.RequestException as e:
            raise Exception(f"TTS API request failed: {e}")

    def _synthesize_batch(self, options: dict, job: dict, engine: str) -> dict:
        segments = options.get("segments", [])
        if not segments:
            srt_content = self._get_latest_artifact_content(job["id"], "srt")
            if srt_content:
                segments = self._parse_srt_to_segments(srt_content)
            if not segments:
                raise ValueError("No segments provided for batch synthesis")

        default_voice = options.get("voice", self._default_voice_for_engine(engine))
        language = options.get("language")
        rate = options.get("rate", "+0%")
        speaker_engine_routing = options.get("speaker_engine_routing", False)

        payload = {
            "segments": segments,
            "engine": engine,
            "default_voice": default_voice,
            "rate": rate,
            "speaker_engine_routing": speaker_engine_routing,
        }
        if language:
            payload["language"] = language

        try:
            response = requests.post(
                f"{TTS_API_URL}/synthesize-batch",
                json=payload,
                timeout=600
            )
            result = response.json()

            if result.get("success"):
                segment_paths = []
                for seg in result.get("segments", []):
                    if seg.get("audio_url"):
                        segment_paths.append(seg["audio_url"])
                self._save_artifact(job["id"], "audio_batch", json.dumps(result.get("segments", [])))
                return {
                    "success": True,
                    "segments": result.get("segments", []),
                    "total_duration": result.get("total_duration", 0),
                    "engine": result.get("engine", engine),
                }
            else:
                raise Exception(result.get("detail", result.get("error", "Batch synthesis failed")))
        except requests.exceptions.RequestException as e:
            raise Exception(f"TTS batch API request failed: {e}")

    def _synthesize_cloned(self, options: dict, job: dict, engine: str) -> dict:
        if engine != "gptsovits":
            engine = "gptsovits"

        text = options.get("text", "")
        if not text:
            srt_content = self._get_latest_artifact_content(job["id"], "srt")
            if srt_content:
                text = srt_content
            else:
                raise ValueError("No text provided for cloned synthesis")

        voice_id = options.get("voice_id")
        if not voice_id:
            raise ValueError("voice_id required for cloned synthesis")

        text_lang = options.get("language", "zh")
        speed_factor = options.get("speed_factor", 1.0)

        payload = {
            "text": text,
            "voice_id": voice_id,
            "text_lang": text_lang,
            "speed_factor": speed_factor,
        }

        try:
            response = requests.post(
                f"{TTS_API_URL}/gptsovits/synthesize-with-cloned",
                json=payload,
                timeout=120
            )
            result = response.json()

            if result.get("success"):
                self._save_artifact(job["id"], "audio", result["audio_path"])
                return {
                    "success": True,
                    "audio_path": result["audio_path"],
                    "engine": "gptsovits",
                    "voice_id": voice_id,
                    "duration": result.get("duration"),
                }
            else:
                raise Exception(result.get("detail", result.get("error", "Cloned synthesis failed")))
        except requests.exceptions.RequestException as e:
            raise Exception(f"GPT-SoVITS cloned API request failed: {e}")

    def _synthesize_cloned_batch(self, options: dict, job: dict, engine: str) -> dict:
        if engine != "gptsovits":
            engine = "gptsovits"

        segments = options.get("segments", [])
        if not segments:
            srt_content = self._get_latest_artifact_content(job["id"], "srt")
            if srt_content:
                segments = self._parse_srt_to_segments(srt_content)
            if not segments:
                raise ValueError("No segments provided for cloned batch synthesis")

        voice_id = options.get("voice_id")
        if not voice_id:
            raise ValueError("voice_id required for cloned batch synthesis")

        text_lang = options.get("language", "zh")

        payload = {
            "segments": segments,
            "voice_id": voice_id,
            "text_lang": text_lang,
        }

        try:
            response = requests.post(
                f"{TTS_API_URL}/gptsovits/synthesize-with-cloned-batch-stream",
                json=payload,
                timeout=600
            )
            result = response.json()

            if result.get("success"):
                self._save_artifact(job["id"], "audio_batch", json.dumps(result.get("segments", [])))
                return {
                    "success": True,
                    "segments": result.get("segments", []),
                    "engine": "gptsovits",
                    "voice_id": voice_id,
                }
            else:
                raise Exception(result.get("detail", result.get("error", "Cloned batch synthesis failed")))
        except requests.exceptions.RequestException as e:
            raise Exception(f"GPT-SoVITS cloned batch API request failed: {e}")

    def _step_merge(self, options: dict, job: dict) -> dict:
        import subprocess
        import os

        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT path FROM job_artifact
                WHERE job_id = ? AND type = 'audio'
                ORDER BY created_at DESC LIMIT 1
                """,
                (job["id"],)
            )
            audio_row = cursor.fetchone()

        if not audio_row:
            raise ValueError("No audio to merge")

        audio_path = audio_row["path"]
        output_path = audio_path.replace(".mp3", "_merged.mp4")

        try:
            subprocess.run([
                "ffmpeg", "-y",
                "-i", audio_path,
                "-c:v", "copy",
                "-shortest",
                output_path
            ], check=True, capture_output=True)

            self._save_artifact(job["id"], "video", output_path)
            return {"success": True, "output": output_path}
        except subprocess.CalledProcessError as e:
            raise Exception(f"Merge failed: {e.stderr}")

    def _step_burn(self, options: dict, job: dict) -> dict:
        import subprocess
        import os

        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT path, content FROM job_artifact
                WHERE job_id = ? AND type IN ('video', 'audio')
                ORDER BY created_at DESC LIMIT 1
                """,
                (job["id"],)
            )
            video_row = cursor.fetchone()

            cursor.execute(
                """
                SELECT content FROM job_artifact
                WHERE job_id = ? AND type LIKE 'srt%'
                ORDER BY created_at DESC LIMIT 1
                """,
                (job["id"],)
            )
            srt_row = cursor.fetchone()

        if not video_row:
            raise ValueError("No video/audio to burn subtitles into")

        video_path = video_row["path"] or video_row["content"]
        srt_content = srt_row["content"] if srt_row else None

        if not srt_content:
            raise ValueError("No SRT content to burn")

        project_id = job["project_id"] if "project_id" in job.keys() else None
        output_dir = os.path.join(os.path.dirname(video_path), "output")
        os.makedirs(output_dir, exist_ok=True)
        output_path = os.path.join(output_dir, f"burned_{job['id']}.mp4")

        srt_temp_path = os.path.join(output_dir, f"temp_{job['id']}.srt")
        with open(srt_temp_path, "w", encoding="utf-8") as f:
            f.write(srt_content)

        try:
            subprocess.run([
                "ffmpeg", "-y",
                "-i", video_path,
                "-vf", f"subtitles={srt_temp_path.replace(os.sep, '/')}",
                "-c:a", "copy",
                output_path
            ], check=True, capture_output=True, text=True)

            self._save_artifact(job["id"], "video_burned", output_path)
            return {"success": True, "output": output_path}
        except subprocess.CalledProcessError as e:
            raise Exception(f"Burn failed: {e.stderr}")
        finally:
            try:
                os.unlink(srt_temp_path)
            except OSError:
                pass

    @staticmethod
    def _default_voice_for_engine(engine: str) -> str:
        defaults = {
            "edge": "zh-CN-XiaoxiaoNeural",
            "piper": "zh_CN-xiao_ya-medium",
            "mms": "mms_tgl_001",
            "gptsovits": "narrator",
            "minimax": "Aiden",
        }
        return defaults.get(engine, "zh-CN-XiaoxiaoNeural")

    @staticmethod
    def _parse_srt_to_segments(srt_content: str) -> list:
        segments = []
        blocks = srt_content.strip().split("\n\n")
        for i, block in enumerate(blocks):
            lines = block.strip().split("\n")
            if len(lines) >= 3:
                text = " ".join(lines[2:])
                segments.append({"index": i, "text": text})
            elif len(lines) == 1 and lines[0].strip():
                segments.append({"index": i, "text": lines[0].strip()})
        return segments

    @staticmethod
    def _get_latest_artifact_content(job_id: int, artifact_type: str) -> Optional[str]:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT content FROM job_artifact
                WHERE job_id = ? AND type = ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (job_id, artifact_type)
            )
            row = cursor.fetchone()
        return row["content"] if row else None

    def _update_job_status(self, job_id: int, status: str, progress: int, error: str = None):
        with get_connection() as conn:
            cursor = conn.cursor()
            now = datetime.now().isoformat()

            if error:
                cursor.execute(
                    """
                    UPDATE processing_job
                    SET status = ?, progress = ?, updated_at = ?, error_message = ?
                    WHERE id = ?
                    """,
                    (status, progress, now, error, job_id)
                )
            else:
                cursor.execute(
                    """
                    UPDATE processing_job
                    SET status = ?, progress = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (status, progress, now, job_id)
                )
            conn.commit()

    def _save_artifact(self, job_id: int, artifact_type: str, content: str):
        with get_connection() as conn:
            cursor = conn.cursor()
            now = datetime.now().isoformat()

            if artifact_type.endswith(".mp3") or artifact_type.endswith(".mp4") or (
                content and (content.endswith(".mp3") or content.endswith(".wav") or content.endswith(".mp4"))
            ):
                path = content
                artifact_content = None
                size = 0
            else:
                path = ""
                artifact_content = content
                size = len(content) if content else 0

            cursor.execute(
                """
                INSERT INTO job_artifact (job_id, type, path, content, size, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (job_id, artifact_type, path, artifact_content, size, now)
            )
            conn.commit()


_executor: Optional[JobExecutor] = None


def get_executor() -> JobExecutor:
    global _executor
    if _executor is None:
        _executor = JobExecutor()
        _executor.start()
    return _executor


def stop_executor():
    global _executor
    if _executor:
        _executor.stop()
        _executor = None

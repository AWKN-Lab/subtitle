from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENGINE = ROOT / "subtitle-tool-v2" / "whisper_process_engine.py"


def main() -> None:
    text = ENGINE.read_text(encoding="utf-8").replace("\r\n", "\n")
    old = '''                    try:
                        message = result_queue.get(timeout=0.2)
                    except queue.Empty:
                        continue
'''
    new = '''                    try:
                        message = result_queue.get(timeout=0.2)
                    except queue.Empty:
                        continue
                    except (EOFError, OSError, ValueError) as error:
                        with self._lifecycle_lock:
                            cancelled = normalized in self._cancelled_jobs
                            generation_changed = generation != self._generation
                        if cancelled:
                            raise WhisperEngineCancelled(
                                f"转写任务已取消: {normalized}"
                            ) from error
                        if generation_changed:
                            raise WhisperEngineRestarted(
                                f"Whisper 推理进程已替换: {normalized}"
                            ) from error
                        raise WhisperEngineError(
                            f"Whisper 推理队列异常: {type(error).__name__}: {error}"
                        ) from error
'''
    count = text.count(old)
    if count != 1:
        raise AssertionError(f"expected one queue receive anchor, found {count}")
    ENGINE.write_text(text.replace(old, new, 1), encoding="utf-8", newline="\n")
    print("Whisper process engine queue race fix applied")


if __name__ == "__main__":
    main()

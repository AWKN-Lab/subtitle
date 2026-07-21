from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REPOSITORY = ROOT / "subtitle-tool-v2" / "project_repository.py"
CLIENT = ROOT / "subtitle-tool-v2" / "src" / "services" / "projectService.ts"


def main() -> None:
    repository = REPOSITORY.read_text(encoding="utf-8").replace("\r\n", "\n")
    if "from contextlib import closing" not in repository:
        repository = repository.replace(
            "import uuid\nfrom dataclasses import dataclass\n",
            "import uuid\nfrom contextlib import closing\nfrom dataclasses import dataclass\n",
            1,
        )
    repository = repository.replace(
        "with self._write_lock, self._connect() as connection:",
        "with self._write_lock, closing(self._connect()) as connection:",
    )
    repository = repository.replace(
        "with self._connect() as connection:",
        "with closing(self._connect()) as connection:",
    )
    if "with self._connect() as connection:" in repository:
        raise AssertionError("ProjectRepository contains unclosed SQLite connection")
    REPOSITORY.write_text(repository, encoding="utf-8", newline="\n")

    client = CLIENT.read_text(encoding="utf-8").replace("\r\n", "\n")
    old = '''    speaker: segment.speaker || null,
    metadata: {
      detectedLanguage: segment.detectedLanguage,
      needsTranslation: segment.needsTranslation,
    },'''
    new = '''    speaker: segment.speakerId === undefined ? null : String(segment.speakerId),
    metadata: {
      detectedLanguage: segment.detectedLanguage,
      needsTranslation: segment.needsTranslation,
      speakerId: segment.speakerId,
      voice: segment.voice,
    },'''
    if old not in client:
        raise AssertionError("projectService speaker mapping anchor missing")
    CLIENT.write_text(client.replace(old, new, 1), encoding="utf-8", newline="\n")
    print("Project repository hardening applied")


if __name__ == "__main__":
    main()

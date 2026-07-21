from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = (ROOT / "docs/contracts/agent-tools-v0.1.md").read_text(encoding="utf-8")
ADR = (ROOT / "docs/architecture/ADR-002-agent-tool-contracts.md").read_text(encoding="utf-8")
PLUGIN = json.loads((ROOT / "agent-plugin/plugin.json").read_text(encoding="utf-8"))

REQUIRED_TOOLS = {
    "list_projects", "create_project", "duplicate_project", "read_project",
    "register_media", "transcribe_media", "read_transcript", "edit_captions",
    "translate_captions", "export_subtitles", "export_video", "track_job",
    "cancel_job", "verify_result",
}

def main() -> None:
    missing = sorted(tool for tool in REQUIRED_TOOLS if f"`{tool}`" not in CONTRACT)
    if missing:
        raise AssertionError(f"missing tools: {missing}")
    for rule in (
        "expected_revision", "REVISION_CONFLICT", "Artifact ID", "Job ID",
        "结构证据", "媒体证据",
    ):
        if rule not in CONTRACT and rule not in ADR:
            raise AssertionError(f"missing rule: {rule}")
    assert PLUGIN["transport"]["scope"] == "local-only"
    assert PLUGIN["transport"]["authentication"] == "runtime-session"
    assert PLUGIN["license"] == "Proprietary"
    skills = set(PLUGIN["skills"])
    expected = {
        "import", "transcription", "caption-edit", "translation",
        "export", "verification", "known-errors",
    }
    assert skills == expected
    for skill in expected:
        path = ROOT / "agent-plugin" / "skills" / skill / "SKILL.md"
        if not path.is_file() or path.stat().st_size < 150:
            raise AssertionError(f"incomplete skill: {skill}")
    print("agent contracts passed")

if __name__ == "__main__":
    main()

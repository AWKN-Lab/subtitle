from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "subtitle-tool-v2"
PACKAGE = json.loads((APP / "package.json").read_text(encoding="utf-8"))
BATCH_IMPORT = (APP / "src" / "components" / "BatchImportModal.tsx").read_text(encoding="utf-8")


def main() -> None:
    dependencies = PACKAGE.get("dependencies", {})
    dev_dependencies = PACKAGE.get("devDependencies", {})

    for forbidden in ("fluent-ffmpeg", "@anthropic-ai/sdk", "xlsx"):
        if forbidden in dependencies:
            raise AssertionError(f"forbidden runtime dependency remains: {forbidden}")

    if "@types/fluent-ffmpeg" in dev_dependencies:
        raise AssertionError("obsolete fluent-ffmpeg types remain")
    if "@types/qrcode" in dependencies:
        raise AssertionError("type-only package remains in runtime dependencies")
    if "@types/qrcode" not in dev_dependencies:
        raise AssertionError("qrcode types missing from dev dependencies")

    expected = {
        "react-router-dom": "^6.30.4",
        "postcss": "^8.5.20",
        "vite": "^8.1.5",
        "@vitejs/plugin-react": "^6.0.3",
    }
    for name, version in expected.items():
        actual = dependencies.get(name, dev_dependencies.get(name))
        if actual != version:
            raise AssertionError(f"unexpected {name} version: {actual}")

    for forbidden_text in ('from "xlsx"', "from 'xlsx'", "XLSX.read", ".xlsx", ".xls"):
        if forbidden_text in BATCH_IMPORT:
            raise AssertionError(f"unsafe spreadsheet support remains: {forbidden_text}")

    for required in ("parseCsv", 'ACCEPTED_EXTENSIONS = [".csv"]', 'accept=".csv,text/csv"'):
        if required not in BATCH_IMPORT:
            raise AssertionError(f"missing CSV contract: {required}")

    if (APP / "pnpm-lock.yaml").exists():
        raise AssertionError("stale pnpm lock remains in npm-governed package")

    lock = json.loads((APP / "package-lock.json").read_text(encoding="utf-8"))
    root = lock.get("packages", {}).get("", {})
    for forbidden in ("xlsx", "fluent-ffmpeg", "@anthropic-ai/sdk"):
        if root.get("dependencies", {}).get(forbidden):
            raise AssertionError(f"{forbidden} remains in package lock")

    print("dependency policy passed")


if __name__ == "__main__":
    main()

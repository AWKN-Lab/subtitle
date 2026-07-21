"""验证 v1.3 Recovery 的品牌、版本、路由和默认功能边界。"""

from __future__ import annotations

import json
import re
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP_ROOT = ROOT / "subtitle-tool-v2"
PACKAGE = APP_ROOT / "package.json"
LOCK = APP_ROOT / "package-lock.json"
TAURI = APP_ROOT / "src-tauri" / "tauri.conf.json"
CARGO = APP_ROOT / "src-tauri" / "Cargo.toml"
PRODUCT = APP_ROOT / "src" / "config" / "product.ts"
APP = APP_ROOT / "src" / "App.tsx"
HOME = APP_ROOT / "src" / "pages" / "Home.tsx"
VERSION = APP_ROOT / "src" / "services" / "versionService.ts"
ENV = APP_ROOT / ".env.example"


def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise AssertionError(f"missing {label}: {needle}")


def forbid(text: str, needle: str, label: str) -> None:
    if needle in text:
        raise AssertionError(f"forbidden {label}: {needle}")


def main() -> None:
    package = json.loads(PACKAGE.read_text(encoding="utf-8"))
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    tauri = json.loads(TAURI.read_text(encoding="utf-8"))
    cargo = tomllib.loads(CARGO.read_text(encoding="utf-8"))
    product = PRODUCT.read_text(encoding="utf-8")
    app = APP.read_text(encoding="utf-8")
    home = HOME.read_text(encoding="utf-8")
    version = VERSION.read_text(encoding="utf-8")
    env = ENV.read_text(encoding="utf-8")

    assert package["name"] == "zhiying-subtitle"
    assert package["version"] == "1.3.0"
    assert package["engines"]["node"] == ">=22.12.0"
    assert tauri["productName"] == "智影字幕通"
    assert tauri["version"] == package["version"]
    assert tauri["app"]["windows"][0]["title"] == "智影字幕通"
    assert cargo["package"]["name"] == "zhiying-subtitle"
    assert cargo["package"]["version"] == package["version"]
    assert lock["packages"][""]["name"] == package["name"]
    assert lock["packages"][""]["version"] == package["version"]

    require(product, 'name: "智影字幕通"', "main product name")
    require(product, 'dubbingModuleName: "智音通"', "dubbing module name")
    require(product, 'release: "v1.3 Recovery Release"', "release identity")
    require(product, 'envFlag("VITE_FEATURE_BATCH_TASKS", false)', "batch default off")
    require(product, 'envFlag("VITE_FEATURE_WEB_COMMERCIAL", false)', "commercial default off")
    require(product, 'envFlag("VITE_FEATURE_EXPERIMENTAL_DUBBING", false)', "dubbing default off")

    forbid(app, 'import BatchTaskPage from', "eager batch route")
    forbid(app, 'import ProjectGroupPage from', "eager project-group route")
    forbid(app, 'import OneClickPage from', "eager one-click route")
    require(app, "FEATURE_FLAGS.batchTasks", "batch route gate")
    require(app, "FEATURE_FLAGS.webCommercial", "commercial route gate")
    require(app, "FEATURE_FLAGS.templateCalibration", "template route gate")

    require(home, "navigationItems", "filtered navigation")
    require(home, "quickActions", "filtered quick actions")
    require(home, "FEATURE_FLAGS.douyinImport", "douyin gate")
    require(home, "FEATURE_FLAGS.examples", "example gate")
    require(home, "FEATURE_FLAGS.batchTasks", "batch UI gate")
    require(home, "FEATURE_FLAGS.experimentalDubbing", "dubbing UI gate")
    require(home, "radial-gradient", "deterministic CSS background")
    forbid(home, "assets/bg/bg1.png", "missing homepage background asset")
    forbid(home, "准确率高达 98%+", "unverified accuracy claim")
    forbid(home, 'label: "只生成配音"', "default dubbing action")

    require(version, "return PRODUCT.version", "single version source")
    forbid(version, "return '1.0.0'", "hardcoded legacy version")
    forbid(version, 'return "1.0.0"', "hardcoded legacy version")
    require(version, "remindTime !== null", "reminder semantics")

    for flag in (
        "VITE_FEATURE_BATCH_TASKS=false",
        "VITE_FEATURE_PROJECT_GROUPS=false",
        "VITE_FEATURE_ONE_CLICK=false",
        "VITE_FEATURE_DOUYIN_IMPORT=false",
        "VITE_FEATURE_WEB_COMMERCIAL=false",
        "VITE_FEATURE_EXPERIMENTAL_DUBBING=false",
    ):
        require(env, flag, f"environment flag {flag}")

    for document in (
        ROOT / "PRODUCT_SCOPE.md",
        ROOT / "ARCHITECTURE_CURRENT.md",
        ROOT / "RELEASE_GATES.md",
        ROOT / "KNOWN_ISSUES.md",
    ):
        if not document.is_file() or document.stat().st_size < 500:
            raise AssertionError(f"missing or incomplete scope document: {document}")

    if re.search(r'"productName"\s*:\s*"AI 字幕工具"', TAURI.read_text(encoding="utf-8")):
        raise AssertionError("legacy desktop product name remains")

    print("product scope contracts passed")


if __name__ == "__main__":
    main()

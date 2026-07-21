"""扫描当前工作树中的高置信度明文密钥。

该脚本用于 PR/提交门禁，只检查当前文件内容。Git 历史清理需单独执行。
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAX_FILE_SIZE = 2 * 1024 * 1024

SKIP_DIRS = {
    ".git",
    ".idea",
    ".vscode",
    "node_modules",
    "dist",
    "build",
    "output",
    "logs",
    "venv",
    ".venv",
    "env",
    "__pycache__",
}

TEXT_SUFFIXES = {
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".json",
    ".md",
    ".yml",
    ".yaml",
    ".toml",
    ".ini",
    ".cfg",
    ".conf",
    ".sh",
    ".bat",
    ".ps1",
    ".env",
    ".example",
}

LINE_PATTERNS = {
    "Hugging Face token": re.compile(r"\bhf_[A-Za-z0-9]{20,}\b"),
    "OpenAI-compatible key": re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b"),
    "GitHub fine-grained token": re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
    "GitHub classic token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
    "AWS access key": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
}

# 仅匹配包含实际换行、密钥主体和结束标记的完整 PEM 块。
# 源码中用于拼接 PEM 的字符串常量不会被误判。
PRIVATE_KEY_BLOCK = re.compile(
    r"-----BEGIN (?P<kind>(?:RSA |EC |OPENSSH )?PRIVATE KEY)-----"
    r"\r?\n[A-Za-z0-9+/=\r\n]{64,}?\r?\n"
    r"-----END (?P=kind)-----",
    re.MULTILINE,
)


def should_scan(path: Path) -> bool:
    relative_parts = path.relative_to(ROOT).parts
    if any(part in SKIP_DIRS for part in relative_parts[:-1]):
        return False
    if path.name.startswith(".env") and path.name != ".env.example":
        return False
    return path.suffix.lower() in TEXT_SUFFIXES or path.name in {
        "Dockerfile",
        "Makefile",
        ".env.example",
    }


def redact(value: str) -> str:
    if len(value) <= 12:
        return "***"
    return f"{value[:6]}...{value[-4:]}"


def line_number_for_offset(content: str, offset: int) -> int:
    return content.count("\n", 0, offset) + 1


def main() -> int:
    findings: list[str] = []

    for path in ROOT.rglob("*"):
        if not path.is_file() or not should_scan(path):
            continue
        try:
            if path.stat().st_size > MAX_FILE_SIZE:
                continue
            content = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue

        for line_number, line in enumerate(content.splitlines(), start=1):
            for label, pattern in LINE_PATTERNS.items():
                for match in pattern.finditer(line):
                    findings.append(
                        f"{path.relative_to(ROOT)}:{line_number}: {label}: {redact(match.group(0))}"
                    )

        for match in PRIVATE_KEY_BLOCK.finditer(content):
            line_number = line_number_for_offset(content, match.start())
            findings.append(
                f"{path.relative_to(ROOT)}:{line_number}: Private key block: -----BEGIN ... PRIVATE KEY-----"
            )

    if findings:
        print("发现疑似明文密钥，提交已阻断：", file=sys.stderr)
        for finding in findings:
            print(f"- {finding}", file=sys.stderr)
        return 1

    print("当前工作树未发现高置信度明文密钥。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

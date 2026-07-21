"""下载 Piper 语音模型。

访问令牌从环境变量读取；公开模型可在未配置令牌时下载。
"""

import os
from pathlib import Path

import requests

HF_TOKEN = os.getenv("HF_TOKEN") or os.getenv("HUGGING_FACE_TOKEN")
TARGET_DIR = Path(
    os.getenv("PIPER_MODELS_DIR", str(Path.home() / ".local" / "share" / "piper"))
).expanduser()
TARGET_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"Authorization": f"Bearer {HF_TOKEN}"} if HF_TOKEN else {}

FILES = {
    "en_US-lessac-high.onnx": "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/high/en_US-lessac-high.onnx",
    "en_US-lessac-high.onnx.json": "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/high/en_US-lessac-high.onnx.json",
}


def main() -> None:
    for filename, url in FILES.items():
        destination = TARGET_DIR / filename
        if destination.exists():
            print(f"SKIP {filename} (exists)")
            continue

        print(f"Downloading {filename}...")
        try:
            with requests.get(url, headers=HEADERS, timeout=60, stream=True) as response:
                print(f"  Status: {response.status_code}")
                response.raise_for_status()
                with destination.open("wb") as output:
                    for chunk in response.iter_content(8192):
                        if chunk:
                            output.write(chunk)
            print(f"  Done! Size: {destination.stat().st_size} bytes")
        except Exception as exc:
            destination.unlink(missing_ok=True)
            print(f"  Exception: {type(exc).__name__}: {exc}")

    print("\nPiper models in directory:")
    for path in sorted(TARGET_DIR.iterdir()):
        if path.is_file():
            print(f"  {path.name} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

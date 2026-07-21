"""下载 pyannote 模型（需要先在 Hugging Face 授权）。"""

import os
from pathlib import Path

from huggingface_hub import snapshot_download

HF_TOKEN = os.getenv("HF_TOKEN") or os.getenv("HUGGING_FACE_TOKEN")
CACHE = Path(os.getenv("HF_HOME", str(Path.home() / ".cache" / "huggingface"))).expanduser()

MODELS = [
    "pyannote/segmentation-3.0",
    "pyannote/voice-activity-detection-3.0",
]


def main() -> None:
    if not HF_TOKEN:
        raise RuntimeError("请设置 HF_TOKEN 或 HUGGING_FACE_TOKEN 环境变量")

    CACHE.mkdir(parents=True, exist_ok=True)
    for model_id in MODELS:
        local = CACHE / "hub" / ("models--" + model_id.replace("/", "--"))
        if local.exists():
            print(f"SKIP {model_id} (exists)")
            continue

        print(f"Downloading {model_id}...")
        try:
            path = snapshot_download(model_id, token=HF_TOKEN, cache_dir=str(CACHE))
            print(f"  Done: {path}")
        except Exception as exc:
            print(f"  Error: {type(exc).__name__}: {exc}")
            if "403" in str(exc) or "gated" in str(exc).lower():
                print(f"  >> 请先在 Hugging Face 模型页面完成授权: {model_id}")


if __name__ == "__main__":
    main()

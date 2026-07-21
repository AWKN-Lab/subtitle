"""下载 InternVL 视觉理解模型。

模型访问令牌与目标目录均通过环境变量配置，避免绑定个人电脑路径。
"""

import json
import os
from datetime import date
from pathlib import Path

from huggingface_hub import snapshot_download

MODEL_ID = os.getenv("INTERNVL_MODEL_ID", "OpenGVLab/InternVL3-8B")
TARGET_DIR = Path(
    os.getenv("INTERNVL_MODEL_DIR", str(Path.home() / ".cache" / "awkn" / "models" / "InternVL3-8B"))
).expanduser()
HF_TOKEN = os.getenv("HF_TOKEN") or os.getenv("HUGGING_FACE_TOKEN")


def download_model() -> None:
    if not HF_TOKEN:
        raise RuntimeError("请设置 HF_TOKEN 或 HUGGING_FACE_TOKEN 环境变量")

    print(f"开始下载模型: {MODEL_ID}")
    print(f"目标目录: {TARGET_DIR}")

    if TARGET_DIR.exists() and any(TARGET_DIR.iterdir()):
        print("模型目录已存在且非空，跳过下载")
        return

    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    model_path = snapshot_download(
        repo_id=MODEL_ID,
        local_dir=str(TARGET_DIR),
        token=HF_TOKEN,
    )
    print(f"模型下载完成: {model_path}")

    info = {
        "model_id": MODEL_ID,
        "downloaded_path": str(TARGET_DIR),
        "architecture": "InternVL3-8B",
        "type": "Vision-Language Model",
        "purpose": "视觉理解塔",
        "adapter": "src/services/videoIntelligence/internVLAdapter.ts",
        "download_date": date.today().isoformat(),
    }
    info_path = TARGET_DIR / "model_info.json"
    info_path.write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"模型信息已保存: {info_path}")


if __name__ == "__main__":
    download_model()

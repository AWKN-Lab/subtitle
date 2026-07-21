"""下载 Qwen3-TTS 模型。

令牌与模型目录通过环境变量配置，避免提交凭据和个人电脑路径。
"""

import json
import os
from datetime import date
from pathlib import Path

from huggingface_hub import snapshot_download

MODELS = [
    "Qwen/Qwen3-TTS-Tokenizer-12Hz",
    "Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice",
]
TARGET_ROOT = Path(
    os.getenv("QWEN3_TTS_MODEL_DIR", str(Path.home() / ".cache" / "awkn" / "models" / "Qwen3-TTS"))
).expanduser()
HF_TOKEN = os.getenv("HF_TOKEN") or os.getenv("HUGGING_FACE_TOKEN")


def download_model(model_id: str, local_dir: Path) -> bool:
    print(f"\n开始下载: {model_id}")
    print(f"目标目录: {local_dir}")

    if local_dir.exists():
        has_model = any(
            path.suffix in {".safetensors", ".bin", ".pt"}
            for path in local_dir.rglob("*")
            if path.is_file()
        )
        if has_model:
            print("  跳过（已存在模型文件）")
            return True

    local_dir.mkdir(parents=True, exist_ok=True)
    try:
        path = snapshot_download(
            repo_id=model_id,
            local_dir=str(local_dir),
            token=HF_TOKEN,
        )
        print(f"  下载完成: {path}")
        return True
    except Exception as exc:
        print(f"  下载失败: {type(exc).__name__}: {exc}")
        return False


def main() -> None:
    if not HF_TOKEN:
        raise RuntimeError("请设置 HF_TOKEN 或 HUGGING_FACE_TOKEN 环境变量")

    TARGET_ROOT.mkdir(parents=True, exist_ok=True)
    results: dict[str, bool] = {}
    for model_id in MODELS:
        results[model_id] = download_model(model_id, TARGET_ROOT / model_id.split("/")[-1])

    info = {
        "downloaded_models": [model for model, success in results.items() if success],
        "target_dir": str(TARGET_ROOT),
        "purpose": "Qwen3-TTS 情绪 TTS 备选方案",
        "download_date": date.today().isoformat(),
    }
    info_path = TARGET_ROOT / "model_info.json"
    info_path.write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n下载结果汇总:")
    for model_id, success in results.items():
        print(f"  {'OK' if success else 'FAILED'} {model_id}")
    print(f"模型信息已保存: {info_path}")


if __name__ == "__main__":
    main()

import os
# 从环境变量读取 HF Token，避免硬编码
hf_token = os.environ.get("HF_TOKEN")
if not hf_token:
    print("[ERROR] 未设置 HF_TOKEN 环境变量")
    exit(1)
os.environ["HF_TOKEN"] = hf_token

from huggingface_hub import login
login(token=hf_token)

print("Logged in. Attempting to download pyannote/speaker-diarization-3.1...")
from huggingface_hub import snapshot_download

try:
    path = snapshot_download(
        "pyannote/speaker-diarization-3.1",
        resume_download=True,
    )
    print(f"Model downloaded to: {path}")
    print("Files:", os.listdir(path))
except Exception as e:
    print(f"Error: {e}")

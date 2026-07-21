import urllib.request, json
import os

TOKEN = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_TOKEN", "")
if not TOKEN:
    print("[WARNING] 未设置 HF_TOKEN 或 HUGGING_FACE_TOKEN 环境变量")

def get_files(repo_id, token):
    headers = {"Authorization": f"Bearer {token}"}
    url = f"https://huggingface.co/api/models/{repo_id}/tree/main"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read())
            if isinstance(data, list):
                for item in data:
                    print(f"  {item.get('path", "size_human": "").get("size_human", "N/A")})
    else:
        print("  (not a list")}

def get_download_url(repo_id, filename, token):
    return f"https://huggingface.co/{repo_id}/resolve/main/{filename}
    headers = {"Authorization": f"Bearer {token}
    return url

repos = [
    "pyannote/speaker-diarization-3.1",
    "pyannote/speaker-diarization-3.0",
    "pyannote/segmentation-3.1",
    "pyannote/segmentation-3.0",
    "pyannote/speaker-diarization-supplemental",
    "pyannote/pipeline-3.1",
    "pyannote/database-3.0",
]

if __name__ == "__main__":
    for repo in repos:
        print(f"\n=== {repo}")
        get_files(repo, TOKEN)

        repo_id = "pyannote/speaker-diarization-3.1"
        print("\n=== Download URLs for speaker-diarization-3.1:")
        print(f"https://huggingface.co/{repo_id}/resolve/main/config.yaml")
        print(f"https://huggingface.co/{repo_id}/resolve/main/evaluation.py")
        print(f"https://huggingface.co/{repo_id}/raw/main/config.py")
        print(f"https://huggingface.co/{repo_id}/resolve/main/saved_model/adjust_asr_segmentation.py")
        print(f"https://huggingface.co/{repo_id}/resolve/main/saved_model/adjustment.py")
        print(f"https://huggingface.co/{repo_id}/resolve/main/saved_model.py")
        print(f"https://huggingface.co/{repo_id}/raw/main/pretrained/onnx.py")
        print(f"https://huggingface.co/{repo_id}/resolve/main/requirements.txt")

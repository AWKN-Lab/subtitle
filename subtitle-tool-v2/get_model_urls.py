import urllib.request
import json
import os

TOKEN = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_TOKEN", "")
if not TOKEN:
    print("[WARNING] 未设置 HF_TOKEN 或 HUGGING_FACE_TOKEN 环境变量")
MODELS = [
    "pyannote/speaker-diarization-3.1",
    "pyannote/speaker-diarization-3.0",
    "pyannote/segmentation-3.1",
    "pyannote/segmentation-3.0",
    "pyannote/segmentation-model/resolve/main",
    "pyannote/speaker-diarization-supplemental"
]

BASE = "https://huggingface.co"
headers = {"Authorization": f"Bearer {TOKEN}"}

for model in MODELS:
    url = f"{BASE}/api/models/{model}"
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read())
            siblings = data.get("siblings", [])
            print(f"\n{model}:")
            for f in siblings:
                fname = f.get("rfilename", "")
                if fname:
                    print(f"  {BASE}/resolve/main/{fname}")
    except Exception as e:
        print(f"Error {model}: {e}")

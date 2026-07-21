import os
# 从环境变量读取 HF Token，避免硬编码
hf_token = os.environ.get("HF_TOKEN")
if not hf_token:
    print("[ERROR] 未设置 HF_TOKEN 环境变量")
    exit(1)
os.environ["HF_TOKEN"] = hf_token
import warnings
warnings.filterwarnings("ignore")
import traceback
try:
    from pyannote.audio import Pipeline
    print("Starting download...")
    pipeline = Pipeline.from_pretrained("pyannote/speaker-diarization-3.1")
    print("SUCCESS! Pipeline:", pipeline)
    print("Device:", pipeline.device)
except Exception as e:
    print("ERROR:", e)
    traceback.print_exc()
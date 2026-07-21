#!/usr/bin/env python3
"""合成胡桃 d12 台词"""
import requests
import os

API_URL = "http://localhost:9882"
OUTPUT_DIR = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\tts\hutao_th"

# 使用已克隆的声音（从之前的结果中获取）
# 先查询可用的声音
print("查询已克隆的声音...")
resp = requests.get(f"{API_URL}/voices", timeout=10)
voices = resp.json()
print(f"  声音列表: {voices}")

if not voices.get("voices"):
    print("没有可用的克隆声音")
    exit(1)

# 使用最新的胡桃声音
voice_id = None
for v in voices["voices"]:
    if "胡桃" in v.get("name", ""):
        voice_id = v["id"]
        break

if not voice_id:
    voice_id = voices["voices"][-1]["id"]

print(f"使用 voice_id: {voice_id}")

# 合成 d12
print("\n[d12] 合成: 臧志轩、陈一诺同学，我们外国语海沧见！")
resp = requests.post(f"{API_URL}/synthesize", json={
    "text": "臧志轩、陈一诺同学，我们外国语海沧见！",
    "voice_id": voice_id,
    "job_id": "hutao_th",
    "segment_id": "d12",
    "speaker_id": "胡桃"
}, timeout=600)
data = resp.json()
print(f"  结果: {data}")

if data.get("success"):
    src = data["audio_path"]
    dst = os.path.join(OUTPUT_DIR, "d12.wav")
    with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
        fdst.write(fsrc.read())
    print(f"  已保存: {dst} ({data['duration']:.2f}s)")
else:
    print(f"  合成失败: {data.get('error')}")

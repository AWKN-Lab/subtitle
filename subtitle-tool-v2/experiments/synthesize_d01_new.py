#!/usr/bin/env python3
"""合成新 d01: 距离中考只剩四十多天了！"""
import base64
import json
import os
import wave
import requests

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts/dialogue_v2"
REF_PATH = r"C:\Users\10919\Downloads\ez3vju52lbz41ijp575zol2xxi0rcu9.mp3"
NEW_TEXT = "距离中考只剩四十多天了！你们准备好了吗？"

os.makedirs(OUTPUT_DIR, exist_ok=True)

print("1. 克隆芙宁娜-v2...")
with open(REF_PATH, "rb") as f:
    audio_b64 = base64.b64encode(f.read()).decode()
resp = requests.post(f"{BASE_URL}/clone-voice",
    json={"ref_audio_b64": audio_b64, "voice_name": "芙宁娜-v2"}, timeout=120)
data = resp.json()
voice_id = data["voice_id"]
print(f"   voice_id={voice_id}")

print(f"\n2. 合成 d01: {NEW_TEXT}")
resp = requests.post(f"{BASE_URL}/synthesize", json={
    "text": NEW_TEXT, "voice_id": voice_id,
    "job_id": "dialogue_v2", "segment_id": "d01", "speaker_id": "芙宁娜"
}, timeout=3600)
data = resp.json()
if not data.get("success"):
    print(f"失败: {data}"); exit(1)

audio_path = data["audio_path"]
print(f"   文件: {audio_path}")
print(f"   时长: {data.get('duration', '?')}s")
print(f"   大小: {data.get('file_size', '?')} bytes")

with wave.open(audio_path, "rb") as wf:
    dur = wf.getnframes() / float(wf.getframerate())
print(f"   验证: {dur:.2f}s OK")

with open(os.path.join(OUTPUT_DIR, "d01_voice_id.txt"), "w") as f:
    f.write(voice_id)
print("done")

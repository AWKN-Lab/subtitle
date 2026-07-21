#!/usr/bin/env python3
"""合成 d12: 陈一诺、臧志轩同学，我们外国语海沧见"""
import base64
import wave
import os
import requests

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts/dialogue_v2"
REF_PATH = r"C:\Users\10919\Downloads\ez3vju52lbz41ijp575zol2xxi0rcu9.mp3"
TEXT = "陈一诺、臧志轩同学，我们外国语海沧见"

os.makedirs(OUTPUT_DIR, exist_ok=True)

print("1. 克隆芙宁娜-v2...")
with open(REF_PATH, "rb") as f:
    audio_b64 = base64.b64encode(f.read()).decode()
resp = requests.post(
    f"{BASE_URL}/clone-voice",
    json={"ref_audio_b64": audio_b64, "voice_name": "芙宁娜-v2"},
    timeout=120
)
data = resp.json()
voice_id = data["voice_id"]
print(f"   voice_id={voice_id}")

print(f"\n2. 合成 d12: {TEXT}")
resp = requests.post(
    f"{BASE_URL}/synthesize",
    json={
        "text": TEXT,
        "voice_id": voice_id,
        "job_id": "dialogue_v2",
        "segment_id": "d12",
        "speaker_id": "芙宁娜"
    },
    timeout=3600
)
data = resp.json()
if not data.get("success"):
    print(f"合成失败: {data}")
    exit(1)

audio_path = data["audio_path"]
print(f"   文件: {audio_path}")
print(f"   时长: {data.get('duration', '?')}s")
print(f"   大小: {data.get('file_size', '?')} bytes")

with wave.open(audio_path, "rb") as wf:
    dur = wf.getnframes() / float(wf.getframerate())
print(f"   验证 WAV: {dur:.2f}s OK")

#!/usr/bin/env python3
"""合成 d00 开场白：陈一诺、藏志轩同学，你们好！"""
import base64
import json
import os
import time
import wave
import requests

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts"
REF_PATH = r"C:\Users\10919\Downloads\ez3vju52lbz41ijp575zol2xxi0rcu9.mp3"

TEXT = "陈一诺、藏志轩同学，你们好！"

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
if not data.get("success"):
    print(f"克隆失败: {data}")
    exit(1)

voice_id = data["voice_id"]
print(f"   克隆成功: voice_id={voice_id}")

print(f"\n2. 合成 d00: {TEXT}")
resp = requests.post(
    f"{BASE_URL}/synthesize",
    json={
        "text": TEXT,
        "voice_id": voice_id,
        "job_id": "dialogue_v2",
        "segment_id": "d00",
        "speaker_id": "芙宁娜",
    },
    timeout=1800
)
data = resp.json()
if not data.get("success"):
    print(f"合成失败: {data}")
    exit(1)

audio_path = data["audio_path"]
print(f"   合成成功: {audio_path}")
print(f"   文件大小: {data.get('file_size', '?')} bytes")
print(f"   时长: {data.get('duration', '?')}s")

if os.path.exists(audio_path):
    try:
        with wave.open(audio_path, "rb") as wf:
            dur = wf.getnframes() / float(wf.getframerate())
        print(f"   WAV 校验: 时长={dur:.2f}s OK")
    except Exception as e:
        print(f"   WAV 校验失败: {e}")

with open(os.path.join(OUTPUT_DIR, "d00_voice_id.txt"), "w") as f:
    f.write(voice_id)
print(f"\nvoice_id 已保存到 output/tts/d00_voice_id.txt")

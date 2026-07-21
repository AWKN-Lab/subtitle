#!/usr/bin/env python3
"""单段合成测试 - 验证 ref_audio_b64 方式"""
import base64
import requests
import os

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts"

def synthesize_single(text, ref_audio_path, output_filename):
    """合成单段"""
    output_path = f"{OUTPUT_DIR}/{output_filename}"
    print(f"合成 [{output_filename}]: {text[:30]}...")

    with open(ref_audio_path, "rb") as f:
        audio_b64 = base64.b64encode(f.read()).decode()

    req_data = {"text": text, "ref_audio_b64": audio_b64}
    resp = requests.post(f"{BASE_URL}/synthesize", json=req_data, timeout=300)

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with open(output_path, "wb") as f:
        f.write(resp.content)

    size = os.path.getsize(output_path)
    print(f"结果: {size} bytes -> {output_path}")
    return size

# d02 胡桃
ref_path = "output/tts/ref_984ad926.wav"
text = "嗯嗯~时间不等人，但你俩可不是吃素的！"
synthesize_single(text, ref_path, "d02_胡桃.wav")

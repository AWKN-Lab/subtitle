#!/usr/bin/env python3
"""
合成胡桃版来电音频
- 开场：臧志轩、陈一诺同学，中考加油！
- 结尾：臧志轩、陈一诺同学，我们外国语海沧见！
"""
import requests
import base64
import os
import json
import wave

API_URL = "http://localhost:9882"
REF_AUDIO = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\hutao_ref.wav"
OUTPUT_DIR = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\tts\hutao_th"

os.makedirs(OUTPUT_DIR, exist_ok=True)

# 读取参考音频
with open(REF_AUDIO, "rb") as f:
    ref_b64 = base64.b64encode(f.read()).decode()

print(f"参考音频: {REF_AUDIO} ({os.path.getsize(REF_AUDIO)/1024:.1f}KB)")

# 先克隆声音
print("\n[1/3] 克隆胡桃声音...")
clone_resp = requests.post(f"{API_URL}/clone-voice", json={
    "ref_audio_b64": ref_b64,
    "voice_name": "胡桃",
    "prompt_text": ""
}, timeout=30)
clone_data = clone_resp.json()
print(f"  克隆结果: {clone_data}")

if not clone_data.get("success"):
    print("克隆失败!")
    exit(1)

voice_id = clone_data["voice_id"]

# 合成台词
lines = [
    ("d00", "臧志轩、陈一诺同学，中考加油！"),
    ("d12", "臧志轩、陈一诺同学，我们外国语海沧见！"),
]

durations = {}

for seg_id, text in lines:
    print(f"\n[{seg_id}] 合成: {text}")
    resp = requests.post(f"{API_URL}/synthesize", json={
        "text": text,
        "voice_id": voice_id,
        "job_id": "hutao_th",
        "segment_id": seg_id,
        "speaker_id": "胡桃"
    }, timeout=300)
    data = resp.json()
    print(f"  结果: {data}")
    
    if data.get("success"):
        durations[seg_id] = data["duration"]
        # 复制到输出目录
        src = data["audio_path"]
        dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
        with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
            fdst.write(fsrc.read())
        print(f"  已保存: {dst}")
    else:
        print(f"  合成失败: {data.get('error')}")
        durations[seg_id] = 3.0  # fallback

# 保存时长信息
with open(os.path.join(OUTPUT_DIR, "durations.json"), "w", encoding="utf-8") as f:
    json.dump(durations, f, ensure_ascii=False, indent=2)

print(f"\n全部完成! 输出目录: {OUTPUT_DIR}")
print(f"时长: {durations}")

#!/usr/bin/env python3
"""最简单的单段测试"""
import base64
import requests
import os
import glob

BASE_URL = "http://localhost:9882"

ref_path = "output/tts/ref_984ad926.wav"
text = "嗯嗯~时间不等人，但你俩可不是吃素的！"
output_file = "d02_胡桃.wav"
output_dir = "output/tts"

print(f"读取参考音频: {ref_path}")
with open(ref_path, "rb") as f:
    audio_b64 = base64.b64encode(f.read()).decode()
print(f"参考音频大小: {len(audio_b64)} bytes (base64)")

print(f"\n发送合成请求...")
req_data = {"text": text, "ref_audio_b64": audio_b64}
resp = requests.post(f"{BASE_URL}/synthesize", json=req_data, timeout=600)

print(f"状态码: {resp.status_code}")
print(f"Content-Type: {resp.headers.get('content-type')}")
print(f"Content-Length: {resp.headers.get('content-length')}")
print(f"响应内容长度: {len(resp.content)}")

output_path = os.path.join(output_dir, output_file)
os.makedirs(output_dir, exist_ok=True)

with open(output_path, "wb") as f:
    f.write(resp.content)

size = os.path.getsize(output_path)
print(f"\n保存到: {output_path}")
print(f"文件大小: {size} bytes")

if size > 1000:
    print("✅ 可能是有效音频")
else:
    print(f"❌ 文件过小，内容前100字节: {resp.content[:100]}")
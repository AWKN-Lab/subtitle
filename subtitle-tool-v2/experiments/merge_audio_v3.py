#!/usr/bin/env python3
"""合并 13 段音频 (d00-d12)"""
import wave
import os
import glob

OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "output", "tts")
JOB_DIR = os.path.join(OUTPUT_DIR, "dialogue_v2")

# find latest d00
d00 = sorted(glob.glob(os.path.join(JOB_DIR, "d00_*.wav")))[-1]
# find latest d01
d01 = sorted(glob.glob(os.path.join(JOB_DIR, "d01_*.wav")))[-1]
# find d12
d12 = sorted(glob.glob(os.path.join(JOB_DIR, "d12_*.wav")))[-1]

AUDIO_FILES = [
    d00,
    d01,
    os.path.join(JOB_DIR, "d02_胡桃_1777909733559.wav"),
    os.path.join(JOB_DIR, "d03_芙宁娜_1777912589279.wav"),
    os.path.join(JOB_DIR, "d04_胡桃_1777914665024.wav"),
    os.path.join(JOB_DIR, "d05_芙宁娜_1777915135426.wav"),
    os.path.join(JOB_DIR, "d06_胡桃_1777916299567.wav"),
    os.path.join(JOB_DIR, "d07_芙宁娜_1777916782093.wav"),
    os.path.join(JOB_DIR, "d08_胡桃_1777918040587.wav"),
    os.path.join(JOB_DIR, "d09_芙宁娜_1777918555321.wav"),
    os.path.join(JOB_DIR, "d10_胡桃_1777919973444.wav"),
    os.path.join(JOB_DIR, "d11_芙宁娜_1777920516363.wav"),
    d12
]

print("验证文件...")
for f in AUDIO_FILES:
    if not os.path.exists(f):
        print(f"缺失: {f}")
        exit(1)
print("   13段全部OK")

out_path = os.path.join(OUTPUT_DIR, "dialogue_final.wav")
durations = []

print("\n合并...")
with wave.open(out_path, "wb") as out:
    with wave.open(AUDIO_FILES[0], "rb") as wf:
        out.setparams(wf.getparams())
        out.writeframes(wf.readframes(wf.getnframes()))
        durations.append(wf.getnframes() / wf.getframerate())

    for i, f in enumerate(AUDIO_FILES[1:], 1):
        with wave.open(f, "rb") as wf:
            out.writeframes(wf.readframes(wf.getnframes()))
            d = wf.getnframes() / wf.getframerate()
            durations.append(d)
            print(f"   d{i}: +{d:.2f}s")

total_dur = sum(durations)
print(f"\n总时长: {total_dur:.2f}s")
print(f"输出: {out_path} ({os.path.getsize(out_path)/1024/1024:.1f}MB)")
print("合并完成!")

# save durations for video
import json
with open(os.path.join(OUTPUT_DIR, "durations.json"), "w", encoding="utf-8") as f:
    json.dump({
        "d00": durations[0],
        "d01": durations[1],
        "d11": durations[11],
        "d12": durations[12],
        "total": total_dur,
        "segments": durations
    }, f, ensure_ascii=False, indent=2)
print("\n时长数据已保存到 durations.json")

#!/usr/bin/env python3
"""合并 12 段音频：d00 + d01~d11 → dialogue_final.wav"""
import wave
import os

OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "output", "tts")
JOB_DIR = os.path.join(OUTPUT_DIR, "dialogue_v2")

AUDIO_FILES = [
    os.path.join(JOB_DIR, "d00_芙宁娜_1777949926682.wav"),
    os.path.join(JOB_DIR, "d01_芙宁娜_1777908187112.wav"),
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
]

print("验证文件...")
for f in AUDIO_FILES:
    if not os.path.exists(f):
        print(f"缺失: {f}")
        exit(1)
    sz = os.path.getsize(f)
    print(f"  OK: {os.path.basename(f)} ({sz} bytes)")
print()

out_path = os.path.join(OUTPUT_DIR, "dialogue_final.wav")
total_dur = 0

with wave.open(out_path, "wb") as out_wav:
    with wave.open(AUDIO_FILES[0], "rb") as first:
        params = first.getparams()
        out_wav.setparams(params)
        frames = first.readframes(first.getnframes())
        out_wav.writeframes(frames)
        total_dur += first.getnframes() / float(first.getframerate())
        print(f"  d00: {total_dur:.2f}s")

    for i, f in enumerate(AUDIO_FILES[1:], 1):
        with wave.open(f, "rb") as inp:
            frames = inp.readframes(inp.getnframes())
            out_wav.writeframes(frames)
            dur = inp.getnframes() / float(inp.getframerate())
            total_dur += dur
            print(f"  {os.path.basename(f)[:3]}: +{dur:.2f}s → {total_dur:.2f}s")

out_sz = os.path.getsize(out_path)
print(f"\n合并完成!")
print(f"  输出: {out_path}")
print(f"  大小: {out_sz} bytes ({out_sz/1024/1024:.1f} MB)")
print(f"  总时长: {total_dur:.2f}s")

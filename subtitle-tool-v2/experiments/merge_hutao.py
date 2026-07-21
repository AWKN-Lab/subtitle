#!/usr/bin/env python3
"""合并 17 段音频为 dialogue_final.wav"""
import wave, os, json, glob

OUT = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\tts\hutao_full"
TTS_OUT = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\tts"
AUDIO_FILES = [os.path.join(OUT, f"d{i:02d}.wav") for i in range(17)]

print("验证文件...")
for f in AUDIO_FILES:
    if not os.path.exists(f):
        print(f"  缺失: {f}")
        exit(1)
    print(f"  OK: {f}")

out_path = os.path.join(TTS_OUT, "hutao_dialogue_final.wav")
durations = []

print("\n合并...")
with wave.open(out_path, "wb") as out:
    for i, f in enumerate(AUDIO_FILES):
        with wave.open(f, "rb") as wf:
            if i == 0:
                out.setparams(wf.getparams())
            out.writeframes(wf.readframes(wf.getnframes()))
            d = wf.getnframes() / wf.getframerate()
            durations.append(d)
            print(f"  d{i:02d}: +{d:.2f}s")

total_dur = sum(durations)
print(f"\n总时长: {total_dur:.2f}s")
print(f"输出: {out_path} ({os.path.getsize(out_path)/1024/1024:.1f}MB)")

dj = os.path.join(OUT, "durations_full.json")
with open(dj, "w", encoding="utf-8") as f:
    json.dump({"durations": durations, "total": total_dur, "segments": durations}, f, ensure_ascii=False, indent=2)

print("完成!")

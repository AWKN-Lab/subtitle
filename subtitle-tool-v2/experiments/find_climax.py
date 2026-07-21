#!/usr/bin/env python3
"""从完整音频中找到音量最大的 12 秒段落，提取为铃声"""
import wave
import struct
import os

AUDIO_FULL = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\video\call_h5\audio_full.wav"
RINGTONE_WAV = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\video\call_h5\ringtone_climax.wav"
WINDOW_SEC = 12.0

with wave.open(AUDIO_FULL, "rb") as wf:
    sr = wf.getframerate()
    nch = wf.getnchannels()
    sw = wf.getsampwidth()
    total_frames = wf.getnframes()
    total_sec = total_frames / sr
    print(f"音频: {total_sec:.1f}s, {sr}Hz, {nch}ch, {sw*8}bit")

    window_frames = int(WINDOW_SEC * sr)
    step_frames = int(0.1 * sr)

    raw = wf.readframes(total_frames)
    samples = struct.unpack(f"<{total_frames * nch}h", raw) if sw == 2 else []

print(f"窗口: {WINDOW_SEC}s ({window_frames} frames), 步长: 0.1s")
print("搜索最高潮...")

best_energy = 0
best_start = 0
pos = 0
while pos + window_frames <= len(samples) // nch:
    energy = 0
    for i in range(pos, pos + window_frames):
        for ch in range(nch):
            v = samples[i * nch + ch]
            energy += v * v
    if energy > best_energy:
        best_energy = energy
        best_start = pos
    pos += step_frames

best_start_sec = best_start / sr
print(f"高潮起始: {best_start_sec:.1f}s (能量: {best_energy:.0f})")

end_sec = min(best_start_sec + WINDOW_SEC, total_sec)
print(f"提取: {best_start_sec:.1f}s → {end_sec:.1f}s ({end_sec - best_start_sec:.1f}s)")

with wave.open(AUDIO_FULL, "rb") as wf_in:
    params = wf_in.getparams()
    wf_in.setpos(best_start)
    frames = wf_in.readframes(window_frames)
    with wave.open(RINGTONE_WAV, "wb") as wf_out:
        wf_out.setparams(params)
        wf_out.writeframes(frames)

sz = os.path.getsize(RINGTONE_WAV)
print(f"铃声: {RINGTONE_WAV} ({sz/1024:.0f} KB)")

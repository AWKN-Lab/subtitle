#!/usr/bin/env python3
"""
composite_video_v5.py
竖屏版(1080×1920): 纯 concat demuxer 合成，无时长缩短
三段直拼: image1(d00) → 视频素材(d01-d11) → image2(d12)
"""
import subprocess
import os
import json

FPS = 30
W = 1080
H = 1920
SUB_CROP = 320

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts")
VIDEO_SRC = r"C:\Users\10919\Downloads\7e264d58fda1f525199b86463f9a0581_4590009393305186561.mp4"
IMAGE1 = r"C:\Users\10919\Downloads\downloaded-image (1).jpg"
IMAGE2 = r"C:\Users\10919\Downloads\downloaded-image (2).jpg"

with open(os.path.join(TTS_DIR, "durations.json"), encoding="utf-8") as f:
    dur = json.load(f)
D00 = dur["d00"]
D12 = dur["d12"]
MID = sum(dur["segments"][1:12])  # d01-d11 = 56.543s
TOTAL = dur["total"]  # 63.356s

os.makedirs(VIDEO_DIR, exist_ok=True)
TMP = os.path.join(VIDEO_DIR, "tmp")
os.makedirs(TMP, exist_ok=True)

print(f"DUR: d00={D00:.3f} d01-d11={MID:.3f} d12={D12:.3f} TOTAL={TOTAL:.3f}")


def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)


def dur_frames(d):
    return max(int(d * FPS), 1)


# === SEG1: 开头图 (zoom_in) ===
s1 = os.path.join(TMP, "s1_portrait.mp4")
vf1 = (
    f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
    f"zoompan=z='min(zoom+0.0007,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
    f"d={dur_frames(D00)}:s={W}x{H}:fps={FPS}"
)
run(["ffmpeg", "-y", "-loop", "1", "-i", IMAGE1, "-vf", vf1,
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(D00), "-r", str(FPS),
     "-preset", "medium", "-an", s1], "s1 portrait")

# === SEG2: 视频素材 (跳过30s, 裁字幕) ===
s2 = os.path.join(TMP, "s2_portrait.mp4")
vf2 = (
    f"scale={W}:{H}:force_original_aspect_ratio=increase,"
    f"crop={W}:{H-SUB_CROP}:(iw-{W})/2:0,"
    f"pad={W}:{H}:0:0:black,"
    f"fps={FPS},setpts=PTS-STARTPTS"
)
run(["ffmpeg", "-y", "-ss", "30", "-i", VIDEO_SRC, "-vf", vf2,
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(MID), "-r", str(FPS),
     "-preset", "medium", "-an", s2], "s2 portrait")

# === SEG3: 结尾图 (zoom_out) ===
s3 = os.path.join(TMP, "s3_portrait.mp4")
vf3 = (
    f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
    f"zoompan=z='if(eq(on,1),1.25,max(zoom-0.0007,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
    f"d={dur_frames(D12)}:s={W}x{H}:fps={FPS}"
)
run(["ffmpeg", "-y", "-loop", "1", "-i", IMAGE2, "-vf", vf3,
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(D12), "-r", str(FPS),
     "-preset", "medium", "-an", s3], "s3 portrait")

# === CONCAT (demuxer, 无损拼接) ===
concat_list = os.path.join(TMP, "concat_portrait.txt")
with open(concat_list, "w") as f:
    for s in [s1, s2, s3]:
        f.write(f"file '{s}'\n")

concat_out = os.path.join(TMP, "concat_portrait.mp4")
run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list,
     "-c", "copy", concat_out], "concat portrait")

# Verify concat duration
out = subprocess.check_output([
    "ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", concat_out
], text=True).strip()
print(f"  concat 时长: {float(out):.3f}s (期望 {TOTAL:.3f}s)")

# === MERGE AUDIO ===
final = os.path.join(VIDEO_DIR, "furina_calling_final.mp4")
audio = os.path.join(TTS_DIR, "dialogue_final.wav")
run(["ffmpeg", "-y", "-i", concat_out, "-i", audio,
     "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
     "-shortest", final], "merge audio portrait")

sz = os.path.getsize(final) / 1024 / 1024
out = subprocess.check_output([
    "ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", final
], text=True).strip()
print(f"\n完成! {final} ({sz:.1f}MB / {float(out):.3f}s)")

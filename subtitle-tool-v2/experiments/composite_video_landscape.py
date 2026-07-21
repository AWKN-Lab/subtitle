#!/usr/bin/env python3
"""
composite_video_landscape.py
横屏版(1920×1080): concat demuxer 合成
三段直拼: image1(d00) → 视频素材(d01-d11, 裁字幕) → image2(d12)
"""
import subprocess
import os
import json

FPS = 30
W = 1920
H = 1080
SUB_CROP = 170  # 底部字幕区域估算

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts")
VIDEO_SRC = r"C:\Users\10919\Downloads\7e264d58fda1f525199b86463f9a0581_4590009393305186561.mp4"
IMAGE1 = r"C:\Users\10919\Downloads\downloaded-image (1).jpg"
IMAGE2 = r"C:\Users\10919\Downloads\downloaded-image (2).jpg"
INVITE_H5 = os.path.join(VIDEO_DIR, "call_h5", "index.html")

with open(os.path.join(TTS_DIR, "durations.json"), encoding="utf-8") as f:
    dur = json.load(f)
D00 = dur["d00"]
D12 = dur["d12"]
MID = sum(dur["segments"][1:12])
TOTAL = dur["total"]

os.makedirs(VIDEO_DIR, exist_ok=True)
TMP = os.path.join(VIDEO_DIR, "tmp_ls")
os.makedirs(TMP, exist_ok=True)

TH_DIR = os.path.join(VIDEO_DIR, "call_h5_th")
os.makedirs(TH_DIR, exist_ok=True)

print(f"DUR: d00={D00:.3f} d01-d11={MID:.3f} d12={D12:.3f} TOTAL={TOTAL:.3f}")


def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)


def dur_frames(d):
    return max(int(d * FPS), 1)


# === SEG1: 开头图 → 1920×1080 ===
s1 = os.path.join(TMP, "s1_landscape.mp4")
vf1 = (
    f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
    f"zoompan=z='min(zoom+0.0007,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
    f"d={dur_frames(D00)}:s={W}x{H}:fps={FPS}"
)
run(["ffmpeg", "-y", "-loop", "1", "-i", IMAGE1, "-vf", vf1,
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(D00), "-r", str(FPS),
     "-preset", "medium", "-an", s1], "s1 landscape")

# === SEG2: 视频素材 (跳过30s, 原生1920×1080, 裁字幕) ===
s2 = os.path.join(TMP, "s2_landscape.mp4")
vf2 = (
    f"crop={W}:{H-SUB_CROP}:0:0,"
    f"pad={W}:{H}:0:0:black,"
    f"fps={FPS},setpts=PTS-STARTPTS"
)
run(["ffmpeg", "-y", "-ss", "30", "-i", VIDEO_SRC, "-vf", vf2,
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(MID), "-r", str(FPS),
     "-preset", "medium", "-an", s2], "s2 landscape")

# === SEG3: 结尾图 → 1920×1080 ===
s3 = os.path.join(TMP, "s3_landscape.mp4")
vf3 = (
    f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
    f"zoompan=z='if(eq(on,1),1.25,max(zoom-0.0007,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
    f"d={dur_frames(D12)}:s={W}x{H}:fps={FPS}"
)
run(["ffmpeg", "-y", "-loop", "1", "-i", IMAGE2, "-vf", vf3,
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(D12), "-r", str(FPS),
     "-preset", "medium", "-an", s3], "s3 landscape")

# === CONCAT demuxer ===
concat_list = os.path.join(TMP, "concat_landscape.txt")
with open(concat_list, "w") as f:
    for s in [s1, s2, s3]:
        f.write(f"file '{s}'\n")

concat_out = os.path.join(TMP, "concat_landscape.mp4")
run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list,
     "-c", "copy", concat_out], "concat landscape")

out = subprocess.check_output([
    "ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", concat_out
], text=True).strip()
print(f"  concat 时长: {float(out):.3f}s (期望 {TOTAL:.3f}s)")

# === MERGE AUDIO ===
final = os.path.join(TH_DIR, "furina_calling_th.mp4")
audio = os.path.join(TTS_DIR, "dialogue_final.wav")
run(["ffmpeg", "-y", "-i", concat_out, "-i", audio,
     "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
     "-shortest", final], "merge audio landscape")

sz = os.path.getsize(final) / 1024 / 1024
out = subprocess.check_output([
    "ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", final
], text=True).strip()
print(f"\n完成! {final} ({sz:.1f}MB / {float(out):.3f}s)")

# === COPY assets for TH ===
import shutil
src_h5 = os.path.join(VIDEO_DIR, "call_h5")
for f in ["avatar.png", "ringtone_climax.wav"]:
    sf = os.path.join(src_h5, f)
    if os.path.exists(sf):
        shutil.copy(sf, os.path.join(TH_DIR, f))
        print(f"  复制: {f} → th/")
print("横屏素材 ready!")

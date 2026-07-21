#!/usr/bin/env python3
"""
composite_video_v6_portrait.py
竖屏 1080×1920: select 跳过 0-30s 和 60-110s(1:00-1:50)
concat demuxer 无损拼接三段
"""
import subprocess, os, json

FPS, W, H, SUB_CROP = 30, 1080, 1920, 320
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts")
VIDEO_SRC = r"C:\Users\10919\Downloads\7e264d58fda1f525199b86463f9a0581_4590009393305186561.mp4"
IMAGE1 = r"C:\Users\10919\Downloads\downloaded-image (1).jpg"
IMAGE2 = r"C:\Users\10919\Downloads\downloaded-image (2).jpg"

with open(os.path.join(TTS_DIR, "durations.json"), encoding="utf-8") as f:
    dur = json.load(f)
D00, D12 = dur["d00"], dur["d12"]
MID = sum(dur["segments"][1:12])
TOTAL = dur["total"]

TMP = os.path.join(VIDEO_DIR, "tmp_v6p"); os.makedirs(TMP, exist_ok=True)
os.makedirs(VIDEO_DIR, exist_ok=True)

def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)
def df(d): return max(int(d*FPS), 1)

print(f"DUR: d00={D00:.3f} d01-d11={MID:.3f} d12={D12:.3f} TOTAL={TOTAL:.3f}")

# SEG1: image1 zoom_in
s1 = os.path.join(TMP, "s1.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE1,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='min(zoom+0.0007,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(D00)}:s={W}x{H}:fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(D00),"-r",str(FPS),"-preset","medium","-an",s1],"s1 image1")

# SEG2: 视频跳过 0-30s 和 60-110s (select滤镜)
s2 = os.path.join(TMP, "s2.mp4")
vf2 = (f"select='between(t,30,60)+between(t,110,156)',setpts=N/FRAME_RATE/TB,"
       f"scale={W}:{H}:force_original_aspect_ratio=increase,"
       f"crop={W}:{H-SUB_CROP}:(iw-{W})/2:0,"
       f"pad={W}:{H}:0:0:black,"
       f"fps={FPS},setpts=PTS-STARTPTS")
run(["ffmpeg","-y","-i",VIDEO_SRC,"-vf",vf2,
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(MID),"-r",str(FPS),"-preset","medium","-an",s2],"s2 video select")

# SEG3: image2 zoom_out
s3 = os.path.join(TMP, "s3.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE2,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='if(eq(on,1),1.25,max(zoom-0.0007,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(D12)}:s={W}x{H}:fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(D12),"-r",str(FPS),"-preset","medium","-an",s3],"s3 image2")

# CONCAT
cl = os.path.join(TMP, "concat.txt")
with open(cl,"w") as f:
    for s in [s1,s2,s3]: f.write(f"file '{s}'\n")
co = os.path.join(TMP, "concat.mp4")
run(["ffmpeg","-y","-f","concat","-safe","0","-i",cl,"-c","copy",co],"concat")
cdur = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",co],text=True).strip())
print(f"  concat={cdur:.3f}s (期望{TOTAL:.3f}s)")

# MERGE AUDIO
final = os.path.join(VIDEO_DIR, "furina_calling_final.mp4")
run(["ffmpeg","-y","-i",co,"-i",os.path.join(TTS_DIR,"dialogue_final.wav"),
     "-c:v","copy","-c:a","aac","-b:a","192k","-shortest",final],"merge")
fdur = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",final],text=True).strip())
print(f"完成! {os.path.getsize(final)/1024/1024:.1f}MB / {fdur:.3f}s")

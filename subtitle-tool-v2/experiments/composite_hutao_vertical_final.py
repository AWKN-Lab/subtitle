#!/usr/bin/env python3
"""合成胡桃竖屏视频 1080x1920"""
import subprocess, os, json

FPS, W, H = 30, 1080, 1920
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts")
VIDEO_SRC = r"C:\Users\10919\Desktop\AWKN-Lab\时空剧场\《原神》胡桃混剪——「赤团开时，雪霁梅香」 [BV1TnDAY9EJx].mp4"
IMAGE1 = r"C:\Users\10919\Downloads\downloaded-image (1).jpg"
IMAGE2 = r"C:\Users\10919\Downloads\downloaded-image (2).jpg"
AUDIO = os.path.join(TTS_DIR, "hutao_dialogue_final.wav")

# 加载时长数据
dj = os.path.join(VIDEO_DIR, "..", "tts", "hutao_full", "durations_full.json")
with open(dj, encoding="utf-8") as f:
    data = json.load(f)
durations = data["durations"]
TOTAL_AUDIO = data["total"]

d00 = durations[0]
d01_16 = sum(durations[1:])  # d01~d16 时长

print(f"DUR: d00={d00:.2f}s d01~d16={d01_16:.2f}s TOTAL={TOTAL_AUDIO:.2f}s")

TMP = os.path.join(VIDEO_DIR, "tmp_hutao_v"); os.makedirs(TMP, exist_ok=True)
OUT_DIR = os.path.join(VIDEO_DIR, "call_h5_th"); os.makedirs(OUT_DIR, exist_ok=True)

def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)
def df(d): return max(int(d*FPS), 1)

# SEG1: image1 zoom_in
s1 = os.path.join(TMP, "s1.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE1,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='min(zoom+0.0007,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(d00)}:s={W}x{H}:fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(d00),"-r",str(FPS),"-preset","medium","-an",s1],"s1 image1")

# SEG2: 视频循环 + 音频
s2 = os.path.join(TMP, "s2.mp4")
run(["ffmpeg","-y","-stream_loop","-1","-i",VIDEO_SRC,"-i",os.path.join(TTS_DIR,"hutao_dialogue_final.wav"),
     "-filter_complex",
     f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})/2:0,fps={FPS}[v];"
     f"[1:a]atrim=0:{d01_16},asetpts=PTS-STARTPTS[a]",
     "-map","[v]","-map","[a]","-c:v","libx264","-pix_fmt","yuv420p","-t",str(d01_16),"-r",str(FPS),"-preset","medium","-c:a","aac","-b:a","192k",s2],"s2 video+audio")

# SEG3: image2 zoom_out
s3 = os.path.join(TMP, "s3.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE2,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='if(eq(on,1),1.25,max(zoom-0.0007,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(5)}:s={W}x{H}:fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t","5","-r",str(FPS),"-preset","medium","-an",s3],"s3 image2")

# CONCAT
cl = os.path.join(TMP, "concat.txt")
with open(cl,"w") as f:
    for s in [s1,s2,s3]: f.write(f"file '{s}'\n")
co = os.path.join(TMP, "concat.mp4")
run(["ffmpeg","-y","-f","concat","-safe","0","-i",cl,"-c","copy",co],"concat")

# 最终输出
final = os.path.join(OUT_DIR, "hutao_calling_vertical.mp4")
run(["ffmpeg","-y","-i",co,"-c","copy",final],"final")
fdur = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",final],text=True).strip())
print(f"完成! {os.path.getsize(final)/1024/1024:.1f}MB / {fdur:.3f}s")

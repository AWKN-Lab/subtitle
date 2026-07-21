#!/usr/bin/env python3
"""重新合成胡桃竖屏视频 - 带音频 + 裁剪硬字幕"""
import subprocess, os, json

FPS, W, H = 30, 1080, 1920
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts")
VIDEO_SRC = r"C:\Users\10919\Desktop\AWKN-Lab\时空剧场\《原神》胡桃混剪——「赤团开时，雪霁梅香」 [BV1TnDAY9EJx].mp4"
IMAGE1 = r"C:\Users\10919\Downloads\downloaded-image (1).jpg"
IMAGE2 = r"C:\Users\10919\Downloads\downloaded-image (2).jpg"
AUDIO = os.path.join(TTS_DIR, "hutao_dialogue_final.wav")

dj = os.path.join(TTS_DIR, "hutao_full", "durations_full.json")
with open(dj, encoding="utf-8") as f:
    data = json.load(f)
durations = data["durations"]
TOTAL_AUDIO = data["total"]
d00 = durations[0]
d01_16 = sum(durations[1:])

print(f"DUR: d00={d00:.2f}s d01~d16={d01_16:.2f}s TOTAL={TOTAL_AUDIO:.2f}s")

TMP = os.path.join(VIDEO_DIR, "tmp_hutao_v2"); os.makedirs(TMP, exist_ok=True)
OUT_DIR = os.path.join(VIDEO_DIR, "call_h5_th"); os.makedirs(OUT_DIR, exist_ok=True)

def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)
def df(d): return max(int(d*FPS), 1)

# SEG1: image1 zoom_in + d00 audio
s1 = os.path.join(TMP, "s1.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE1,"-i",AUDIO,"-filter_complex",
     f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='min(zoom+0.0007,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(d00)}:s={W}x{H}:fps={FPS}[v];"
     f"[1:a]atrim=0:{d00},asetpts=PTS-STARTPTS[a]",
     "-map","[v]","-map","[a]",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(d00),"-r",str(FPS),"-preset","medium",
     "-c:a","aac","-b:a","192k","-shortest",s1],"s1 image1+d00_audio")

# SEG2: 视频循环 + d01~d16 音频 + 裁剪硬字幕
# 原视频 1920x1080，字幕在底部约80px
# 先裁掉底部字幕：crop=1920:1000:0:0（从顶部裁剪，去掉底部80px字幕）
# 再缩放+裁剪为竖屏 1080x1920
s2 = os.path.join(TMP, "s2.mp4")
run(["ffmpeg","-y","-stream_loop","-1","-i",VIDEO_SRC,"-i",AUDIO,"-filter_complex",
     f"[0:v]crop=1920:1000:0:0,scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})/2:0,fps={FPS}[v];"
     f"[1:a]atrim={d00}:{TOTAL_AUDIO},asetpts=PTS-STARTPTS[a]",
     "-map","[v]","-map","[a]",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(d01_16),"-r",str(FPS),"-preset","medium",
     "-c:a","aac","-b:a","192k",s2],"s2 video+audio(crop_subtitle)")

# SEG3: image2 zoom_out + silent audio
s3 = os.path.join(TMP, "s3.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE2,"-f","lavfi","-i","anullsrc=r=44100:cl=stereo","-filter_complex",
     f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='if(eq(on,1),1.25,max(zoom-0.0007,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(5)}:s={W}x{H}:fps={FPS}[v]",
     "-map","[v]","-map","1:a",
     "-c:v","libx264","-pix_fmt","yuv420p","-t","5","-r",str(FPS),"-preset","medium",
     "-c:a","aac","-b:a","192k","-shortest",s3],"s3 image2+silence")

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
fsize = os.path.getsize(final)/1024/1024

# 验证音频流
streams = subprocess.check_output(["ffprobe","-v","error","-show_entries","stream=codec_type","-of","csv=p=0",final],text=True).strip()
print(f"完成! {fsize:.1f}MB / {fdur:.3f}s / streams: {streams}")

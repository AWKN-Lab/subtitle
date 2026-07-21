#!/usr/bin/env python3
"""
composite_hutao_vertical.py
胡桃版竖屏 1080×1920
使用完整竖版图
"""
import subprocess, os, json, shutil

FPS, W, H = 30, 1080, 1920
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts", "hutao_th")
VIDEO_SRC = os.path.join(VIDEO_DIR, "call_h5_th", "hutao_calling_th.mp4")
IMAGE1 = os.path.join(VIDEO_DIR, "call_h5_th", "image1_vertical.jpg")  # 开场竖版图
IMAGE2 = os.path.join(VIDEO_DIR, "call_h5_th", "image2_vertical.jpg")  # 结尾竖版图

# 音频文件
D00 = os.path.join(TTS_DIR, "d00_胡桃_1778065028524.wav")
D12 = os.path.join(TTS_DIR, "d12_胡桃_1778065966107.wav")

# 检查文件
for f in [VIDEO_SRC, IMAGE1, IMAGE2, D00, D12]:
    if not os.path.exists(f):
        print(f"缺失: {f}")
        exit(1)

# 获取音频时长
D00_DUR = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",D00],text=True).strip())
D12_DUR = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",D12],text=True).strip())
MID = 100.0 - D00_DUR - D12_DUR  # 视频总时长100秒，减去开头和结尾
TOTAL = D00_DUR + 100.0 + D12_DUR

print(f"DUR: d00={D00_DUR:.3f}s video=100.0s d12={D12_DUR:.3f}s TOTAL={TOTAL:.3f}s")

TMP = os.path.join(VIDEO_DIR, "tmp_hutao_vertical"); os.makedirs(TMP, exist_ok=True)
TH_DIR = os.path.join(VIDEO_DIR, "call_h5_th"); os.makedirs(TH_DIR, exist_ok=True)

def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)
def df(d): return max(int(d*FPS), 1)

# SEG1: 开场音频 + image1 完整显示（无裁剪）
s1 = os.path.join(TMP, "s1.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE1,"-i",D00,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(D00_DUR),"-r",str(FPS),"-preset","medium",
     "-c:a","aac","-b:a","192k","-shortest",s1],"s1 image1+audio")

# SEG2: 胡桃视频（竖版裁剪 1080x1920，从中间取）
s2 = os.path.join(TMP, "s2.mp4")
run(["ffmpeg","-y","-i",VIDEO_SRC,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})/2:(ih-{H})/2,fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t","100","-r",str(FPS),"-preset","medium","-an",s2],"s2 video")

# SEG3: 结尾音频 + image2 完整显示（无裁剪）
s3 = os.path.join(TMP, "s3.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE2,"-i",D12,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(D12_DUR),"-r",str(FPS),"-preset","medium",
     "-c:a","aac","-b:a","192k","-shortest",s3],"s3 image2+audio")

# CONCAT
cl = os.path.join(TMP, "concat.txt")
with open(cl,"w") as f:
    for s in [s1,s2,s3]: f.write(f"file '{s}'\n")
co = os.path.join(TMP, "concat.mp4")
run(["ffmpeg","-y","-f","concat","-safe","0","-i",cl,"-c","copy",co],"concat")
cdur = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",co],text=True).strip())
print(f"  concat={cdur:.3f}s")

# 最终输出
final = os.path.join(TH_DIR, "hutao_calling_vertical.mp4")
run(["ffmpeg","-y","-i",co,"-c","copy",final],"final")
fdur = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",final],text=True).strip())
print(f"完成! {os.path.getsize(final)/1024/1024:.1f}MB / {fdur:.3f}s")

print("竖版视频合成完成！")

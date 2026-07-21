#!/usr/bin/env python3
"""
composite_hutao_th.py
胡桃版横屏 1920×1080
使用用户指定的胡桃混剪视频
"""
import subprocess, os, json, shutil

FPS, W, H = 30, 1920, 1080
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "output", "video")
TTS_DIR = os.path.join(SCRIPT_DIR, "output", "tts", "hutao_th")
VIDEO_SRC = r"C:\Users\10919\Desktop\AWKN-Lab\时空剧场\《原神》胡桃混剪——「赤团开时，雪霁梅香」 [BV1TnDAY9EJx].mp4"
IMAGE1 = r"C:\Users\10919\Downloads\downloaded-image (1).jpg"
IMAGE2 = r"C:\Users\10919\Downloads\downloaded-image (2).jpg"

# 音频文件
D00 = os.path.join(TTS_DIR, "d00_胡桃_1778046231998.wav")
D12 = os.path.join(TTS_DIR, "d12_胡桃_1778046979677.wav")

# 检查文件
for f in [VIDEO_SRC, D00, D12]:
    if not os.path.exists(f):
        print(f"缺失: {f}")
        exit(1)

# 获取音频时长
D00_DUR = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",D00],text=True).strip())
D12_DUR = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",D12],text=True).strip())
MID = 100.0 - D00_DUR - D12_DUR  # 视频总时长100秒，减去开头和结尾
TOTAL = D00_DUR + 100.0 + D12_DUR

print(f"DUR: d00={D00_DUR:.3f}s video=100.0s d12={D12_DUR:.3f}s TOTAL={TOTAL:.3f}s")

TMP = os.path.join(VIDEO_DIR, "tmp_hutao_th"); os.makedirs(TMP, exist_ok=True)
TH_DIR = os.path.join(VIDEO_DIR, "call_h5_th"); os.makedirs(TH_DIR, exist_ok=True)

def run(cmd, desc):
    print(f"  [{desc}]")
    subprocess.run(cmd, check=True, capture_output=True)
def df(d): return max(int(d*FPS), 1)

# SEG1: 开场音频 + image1 zoom_in
s1 = os.path.join(TMP, "s1.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE1,"-i",D00,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='min(zoom+0.0007,1.25)':x='iw/2-(iw/zoom/2)':y='0':d={df(D00_DUR)}:s={W}x{H}:fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t",str(D00_DUR),"-r",str(FPS),"-preset","medium",
     "-c:a","aac","-b:a","192k","-shortest",s1],"s1 image1+audio")

# SEG2: 胡桃视频（完整100秒）
s2 = os.path.join(TMP, "s2.mp4")
run(["ffmpeg","-y","-i",VIDEO_SRC,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})/2:0,fps={FPS}",
     "-c:v","libx264","-pix_fmt","yuv420p","-t","100","-r",str(FPS),"-preset","medium","-an",s2],"s2 video")

# SEG3: 结尾音频 + image2 zoom_out
s3 = os.path.join(TMP, "s3.mp4")
run(["ffmpeg","-y","-loop","1","-i",IMAGE2,"-i",D12,"-vf",
     f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
     f"zoompan=z='if(eq(on,1),1.25,max(zoom-0.0007,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={df(D12_DUR)}:s={W}x{H}:fps={FPS}",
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
final = os.path.join(TH_DIR, "hutao_calling_th.mp4")
run(["ffmpeg","-y","-i",co,"-c","copy",final],"final")
fdur = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",final],text=True).strip())
print(f"完成! {os.path.getsize(final)/1024/1024:.1f}MB / {fdur:.3f}s")

# 复制素材
for f in ["avatar.png","ringtone_climax.wav"]:
    sf = os.path.join(VIDEO_DIR, "call_h5", f)
    if os.path.exists(sf): shutil.copy(sf, os.path.join(TH_DIR, f))
print("素材复制完成")

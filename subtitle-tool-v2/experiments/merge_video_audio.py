import subprocess
import os

video_file = r"C:\Users\10919\Desktop\AWKN-Lab\时空剧场\《原神》胡桃混剪——「赤团开时，雪霁梅香 」 [BV1TnDAY9EJx].mp4"
audio_file = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\tts\hutao_final\full_hutao_fulina.wav"
output_file = r"C:\Users\10919\Desktop\AWKN-Lab\时空剧场\胡桃中考加油_th版.mp4"

cmd = [
    "ffmpeg",
    "-i", video_file,
    "-i", audio_file,
    "-c:v", "copy",
    "-c:a", "aac",
    "-map", "0:v:0",
    "-map", "1:a:0",
    "-shortest",
    "-y",
    output_file
]

print(f"命令: {' '.join(cmd)}")
result = subprocess.run(cmd, capture_output=True, text=True)
print("STDOUT:", result.stdout)
print("STDERR:", result.stderr)
print("返回码:", result.returncode)
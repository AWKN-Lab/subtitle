
import subprocess
import os

# 生成类似苹果电话铃声的音频
output_dir = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\video\call_h5_th"
os.makedirs(output_dir, exist_ok=True)

# 生成苹果电话铃声风格（使用sine和square波组合）
ringtone_file = os.path.join(output_dir, "iphone_ringtone.wav")

cmd = [
    "ffmpeg",
    "-f", "lavfi",
    "-i", "sine=frequency=1200:duration=0.2[s1]",
    "-f", "lavfi",
    "-i", "sine=frequency=800:duration=0.2[s2]",
    "-f", "lavfi",
    "-i", "sine=frequency=1200:duration=0.2[s3]",
    "-f", "lavfi",
    "-i", "sine=frequency=800:duration=0.2[s4]",
    "-f", "lavfi",
    "-i", "sine=frequency=0:duration=0.3[s5]",
    "-filter_complex", "[s1][s2][s3][s4][s5]concat=n=5:v=0:a=1,volume=2.0",
    "-y", ringtone_file
]

print(f"生成电话铃声: {ringtone_file}")
result = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8')

if result.returncode == 0:
    print("电话铃声生成成功！")
    
    # 替换原有的ringtone_climax.wav
    import shutil
    shutil.copy(ringtone_file, os.path.join(output_dir, "ringtone_climax.wav"))
    print("已替换ringtone_climax.wav")
else:
    print(f"生成失败: {result.stderr}")


import subprocess
import os

output_dir = r"C:\Users\10919\Desktop\AWKN-Lab\视频字幕\subtitle-tool-v2\output\video\call_h5_th"
os.makedirs(output_dir, exist_ok=True)

# 生成简单的电话铃声（双音交替
ringtone_file = os.path.join(output_dir, "ringtone_climax.wav")

# 生成1秒的铃声：800Hz + 1200Hz 交替，间隔0.2秒
cmd = [
    "ffmpeg",
    "-f", "lavfi",
    "-i", "sine=frequency=800:duration=0.2",
    "-f", "lavfi",
    "-i", "sine=frequency=1200:duration=0.2",
    "-f", "lavfi",
    "-i", "sine=frequency=800:duration=0.2",
    "-f", "lavfi",
    "-i", "sine=frequency=1200:duration=0.2",
    "-filter_complex", "[0][1][2][3]concat=n=4:v=0:a=1,volume=2.0",
    "-c:a", "pcm_s16le",
    "-ar", "44100",
    "-y", ringtone_file
]

print(f"生成电话铃声: {ringtone_file}")
result = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8')

if result.returncode == 0:
    print("电话铃声生成成功！")
else:
    print(f"生成失败，尝试更简单的方式...")
    
    # 备用方案：生成单一频率
    cmd2 = [
        "ffmpeg",
        "-f", "lavfi",
        "-i", "sine=frequency=1000:duration=1.0",
        "-c:a", "pcm_s16le",
        "-ar", "44100",
        "-y", ringtone_file
    ]
    result2 = subprocess.run(cmd2, capture_output=True, text=True, encoding='utf-8')
    if result2.returncode == 0:
        print("简单版电话铃声生成成功！")
    else:
        print(f"也失败: {result2.stderr}")

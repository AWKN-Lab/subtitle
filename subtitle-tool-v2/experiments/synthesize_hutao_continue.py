#!/usr/bin/env python3
"""继续合成剩余的胡桃台词"""
import requests
import os
import time

API_URL = "http://localhost:9882"
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(SCRIPT_DIR, "output", "tts", "hutao_full4")
os.makedirs(OUTPUT_DIR, exist_ok=True)

LINES = [
    ("d01", "胡桃", "距离中考只剩四十多天了，你们准备好迎接这场战斗了吗？"),
    ("d02", "芙宁娜", "时间不等人，但你们可不是吃素的！"),
    ("d03", "胡桃", "没错！本堂主看人的眼光准得很，你们一定行！"),
    ("d04", "芙宁娜", "我宣布，从现在起，每一分钟都要用在刀刃上！"),
    ("d05", "胡桃", "嘿嘿，不过别忘了偶尔也要喘口气，劳逸结合才能发挥最佳状态哦~"),
    ("d06", "芙宁娜", "所谓审判者，我要告诉你们，中考这道题你们一定能解！"),
    ("d07", "胡桃", "没错！想想考完后的暑假多爽啊！"),
    ("d08", "胡桃", "到时候我们请你们吃法国大餐，一起庆祝！"),
    ("d09", "芙宁娜", "好了好了，中考就在眼前，别想那么多，干就完了！"),
    ("d10", "胡桃", "没错，把每一道题都当作需要面对的挑战，用你们的智慧将它们一一征服！"),
    ("d11", "芙宁娜", "等你们胜利的消息！"),
    ("d12", "胡桃", "我们都在等你们的好消息哦~"),
    ("d13", "胡桃", "听好了，作为你们的祝福者，我们确信你们一定能创造奇迹！"),
    ("d14", "胡桃", "臧志轩、陈一诺同学，中考加油，我们看好你们！"),
    ("d15", "胡桃", "我们外国语海沧见！"),
    ("d16", "胡桃", "加油！"),
]

def wait_for_api(max_wait=120):
    for i in range(max_wait // 5):
        try:
            r = requests.get(f"{API_URL}/status", timeout=3)
            if r.status_code == 200:
                data = r.json()
                if not data.get("busy", True):
                    return True
        except:
            pass
        time.sleep(5)
    return False

def synthesize(text, voice_id, seg_id, speaker):
    print(f"[{seg_id}] {speaker}: {text}")
    resp = requests.post(f"{API_URL}/synthesize", json={
        "text": text,
        "voice_id": voice_id,
        "job_id": "hutao_full4",
        "segment_id": seg_id,
        "speaker_id": speaker
    }, timeout=600)
    data = resp.json()
    if data.get("success"):
        src = data["audio_path"]
        dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
        with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
            fdst.write(fsrc.read())
        print(f"  完成: {data['duration']:.2f}s")
        return data["duration"]
    else:
        print(f"  失败: {data.get('error')}")
        return 3.0

def main():
    print("继续合成剩余台词...")
    
    hutao_vid = "3e032e6e"  # 已克隆的胡桃 voice_id
    fulina_vid = "73b76e5c"  # 已克隆的芙宁娜 voice_id
    
    voice_map = {"胡桃": hutao_vid, "芙宁娜": fulina_vid}
    
    for seg_id, speaker, text in LINES:
        if os.path.exists(os.path.join(OUTPUT_DIR, f"{seg_id}.wav")):
            print(f"[{seg_id}] 已存在，跳过")
            continue
            
        if not wait_for_api():
            print("API 不可用")
            break
        
        vid = voice_map.get(speaker, hutao_vid)
        synthesize(text, vid, seg_id, speaker)
    
    print("完成!")

if __name__ == "__main__":
    main()
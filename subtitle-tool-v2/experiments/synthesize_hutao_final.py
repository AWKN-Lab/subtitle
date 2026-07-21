#!/usr/bin/env python3
import requests
import time
import os
import shutil

API_URL = "http://localhost:9882"
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output", "tts", "hutao_final")
os.makedirs(OUTPUT_DIR, exist_ok=True)

LINES = [
    ("d00", "胡桃", "臧志轩、陈一诺同学，你们好呀！"),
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

VOICE_MAP = {"胡桃": "0827e3a4", "芙宁娜": "5fb67f24"}

def wait_for_api(max_wait=600):
    for i in range(max_wait // 5):
        try:
            r = requests.get(f"{API_URL}/status", timeout=5)
            if r.status_code == 200:
                data = r.json()
                if not data.get("busy", True):
                    return True
                print(f"  等待API空闲... 当前: {data.get('current_job', {})}")
        except:
            pass
        time.sleep(5)
    return False

def main():
    print("=" * 60)
    print("胡桃语音合成 - 使用视频提取音频克隆的声音")
    print(f"胡桃 voice_id: {VOICE_MAP['胡桃']}")
    print(f"芙宁娜 voice_id: {VOICE_MAP['芙宁娜']}")
    print("=" * 60)

    durations = {}

    for seg_id, speaker, text in LINES:
        dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
        if os.path.exists(dst) and os.path.getsize(dst) > 1000:
            print(f"[{seg_id}] 已存在，跳过")
            continue

        if not wait_for_api():
            print("API 不可用!")
            break

        vid = VOICE_MAP.get(speaker, VOICE_MAP["胡桃"])
        print(f"[{seg_id}] {speaker}: {text}")
        start = time.time()

        try:
            resp = requests.post(f"{API_URL}/synthesize", json={
                "text": text,
                "voice_id": vid,
                "job_id": "hutao_final",
                "segment_id": seg_id,
                "speaker_id": speaker
            }, timeout=1800)

            data = resp.json()
            elapsed = time.time() - start

            if data.get("success"):
                src = data["audio_path"]
                shutil.copy2(src, dst)
                dur = data.get("duration", 0)
                durations[seg_id] = dur
                print(f"  完成: {dur:.2f}秒 (耗时{elapsed:.1f}s)")
            else:
                err = data.get("error", "未知错误")
                print(f"  失败: {err}")
                durations[seg_id] = 3.0
        except Exception as e:
            print(f"  异常: {e}")
            durations[seg_id] = 3.0

    import json
    with open(os.path.join(OUTPUT_DIR, "durations.json"), "w", encoding="utf-8") as f:
        json.dump(durations, f, ensure_ascii=False, indent=2)

    print(f"\n完成! 输出目录: {OUTPUT_DIR}")
    print(f"共生成 {len([f for f in os.listdir(OUTPUT_DIR) if f.endswith('.wav')])} 个音频文件")

if __name__ == "__main__":
    main()
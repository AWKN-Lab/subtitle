#!/usr/bin/env python3
import requests
import time
import os
import shutil

API_URL = "http://localhost:9882"
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output", "tts", "hutao_final")
os.makedirs(OUTPUT_DIR, exist_ok=True)

FULINA_LINES = [
    ("d02", "芙宁娜", "时间不等人，但你们可不是吃素的！"),
    ("d04", "芙宁娜", "我宣布，从现在起，每一分钟都要用在刀刃上！"),
    ("d06", "芙宁娜", "所谓审判者，我要告诉你们，中考这道题你们一定能解！"),
    ("d09", "芙宁娜", "好了好了，中考就在眼前，别想那么多，干就完了！"),
    ("d11", "芙宁娜", "等你们胜利的消息！"),
]

FULINA_VID = "47f095aa"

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
    print("芙宁娜语音合成 - 使用视频提取音频克隆的声音")
    print(f"芙宁娜 voice_id: {FULINA_VID}")
    print("=" * 60)

    for seg_id, speaker, text in FULINA_LINES:
        dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
        if os.path.exists(dst) and os.path.getsize(dst) > 1000:
            print(f"[{seg_id}] 已存在，跳过")
            continue

        if not wait_for_api():
            print("API 不可用!")
            break

        print(f"[{seg_id}] {speaker}: {text}")
        start = time.time()

        try:
            resp = requests.post(f"{API_URL}/synthesize", json={
                "text": text,
                "voice_id": FULINA_VID,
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
                print(f"  完成: {dur:.2f}秒 (耗时{elapsed:.1f}s)")
            else:
                err = data.get("error", "未知错误")
                print(f"  失败: {err}")
        except Exception as e:
            print(f"  异常: {e}")

    print(f"\n完成! 输出目录: {OUTPUT_DIR}")

if __name__ == "__main__":
    main()
#!/usr/bin/env python3
"""
synthesize_hutao_full.py
合成胡桃竖屏版完整17句台词
"""
import requests
import base64
import os
import json
import time
import glob

API_URL = "http://localhost:9882"
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(SCRIPT_DIR, "output", "tts", "hutao_full")
os.makedirs(OUTPUT_DIR, exist_ok=True)

HUTAO_REF = os.path.join(SCRIPT_DIR, "hutao_ref.wav")
FULINA_REF = os.path.join(SCRIPT_DIR, "fulina_ref.wav")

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

def wait_for_api(max_wait=300):
    for i in range(max_wait // 5):
        try:
            r = requests.get(f"{API_URL}/status", timeout=3)
            if r.status_code == 200:
                data = r.json()
                if not data.get("busy", True):
                    return True
                print(f"  等待API空闲... (busy={data.get('busy')})")
        except:
            print(f"  等待API启动... ({i*5}s)")
        time.sleep(5)
    return False

def clone_voice(ref_path, name):
    if not os.path.exists(ref_path):
        print(f"参考音频不存在: {ref_path}")
        return None
    with open(ref_path, "rb") as f:
        ref_b64 = base64.b64encode(f.read()).decode()
    print(f"  克隆声音: {name} ({os.path.getsize(ref_path)/1024:.1f}KB)")
    resp = requests.post(f"{API_URL}/clone-voice", json={
        "ref_audio_b64": ref_b64,
        "voice_name": name,
        "prompt_text": ""
    }, timeout=30)
    data = resp.json()
    if data.get("success"):
        print(f"  克隆成功: voice_id={data['voice_id']}")
        return data["voice_id"]
    else:
        print(f"  克隆失败: {data}")
        return None

def synthesize(text, voice_id, seg_id, speaker):
    print(f"  [{seg_id}] 合成: {text[:30]}...")
    for attempt in range(3):
        try:
            resp = requests.post(f"{API_URL}/synthesize", json={
                "text": text,
                "voice_id": voice_id,
                "job_id": "hutao_full",
                "segment_id": seg_id,
                "speaker_id": speaker
            }, timeout=600)
            data = resp.json()
            if data.get("success"):
                src = data["audio_path"]
                dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
                with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
                    fdst.write(fsrc.read())
                print(f"  [{seg_id}] 完成: {data['duration']:.2f}s -> {dst}")
                return data["duration"]
            else:
                print(f"  [{seg_id}] 失败: {data.get('error')}, 重试 {attempt+1}/3")
                time.sleep(10)
        except requests.exceptions.Timeout:
            print(f"  [{seg_id}] 超时, 重试 {attempt+1}/3")
            time.sleep(10)
        except Exception as e:
            print(f"  [{seg_id}] 异常: {e}, 重试 {attempt+1}/3")
            time.sleep(10)
    return None

def main():
    print("=" * 60)
    print("胡桃竖屏版完整台词合成")
    print(f"共 {len(LINES)} 句")
    print("=" * 60)

    print("\n[0] 等待 TTS API...")
    if not wait_for_api():
        print("TTS API 不可用!")
        return

    print("\n[1] 克隆声音...")
    hutao_vid = clone_voice(HUTAO_REF, "胡桃")
    fulina_vid = clone_voice(FULINA_REF, "芙宁娜")

    if not hutao_vid:
        print("胡桃声音克隆失败!")
        return
    if not fulina_vid:
        print("芙宁娜声音克隆失败，尝试使用已有声音...")
        try:
            r = requests.get(f"{API_URL}/voices", timeout=5)
            voices = r.json().get("voices", [])
            for v in voices:
                if "芙宁娜" in v.get("name", "") or "fulina" in v.get("name", "").lower():
                    fulina_vid = v["id"]
                    print(f"  使用已有芙宁娜声音: {fulina_vid}")
                    break
        except:
            pass
        if not fulina_vid:
            print("无法获取芙宁娜声音，所有台词用胡桃声替代")
            fulina_vid = hutao_vid

    voice_map = {"胡桃": hutao_vid, "芙宁娜": fulina_vid}

    print(f"\n[2] 开始合成 {len(LINES)} 句台词...")
    durations = {}
    for seg_id, speaker, text in LINES:
        vid = voice_map.get(speaker, hutao_vid)
        dur = synthesize(text, vid, seg_id, speaker)
        if dur:
            durations[seg_id] = dur
        else:
            print(f"  [{seg_id}] 合成失败，使用默认3秒")
            durations[seg_id] = 3.0
        if not wait_for_api(max_wait=60):
            print("API 长时间不可用，停止合成")
            break

    with open(os.path.join(OUTPUT_DIR, "durations.json"), "w", encoding="utf-8") as f:
        json.dump(durations, f, ensure_ascii=False, indent=2)

    total = sum(durations.values())
    print(f"\n完成! 总时长: {total:.2f}s")
    print(f"输出目录: {OUTPUT_DIR}")

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
synthesize_hutao_optimized.py
优化版胡桃语音合成脚本
使用更好的克隆参数提高声音相似度
"""
import requests
import base64
import os
import json
import time

API_URL = "http://localhost:9882"
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(SCRIPT_DIR, "output", "tts", "hutao_optimized")
os.makedirs(OUTPUT_DIR, exist_ok=True)

HUTAO_REF = os.path.join(SCRIPT_DIR, "hutao_ref_new.wav")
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
                print(f"API 繁忙中... 当前任务: {data.get('current_job', {})}")
        except Exception as e:
            print(f"检查API状态失败: {e}")
        time.sleep(5)
    return False

def clone_voice_optimized(ref_path, name, prompt_text=""):
    if not os.path.exists(ref_path):
        print(f"参考音频不存在: {ref_path}")
        return None
    
    file_size = os.path.getsize(ref_path)
    print(f"\n开始克隆声音: {name}")
    print(f"参考音频: {os.path.basename(ref_path)} ({file_size/1024:.1f}KB)")
    
    with open(ref_path, "rb") as f:
        ref_b64 = base64.b64encode(f.read()).decode()
    
    if not prompt_text:
        prompt_text = "你好呀！我是往生堂第七十七代堂主胡桃！"
    
    print(f"提示文本: {prompt_text}")
    
    resp = requests.post(f"{API_URL}/clone-voice", json={
        "ref_audio_b64": ref_b64,
        "voice_name": name,
        "prompt_text": prompt_text,
        "language": "zh",
        "max_clone_time": 30
    }, timeout=60)
    
    data = resp.json()
    if data.get("success"):
        print(f"克隆成功! voice_id = {data['voice_id']}")
        return data["voice_id"]
    else:
        print(f"克隆失败: {data.get('error', str(data))}")
        return None

def synthesize(text, voice_id, seg_id, speaker):
    print(f"\n[{seg_id}] {speaker}: {text}")
    resp = requests.post(f"{API_URL}/synthesize", json={
        "text": text,
        "voice_id": voice_id,
        "job_id": "hutao_optimized",
        "segment_id": seg_id,
        "speaker_id": speaker,
        "language": "zh",
        "speed": 1.0
    }, timeout=600)
    data = resp.json()
    if data.get("success"):
        src = data["audio_path"]
        dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
        with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
            fdst.write(fsrc.read())
        print(f"  ✓ 完成: {data['duration']:.2f}秒")
        return data["duration"]
    else:
        print(f"  ✗ 失败: {data.get('error', str(data))}")
        return 3.0

def main():
    print("=" * 60)
    print("胡桃语音合成优化版")
    print("使用更好的克隆参数提高声音相似度")
    print("=" * 60)
    
    if not wait_for_api():
        print("错误: TTS API 不可用!")
        return

    hutao_prompt = "你好呀！我是往生堂第七十七代堂主胡桃！嘿嘿~"
    hutao_vid = clone_voice_optimized(HUTAO_REF, "胡桃_优化版", hutao_prompt)
    if not hutao_vid:
        print("错误: 胡桃声音克隆失败!")
        return
    
    fulina_prompt = "我乃芙宁娜，掌管水之国度的神明！"
    fulina_vid = clone_voice_optimized(FULINA_REF, "芙宁娜_优化版", fulina_prompt)
    if not fulina_vid:
        print("警告: 芙宁娜声音克隆失败，将使用胡桃声音替代")
        fulina_vid = hutao_vid
    
    voice_map = {"胡桃": hutao_vid, "芙宁娜": fulina_vid}
    durations = {}
    
    print("\n" + "=" * 60)
    print("开始合成台词...")
    print("=" * 60)
    
    for seg_id, speaker, text in LINES:
        if not wait_for_api(max_wait=120):
            print("API 不可用，暂停合成")
            break
        
        vid = voice_map.get(speaker, hutao_vid)
        dur = synthesize(text, vid, seg_id, speaker)
        durations[seg_id] = dur
    
    with open(os.path.join(OUTPUT_DIR, "durations.json"), "w", encoding="utf-8") as f:
        json.dump(durations, f, ensure_ascii=False, indent=2)
    
    with open(os.path.join(OUTPUT_DIR, "voice_ids.txt"), "w", encoding="utf-8") as f:
        f.write(f"胡桃 voice_id: {hutao_vid}\n")
        f.write(f"芙宁娜 voice_id: {fulina_vid}\n")
    
    print(f"\n" + "=" * 60)
    print(f"完成! 输出目录: {OUTPUT_DIR}")
    print("=" * 60)

if __name__ == "__main__":
    main()
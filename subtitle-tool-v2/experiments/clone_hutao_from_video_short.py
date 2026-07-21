#!/usr/bin/env python3
"""
clone_hutao_from_video_short.py
使用从视频中截取的短片段进行声音克隆（避免OOM）
"""
import requests
import base64
import os
import time
import json

API_URL = "http://localhost:9882"
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(SCRIPT_DIR, "output", "tts", "test_hutao_video")
os.makedirs(OUTPUT_DIR, exist_ok=True)

REF_FILES = [
    ("hutao_video_15s.wav", "胡桃_视频0-15s", "嘿嘿~大家好呀！"),
    ("hutao_video_10-25s.wav", "胡桃_视频10-25s", "嘿嘿~大家好呀！"),
    ("hutao_video_25-40s.wav", "胡桃_视频25-40s", "嘿嘿~大家好呀！"),
    ("hutao_video_40-55s.wav", "胡桃_视频40-55s", "嘿嘿~大家好呀！"),
    ("hutao_video_55-70s.wav", "胡桃_视频55-70s", "嘿嘿~大家好呀！"),
]

TEST_TEXT = "臧志轩、陈一诺同学，你们好呀！距离中考只剩四十多天了，你们准备好迎接这场战斗了吗？"

def wait_for_api(max_wait=300):
    for i in range(max_wait // 5):
        try:
            r = requests.get(f"{API_URL}/status", timeout=5)
            if r.status_code == 200:
                data = r.json()
                if not data.get("busy", True):
                    return True
        except:
            pass
        time.sleep(5)
    return False

def clone_voice(ref_path, name, prompt_text):
    file_size = os.path.getsize(ref_path)
    print(f"\n克隆: {name} ({file_size/1024:.1f}KB)")
    
    with open(ref_path, "rb") as f:
        ref_b64 = base64.b64encode(f.read()).decode()
    
    resp = requests.post(f"{API_URL}/clone-voice", json={
        "ref_audio_b64": ref_b64,
        "voice_name": name,
        "prompt_text": prompt_text,
    }, timeout=120)
    
    data = resp.json()
    if data.get("success"):
        print(f"  成功! voice_id = {data['voice_id']}")
        return data["voice_id"]
    else:
        print(f"  失败: {data.get('error', str(data))}")
        return None

def test_synthesize(text, voice_id, seg_id):
    print(f"  测试合成: {text[:30]}...")
    resp = requests.post(f"{API_URL}/synthesize", json={
        "text": text,
        "voice_id": voice_id,
        "job_id": "test_hutao_video",
        "segment_id": seg_id,
        "speaker_id": "胡桃",
    }, timeout=600)
    
    data = resp.json()
    if data.get("success"):
        src = data["audio_path"]
        dst = os.path.join(OUTPUT_DIR, f"{seg_id}.wav")
        with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
            fdst.write(fsrc.read())
        print(f"  完成: {data['duration']:.2f}秒 -> {dst}")
        return data["duration"]
    else:
        print(f"  失败: {data.get('error')}")
        return None

def main():
    print("=" * 60)
    print("使用视频短片段克隆胡桃声音")
    print("=" * 60)
    
    results = {}
    
    for ref_file, voice_name, prompt_text in REF_FILES:
        ref_path = os.path.join(SCRIPT_DIR, ref_file)
        if not os.path.exists(ref_path):
            print(f"\n跳过 {ref_file} (不存在)")
            continue
        
        if not wait_for_api():
            print("API 不可用!")
            break
        
        vid = clone_voice(ref_path, voice_name, prompt_text)
        if vid:
            results[voice_name] = {
                "voice_id": vid,
                "ref_file": ref_file,
            }
            
            if not wait_for_api():
                print("API 不可用!")
                break
            
            test_synthesize(TEST_TEXT, vid, f"test_{voice_name}")
    
    print("\n" + "=" * 60)
    print("克隆结果汇总:")
    for name, info in results.items():
        print(f"  {name}: voice_id = {info['voice_id']} (来源: {info['ref_file']})")
    print("=" * 60)
    
    with open(os.path.join(SCRIPT_DIR, "hutao_video_clone_results.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)

if __name__ == "__main__":
    main()
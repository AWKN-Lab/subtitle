#!/usr/bin/env python3
"""
clone_hutao_from_video.py
使用从视频中提取的胡桃音频进行声音克隆
"""
import requests
import base64
import os
import time

API_URL = "http://localhost:9882"
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

REF_FILES = [
    ("hutao_from_video_hq.wav", "胡桃_视频原声", "嘿嘿~大家好呀！我是往生堂第七十七代堂主胡桃！"),
    ("hutao_from_video_denoised.wav", "胡桃_视频降噪", "嘿嘿~大家好呀！我是往生堂第七十七代堂主胡桃！"),
    ("hutao_from_video.wav", "胡桃_视频16k", "嘿嘿~大家好呀！我是往生堂第七十七代堂主胡桃！"),
]

def wait_for_api(max_wait=300):
    for i in range(max_wait // 5):
        try:
            r = requests.get(f"{API_URL}/status", timeout=5)
            if r.status_code == 200:
                data = r.json()
                if not data.get("busy", True):
                    return True
                print(f"  API繁忙: {data.get('current_job', {})}")
        except Exception as e:
            print(f"  检查失败: {e}")
        time.sleep(5)
    return False

def clone_voice(ref_path, name, prompt_text):
    if not os.path.exists(ref_path):
        print(f"参考音频不存在: {ref_path}")
        return None
    
    file_size = os.path.getsize(ref_path)
    print(f"\n克隆: {name}")
    print(f"  文件: {os.path.basename(ref_path)} ({file_size/1024:.1f}KB)")
    print(f"  提示: {prompt_text}")
    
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

def test_synthesize(text, voice_id, seg_id, output_dir):
    print(f"\n测试合成: {text[:30]}...")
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
        dst = os.path.join(output_dir, f"{seg_id}.wav")
        with open(src, "rb") as fsrc, open(dst, "wb") as fdst:
            fdst.write(fsrc.read())
        print(f"  完成: {data['duration']:.2f}秒 -> {dst}")
        return True
    else:
        print(f"  失败: {data.get('error')}")
        return False

def main():
    print("=" * 60)
    print("从视频中提取的胡桃音频进行声音克隆")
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
            
            test_dir = os.path.join(SCRIPT_DIR, "output", "tts", "test_hutao_video")
            os.makedirs(test_dir, exist_ok=True)
            test_synthesize("嘿嘿~大家好呀！我是往生堂第七十七代堂主胡桃！", vid, f"test_{voice_name}", test_dir)
    
    print("\n" + "=" * 60)
    print("克隆结果汇总:")
    for name, info in results.items():
        print(f"  {name}: voice_id = {info['voice_id']} (来源: {info['ref_file']})")
    print("=" * 60)
    
    with open(os.path.join(SCRIPT_DIR, "hutao_video_clone_results.json"), "w", encoding="utf-8") as f:
        import json
        json.dump(results, f, ensure_ascii=False, indent=2)

if __name__ == "__main__":
    main()
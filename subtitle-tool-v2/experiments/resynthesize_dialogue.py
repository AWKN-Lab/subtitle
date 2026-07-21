#!/usr/bin/env python3
"""重新合成 d01-d11 对话段落 - 正确流程：先克隆再合成"""
import sys
import os
import base64
import requests
import time

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts"

# 角色参考音频
REF_AUDIO = {
    "芙宁娜": ("947c045b", "output/tts/ref_947c045b.wav"),
    "胡桃": ("984ad926", "output/tts/ref_984ad926.wav"),
}

# 11段对话内容
DIALOGUES = [
    ("d01", "芙宁娜", "一诺、志轩，距离中考只剩五十天了！"),
    ("d02", "胡桃", "嗯嗯~时间不等人，但你俩可不是吃素的！"),
    ("d03", "芙宁娜", "我宣布：从现在起，每一分钟都要用在刀刃上！"),
    ("d04", "胡桃", "对对~不过别忘了偶尔也要喘口气哦..."),
    ("d05", "芙宁娜", "作为审判者，我要告诉你们——中考这道题，你们一定能解！"),
    ("d06", "胡桃", "没错！想想考完后的暑假，多爽啊！"),
    ("d07", "芙宁娜", "到时候我会亲自为你们的胜利干杯！"),
    ("d08", "胡桃", "好了好了，中考就在眼前，别想那么多，干就完了！"),
    ("d09", "芙宁娜", "没错，把每一道题都当作审判对象，用你的智慧将它们一一击败！"),
    ("d10", "胡桃", "等你们胜利的消息，胡桃姐姐我等你们请客！"),
    ("d11", "芙宁娜", "作为芙宁娜大人，我确信你们一定能创造奇迹！"),
]

def clone_voice(role, voice_id, audio_path, voice_name):
    """克隆声音"""
    print(f"正在克隆 {voice_name}...")
    with open(audio_path, "rb") as f:
        audio_b64 = base64.b64encode(f.read()).decode()

    resp = requests.post(f"{BASE_URL}/clone-voice", json={
        "ref_audio_b64": audio_b64,
        "voice_name": voice_name,
    }, timeout=60)
    result = resp.json()
    if result.get("success"):
        print(f"✅ 克隆成功: voice_id={result['voice_id']}")
        return result["voice_id"]
    else:
        print(f"❌ 克隆失败: {result}")
        return None

def synthesize(text, voice_id, output_filename):
    """合成单段"""
    output_path = f"{OUTPUT_DIR}/{output_filename}"
    print(f"正在合成 [{output_filename}]: {text[:30]}...")
    print("⏳ 注意: 合成可能需要 10-15 分钟")

    req_data = {"text": text, "voice_id": voice_id}
    resp = requests.post(f"{BASE_URL}/synthesize", json=req_data, timeout=1200)

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with open(output_path, "wb") as f:
        f.write(resp.content)

    size = os.path.getsize(output_path)
    print(f"✅ 合成成功: {output_path}")
    print(f"   大小: {size} bytes")
    return output_path

def main():
    # Step 1: Clone voices
    print("="*60)
    print("Step 1: 克隆声音")
    print("="*60)

    cloned_ids = {}
    for role, (orig_id, audio_path) in REF_AUDIO.items():
        if not os.path.exists(audio_path):
            print(f"⚠️ 参考音频不存在: {audio_path}")
            continue
        result = clone_voice(role, orig_id, audio_path, role)
        if result:
            cloned_ids[role] = result
        time.sleep(2)

    if not cloned_ids:
        print("❌ 没有克隆成功的声音，无法继续")
        return

    # Step 2: Synthesize dialogues
    print("\n" + "="*60)
    print("Step 2: 合成对话")
    print("="*60)

    results = []
    for seg_name, role, text in DIALOGUES:
        if role not in cloned_ids:
            print(f"⚠️ {role} 未克隆，跳过 {seg_name}")
            continue
        voice_id = cloned_ids[role]
        output_filename = f"{seg_name}_{role}.wav"
        try:
            result = synthesize(text, voice_id, output_filename)
            results.append(result)
        except Exception as e:
            print(f"❌ {seg_name} 合成失败: {e}")
        time.sleep(2)  # Avoid overwhelming the service

    print(f"\n完成! 成功 {len(results)}/{len(DIALOGUES)} 段")

    # Step 3: Merge all valid files
    print("\n" + "="*60)
    print("Step 3: 合并音频")
    print("="*60)

    try:
        import wave
        valid_files = [f for f in results if os.path.exists(f) and os.path.getsize(f) > 1000]
        if valid_files:
            output_merge = f"{OUTPUT_DIR}/dialogue_merged.wav"
            with wave.open(output_merge, "wb") as out_wav:
                with wave.open(valid_files[0], "rb") as first:
                    out_wav.setparams(first.getparams())
                    out_wav.writeframes(first.readframes(first.getnframes()))
                for f in valid_files[1:]:
                    with wave.open(f, "rb") as inp:
                        out_wav.writeframes(inp.readframes(inp.getnframes()))
            print(f"✅ 合并完成: {output_merge}")
            print(f"   大小: {os.path.getsize(output_merge)} bytes")
        else:
            print("⚠️ 没有有效的音频文件可合并")
    except Exception as e:
        print(f"⚠️ 合并失败: {e}")

if __name__ == "__main__":
    main()
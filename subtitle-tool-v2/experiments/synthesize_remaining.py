#!/usr/bin/env python3
"""逐段合成 - 每段独立请求，更稳定"""
import base64
import requests
import time
import os

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts"

REF_AUDIO = {
    "芙宁娜": "output/tts/ref_947c045b.wav",
    "胡桃": "output/tts/ref_984ad926.wav",
}

DIALOGUES = [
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

def synthesize(text, ref_path, output_path, max_retries=3):
    """合成单段音频，带重试"""
    for attempt in range(max_retries):
        try:
            with open(ref_path, "rb") as f:
                audio_b64 = base64.b64encode(f.read()).decode()

            resp = requests.post(
                f"{BASE_URL}/synthesize",
                json={"text": text, "ref_audio_b64": audio_b64},
                timeout=600
            )

            with open(output_path, "wb") as f:
                f.write(resp.content)

            size = os.path.getsize(output_path)
            if size > 1000:  # 有效音频
                print(f"✅ {os.path.basename(output_path)}: {size} bytes")
                return True
            else:
                print(f"❌ {os.path.basename(output_path)}: 文件过小 ({size} bytes)")
                if attempt < max_retries - 1:
                    print(f"   重试中... ({attempt + 2}/{max_retries})")
                    time.sleep(5)

        except Exception as e:
            print(f"❌ 错误: {e}")
            if attempt < max_retries - 1:
                print(f"   重试中... ({attempt + 2}/{max_retries})")
                time.sleep(5)

    return False

def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    results = []

    for seg_name, role, text in DIALOGUES:
        ref_path = REF_AUDIO.get(role)
        if not ref_path or not os.path.exists(ref_path):
            print(f"⚠️ 参考音频不存在: {ref_path}")
            continue

        output_file = f"{seg_name}_{role}.wav"
        output_path = f"{OUTPUT_DIR}/{output_file}"

        print(f"\n[{seg_name}] {role}: {text[:25]}...")
        if synthesize(text, ref_path, output_path):
            results.append(output_path)
        else:
            print(f"❌ {seg_name} 合成失败")

        time.sleep(3)  # 间隔避免服务过载

    print(f"\n{'='*60}")
    print(f"完成! 成功 {len(results)}/{len(DIALOGUES)} 段")

if __name__ == "__main__":
    main()
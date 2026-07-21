#!/usr/bin/env python3
"""
使用克隆声音ID合成对话 - v2
- JSON 解析 /synthesize 返回结果
- WAV 校验
- 重试 + 指数退避
- manifest.json 续跑
"""
import base64
import json
import os
import time
import wave
import requests

BASE_URL = "http://localhost:9882"
OUTPUT_DIR = "output/tts"
JOB_ID = "dialogue_v2"
MANIFEST_PATH = os.path.join(OUTPUT_DIR, JOB_ID, "manifest.json")

VOICE_IDS = {
    "芙宁娜": "2e7bcaf8",
    "胡桃": "722beaa3",
}

DIALOGUES = [
    ("d01", "芙宁娜", "距离中考只剩50天了！你们准备好了吗？"),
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


def is_valid_wav(path: str) -> tuple:
    if not path:
        return False, "audio_path 为空"
    if not os.path.exists(path):
        return False, f"文件不存在: {path}"
    size = os.path.getsize(path)
    if size < 1024:
        return False, f"文件过小，可能是错误 JSON: {size} bytes"
    try:
        with wave.open(path, "rb") as wf:
            duration = wf.getnframes() / float(wf.getframerate())
        if duration <= 0:
            return False, "WAV 时长异常"
    except Exception as e:
        return False, f"WAV 读取失败: {e}"
    return True, ""


def load_manifest():
    if os.path.exists(MANIFEST_PATH):
        with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"job_id": JOB_ID, "created_at": time.strftime("%Y-%m-%d"), "segments": []}


def save_manifest(manifest):
    os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)


def get_segment_status(manifest, seg_id):
    for seg in manifest["segments"]:
        if seg["id"] == seg_id:
            return seg
    return None


def clone_voice(role, ref_path):
    print(f"正在克隆 {role}...")
    with open(ref_path, "rb") as f:
        audio_b64 = base64.b64encode(f.read()).decode()

    resp = requests.post(
        f"{BASE_URL}/clone-voice",
        json={"ref_audio_b64": audio_b64, "voice_name": role},
        timeout=120
    )
    data = resp.json()
    if data.get("success"):
        print(f"  {role} 克隆成功: {data['voice_id']}")
        return data["voice_id"]
    else:
        print(f"  {role} 克隆失败: {data}")
        return None


def synthesize_segment(seg_id, speaker, text, voice_id, max_retries=3):
    payload = {
        "text": text,
        "voice_id": voice_id,
        "job_id": JOB_ID,
        "segment_id": seg_id,
        "speaker_id": speaker,
    }

    for attempt in range(1, max_retries + 1):
        try:
            print(f"  [{seg_id}] {speaker}: {text[:25]}... (第{attempt}/{max_retries}次)")
            resp = requests.post(
                f"{BASE_URL}/synthesize",
                json=payload,
                timeout=1800,
            )

            if resp.status_code != 200:
                raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:300]}")

            data = resp.json()

            if not data.get("success"):
                raise RuntimeError(data.get("error", "服务返回 success=false"))

            audio_path = data.get("audio_path", "")
            ok, err = is_valid_wav(audio_path)
            if not ok:
                raise RuntimeError(err)

            print(f"  [{seg_id}] OK: {data['file_size']} bytes, {data['duration']:.2f}s")
            return {
                "success": True,
                "audio_path": audio_path,
                "file_size": data.get("file_size"),
                "duration": data.get("duration"),
            }

        except Exception as e:
            print(f"  [{seg_id}] 失败: {e}")
            if attempt >= max_retries:
                return {"success": False, "audio_path": "", "error": str(e)}
            time.sleep(3 * attempt)

    return {"success": False, "audio_path": "", "error": "未知失败"}


def merge_wavs(audio_paths, output_path):
    valid = [p for p in audio_paths if os.path.exists(p) and os.path.getsize(p) > 1024]
    if not valid:
        print("没有有效的 WAV 文件可合并")
        return False

    try:
        with wave.open(output_path, "wb") as out_wav:
            with wave.open(valid[0], "rb") as first:
                out_wav.setparams(first.getparams())
                out_wav.writeframes(first.readframes(first.getnframes()))
            for f in valid[1:]:
                with wave.open(f, "rb") as inp:
                    out_wav.writeframes(inp.readframes(inp.getnframes()))
        print(f"合并完成: {output_path} ({os.path.getsize(output_path)} bytes)")
        return True
    except Exception as e:
        print(f"合并失败: {e}")
        return False


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    print("=" * 60)
    print("合成对话 (manifest 续跑)")
    print(f"芙宁娜 voice_id: {VOICE_IDS['芙宁娜']}")
    print(f"胡桃 voice_id: {VOICE_IDS['胡桃']}")
    print("=" * 60)

    manifest = load_manifest()
    success_count = 0

    for seg_name, role, text in DIALOGUES:
        if role not in VOICE_IDS:
            print(f"  {role} 未注册，跳过 {seg_name}")
            continue

        existing = get_segment_status(manifest, seg_name)
        if existing and existing.get("status") == "success":
            ok, _ = is_valid_wav(existing.get("audio_path", ""))
            if ok:
                print(f"  [{seg_name}] 已成功，跳过")
                success_count += 1
                continue

        result = synthesize_segment(seg_name, role, text, VOICE_IDS[role])

        seg_entry = {
            "id": seg_name,
            "speaker": role,
            "text": text,
            "status": "success" if result["success"] else "failed",
            "audio_path": result.get("audio_path", ""),
            "file_size": result.get("file_size", 0),
            "duration": result.get("duration", 0),
            "error": result.get("error", ""),
        }

        if existing:
            idx = manifest["segments"].index(existing)
            manifest["segments"][idx] = seg_entry
        else:
            manifest["segments"].append(seg_entry)

        save_manifest(manifest)

        if result["success"]:
            success_count += 1

        time.sleep(3)

    print(f"\n完成! 成功 {success_count}/{len(DIALOGUES)} 段")

    # Step 3: Merge
    audio_paths = []
    for seg in manifest["segments"]:
        if seg.get("status") == "success" and seg.get("audio_path"):
            audio_paths.append(seg["audio_path"])

    if audio_paths:
        print("\n" + "=" * 60)
        print("合并音频")
        print("=" * 60)
        merge_output = os.path.join(OUTPUT_DIR, "dialogue_merged.wav")
        merge_wavs(audio_paths, merge_output)


if __name__ == "__main__":
    main()

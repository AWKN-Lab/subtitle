#!/usr/bin/env python3
"""
芙宁娜来电视频合成脚本
多帧 Ken Burns + 转场 + 来电 UI + 字幕 + 音频
"""
import subprocess
import json
import os
import wave

OUTPUT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(OUTPUT_DIR, "output", "video")
TTS_DIR = os.path.join(OUTPUT_DIR, "output", "tts")

FRAMES = [
    {"file": "image_0_Furina_f_20260505_092215.jpg", "effect": "zoom_in"},
    {"file": "image_1_Furina_f_20260505_092216.jpg", "effect": "pan_right"},
    {"file": "image_2_Furina_f_20260505_092216.jpg", "effect": "zoom_out"},
    {"file": "image_3_Furina_f_20260505_092217.jpg", "effect": "pan_left"},
]

CALL_UI = "image_0_Smartpho_20260505_092244.jpg"
AUDIO_PATH = os.path.join(TTS_DIR, "dialogue_merged.wav")
MANIFEST_PATH = os.path.join(TTS_DIR, "dialogue_v2", "manifest.json")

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

FPS = 30
WIDTH = 1080
HEIGHT = 1920
TRANSITION_FRAMES = 15


def get_audio_duration():
    with wave.open(AUDIO_PATH, "rb") as wf:
        return wf.getnframes() / float(wf.getframerate())


def get_segment_durations():
    if not os.path.exists(MANIFEST_PATH):
        return None
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    durations = {}
    for seg in manifest["segments"]:
        if seg.get("status") == "success" and seg.get("duration", 0) > 0:
            durations[seg["id"]] = seg["duration"]
    return durations


def build_kf_effect(effect, dur_frames):
    if effect == "zoom_in":
        return f"zoompan=z='min(zoom+0.0006,1.4)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={dur_frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"
    elif effect == "zoom_out":
        return f"zoompan=z='if(eq(on,1),1.4,max(zoom-0.0006,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={dur_frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"
    elif effect == "pan_right":
        return f"zoompan=z='1.2':x='min(x+1,iw-iw/zoom)':y='ih/2-(ih/zoom/2)':d={dur_frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"
    elif effect == "pan_left":
        return f"zoompan=z='1.2':x='max(x-1,0)':y='ih/2-(ih/zoom/2)':d={dur_frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"
    return f"zoompan=z='1.0':d={dur_frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"


def generate_frame_video(frame_info, duration, output_path):
    img_path = os.path.join(VIDEO_DIR, frame_info["file"])
    dur_frames = int(duration * FPS)
    vf = build_kf_effect(frame_info["effect"], dur_frames)

    cmd = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", img_path,
        "-vf", vf,
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-t", str(duration), "-r", str(FPS),
        "-preset", "medium",
        output_path
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def concat_with_transitions(segment_videos, output_path):
    filter_parts = []
    inputs = []
    for i, sv in enumerate(segment_videos):
        inputs.extend(["-i", sv])

    n = len(segment_videos)
    filter_str = ""
    for i in range(n):
        filter_str += f"[{i}:v]setpts=PTS-STARTPTS[v{i}];"

    xfade_parts = []
    if n == 1:
        filter_str = f"[0:v]copy[vout]"
    else:
        prev = "v0"
        for i in range(1, n):
            offset = i * (int(get_audio_duration() / n)) - TRANSITION_FRAMES / FPS * i
            offset = max(offset, 0.5)
            out_label = f"v{i}" if i < n - 1 else "vout"
            filter_str += f"[{prev}][v{i}]xfade=transition=fade:duration={TRANSITION_FRAMES / FPS}:offset={offset}[{out_label}];"
            prev = out_label
        filter_str = filter_str.rstrip(";")

    cmd = ["ffmpeg", "-y"]
    cmd.extend(inputs)
    cmd.extend(["-filter_complex", filter_str, "-map", "[vout]",
                 "-c:v", "libx264", "-pix_fmt", "yuv420p",
                 "-preset", "medium", output_path])
    subprocess.run(cmd, check=True, capture_output=True)


def overlay_call_ui(video_path, ui_path, output_path, duration):
    cmd = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-loop", "1", "-i", ui_path,
        "-filter_complex",
        f"[1:v]scale={WIDTH}:{HEIGHT},format=rgba,colorchannelmixer=aa=0.55[ui];"
        f"[0:v][ui]overlay=0:0:enable='between(t,0,4)'[vout]",
        "-map", "[vout]",
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-t", str(duration),
        "-preset", "medium",
        output_path
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def add_subtitles(video_path, output_path, duration):
    seg_durations = get_segment_durations()
    if not seg_durations:
        print("No manifest, skipping subtitles")
        import shutil
        shutil.copy2(video_path, output_path)
        return

    srt_path = os.path.join(VIDEO_DIR, "subtitles.srt")
    t = 0
    srt_entries = []
    for i, (seg_id, speaker, text) in enumerate(DIALOGUES):
        dur = seg_durations.get(seg_id, 3.0)
        start = t
        end = t + dur
        start_h, start_m = int(start // 3600), int(start % 3600 // 60)
        start_s, start_ms = int(start % 60), int((start % 1) * 1000)
        end_h, end_m = int(end // 3600), int(end % 3600 // 60)
        end_s, end_ms = int(end % 60), int((end % 1) * 1000)
        srt_entries.append(
            f"{i+1}\n"
            f"{start_h:02d}:{start_m:02d}:{start_s:02d},{start_ms:03d} --> "
            f"{end_h:02d}:{end_m:02d}:{end_s:02d},{end_ms:03d}\n"
            f"{speaker}: {text}\n"
        )
        t = end

    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(srt_entries))

    srt_escaped = srt_path.replace("\\", "/").replace(":", "\\:")
    cmd = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-vf", f"subtitles='{srt_escaped}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Alignment=2,MarginV=80'",
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-t", str(duration),
        "-preset", "medium",
        output_path
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def merge_audio(video_path, audio_path, output_path):
    cmd = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-i", audio_path,
        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
        "-shortest",
        output_path
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def main():
    total_duration = get_audio_duration()
    print(f"音频总时长: {total_duration:.1f}s")

    n_frames = len(FRAMES)
    frame_duration = total_duration / n_frames
    print(f"每帧时长: {frame_duration:.1f}s")

    print("\n=== Step 1: 生成各帧视频 ===")
    segment_videos = []
    for i, frame_info in enumerate(FRAMES):
        out = os.path.join(VIDEO_DIR, f"frame_{i}.mp4")
        print(f"  生成 frame_{i}: {frame_info['file']} ({frame_info['effect']}, {frame_duration:.1f}s)")
        generate_frame_video(frame_info, frame_duration, out)
        segment_videos.append(out)

    print("\n=== Step 2: 合并 + 转场 ===")
    concat_path = os.path.join(VIDEO_DIR, "concat_raw.mp4")
    concat_with_transitions(segment_videos, concat_path)
    print(f"  合并完成: {concat_path}")

    print("\n=== Step 3: 叠加来电 UI ===")
    ui_path = os.path.join(VIDEO_DIR, CALL_UI)
    ui_overlay_path = os.path.join(VIDEO_DIR, "with_call_ui.mp4")
    overlay_call_ui(concat_path, ui_path, ui_overlay_path, total_duration)
    print(f"  来电 UI 叠加完成: {ui_overlay_path}")

    print("\n=== Step 4: 添加字幕 ===")
    subtitle_path = os.path.join(VIDEO_DIR, "with_subtitles.mp4")
    add_subtitles(ui_overlay_path, subtitle_path, total_duration)
    print(f"  字幕添加完成: {subtitle_path}")

    print("\n=== Step 5: 合并音频 ===")
    final_path = os.path.join(VIDEO_DIR, "furina_calling_pro.mp4")
    merge_audio(subtitle_path, AUDIO_PATH, final_path)
    print(f"  最终视频: {final_path}")

    size_mb = os.path.getsize(final_path) / 1024 / 1024
    print(f"\n完成! 文件大小: {size_mb:.1f} MB")


if __name__ == "__main__":
    main()

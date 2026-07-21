import os
import time
from pathlib import Path

import requests

API_KEY = os.getenv("MINIMAX_API_KEY")
OUTPUT_DIR = Path(os.getenv("BGM_OUTPUT_DIR", "output/bgm")).expanduser()
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

RETRY_BGMS = [
    ('bgm_dark_factory.wav', 'Dark industrial, oppressive atmosphere, Victorian era child labor, somber low strings, factory smoke, gloom'),
    ('bgm_xinhai_theater.wav', 'Chinese opera theater, mystical traditional Chinese, time portal ancient, guzheng and erhu, classical'),
    ('bgm_wuxu_coup.wav', 'Dramatic coup, tragic downfall of reform, dark orchestral Chinese, betrayal drama, somber traditional'),
]


def generate_bgm(prompt: str, filename: str) -> bool:
    filepath = OUTPUT_DIR / filename
    if filepath.exists() and filepath.stat().st_size > 100000:
        print(f"Skip: {filename}")
        return True

    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
    payload = {
        "model": "music-2.6",
        "prompt": prompt,
        "is_instrumental": True,
        "output_format": "url",
        "audio_setting": {"sample_rate": 44100, "bitrate": 256000, "format": "mp3"},
    }

    try:
        response = requests.post(
            "https://api.minimaxi.com/v1/music_generation",
            headers=headers,
            json=payload,
            timeout=300,
        )
        response.raise_for_status()
        result = response.json()
        if result.get("base_resp", {}).get("status_code") != 0:
            print(f"  Failed: {str(result)[:160]}")
            return False

        audio_url = result.get("data", {}).get("audio")
        if not audio_url:
            print("  Failed: response missing audio URL")
            return False

        audio_response = requests.get(audio_url, timeout=120)
        audio_response.raise_for_status()
        filepath.write_bytes(audio_response.content)
        print(f"  OK: {filename} ({len(audio_response.content)} bytes)")
        return True
    except Exception as exc:
        print(f"  Error: {type(exc).__name__}: {exc}")
        return False


if __name__ == "__main__":
    if not API_KEY:
        raise RuntimeError("请设置 MINIMAX_API_KEY 环境变量")

    for index, (filename, prompt) in enumerate(RETRY_BGMS, start=1):
        print(f"[{index}/{len(RETRY_BGMS)}]", end=" ")
        generate_bgm(prompt, filename)
        time.sleep(3)
    print("Done!")

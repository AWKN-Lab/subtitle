import os
import time
from pathlib import Path

import requests

API_KEY = os.getenv("MINIMAX_API_KEY")
OUTPUT_DIR = Path(os.getenv("BGM_OUTPUT_DIR", "output/bgm")).expanduser()
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

BGM_LIST = [
    ('bgm_french_revolution.wav', 'Epic orchestral, French Revolution, dramatic, triumphant, choir and strings, historical documentary'),
    ('bgm_versailles.wav', 'Classical baroque, ornate palace, elegant minuet, harpsichord, Versailles royal court atmosphere'),
    ('bgm_bastille.wav', 'Dark orchestral, ominous drums, tense strings, revolution brewing, fate knocking, Beethoven Destiny motif'),
    ('bgm_assembly.wav', 'Noble classical, passionate debate, string quartet, Enlightenment era, parliamentary discussion'),
    ('bgm_terror.wav', 'Funeral march, somber, tragic piano, dark strings, guillotine, somber brass, Revolutionary terror period'),
    ('bgm_napoleon.wav', 'Marche Militaire, triumphant brass, heroic, Napoleonic era, grand imperial fanfare'),
    ('bgm_theater.wav', 'Mysterious classical, magical theater, whimsical strings, time travel portal, enchanting atmosphere'),
    ('bgm_pastoral.wav', 'Peaceful pastoral, warm strings, pastoral countryside, natural wonder, English countryside'),
    ('bgm_industrial.wav', 'Mechanical rhythm, industrial steam, rhythmic clanking, factory whistles, powerful brass and percussion'),
    ('bgm_dark_factory.wav', 'Dark industrial, oppressive atmosphere, child labor, somber low strings, Victorian era hardship'),
    ('bgm_train_adventure.wav', 'Exciting train journey, rhythmic steam engine, adventurous, triumphant brass, forward momentum'),
    ('bgm_solemn.wav', 'Solemn reflection, solemn piano, industrial revolution cost, workers anthem, somber strings'),
    ('bgm_xinhai_theater.wav', 'Chinese theater, mystical Chinese classical, time portal, traditional Chinese instruments, guzheng'),
    ('bgm_xinhai_overseas.wav', 'Ocean voyage, hopeful sea journey, overseas Chinese, nostalgic strings, determination'),
    ('bgm_xinhai_wuchang.wav', 'Intense battle drums, uprising, gunfire and cannons, revolutionary fervor, military drums'),
    ('bgm_xinhai_republic.wav', 'Triumphant dawn, Republic establishment, hopeful Chinese patriotic, bright brass and strings'),
    ('bgm_xinhai_solemn.wav', 'Solemn tribute, revolutionary martyrs, somber Chinese orchestral, respectful remembrance'),
    ('bgm_wuxu_theater.wav', 'Chinese theater portal, mystical time travel, traditional instruments, ancient Chinese atmosphere'),
    ('bgm_wuxu_crisis.wav', 'Urgent crisis, tense drums, national humiliation, Japanese invasion, Chinese anxiety'),
    ('bgm_wuxu_reform.wav', 'Hopeful reform, bright strings, Hundred Days Reform, progressive energy, modernizing China'),
    ('bgm_wuxu_coup.wav', 'Dramatic coup, tragic downfall, dark orchestral, betrayal and tragedy, somber brass'),
    ('bgm_wuxu_legacy.wav', 'Legacy of courage, reflective Chinese pentatonic, fallen heroes memorial, inspiring'),
    ('bgm_american_theater.wav', 'Mysterious classical theater, time portal, magical strings, American revolutionary atmosphere'),
    ('bgm_american_colonial.wav', 'Colonial oppression, tense strings, British taxation, Boston tension, dark undertones'),
    ('bgm_american_revolution.wav', 'Patriotic military drums, fife and drum, Revolutionary War, colonial rebellion'),
    ('bgm_american_victory.wav', 'Triumphant victory, patriotic brass, founding fathers, American triumph'),
    ('bgm_american_legacy.wav', 'American legacy, reflective patriotic, constitutional democracy, inspiring strings'),
]


def generate_bgm(prompt: str, filename: str) -> bool:
    filepath = OUTPUT_DIR / filename
    if filepath.exists() and filepath.stat().st_size > 100000:
        print(f"Skip: {filename} (exists)")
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
            timeout=180,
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

    print(f"Total BGM to generate: {len(BGM_LIST)}")
    print(f"Output: {OUTPUT_DIR}")
    success = failed = 0
    for index, (filename, prompt) in enumerate(BGM_LIST, start=1):
        print(f"[{index}/{len(BGM_LIST)}]", end=" ")
        if generate_bgm(prompt, filename):
            success += 1
        else:
            failed += 1
        time.sleep(2)
    print(f"Done! Success: {success}, Failed: {failed}")

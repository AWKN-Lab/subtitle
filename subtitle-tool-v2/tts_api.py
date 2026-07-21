"""
TTS API 服务 - 三引擎支持
1. Edge TTS (微软神经语音) - 在线，高质量
2. Piper TTS (本地) - 离线，需要模型
3. GPT-SoVITS (语音克隆) - 本地 GPU，高质量克隆

使用方法：
1. 安装依赖：pip install edge-tts piper-tts onnxruntime requests
2. 运行服务：python tts_api.py
3. 服务地址：http://localhost:9005

GPT-SoVITS 部署：
1. 下载 GPT-SoVITS 整合包（https://huggingface.co/lj1995/GPT-SoVITS-windows-package/）
2. 双击 go-webui.bat 启动（默认端口 9880）
3. 可用预训练模型或自己训练的角色模型
"""

import os
import re
import uuid
import time
import base64
import wave
import json
import subprocess
import logging
import logging.handlers
from pathlib import Path
from typing import Optional, Dict, Tuple, Union
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import requests
import numpy as np

from job_manager import jobs, JobStatus
from ai_automation import register_routes, scheduler


# ==================== 日志配置 ====================
LOG_DIR = Path(__file__).parent / "logs"
LOG_DIR.mkdir(exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.handlers.TimedRotatingFileHandler(
            LOG_DIR / "tts_api.log",
            when="midnight",
            interval=1,
            backupCount=7,
            encoding="utf-8"
        ),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger("tts_api")


def sanitize_text_for_tts(text: str) -> str:
    """
    字幕文本清洗：去掉/替换 TTS 无法朗读的符号和标记。
    提升 Piper 合成听感，减少奇怪停顿和读音问题。
    """
    if not text:
        return text

    # 去掉常见字幕标记
    text = re.sub(r'\[Music\]', '', text, flags=re.IGNORECASE)
    text = re.sub(r'\[Applause\]', '', text, flags=re.IGNORECASE)
    text = re.sub(r'\[.*?\]', '', text)  # 通用方括号标签
    text = re.sub(r'♪+', '', text)        # 音符
    text = re.sub(r'🎵+', '', text)       # 音乐emoji
    text = re.sub(r'[\u2600-\u26FF]+', '', text)  # 其他音乐符号区
    text = re.sub(r'🔊+', '', text)

    # 统一省略号和破折号
    text = re.sub(r'\.{2,}', '.', text)    # ... → .
    text = re.sub(r'—+', '-', text)        # —— → -
    text = re.sub(r'–+', '-', text)        # – → -

    # 去掉多余换行和空格
    text = re.sub(r'\n+', ' ', text)
    text = re.sub(r'\s+', ' ', text)
    text = text.strip()

    # 去掉开头/结尾的标点残渣（保留句尾句号，英文句号对朗读有意义）
    text = re.sub(r'^[.,;:!?\s]+', '', text)
    text = re.sub(r'[;:!?\s]+$', '', text)  # 去掉末尾非句号标点

    return text

# Piper voice name → model file name 映射
PIPER_VOICE_MODEL_MAP: Dict[str, str] = {
    "en_US-lessac-high": "en_US-lessac-high",
    "en_US-lessac-medium": "en_US-lessac-medium",
    "en_US-amy-medium": "en_US-amy-medium",
    "en_US-joe-medium": "en_US-joe-medium",
    "zh_CN-xiao_ya-medium": "zh_CN-xiao_ya-medium",
    "zh_CN-chaowen-medium": "zh_CN-chaowen-medium",
    # "ja": "ja_JP-model.onnx",  # 待补充日语模型
}

app = FastAPI(title="TTS API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:18080",
        "http://127.0.0.1:18080",
        "tauri://localhost",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

OUTPUT_DIR = Path(__file__).parent / "output" / "tts"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

MODELS_DIR = Path(__file__).parent / "models"

VOICES = {
    "edge": {
        "en": {
            "en-US-AriaNeural": "Aria (女声, 自然)",
            "en-US-JennyNeural": "Jenny (女声, 自然)",
            "en-US-GuyNeural": "Guy (男声, 自然)",
            "en-US-SaraNeural": "Sara (女声, 自然)",
            "en-GB-SoniaNeural": "Sonia (女声, 英式)",
        },
        "zh": {
            "zh-CN-XiaoxiaoNeural": "晓晓 (女声, 自然)",
            "zh-CN-YunxiNeural": "云希 (男声, 自然)",
            "zh-CN-XiaoyiNeural": "晓伊 (女声, 自然)",
        },
        "fil": {
            "fil-PH-AngeloNeural": "Angelo (男声, 菲律宾)",
            "fil-PH-BlessicaNeural": "Blessica (女声, 菲律宾)",
        },
        "ja": {
            "ja-JP-NanamiNeural": "Nanami (女声, 日语)",
            "ja-JP-KeitaNeural": "Keita (男声, 日语)",
        }
    },
    "piper": {
        "en": {
            "en_US-lessac-high": "Lessac (女声, 高质量)",
            "en_US-lessac-medium": "Lessac (女声, 中等)",
            "en_US-amy-medium": "Amy (女声, 本地)",
            "en_US-joe-medium": "Joe (男声, 本地)",
        },
        "zh": {
            "zh_CN-xiao_ya-medium": "小雅 (女声, 本地)",
            "zh_CN-chaowen-medium": "超文 (男声, 本地)",
        },
        "fil": {},  # Piper 暂不支持菲律宾语
        "ja": {},  # 日语模型待补充
    },
    "mms": {
        "fil": {
            "mms_tgl_001": "MMS Tagalog (女声, 本地模型)",
        }
    },
    "gptsovits": {
        "zh": {
            "fulina": "芙宁娜 - 水神，戏剧腔调",
            "hutao": "胡桃 - 往生堂主，活泼俏皮",
            "narrator": "旁白 - 沉稳男声"
        },
        "en": {
            "fulina": "Fulina - Goddess (English prompt)",
            "hutao": "Hutao - Funeral Director",
            "narrator": "Narrator - Deep male voice"
        },
        "ja": {
            "ja_default": "日语默认角色"
        }
    },
    "minimax": {
        "zh": {
            "Aiden": "Aiden (男声, 中文自然)",
            "Emily": "Emily (女声, 中文自然)"
        },
        "en": {
            "Aiden": "Aiden (Male, English)",
            "Emily": "Emily (Female, English)"
        },
        "fil": {
            "Aiden": "Aiden (默认)"
        },
        "ja": {
            "chinese_male": "chinese_male (MiniMax 暂无专门日语声音，复用中文声音)"
        }
    }
}


# ==================== Speaker-TTS Engine 路由配置 ====================
# 基于 SoniTranslate 的 speaker-based engine routing
# 格式: speaker_name (或 regex pattern) -> (engine, voice, language)
# 优先级: 精确匹配 > 正则匹配 > 默认

SPEAKER_ENGINE_MAP: Dict[str, Tuple[str, str, str]] = {
    # 默认路由（当没有匹配时使用）
    "_default": ("piper", "zh_CN-xiao_ya-medium", "zh"),
}

# Speaker 正则匹配规则（按顺序匹配，第一个命中即使用）
SPEAKER_ENGINE_RULES: list = [
    # 英文 speaker -> piper
    (r"^SPEAKER_0[0-3]$", "piper", "en_US-lessac-high", "en"),
    # 中文 speaker -> piper
    (r"^SPEAKER_0[4-7]$", "piper", "zh_CN-xiao_ya-medium", "zh"),
    # 日语 speaker -> edge
    (r"^SPEAKER_0[89]$", "edge", "ja-JP-NanamiNeural", "ja"),
    # 其他 speaker -> edge
    (r"^SPEAKER_\d+$", "edge", "zh-CN-XiaoxiaoNeural", "zh"),
]


def resolve_speaker_engine(speaker: str, fallback_engine: str = "piper") -> Tuple[str, str, str]:
    """
    根据 speaker 名称解析对应的 TTS 引擎配置

    Args:
        speaker: speaker 名称 (如 SPEAKER_00)
        fallback_engine: 未匹配时的备用引擎

    Returns:
        (engine, voice, language) 元组
    """
    # 1. 精确匹配 SPEAKER_ENGINE_MAP
    if speaker in SPEAKER_ENGINE_MAP:
        return SPEAKER_ENGINE_MAP[speaker]

    # 2. 正则匹配规则
    for pattern, engine, voice, lang in SPEAKER_ENGINE_RULES:
        if re.match(pattern, speaker):
            return (engine, voice, lang)

    # 3. 默认fallback
    return (fallback_engine, SPEAKER_ENGINE_MAP["_default"][1], "zh")


def resolve_engine(language: Optional[str], requested_engine: str) -> str:
    """
    按语言自动路由到最优引擎。
    优先级：本地 > 在线
    - 英文（en）→ piper（本地）
    - 菲律宾语/Tagalog（tl/fil/tgl）→ mms（本地），mms 不可用则 edge（在线）
    - 中文（zh）→ piper（本地）
    - 其他语言 → edge（在线）
    注意：用户显式选择 gptsovits 或 minimax 时，优先使用用户选择
    """
    # 用户显式选择 gptsovits 或 minimax 时，优先使用用户选择
    if requested_engine in ("gptsovits", "minimax"):
        return requested_engine
    if language in ("tl", "fil", "tgl"):
        if tts_state.mms_available:
            return "mms"
        # MMS 不可用时降级到 Edge
        return "edge"
    elif language == "en":
        return "piper"
    elif language == "zh":
        return "piper"
    elif language == "ja":
        return "edge"
    else:
        # 未知语言，降级到 Edge
        return "edge"

class TTSState:
    def __init__(self):
        self.edge_available = False
        self.piper_available = False
        self.mms_available = False
        self.minimax_available = False
        self.minimax_api_key = None
        self.minimax_api_url = "https://api.minimaxi.com"
        # GPT-SoVITS 状态
        self.gptsovits_available = False
        self.gptsovits_current_gpt = None
        self.gptsovits_current_sovits = None
        # voice name → (PiperVoice, PiperConfig)
        self.piper_voices: Dict[str, Tuple] = {}
        # MMS model and tokenizer (lazy load)
        self.mms_model = None
        self.mms_tokenizer = None

tts_state = TTSState()

# Index-TTS API 配置（替换原 GPT-SoVITS）
GPT_SOVITS_API_URL = "http://127.0.0.1:9882"

# Index-TTS 预置声音配置（零样本克隆，只需参考音频）
GPT_SOVITS_VOICES: Dict[str, Dict] = {
    "fulina": {
        "ref_audio": "references/fulina_ref.wav",
        "prompt_text": "我是芙宁娜，水神芙卡洛斯！",
        "prompt_lang": "zh",
        "desc": "芙宁娜 - 水神，戏剧腔调"
    },
    "hutao": {
        "ref_audio": "references/hutao_ref.wav",
        "prompt_text": "嗯～这生意，不亏！",
        "prompt_lang": "zh",
        "desc": "胡桃 - 往生堂主，活泼俏皮"
    },
    "narrator": {
        "ref_audio": "references/narrator_ref.wav",
        "prompt_text": "故事要从很久以前说起。",
        "prompt_lang": "zh",
        "desc": "旁白 - 沉稳男声"
    },
    "ja_default": {
        "ref_audio": str(Path(__file__).parent / "references" / "ja_default.wav"),
        "prompt_text": "こんにちは、これはテスト音声です。",
        "prompt_lang": "ja",
        "desc": "日语默认角色"
    }
}

CLONED_VOICES_CONFIG_PATH = Path(__file__).parent / "references" / "cloned_voices.json"

ENGINE_CONFIG_PATH = Path(__file__).parent / "config" / "tts_engines.json"


def _load_engine_config() -> dict:
    if not ENGINE_CONFIG_PATH.exists():
        return {}
    try:
        with open(ENGINE_CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.warning(f"加载引擎配置失败: {e}")
        return {}


def _save_engine_config(config: dict) -> None:
    ENGINE_CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    try:
        with open(ENGINE_CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(config, f, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.warning(f"保存引擎配置失败: {e}")

# 参考音频质量检测阈值
MIN_DURATION = 3.0
OPTIMAL_MIN_DURATION = 5.0
OPTIMAL_MAX_DURATION = 15.0
MAX_DURATION = 30.0
MAX_SILENCE_RATIO = 0.3


def check_audio_quality(audio_data: bytes) -> dict:
    """
    检测参考音频质量。
    使用 wave 模块尝试解析音频数据获取时长，失败则尝试 ffmpeg。
    计算音频能量（RMS），统计低于阈值的静音帧比例。
    返回包含 duration、silence_ratio、is_valid、warnings、errors 的字典。
    """
    result = {
        "duration": 0.0,
        "silence_ratio": 0.0,
        "is_valid": False,
        "warnings": [],
        "errors": []
    }

    duration = 0.0
    # 先尝试 wave 解析
    try:
        import io
        with io.BytesIO(audio_data) as bio:
            with wave.open(bio, 'rb') as wf:
                frames = wf.getnframes()
                rate = wf.getframerate()
                channels = wf.getnchannels()
                width = wf.getsampwidth()
                duration = frames / rate if rate > 0 else 0.0
                # 读取数据计算 RMS 和静音比例
                raw_data = wf.readframes(frames)
                if width == 2 and channels >= 1:
                    import array
                    fmt = 'h'
                    sample_count = len(raw_data) // (width * channels)
                    # 取左声道
                    samples = array.array(fmt)
                    samples.frombytes(raw_data[:sample_count * width * channels])
                    # 计算帧能量（取每帧左声道绝对值）
                    frame_energies = []
                    for i in range(sample_count):
                        idx = i * channels
                        if idx < len(samples):
                            frame_energies.append(abs(samples[idx]))
                    if frame_energies:
                        max_val = 32767.0
                        energies = [e / max_val for e in frame_energies]
                        rms = (sum(e * e for e in energies) / len(energies)) ** 0.5
                        silence_threshold = 0.01
                        silence_count = sum(1 for e in energies if e < silence_threshold)
                        silence_ratio = silence_count / len(energies)
                        result["silence_ratio"] = round(silence_ratio, 4)
    except Exception:
        duration = 0.0

    # wave 失败，尝试 ffmpeg
    if duration == 0.0:
        tmp_path = None
        try:
            import tempfile
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                tmp.write(audio_data)
                tmp_path = tmp.name
            ff_result = subprocess.run(
                ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
                 "-of", "default=noprint_wrappers=1:nokey=1", tmp_path],
                capture_output=True, text=True, timeout=10
            )
            if ff_result.returncode == 0 and ff_result.stdout.strip():
                duration = float(ff_result.stdout.strip())
        except Exception:
            duration = 0.0
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

    result["duration"] = round(duration, 2)

    # 校验
    if duration < MIN_DURATION:
        result["errors"].append(f"音频时长过短 ({duration:.1f}s < {MIN_DURATION}s)")
    if duration > MAX_DURATION:
        result["errors"].append(f"音频时长过长 ({duration:.1f}s > {MAX_DURATION}s)")
    if result["silence_ratio"] > MAX_SILENCE_RATIO:
        result["errors"].append(f"静音比例过高 ({result['silence_ratio']:.1%} > {MAX_SILENCE_RATIO:.0%})")
    if not (OPTIMAL_MIN_DURATION <= duration <= OPTIMAL_MAX_DURATION):
        result["warnings"].append(f"建议音频时长在 {OPTIMAL_MIN_DURATION}-{OPTIMAL_MAX_DURATION} 秒范围内，当前 {duration:.1f}s")

    result["is_valid"] = len(result["errors"]) == 0
    return result


def save_cloned_voices() -> None:
    """
    将克隆声音持久化保存到 JSON 文件。
    遍历 GPT_SOVITS_VOICES，筛选 key 以 cloned_ 开头的条目，
    记录 voice_id、voice_name、ref_audio、prompt_text、prompt_lang、created_at。
    """
    cloned_list = []
    for voice_id, config in GPT_SOVITS_VOICES.items():
        if not voice_id.startswith("cloned_"):
            continue
        desc = config.get("desc", "")
        voice_name = desc.replace("克隆声音 - ", "") if desc.startswith("克隆声音 - ") else voice_id
        cloned_list.append({
            "voice_id": voice_id,
            "voice_name": voice_name,
            "ref_audio": config.get("ref_audio", ""),
            "prompt_text": config.get("prompt_text", ""),
            "prompt_lang": config.get("prompt_lang", "zh"),
            "created_at": time.strftime("%Y-%m-%d %H:%M:%S")
        })
    try:
        CLONED_VOICES_CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(CLONED_VOICES_CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(cloned_list, f, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.warning(f"保存克隆声音配置失败: {e}")


def load_cloned_voices() -> None:
    """
    从 JSON 文件加载克隆声音到 GPT_SOVITS_VOICES。
    恢复完整的字段：gpt_weights（空字符串）、sovits_weights（空字符串）、
    ref_audio、prompt_text、prompt_lang、desc。
    """
    if not CLONED_VOICES_CONFIG_PATH.exists():
        return
    try:
        with open(CLONED_VOICES_CONFIG_PATH, "r", encoding="utf-8") as f:
            cloned_list = json.load(f)
        for item in cloned_list:
            voice_id = item.get("voice_id", "")
            if not voice_id or not voice_id.startswith("cloned_"):
                continue
            voice_name = item.get("voice_name", voice_id)
            GPT_SOVITS_VOICES[voice_id] = {
                "gpt_weights": "",
                "sovits_weights": "",
                "ref_audio": item.get("ref_audio", ""),
                "prompt_text": item.get("prompt_text", ""),
                "prompt_lang": item.get("prompt_lang", "zh"),
                "desc": f"克隆声音 - {voice_name}"
            }
        logger.info(f"已加载 {len(cloned_list)} 个克隆声音")
    except Exception as e:
        logger.warning(f"加载克隆声音配置失败: {e}")

def check_edge_tts():
    try:
        import edge_tts
        tts_state.edge_available = True
        return True
    except ImportError:
        tts_state.edge_available = False
        return False

def check_piper():
    try:
        import piper
        import onnxruntime
        tts_state.piper_available = True
        return True
    except ImportError:
        tts_state.piper_available = False
        return False


def check_mms_tts():
    """检查 MMS-TTS 是否可用（依赖 transformers）"""
    try:
        import transformers
        tts_state.mms_available = True
        return True
    except ImportError:
        tts_state.mms_available = False
        return False


def check_gptsovits():
    """检查 Index-TTS API 是否可用（替换原 GPT-SoVITS）"""
    try:
        import requests
        resp = requests.get(f"{GPT_SOVITS_API_URL}/status", timeout=5)
        if resp.status_code == 200:
            data = resp.json()
            if data.get("success") or data.get("ready"):
                tts_state.gptsovits_available = True
                return True
    except Exception as e:
        print(f"[TTS] Index-TTS 检查失败: {e}")
        pass
    tts_state.gptsovits_available = False
    return False


def check_minimax():
    """检查 MiniMax 是否可用（CLI 或 API Key）"""
    config = _load_engine_config().get("minimax", {})
    api_key = os.environ.get("MINIMAX_API_KEY", "")
    
    if api_key:
        tts_state.minimax_available = True
        tts_state.minimax_api_key = api_key
        tts_state.minimax_api_url = config.get("api_url", "https://api.minimaxi.com")
        return True
    
    try:
        mmx_cmd = os.environ.get("MINIMAX_CLI_PATH", "mmx")
        result = subprocess.run(
            [mmx_cmd, "--version"],
            shell=False,
            capture_output=True, text=True, timeout=10
        )
        if result.returncode == 0:
            tts_state.minimax_available = True
            return True
    except Exception:
        pass
    tts_state.minimax_available = False
    return False


def synthesize_minimax_api(text: str, output: Path, voice: str = "female-tianmei") -> float:
    """
    调用 MiniMax 异步 TTS API 合成语音。
    API 文档: https://platform.minimaxi.com/document/T2A%20V2
    """
    api_key = os.environ.get("MINIMAX_API_KEY", "")
    api_url = getattr(tts_state, 'minimax_api_url', 'https://api.minimaxi.com')
    
    if not api_key:
        raise ValueError("MiniMax API Key 未配置")
    
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    
    voice_map = {
        "Aiden": "male-qn-qingse",
        "Emily": "female-tianmei",
        "male": "male-qn-qingse",
        "female": "female-tianmei",
    }
    voice_id = voice_map.get(voice, voice)
    
    create_payload = {
        "model": "speech-2.8-hd",
        "text": text,
        "voice_setting": {
            "voice_id": voice_id,
            "speed": 1.0,
            "vol": 1.0,
            "pitch": 0
        },
        "audio_setting": {
            "audio_sample_rate": 32000,
            "bitrate": 128000,
            "format": "mp3",
            "channel": 1
        }
    }
    
    create_resp = requests.post(
        f"{api_url}/v1/t2a_async_v2",
        headers=headers,
        json=create_payload,
        timeout=30
    )
    create_resp.raise_for_status()
    create_data = create_resp.json()
    
    if create_data.get("base_resp", {}).get("status_code") != 0:
        raise ValueError(f"MiniMax 创建任务失败: {create_data}")
    
    task_id = create_data.get("task_id") or create_data.get("data", {}).get("task_id")
    if not task_id:
        raise ValueError(f"MiniMax 未返回 task_id: {create_data}")
    
    for _ in range(60):
        query_resp = requests.get(
            f"{api_url}/v1/query/t2a_async_query_v2?task_id={task_id}",
            headers=headers,
            timeout=10
        )
        query_resp.raise_for_status()
        query_data = query_resp.json()
        
        status = query_data.get("status") or query_data.get("data", {}).get("status")
        if status == "Success" or status == 2 or status == "2":
            file_id = query_data.get("file_id") or query_data.get("data", {}).get("file_id") or task_id
            audio_resp = requests.get(
                f"{api_url}/v1/files/retrieve_content?file_id={file_id}",
                headers=headers,
                timeout=60
            )
            audio_resp.raise_for_status()
            with open(output, "wb") as f:
                f.write(audio_resp.content)
            duration = query_data.get("duration") or query_data.get("data", {}).get("duration", 0)
            return float(duration) if duration else get_audio_duration(output)
        elif status in ["Failed", 3, "3"]:
            raise ValueError(f"MiniMax 任务失败: {query_data}")
        
        time.sleep(1)
    
    raise TimeoutError("MiniMax 任务超时")


def synthesize_minimax(text: str, output: Path, voice: str = "Aiden") -> float:
    """
    调用 MiniMax 合成语音。
    优先使用 HTTP API，失败则尝试 CLI。
    voice: Aiden (男声) 或 Emily (女声)
    返回实际时长（秒）
    """
    api_key = os.environ.get("MINIMAX_API_KEY", "")
    
    if api_key:
        try:
            print(f"[TTS] 使用 MiniMax HTTP API 合成")
            return synthesize_minimax_api(text, output, voice)
        except Exception as e:
            print(f"[TTS] MiniMax API 失败，尝试 CLI: {e}")
    
    mmx_cmd = os.environ.get("MINIMAX_CLI_PATH", "mmx")
    print(f"[TTS] 使用 MiniMax CLI 路径: {mmx_cmd}")

    try:
        command = [
            mmx_cmd,
            "speech", "synthesize",
            "--text", text,
            "--out", str(output),
        ]
        if voice:
            command.extend(["--voice", voice])
        print(f"[TTS] 执行命令: {command}")

        result = subprocess.run(
            command,
            shell=False,
            capture_output=True,
            text=True,
            timeout=60
        )
        print(f"[TTS] 命令返回: {result.returncode}, 输出: {result.stdout}, 错误: {result.stderr}")

        if result.returncode == 0:
            if output.exists() and output.stat().st_size > 0:
                return get_audio_duration(output)
            else:
                raise RuntimeError("MiniMax CLI 合成失败（输出文件为空）")
        else:
            raise RuntimeError(f"MiniMax CLI 合成失败: {result.stderr}")
    except Exception as e:
        print(f"[TTS] 命令失败: {e}")
        raise RuntimeError(f"MiniMax CLI 合成失败: {str(e)}")


def synthesize_gptsovits(text: str, voice_id: str, output: Path, speed_factor: float = 1.0) -> float:
    """
    调用 GPT-SoVITS API 合成语音。
    voice_id: GPT_SOVITS_VOICES 中的键
    返回实际时长（秒）
    """
    import requests

    voice_config = GPT_SOVITS_VOICES.get(voice_id, GPT_SOVITS_VOICES["narrator"])

    # 设置模型权重
    if voice_config.get("gpt_weights"):
        try:
            resp = requests.get(
                f"{GPT_SOVITS_API_URL}/set_gpt_weights",
                params={"weights_path": voice_config["gpt_weights"]},
                timeout=30
            )
            if resp.status_code == 200:
                tts_state.gptsovits_current_gpt = voice_config["gpt_weights"]
        except Exception as e:
            print(f"[GPT-SoVITS] 设置 GPT 权重失败: {e}")

    if voice_config.get("sovits_weights"):
        try:
            resp = requests.get(
                f"{GPT_SOVITS_API_URL}/set_sovits_weights",
                params={"weights_path": voice_config["sovits_weights"]},
                timeout=30
            )
            if resp.status_code == 200:
                tts_state.gptsovits_current_sovits = voice_config["sovits_weights"]
        except Exception as e:
            print(f"[GPT-SoVITS] 设置 SoVITS 权重失败: {e}")

    # 调用合成 API
    payload = {
        "text": text,
        "text_lang": voice_config.get("prompt_lang", "zh"),
        "ref_audio_path": voice_config.get("ref_audio", ""),
        "prompt_text": voice_config.get("prompt_text", ""),
        "prompt_lang": voice_config.get("prompt_lang", "zh"),
        "top_k": 50,
        "top_p": 0.5,
        "temperature": 1.0,
        "speed_factor": speed_factor
    }

    resp = requests.post(
        f"{GPT_SOVITS_API_URL}/",
        json=payload,
        timeout=60
    )

    if resp.status_code != 200:
        raise RuntimeError(f"GPT-SoVITS 合成失败: {resp.status_code} {resp.text}")

    # GPT-SoVITS 返回的是音频文件二进制
    audio_data = resp.content
    output.write_bytes(audio_data)

    # 获取时长
    duration = get_audio_duration(output)
    return duration


def load_mms_tts():
    """
    懒加载 MMS-TTS 模型。
    模型: facebook/mms-tts-tgl (Tagalog)
    首次调用约需 30-60 秒下载（约 1.5GB），之后复用缓存。
    """
    if tts_state.mms_model is not None:
        return True

    try:
        from transformers import AutoModel, AutoTokenizer
        import os
        os.environ['TOKENIZERS_PARALLELISM'] = 'false'

        print("[MMS] 正在加载模型（约 1.5GB），请等待...")
        # 从环境变量读取 HF Token，避免硬编码
        hf_token = os.environ.get("HF_TOKEN")
        if not hf_token:
            print("[MMS] 未设置 HF_TOKEN 环境变量，跳过 MMS-TTS 加载")
            tts_state.mms_available = False
            return False
        
        tts_state.mms_tokenizer = AutoTokenizer.from_pretrained(
            "facebook/mms-tts-tgl",
            token=hf_token,
            trust_remote_code=True
        )
        tts_state.mms_model = AutoModel.from_pretrained(
            "facebook/mms-tts-tgl",
            token=hf_token,
            trust_remote_code=True
        )
        print("[MMS] 模型加载成功")
        return True
    except Exception as e:
        print(f"[MMS] 模型加载失败: {e}")
        tts_state.mms_available = False
        return False


def synthesize_mms_tts(text: str, output: Path) -> float:
    """
    用 MMS-TTS (facebook/mms-tts-tgl) 合成语音。
    返回实际时长（秒）。
    网络不可用时抛出异常。
    """
    if tts_state.mms_model is None:
        if not load_mms_tts():
            raise RuntimeError("MMS-TTS 模型加载失败（网络或权限问题）")

    text = sanitize_text_for_tts(text)
    if not text:
        raise ValueError("清洗后文本为空")

    inputs = tts_state.mms_tokenizer(text, return_tensors="pt")
    # 将输入移到模型所在设备（MPS/CPU）
    import torch
    with torch.no_grad():
        output_wav = tts_state.mms_model(**inputs).waveform

    # 转为 numpy，再写成 wav
    import numpy as np
    wav_np = output_wav.cpu().numpy().squeeze()
    # 归一化到 int16
    wav_np = (wav_np * 32767).astype(np.int16)

    import scipy.io.wavfile as wavfile
    wavfile.write(str(output), rate=16000, data=wav_np)
    return len(wav_np) / 16000.0

def get_piper_voice(voice_name: str):
    """
    获取指定 voice 的 PiperVoice 实例（懒加载 + 缓存）。
    voice_name 如 'en_US-lessac-high'
    返回 (PiperVoice, PiperConfig)
    """
    if voice_name in tts_state.piper_voices:
        return tts_state.piper_voices[voice_name]

    model_name = PIPER_VOICE_MODEL_MAP.get(voice_name, voice_name)
    model_path = MODELS_DIR / f"{model_name}.onnx"
    config_path = MODELS_DIR / f"{model_name}.onnx.json"

    if not model_path.exists():
        raise FileNotFoundError(f"[Piper] 模型不存在: {model_path}")
    if not config_path.exists():
        raise FileNotFoundError(f"[Piper] 配置不存在: {config_path}")

    import piper
    import onnxruntime

    with open(config_path, 'r') as f:
        config_dict = json.load(f)

    config = piper.PiperConfig.from_dict(config_dict)
    session = onnxruntime.InferenceSession(str(model_path))
    voice = piper.PiperVoice(session, config)

    tts_state.piper_voices[voice_name] = (voice, config)
    print(f"[Piper] 模型加载成功: {model_name} (缓存 {len(tts_state.piper_voices)} 个)")
    return voice, config


def _cleanup_old_temp_files(max_age_hours: int = 24) -> None:
    """清理 OUTPUT_DIR 下超过指定时间的临时文件"""
    import time
    now = time.time()
    max_age_seconds = max_age_hours * 3600
    temp_prefixes = ("tts_", "segment_", "gptsovits_", "cloned_", "merged_", "concat_", "silence_", "temp_")
    cleaned = 0
    for f in OUTPUT_DIR.iterdir():
        if f.is_file() and f.name.startswith(temp_prefixes):
            try:
                if now - f.stat().st_mtime > max_age_seconds:
                    f.unlink(missing_ok=True)
                    cleaned += 1
            except Exception as e:
                logger.warning(f"清理临时文件失败 {f}: {e}")
    if cleaned > 0:
        print(f"[TTS] 已清理 {cleaned} 个超过 {max_age_hours} 小时的临时文件")


@app.on_event("startup")
async def startup_event():
    print("[TTS] 启动服务...")
    check_edge_tts()
    check_piper()
    check_mms_tts()
    check_gptsovits()
    check_minimax()
    # 懒加载，不再启动时预加载；首次合成时按需加载
    print(f"[TTS] Edge TTS: {'可用' if tts_state.edge_available else '不可用'}")
    print(f"[TTS] Piper TTS: {'可用' if tts_state.piper_available else '不可用'}（懒加载模式）")
    print(f"[TTS] MMS-TTS: {'可用' if tts_state.mms_available else '不可用'}（需下载约1.5GB，首次调用时下载）")
    print(f"[TTS] Index-TTS: {'可用' if tts_state.gptsovits_available else '不可用'}（需启动 indextts_api.py）")
    print(f"[TTS] MiniMax CLI: {'可用' if tts_state.minimax_available else '不可用'}（方案三备用引擎）")

    load_cloned_voices()

    # 启动时清理超过 24 小时的临时文件
    _cleanup_old_temp_files()

    # 启动AI自动化任务调度器
    await scheduler.start()
    print("[TTS] AI自动化调度器已启动")

@app.get("/")
async def root():
    return {
        "service": "TTS API",
        "version": "3.0.0",
        "engines": {
            "edge": tts_state.edge_available,
            "piper": tts_state.piper_available,
            "mms": tts_state.mms_available,
            "gptsovits": tts_state.gptsovits_available,
            "minimax": tts_state.minimax_available
        }
    }

@app.get("/health")
async def health():
    return {
        "status": "healthy" if (tts_state.edge_available or tts_state.piper_available or tts_state.mms_available or tts_state.gptsovits_available or tts_state.minimax_available) else "unavailable",
        "engines": {
            "edge": tts_state.edge_available,
            "piper": tts_state.piper_available,
            "mms": tts_state.mms_available,
            "gptsovits": tts_state.gptsovits_available,
            "minimax": tts_state.minimax_available
        }
    }


def _build_voices_list(engine_id: str) -> list:
    if engine_id == "gptsovits":
        voices = []
        for voice_id, config in GPT_SOVITS_VOICES.items():
            voices.append({
                "id": voice_id,
                "name": config.get("desc", voice_id),
                "language": config.get("prompt_lang", "zh")
            })
        return voices

    engine_voices = VOICES.get(engine_id, {})
    voices = []
    for lang, lang_voices in engine_voices.items():
        for voice_id, display_name in lang_voices.items():
            voices.append({
                "id": voice_id,
                "name": display_name,
                "language": lang
            })
    return voices


@app.get("/engines")
async def list_engines():
    saved_config = _load_engine_config()
    return {
        "engines": [
            {
                "id": "edge",
                "name": "Edge TTS",
                "description": "微软神经语音，在线高质量",
                "type": "online",
                "available": tts_state.edge_available,
                "voices": _build_voices_list("edge"),
                "config": {
                    "api_url": {"label": "API 地址", "value": saved_config.get("edge", {}).get("api_url", "default"), "type": "string", "default": ""}
                }
            },
            {
                "id": "piper",
                "name": "Piper TTS",
                "description": "本地离线，需要模型",
                "type": "offline",
                "available": tts_state.piper_available,
                "voices": _build_voices_list("piper"),
                "config": {}
            },
            {
                "id": "mms",
                "name": "MMS-TTS",
                "description": "Meta 多语言 TTS，支持菲律宾语等小语种",
                "type": "offline",
                "available": tts_state.mms_available,
                "voices": _build_voices_list("mms"),
                "config": {}
            },
            {
                "id": "gptsovits",
                "name": "Index-TTS (克隆)",
                "description": "零样本声音克隆，需启动 indextts_api.py",
                "type": "local",
                "available": tts_state.gptsovits_available,
                "voices": _build_voices_list("gptsovits"),
                "config": {
                    "api_url": {"label": "API 地址", "value": saved_config.get("gptsovits", {}).get("api_url", GPT_SOVITS_API_URL), "type": "string", "default": "http://127.0.0.1:9882"}
                }
            },
            {
                "id": "minimax",
                "name": "MiniMax TTS",
                "description": "MiniMax 在线 TTS，需 API Key",
                "type": "online",
                "available": tts_state.minimax_available,
                "voices": _build_voices_list("minimax"),
                "config": {
                    "api_url": {"label": "API 地址", "value": saved_config.get("minimax", {}).get("api_url", "https://api.minimaxi.com"), "type": "string", "default": "https://api.minimaxi.com"},
                    "api_key_configured": {"label": "API Key 已配置", "value": bool(tts_state.minimax_api_key or os.environ.get("MINIMAX_API_KEY")), "type": "boolean", "default": "false"}
                }
            }
        ]
    }


class EngineConfigRequest(BaseModel):
    engine_id: str = Field(..., pattern=r"^(edge|piper|mms|gptsovits|minimax)$", description="引擎ID")
    config: Dict[str, str] = Field(..., description="配置项，如 api_url、api_key")


@app.post("/engines/config")
async def configure_engine(req: EngineConfigRequest):
    global GPT_SOVITS_API_URL

    SENSITIVE_KEYS = {"api_key", "secret", "token", "password"}
    for key in req.config:
        if key in SENSITIVE_KEYS:
            raise HTTPException(status_code=400, detail=f"不允许通过此接口设置敏感字段 '{key}'，请使用服务端环境变量配置")

    saved_config = _load_engine_config()
    engine_id = req.engine_id

    if engine_id not in saved_config:
        saved_config[engine_id] = {}
    saved_config[engine_id].update(req.config)
    _save_engine_config(saved_config)

    if engine_id == "gptsovits" and "api_url" in req.config:
        GPT_SOVITS_API_URL = req.config["api_url"]
        logger.info(f"[Engine] GPT-SoVITS API URL 已更新为: {GPT_SOVITS_API_URL}")

    return {"success": True, "engine_id": engine_id, "message": "配置已保存"}


@app.post("/engines/{engine_id}/start")
async def start_engine(engine_id: str):
    if engine_id == "gptsovits":
        try:
            script_path = Path(__file__).parent / "indextts_api.py"
            if not script_path.exists():
                raise HTTPException(status_code=404, detail="indextts_api.py 不存在")
            subprocess.Popen(
                ["python", str(script_path)],
                cwd=str(Path(__file__).parent),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=subprocess.DETACHED_PROCESS if os.name == "nt" else 0
            )
            logger.info("[Engine] Index-TTS 启动命令已发送")
            import asyncio
            await asyncio.sleep(3)
            check_gptsovits()
            if tts_state.gptsovits_available:
                return {"success": True, "engine_id": engine_id, "message": "Index-TTS 已启动"}
            else:
                return {"success": False, "engine_id": engine_id, "message": "Index-TTS 启动中，请稍后再检查状态"}
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"启动 Index-TTS 失败: {str(e)}")
    elif engine_id == "minimax":
        check_minimax()
        if tts_state.minimax_available:
            return {"success": True, "engine_id": engine_id, "message": "MiniMax CLI 可用"}
        else:
            raise HTTPException(status_code=503, detail="MiniMax CLI 不可用，请确认 mmx 已安装")
    elif engine_id in ("edge", "piper", "mms"):
        raise HTTPException(status_code=400, detail=f"引擎 {engine_id} 无需手动启动")
    else:
        raise HTTPException(status_code=404, detail=f"未知引擎: {engine_id}")


@app.post("/engines/{engine_id}/check")
async def check_engine(engine_id: str):
    if engine_id == "edge":
        available = check_edge_tts()
    elif engine_id == "piper":
        available = check_piper()
    elif engine_id == "mms":
        available = check_mms_tts()
    elif engine_id == "gptsovits":
        available = check_gptsovits()
    elif engine_id == "minimax":
        available = check_minimax()
    else:
        raise HTTPException(status_code=404, detail=f"未知引擎: {engine_id}")

    return {
        "success": True,
        "engine_id": engine_id,
        "available": available
    }


@app.get("/voices")
async def list_voices():
    return {"voices": VOICES}

@app.get("/models")
async def list_models():
    models = []
    for m in MODELS_DIR.glob("*.onnx"):
        models.append({
            "name": m.stem,
            "path": str(m),
            "size": m.stat().st_size
        })
    return {"models": models}

def _ensure_edge_rate(rate: Union[str, float, int]) -> str:
    """将 rate 转换为 Edge TTS 要求的字符串格式（如 '+0%', '-10%', '+25%'）"""
    if isinstance(rate, str):
        return rate
    pct = int((rate - 1) * 100)
    if pct > 0:
        return f"+{pct}%"
    elif pct < 0:
        return f"{pct}%"
    return "+0%"

class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000, description="要合成的文本")
    engine: str = Field("piper", pattern=r"^(piper|edge|mms|minimax|gptsovits)$", description="TTS引擎")
    voice: str = Field("en_US-lessac-high", min_length=1, max_length=100, description="声音ID")
    rate: Union[str, float, int] = Field("+0%", description="语速调整")
    language: Optional[str] = Field(None, pattern=r"^[a-z]{2,3}(_[A-Z]{2})?$", description="语言代码")
    pitch: str = Field("+0Hz", max_length=20, description="音调调整")

@app.post("/synthesize")
async def synthesize(req: SynthesizeRequest):
    if not req.text:
        raise HTTPException(status_code=400, detail="文本不能为空")

    audio_id = str(uuid.uuid4())

    # 语言路由：language 覆盖 engine
    engine = resolve_engine(req.language, req.engine) if req.language else req.engine

    # Piper/MMS 输出 WAV，Edge 输出 MP3
    if engine in ("piper", "mms"):
        audio_path = OUTPUT_DIR / f"tts_{audio_id}.wav"
    else:
        audio_path = OUTPUT_DIR / f"tts_{audio_id}.mp3"

    try:
        if engine == "piper":
            if not tts_state.piper_available:
                raise HTTPException(status_code=503, detail="Piper 引擎不可用")
            try:
                synthesize_piper(req.text, audio_path, req.voice)
            except FileNotFoundError as e:
                raise HTTPException(status_code=400, detail=str(e))
        elif engine == "mms":
            try:
                duration = synthesize_mms_tts(req.text, audio_path)
                return {
                    "success": True,
                    "audio_id": audio_id,
                    "audio_path": str(audio_path),
                    "audio_url": f"/tts/{audio_id}",
                    "engine": "mms",
                    "duration": duration,
                }
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"MMS-TTS 失败: {e}")
        else:
            # edge
            if not tts_state.edge_available:
                raise HTTPException(status_code=503, detail="Edge TTS 引擎不可用")
            await synthesize_edge(req.text, req.voice, _ensure_edge_rate(req.rate), req.pitch, audio_path)

        return {
            "success": True,
            "audio_id": audio_id,
            "audio_path": str(audio_path),
            "audio_url": f"/tts/{audio_id}",
            "engine": engine
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

def _get_edge_voice_for_piper(piper_voice: str, language: str = None) -> str:
    """将 Piper voice 名映射到对应的 Edge TTS voice"""
    # 中文 voice 映射
    ZH_EDGE_VOICES = ["zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural", "zh-CN-YunyangNeural"]
    # 英文 voice 映射
    EN_EDGE_VOICES = ["en-US-AriaNeural", "en-US-JennyNeural", "en-US-GuyNeural"]

    if piper_voice.startswith("zh_CN"):
        return ZH_EDGE_VOICES[0]
    elif language == "zh":
        return ZH_EDGE_VOICES[0]
    else:
        return EN_EDGE_VOICES[0]


# 所有有效的 Edge TTS voice 名集合（用于校验）
_EDGE_VOICE_SET = {
    "en-US-AriaNeural", "en-US-JennyNeural", "en-US-GuyNeural", "en-US-SaraNeural",
    "en-GB-SoniaNeural",
    "zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural", "zh-CN-XiaoyiNeural",
    "fil-PH-AngeloNeural", "fil-PH-BlessicaNeural",
    "ja-JP-NanamiNeural", "ja-JP-KeitaNeural",
}


def _validate_edge_voice(voice: str, text: str = "") -> str:
    """校验 voice 是否为有效 Edge TTS voice，无效则按语言降级到默认"""
    if voice in _EDGE_VOICE_SET:
        return voice
    # voice 无效，按文本语言猜测降级目标
    if text and any('\u4e00' <= c <= '\u9fff' for c in text):
        return "zh-CN-XiaoxiaoNeural"
    # 检测日语文本（平假名、片假名），排除汉字范围避免与中文重叠
    if re.search(r'[\u3040-\u309F\u30A0-\u30FF]', text):
        return "ja-JP-NanamiNeural"
    return "en-US-AriaNeural"


async def synthesize_edge(text: str, voice: str, rate: str, pitch: str, output: Path):
    text = sanitize_text_for_tts(text)
    if not text:
        raise ValueError("清洗后文本为空")
    # 校验 voice：Piper/其他无效 voice → 降级到有效 Edge voice
    safe_voice = _validate_edge_voice(voice, text)
    if safe_voice != voice:
        print(f"[Edge TTS] Voice \"{voice}\" 无效，降级到 \"{safe_voice}\"")
    import edge_tts
    communicate = edge_tts.Communicate(text=text, voice=safe_voice, rate=rate, pitch=pitch)
    await communicate.save(str(output))
    # edge_tts 有时会静默返回空文件（voice 无效/文本特殊），校验一下
    if not output.exists() or output.stat().st_size == 0:
        raise RuntimeError(f"[Edge TTS] 合成失败（voice=\"{safe_voice}\"，可能文本含不支持字符）")

def synthesize_piper(text: str, output: Path, voice_name: str = "en_US-lessac-high"):
    text = sanitize_text_for_tts(text)
    if not text:
        raise ValueError("清洗后文本为空")
    voice, config = get_piper_voice(voice_name)
    with wave.open(str(output), 'wb') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(config.sample_rate)
        voice.synthesize_wav(text, wav_file)


def get_audio_duration(audio_path: Path) -> float:
    """获取音频文件时长（支持 WAV 和 MP3）"""
    # 先尝试 WAV 格式（Piper 输出）
    try:
        with wave.open(str(audio_path), 'rb') as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            return frames / rate
    except wave.Error:
        # 不是 WAV，用 ffprobe 获取时长（Edge TTS 输出 MP3）
        try:
            result = subprocess.run(
                ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
                 "-of", "default=noprint_wrappers=1:nokey=1", str(audio_path)],
                capture_output=True, text=True, timeout=10
            )
            if result.returncode == 0 and result.stdout.strip():
                return float(result.stdout.strip())
        except Exception:
            pass
        # ffprobe 也失败，用文件大小粗略估算（16kHz 单声道 16bit WAV ≈ 32KB/s）
        try:
            file_size = audio_path.stat().st_size
            return file_size / 32000.0
        except Exception:
            return 0.0

@app.post("/synthesize-base64")
async def synthesize_base64(req: SynthesizeRequest):
    if not req.text:
        raise HTTPException(status_code=400, detail="文本不能为空")

    engine = resolve_engine(req.language, req.engine) if req.language else req.engine
    
    # Voice 名称自动识别：如果是 Edge voice 名称，自动切换到 Edge engine
    if req.voice in _EDGE_VOICE_SET:
        engine = "edge"

    try:
        audio_id = str(uuid.uuid4())

        if engine == "piper":
            if not tts_state.piper_available:
                raise HTTPException(status_code=503, detail="Piper 引擎不可用")
            # Piper 输出 WAV
            temp_path = OUTPUT_DIR / f"temp_{audio_id}.wav"
            try:
                synthesize_piper(req.text, temp_path, req.voice)
            except FileNotFoundError as e:
                raise HTTPException(status_code=400, detail=str(e))
            with open(temp_path, "rb") as f:
                audio_base64 = base64.b64encode(f.read()).decode("utf-8")
            temp_path.unlink()
            return {"success": True, "audio_base64": audio_base64, "engine": "piper", "format": "wav"}
        elif engine == "mms":
            # MMS 输出 WAV
            temp_path = OUTPUT_DIR / f"temp_{audio_id}.wav"
            try:
                duration = synthesize_mms_tts(req.text, temp_path)
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"MMS-TTS 失败: {e}")
            with open(temp_path, "rb") as f:
                audio_base64 = base64.b64encode(f.read()).decode("utf-8")
            temp_path.unlink()
            return {"success": True, "audio_base64": audio_base64, "engine": "mms", "format": "wav", "duration": duration}
        elif engine == "minimax":
            if not tts_state.minimax_available:
                raise HTTPException(status_code=503, detail="MiniMax 引擎不可用")
            temp_path = OUTPUT_DIR / f"temp_{audio_id}.mp3"
            try:
                duration = synthesize_minimax(req.text, temp_path, req.voice)
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"MiniMax 合成失败: {e}")
            with open(temp_path, "rb") as f:
                audio_base64 = base64.b64encode(f.read()).decode("utf-8")
            temp_path.unlink()
            return {"success": True, "audio_base64": audio_base64, "engine": "minimax", "format": "mp3", "duration": duration}
        elif engine == "gptsovits":
            if not tts_state.gptsovits_available:
                raise HTTPException(status_code=503, detail="GPT-SoVITS 引擎不可用")
            temp_path = OUTPUT_DIR / f"temp_{audio_id}.wav"
            try:
                duration = synthesize_gptsovits(req.text, req.voice, temp_path)
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"GPT-SoVITS 合成失败: {e}")
            with open(temp_path, "rb") as f:
                audio_base64 = base64.b64encode(f.read()).decode("utf-8")
            temp_path.unlink()
            return {"success": True, "audio_base64": audio_base64, "engine": "gptsovits", "format": "wav", "duration": duration}
        else:
            if not tts_state.edge_available:
                raise HTTPException(status_code=503, detail="Edge TTS 引擎不可用")
            # Edge 输出 MP3
            temp_path = OUTPUT_DIR / f"temp_{audio_id}.mp3"
            await synthesize_edge(req.text, req.voice, _ensure_edge_rate(req.rate), req.pitch, temp_path)
            with open(temp_path, "rb") as f:
                audio_base64 = base64.b64encode(f.read()).decode("utf-8")
            temp_path.unlink()
            return {"success": True, "audio_base64": audio_base64, "engine": "edge", "format": "mp3"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

class BatchSynthesizeRequest(BaseModel):
    segments: list[dict] = Field(..., min_length=1, max_length=1000, description="字幕段列表")
    engine: str = Field("piper", pattern=r"^(piper|edge|mms|minimax|gptsovits)$", description="TTS引擎")
    default_voice: str = Field("en_US-lessac-high", min_length=1, max_length=100, description="默认声音ID")
    rate: Union[str, float, int] = Field("+0%", description="语速调整")
    language: Optional[str] = Field(None, pattern=r"^[a-z]{2,3}(_[A-Z]{2})?$", description="语言代码")
    speaker_engine_routing: bool = Field(False, description="启用 speaker-based engine 路由")

@app.post("/synthesize-batch")
async def synthesize_batch(req: BatchSynthesizeRequest):
    """
    批量合成，支持多声音
    每条 segment 可以指定不同的 voice，未指定则使用 default_voice
    支持 speaker-based engine 路由（speaker_engine_routing=true 时启用）
    """
    global_edge_rate = _ensure_edge_rate(req.rate)
    # 全局引擎（speaker_engine_routing=false 时使用）
    global_engine = resolve_engine(req.language, req.engine) if req.language else req.engine

    try:
        results = []
        current_time = 0.0

        for i, segment in enumerate(req.segments):
            text = segment.get("text", "")
            if not text:
                continue

            # 获取该条字幕的声音（支持多声音）
            voice = segment.get("voice", req.default_voice)
            speaker = segment.get("speaker", None)
            audio_id = str(uuid.uuid4())

            # Speaker-based engine 路由
            if req.speaker_engine_routing and speaker:
                seg_engine, seg_voice, seg_lang = resolve_speaker_engine(speaker, global_engine)
                # 如果 segment 没有指定 voice，使用 speaker 对应的 voice
                if not segment.get("voice"):
                    voice = seg_voice
            else:
                seg_engine = global_engine
                seg_lang = req.language

            edge_rate = _ensure_edge_rate(req.rate)

            # Piper/MMS 输出 WAV，Edge 输出 MP3
            if seg_engine in ("piper", "mms"):
                temp_path = OUTPUT_DIR / f"segment_{audio_id}.wav"
            else:
                temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"

            if seg_engine == "piper":
                try:
                    if not tts_state.piper_available:
                        raise FileNotFoundError("[Piper] Piper 引擎不可用")
                    synthesize_piper(text, temp_path, voice)
                    duration = get_audio_duration(temp_path)
                except (FileNotFoundError, Exception) as e:
                    # Piper 失败，自动降级到 Edge TTS
                    print(f"[TTS] Piper 失败(batch)，降级到 Edge: {e}")
                    if temp_path.exists():
                        temp_path.unlink()
                    seg_engine = "edge"
                    edge_voice = _get_edge_voice_for_piper(voice, seg_lang)
                    temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"
                    await synthesize_edge(text, edge_voice, edge_rate, "+0Hz", temp_path)
                    duration = get_audio_duration(temp_path)
            elif seg_engine == "mms":
                try:
                    duration = synthesize_mms_tts(text, temp_path)
                except Exception as e:
                    # MMS 失败，降级到 Edge TTS
                    print(f"[TTS] MMS 失败(batch)，降级到 Edge: {e}")
                    if temp_path.exists():
                        temp_path.unlink()
                    seg_engine = "edge"
                    edge_voice = _get_edge_voice_for_piper(voice, seg_lang)
                    temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"
                    await synthesize_edge(text, edge_voice, edge_rate, "+0Hz", temp_path)
                    duration = get_audio_duration(temp_path)
            else:
                await synthesize_edge(text, voice, edge_rate, "+0Hz", temp_path)
                duration = get_audio_duration(temp_path)

            results.append({
                "index": i,
                "text": text,
                "voice": voice,
                "speaker": speaker,
                "engine": seg_engine,
                "audio_url": f"/tts/segment_{audio_id}",
                "start_time": current_time,
                "duration": duration
            })
            current_time += duration

        return {"success": True, "segments": results, "engine": engine, "total_duration": current_time}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/synthesize-batch-stream")
async def synthesize_batch_stream(req: BatchSynthesizeRequest):
    """
    流式批量合成（SSE），实时返回进度
    每合成完一条字幕就推送一次进度事件
    """
    from fastapi.responses import StreamingResponse
    import json as _json

    def _sse(event: dict) -> str:
        """序列化 SSE 事件，使用 ensure_ascii=False 避免 Unicode 转义导致 JSON 过长被截断"""
        return f"data: {_json.dumps(event, ensure_ascii=False)}\n\n"

    # 初始引擎选择（外层变量，不要在 event_generator 内部重新赋值）
    initial_engine = resolve_engine(req.language, req.engine) if req.language else req.engine
    # 确保 rate 是字符串格式（edge_tts 要求 rate 为 str）
    edge_rate = _ensure_edge_rate(req.rate)

    async def event_generator():
        # 使用 current_engine 跟踪当前引擎，避免 Python 闭包变量赋值陷阱
        # （在闭包内赋值 engine 会导致 Python 把 engine 视为局部变量，覆盖外层同名变量）
        current_engine = initial_engine
        try:
            results = []
            current_time = 0.0
            total = len(req.segments)

            # 发送开始事件
            yield _sse({'type': 'start', 'total': total})

            for i, segment in enumerate(req.segments):
                text = segment.get("text", "")
                if not text:
                    yield _sse({'type': 'progress', 'index': i, 'total': total, 'text': '', 'skipped': True})
                    continue

                voice = segment.get("voice", req.default_voice)
                speaker = segment.get("speaker", None)
                audio_id = str(uuid.uuid4())

                # Speaker-based engine 路由
                if req.speaker_engine_routing and speaker:
                    seg_engine, seg_voice, seg_lang = resolve_speaker_engine(speaker, current_engine)
                    # 如果 segment 没有指定 voice，使用 speaker 对应的 voice
                    if not segment.get("voice"):
                        voice = seg_voice
                else:
                    seg_engine = current_engine
                    seg_lang = req.language

                # Piper/MMS 输出 WAV，Edge 输出 MP3
                if seg_engine in ("piper", "mms"):
                    temp_path = OUTPUT_DIR / f"segment_{audio_id}.wav"
                else:
                    temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"

                if seg_engine == "piper":
                    try:
                        if not tts_state.piper_available:
                            raise FileNotFoundError("[Piper] Piper 引擎不可用")
                        synthesize_piper(text, temp_path, voice)
                        duration = get_audio_duration(temp_path)
                    except (FileNotFoundError, Exception) as e:
                        # Piper 失败，自动降级到 Edge TTS
                        print(f"[TTS] Piper 失败，降级到 Edge: {e}")
                        # 删除可能已创建的不完整文件
                        if temp_path.exists():
                            temp_path.unlink()
                        # 切换到 Edge TTS
                        seg_engine = "edge"
                        edge_voice = _get_edge_voice_for_piper(voice, seg_lang)
                        temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"
                        await synthesize_edge(text, edge_voice, edge_rate, "+0Hz", temp_path)
                        duration = get_audio_duration(temp_path)
                        # 通知前端发生了降级
                        yield _sse({'type': 'fallback', 'from': 'piper', 'to': 'edge', 'reason': str(e)[:80], 'segment_index': i})
                elif seg_engine == "mms":
                    try:
                        duration = synthesize_mms_tts(text, temp_path)
                    except Exception as e:
                        # MMS 失败，降级到 Edge TTS
                        print(f"[TTS] MMS 失败，降级到 Edge: {e}")
                        if temp_path.exists():
                            temp_path.unlink()
                        seg_engine = "edge"
                        edge_voice = _get_edge_voice_for_piper(voice, seg_lang)
                        temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"
                        await synthesize_edge(text, edge_voice, edge_rate, "+0Hz", temp_path)
                        duration = get_audio_duration(temp_path)
                        yield _sse({'type': 'fallback', 'from': 'mms', 'to': 'edge', 'reason': str(e)[:80], 'segment_index': i})
                elif seg_engine == "edge":
                    try:
                        await synthesize_edge(text, voice, edge_rate, "+0Hz", temp_path)
                        duration = get_audio_duration(temp_path)
                    except Exception as e:
                        # Edge 失败，尝试 GPT-SoVITS 作为方案二
                        if tts_state.gptsovits_available:
                            print(f"[TTS] Edge 失败，尝试 GPT-SoVITS: {e}")
                            if temp_path.exists():
                                temp_path.unlink()
                            temp_path = OUTPUT_DIR / f"segment_{audio_id}.wav"
                            try:
                                gptsovits_voice = "narrator"
                                duration = synthesize_gptsovits(text, gptsovits_voice, temp_path, 1.0)
                                yield _sse({'type': 'fallback', 'from': 'edge', 'to': 'gptsovits', 'reason': str(e)[:80], 'segment_index': i})
                            except Exception as ge:
                                # GPT-SoVITS 也失败，尝试 MiniMax CLI 作为方案三
                                print(f"[TTS] GPT-SoVITS 也失败，尝试 MiniMax CLI: {ge}")
                                if tts_state.minimax_available:
                                    if temp_path.exists():
                                        temp_path.unlink()
                                    temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"
                                    try:
                                        minimax_voice = "Aiden"
                                        duration = synthesize_minimax(text, temp_path, minimax_voice)
                                        yield _sse({'type': 'fallback', 'from': 'edge', 'to': 'minimax', 'reason': f"Edge={e}, GPT-SoVITS={ge}"[:80], 'segment_index': i})
                                    except Exception as me:
                                        raise RuntimeError(f"Edge、GPT-SoVITS 和 MiniMax CLI 均失败: Edge={e}, GPT-SoVITS={ge}, MiniMax={me}")
                                else:
                                    raise RuntimeError(f"Edge 和 GPT-SoVITS 均失败，且 MiniMax CLI 不可用: Edge={e}, GPT-SoVITS={ge}")
                        elif tts_state.minimax_available:
                            # GPT-SoVITS 不可用，直接尝试 MiniMax CLI
                            print(f"[TTS] Edge 失败，GPT-SoVITS 不可用，尝试 MiniMax CLI: {e}")
                            if temp_path.exists():
                                temp_path.unlink()
                            temp_path = OUTPUT_DIR / f"segment_{audio_id}.mp3"
                            try:
                                minimax_voice = "Aiden"
                                duration = synthesize_minimax(text, temp_path, minimax_voice)
                                yield _sse({'type': 'fallback', 'from': 'edge', 'to': 'minimax', 'reason': str(e)[:80], 'segment_index': i})
                            except Exception as me:
                                raise RuntimeError(f"Edge 和 MiniMax CLI 均失败: Edge={e}, MiniMax={me}")
                        else:
                            raise RuntimeError(f"Edge TTS 失败，且 GPT-SoVITS 和 MiniMax CLI 均不可用: {e}")

                seg_result = {
                    "index": i,
                    "text": text,
                    "voice": voice,
                    "speaker": speaker,
                    "engine": seg_engine,
                    "audio_url": f"/tts/segment_{audio_id}",
                    "start_time": current_time,
                    "duration": duration
                }
                results.append(seg_result)
                current_time += duration

                yield _sse({'type': 'progress', 'index': i, 'total': total, 'text': text[:30], 'duration': duration, 'audio_url': seg_result['audio_url'], 'speaker': speaker, 'engine': seg_engine})

            # 发送完成事件
            yield _sse({'type': 'done', 'segments': results, 'total_duration': current_time, 'engine': current_engine, 'speaker_engine_routing': req.speaker_engine_routing})

        except Exception as e:
            yield _sse({'type': 'error', 'message': str(e)[:200]})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        }
    )

class MergeAudioRequest(BaseModel):
    segment_files: list[str] = Field(..., min_length=1, max_length=1000, description="分段音频文件名列表")
    subtitles: list[dict] | None = Field(None, description="字幕时间轴，用于对齐配音")
    async_mode: bool = Field(False, description="异步模式：为 true 时立即返回 job_id")
    crossfade_duration: float = Field(0.05, ge=0.0, le=1.0, description="交叉淡入淡出时长（秒），默认 0.05s (50ms)")

def _get_audio_duration(path: Union[str, Path]) -> float:
    """用 ffprobe 获取音频时长（兼容 str 和 Path）"""
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
            capture_output=True, text=True, timeout=10
        )
        return float(result.stdout.strip())
    except:
        return 0.0

def _generate_silence(duration: float, output_path: str, sample_rate: int = 22050) -> str:
    """用 FFmpeg 生成指定时长的静音音频文件"""
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i",
         f"anullsrc=r={sample_rate}:cl=mono",
         "-t", str(duration), "-c:a", "libmp3lame", "-b:a", "64k",
         output_path],
        capture_output=True, text=True, timeout=30
    )
    return output_path


def _merge_with_crossfade(file_paths: list, output_path: Path, crossfade_ms: int = 50) -> bool:
    """
    使用 FFmpeg acrossfade 实现 50ms 交叉淡入淡出合并音频

    基于 ZastTranslate 的实现：
    - 使用 acrossfade 滤镜实现平滑过渡
    - 默认 50ms 交叉淡入淡出

    Args:
        file_paths: 音频文件路径列表
        output_path: 输出文件路径
        crossfade_ms: 交叉淡入淡出时长（毫秒）

    Returns:
        是否成功
    """
    if len(file_paths) < 2:
        # 少于2个文件，直接复制
        if file_paths:
            import shutil
            shutil.copy(file_paths[0], output_path)
        return True

    # 构建复杂 filter 链
    # acrossfade=c0s=N:c1s=N - c0s/c1s 是每个输入的交叉淡入淡出时长（样本数）
    crossfade_samples = crossfade_ms * 48  # 48kHz * ms / 1000 ≈ 样本数

    # 构建 filter_complex 字符串
    # 每个音频都要先 pad 以补偿前面的交叉淡入
    n = len(file_paths)
    filter_parts = []

    for i in range(n):
        # 每个输入: [i]apad=whole_dur=N:padding_start=0:padding_end={crossfade_samples}[p{i}]
        # 但更简单的方法是用 acrossfade 滤镜链
        filter_parts.append(f"[{i}:a]")

    # 简化方法：使用 amix 配合 delay
    # 或者使用acrossfade，但需要正确的输入顺序

    # 更可靠的方法：先将所有音频转为相同格式，再用 filter_complex 交叉淡入
    filter_complex = ""
    inputs = " ".join(["-i", file_paths[0]])  # 至少需要两个输入

    # 实际上 FFmpeg concat+noreverse 与 acrossfade 结合的方式：
    # acrossfade=d={crossfade_ms/1000}

    # 简单实现：使用 AMix + 使用 adelay 模拟交叉
    # 最简单：直接用 acrossfade 滤镜

    # 动态构建 filter_complex
    # 格式：[0:a][1:a]acrossfade=c0s=N:c1s=N[out0];
    # [1:a][2:a]acrossfade=c0s=N:c1s=N[out1];...

    concat_filter = f"acrossfade=c0s={crossfade_ms}:c1s={crossfade_ms}"

    # 构建完整的 filter_complex
    for i in range(n - 1):
        concat_filter += f"[a{i}][a{i+1}]acrossfade=c0s={crossfade_ms}:c1s={crossfade_ms}"

    # 实际上这个逻辑不对，acrossfade 需要 [input0][input1]acrossfade=... 的格式

    # 正确的实现方式：
    # 构建每个段的 filter，然后 concat

    return False  # 暂未完成复杂 filter


def _merge_audio_crossfade_ffmpeg(file_paths: list, output_path: Path, crossfade_ms: int = 50) -> bool:
    """
    使用 FFmpeg filter_complex 实现交叉淡入淡出合并

    使用 acrossfade 滤镜实现段之间的平滑过渡
    基于 ZastTranslate 的 50ms 交叉淡入淡出实现
    """
    import shutil

    if not file_paths:
        return False

    if len(file_paths) == 1:
        shutil.copy(file_paths[0], output_path)
        return True

    # 转换为统一格式
    temp_wavs = []
    for fp in file_paths:
        temp_wav = str(output_path.parent / f"temp_{uuid.uuid4().hex[:8]}.wav")
        result = subprocess.run(
            ["ffmpeg", "-y", "-i", fp, "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "2", temp_wav],
            capture_output=True, text=True, timeout=60
        )
        if result.returncode == 0:
            temp_wavs.append(temp_wav)
        else:
            temp_wavs.append(fp)  # 降级使用原文件

    if len(temp_wavs) < 2:
        if temp_wavs:
            shutil.copy(temp_wavs[0], output_path)
        return True

    # 构建 filter_complex：跨段交叉淡入淡出
    # 正确的 acrossfade 链式实现
    n = len(temp_wavs)
    cf_dur = crossfade_ms / 1000.0

    # 逐步构建交叉淡入淡出链
    # 策略：每两个相邻文件做 acrossfade，然后将结果与下一个继续
    # 但 FFmpeg 的 acrossfade 输出只有一个流，需要特殊处理

    # 更好的方法：使用adelay和amix配合
    # 或者更简单：分步处理

    # 最简单可靠的方法：逐对合并
    current_files = temp_wavs[:]
    while len(current_files) > 1:
        next_files = []
        for i in range(0, len(current_files) - 1, 2):
            f1 = current_files[i]
            f2 = current_files[i + 1]
            out_file = str(output_path.parent / f"cf_{uuid.uuid4().hex[:8]}.wav")

            cmd = [
                "ffmpeg", "-y", "-i", f1, "-i", f2,
                "-filter_complex",
                f"[0:a][1:a]acrossfade=d={cf_dur}:c0=0:c1=0[outa]",
                "-map", "[outa]",
                "-acodec", "pcm_s16le",
                out_file
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if result.returncode == 0:
                next_files.append(out_file)
                # 清理中间文件
                try:
                    Path(f1).unlink(missing_ok=True) if "temp_" in f1 else None
                    Path(f2).unlink(missing_ok=True) if "temp_" in f2 else None
                except:
                    pass
            else:
                # 失败，复制第一个
                shutil.copy(f1, out_file)
                next_files.append(out_file)

        # 如果是奇数，复制最后一个
        if len(current_files) % 2 == 1:
            next_files.append(current_files[-1])

        current_files = next_files

    # current_files 现在只有一个文件
    if current_files:
        # 转为最终格式
        result = subprocess.run(
            ["ffmpeg", "-y", "-i", current_files[0],
             "-acodec", "libmp3lame", "-b:a", "128k", str(output_path)],
            capture_output=True, text=True, timeout=120
        )

        # 清理
        try:
            Path(current_files[0]).unlink(missing_ok=True)
        except:
            pass

        return result.returncode == 0

    return False


@app.post("/merge-audio")
async def merge_audio(req: MergeAudioRequest):
    """
    将多段音频合并为一条完整音频文件
    如果提供了 subtitles 时间轴，会按时间对齐插入静音
    当 async_mode=True 时立即返回 job_id，后台执行
    支持 crossfade_duration 参数实现 50ms 交叉淡入淡出
    """
    if not req.segment_files:
        raise HTTPException(status_code=400, detail="无音频片段")

    if req.async_mode:
        # 异步模式：立即返回 job_id，后台执行
        job_id = jobs.create("merge-audio", {
            "segment_files": req.segment_files,
            "subtitles": req.subtitles,
            "crossfade_duration": req.crossfade_duration,
        })

        def do_work(progress_cb):
            return _do_merge_audio(progress_cb, req.segment_files, req.subtitles, req.crossfade_duration)

        jobs.run_async(job_id, do_work)
        return {"job_id": job_id, "message": "任务已提交，后台执行中"}
    else:
        # 同步模式：直接执行（向后兼容）
        def sync_progress(progress, message=""):
            pass
        result = _do_merge_audio(sync_progress, req.segment_files, req.subtitles, req.crossfade_duration)
        return result


def _do_merge_audio(progress_cb, segment_files, subtitles, crossfade_duration=0.05):
    """
    执行音频合并的核心逻辑（提取出来支持异步）
    progress_cb: 进度回调，签名 (progress: int, message: str)
    """
    from pathlib import Path as P
    print(f"[MergeAudio] 开始合并 {len(segment_files)} 段音频")
    print(f"[MergeAudio] 前5个文件: {segment_files[:5]}")

    file_paths = []
    missing_files = []
    for i, f in enumerate(segment_files):
        p = OUTPUT_DIR / f
        if p.exists():
            file_paths.append(str(p))
            continue
        p_wav = OUTPUT_DIR / f"{f}.wav" if not f.endswith('.wav') else None
        if p_wav and p_wav.exists():
            file_paths.append(str(p_wav))
            continue
        p_mp3 = OUTPUT_DIR / f"{f}.mp3" if not f.endswith('.mp3') else None
        if p_mp3 and p_mp3.exists():
            file_paths.append(str(p_mp3))
            continue
        stem = P(f).stem
        for ext in [".wav", ".mp3"]:
            p_ext = OUTPUT_DIR / f"{stem}{ext}"
            if p_ext.exists():
                file_paths.append(str(p_ext))
                break
        else:
            missing_files.append(f)
            print(f"[MergeAudio] ⚠️ 音频文件缺失，跳过第{i+1}段: {f}")
            continue

    if missing_files:
        print(f"[MergeAudio] ⚠️ 共有 {len(missing_files)} 个文件缺失（已跳过），有效文件: {len(file_paths)}")

    if not file_paths:
        raise Exception(f"所有 {len(segment_files)} 个音频文件均不存在，无法合并")

    print(f"[MergeAudio] 找到 {len(file_paths)} 个有效文件，开始合并")

    progress_cb(10, "准备合并音频...")
    merge_id = str(uuid.uuid4())
    concat_path = OUTPUT_DIR / f"concat_{merge_id}.txt"

    all_wav = all(p.endswith('.wav') for p in file_paths)
    output_ext = ".mp3"
    output_path = OUTPUT_DIR / f"merged_{merge_id}{output_ext}"

    if subtitles and len(subtitles) == len(file_paths):
        progress_cb(20, f"按时间轴对齐合并 {len(file_paths)} 段...")
        concat_entries = []
        current_time = 0.0
        silence_files = []

        for i, (audio_path, sub) in enumerate(zip(file_paths, subtitles)):
            start_time = float(sub.get('start_time', 0))
            end_time = float(sub.get('end_time', 0))

            if start_time > current_time:
                silence_duration = start_time - current_time
                if silence_duration > 0.05:
                    silence_path = str(OUTPUT_DIR / f"silence_{merge_id}_{i}.mp3")
                    _generate_silence(silence_duration, silence_path)
                    concat_entries.append(silence_path)
                    silence_files.append(silence_path)

            concat_entries.append(audio_path)
            audio_dur = _get_audio_duration(audio_path)
            subtitle_dur = end_time - start_time

            if audio_dur > 0 and audio_dur < subtitle_dur - 0.1:
                padding_duration = subtitle_dur - audio_dur
                if padding_duration > 0.05:
                    silence_path = str(OUTPUT_DIR / f"silence_{merge_id}_{i}_pad.mp3")
                    _generate_silence(padding_duration, silence_path)
                    concat_entries.append(silence_path)
                    silence_files.append(silence_path)

            current_time = end_time
            progress_cb(20 + int(i / len(file_paths) * 50), f"处理第 {i+1}/{len(file_paths)} 段...")

        with open(concat_path, "w", encoding="utf-8") as f:
            for p in concat_entries:
                safe_p = p.replace("'", "'\\''")
                f.write(f"file '{safe_p}'\n")

        progress_cb(70, "FFmpeg 合并中...")
        print(f"[MergeAudio] FFmpeg 合并: {len(concat_entries)} 个条目 -> {output_path}")
        result = subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_path),
             "-c:a", "libmp3lame", "-b:a", "128k", str(output_path)],
            capture_output=True, text=True, timeout=600
        )

        for sf in silence_files:
            try:
                P(sf).unlink(missing_ok=True)
            except:
                pass
    else:
        if subtitles and len(subtitles) != len(file_paths):
            print(f"[MergeAudio] ⚠️ 字幕数({len(subtitles)})与文件数({len(file_paths)})不匹配，使用直接拼接")
        progress_cb(30, "直接拼接音频...")

        # 如果启用了交叉淡入淡出且有多个文件
        if crossfade_duration > 0 and len(file_paths) >= 2:
            crossfade_ms = int(crossfade_duration * 1000)  # 转换为毫秒
            print(f"[MergeAudio] 使用 {crossfade_ms}ms 交叉淡入淡出合并 {len(file_paths)} 个文件")
            progress_cb(40, f"交叉淡入淡出合并 ({crossfade_ms}ms)...")

            success = _merge_audio_crossfade_ffmpeg(file_paths, output_path, crossfade_ms)

            if not success:
                # 降级到普通拼接
                print(f"[MergeAudio] 交叉淡入淡出失败，降级到普通拼接")
                with open(concat_path, "w", encoding="utf-8") as f:
                    for p in file_paths:
                        safe_p = p.replace("'", "'\\''")
                        f.write(f"file '{safe_p}'\n")
                result = subprocess.run(
                    ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_path),
                     "-c:a", "libmp3lame", "-b:a", "128k", str(output_path)],
                    capture_output=True, text=True, timeout=600
                )
            else:
                result = type('obj', (object,), {'returncode': 0})()
        else:
            with open(concat_path, "w", encoding="utf-8") as f:
                for p in file_paths:
                    safe_p = p.replace("'", "'\\''")
                    f.write(f"file '{safe_p}'\n")

            print(f"[MergeAudio] FFmpeg 直接拼接: {len(file_paths)} 个文件 -> {output_path}")
            result = subprocess.run(
                ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_path),
                 "-c:a", "libmp3lame", "-b:a", "128k", str(output_path)],
                capture_output=True, text=True, timeout=600
            )

    if concat_path.exists():
        concat_path.unlink()

    print(f"[MergeAudio] FFmpeg 返回码: {result.returncode}")
    if result.returncode != 0:
        print(f"[MergeAudio] FFmpeg 错误: {result.stderr[-500:]}")
        raise Exception(f"合并音频失败: {result.stderr[-200:]}")

    print(f"[MergeAudio] 输出文件: {output_path} (存在: {output_path.exists()}, 大小: {output_path.stat().st_size if output_path.exists() else 0})")
    progress_cb(100, "完成")
    return {
        "success": True,
        "audio_path": str(output_path),
        "filename": output_path.name
    }

# ============================================================
# 异步任务管理端点（参考 CapCut Mate 的 job 模式）
# ============================================================

@app.get("/job/{job_id}/status")
async def get_job_status(job_id: str):
    """
    查询任务状态（轮询接口）
    返回: {id, type, status, progress, message, result, error}
    """
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"任务不存在: {job_id}")
    return job.to_dict()


@app.get("/jobs")
async def list_jobs(type: str = None, limit: int = 50):
    """列出最近的任务"""
    return {"jobs": jobs.list_jobs(job_type=type, limit=limit)}


@app.post("/job/{job_id}/cancel")
async def cancel_job(job_id: str):
    """取消任务（仅 pending 状态可取消）"""
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"任务不存在: {job_id}")
    if job.status != JobStatus.PENDING:
        raise HTTPException(status_code=400, detail=f"任务已在执行中，无法取消: {job.status.value}")
    jobs.update(job_id, status=JobStatus.CANCELLED, message="用户取消")
    return {"message": "任务已取消"}


class ReplaceAudioRequest(BaseModel):
    source_video_path: str = Field(..., min_length=1, max_length=500, description="源视频路径")
    audio_path: str = Field(..., min_length=1, max_length=500, description="音频文件路径")
    output_filename: str = Field(..., min_length=1, max_length=200, pattern=r"^[\w\-. ]+\.(mp4|avi|mov|mkv)$", description="输出文件名")

class BurnSubtitlesRequest(BaseModel):
    source_video_path: str = Field(..., min_length=1, max_length=500, description="源视频路径")
    srt_content: str = Field(..., min_length=1, max_length=500000, description="SRT字幕内容")
    output_filename: str = Field(..., min_length=1, max_length=200, pattern=r"^[\w\-. ]+\.(mp4|avi|mov|mkv)$", description="输出文件名")

class ComposeVideoRequest(BaseModel):
    source_video_path: str = Field(..., min_length=1, max_length=500, description="源视频路径")
    srt_content: str = Field(..., min_length=1, max_length=500000, description="SRT字幕内容")
    audio_path: str = Field("", max_length=500, description="音频文件路径")
    output_filename: str = Field(..., min_length=1, max_length=200, pattern=r"^[\w\-. ]+\.(mp4|avi|mov|mkv)$", description="输出文件名")


@app.post("/compose-video-async")
async def compose_video_async(req: ComposeVideoRequest):
    """
    异步合成视频（烧录字幕 + 替换音轨）
    立即返回 job_id，前端轮询状态
    使用 Python + FFmpeg 直接执行（绕过 Rust 同步限制）
    """
    job_id = jobs.create("compose-video", {
        "source_video_path": req.source_video_path,
        "audio_path": req.audio_path,
        "output_filename": req.output_filename,
    })

    def do_work(progress_cb):
        from pathlib import Path
        import tempfile, subprocess

        progress_cb(10, "准备合成视频...")
        source = Path(req.source_video_path)
        if not source.exists():
            raise Exception(f"视频文件不存在: {source}")

        output_dir = source.parent
        output_full = output_dir / req.output_filename

        # 保存 SRT 到临时文件（使用视频同目录避免路径转义问题）
        srt_name = f"temp_{source.stem}_{int(time.time())}.srt"
        srt_path = output_dir / srt_name
        srt_path.write_text(req.srt_content, encoding='utf-8')

        progress_cb(30, "正在烧录字幕和替换音轨...")
        try:
            # FFmpeg subtitles 滤镜路径转义规则（Windows）：
            # 1. 反斜杠 → 正斜杠
            # 2. 冒号必须双重转义 C: → C\\: （FFmpeg filtergraph 两层解析，需要 \\\\ 传递 \\ 给 libass）
            # 3. 不能用单引号包裹（subprocess 列表模式单引号是字面量）
            srt_path_ffmpeg = str(srt_path).replace('\\', '/').replace(':', '\\\\:')
            source_ffmpeg = str(source)
            output_ffmpeg = str(output_full)

            print(f"[Compose] SRT 原始路径: {srt_path}")
            print(f"[Compose] SRT 转义路径: {srt_path_ffmpeg}")
            print(f"[Compose] FFmpeg -vf: subtitles={srt_path_ffmpeg}:force_style=FontSize=24,BackColour=&H80000000,Outline=2,OutlineColour=&H00000000,BorderStyle=4")

            if req.audio_path and req.audio_path.strip():
                audio_ffmpeg = str(req.audio_path)
                result = subprocess.run(
                    ["ffmpeg", "-y",
                     "-i", source_ffmpeg,
                     "-i", audio_ffmpeg,
                     "-vf", f"subtitles={srt_path_ffmpeg}:force_style=FontSize=24,BackColour=\\&H80000000,Outline=2,OutlineColour=\\&H00000000,BorderStyle=4",
                     "-c:v", "libx264", "-preset", "fast",
                     "-c:a", "aac", "-b:a", "128k",
                     "-shortest", output_ffmpeg],
                    capture_output=True, text=True, timeout=600
                )
            else:
                result = subprocess.run(
                    ["ffmpeg", "-y",
                     "-i", source_ffmpeg,
                     "-vf", f"subtitles={srt_path_ffmpeg}:force_style=FontSize=24,BackColour=\\&H80000000,Outline=2,OutlineColour=\\&H00000000,BorderStyle=4",
                     "-c:v", "libx264", "-preset", "fast",
                     "-c:a", "aac", "-b:a", "128k",
                     output_ffmpeg],
                    capture_output=True, text=True, timeout=600
                )
        finally:
            try:
                srt_path.unlink(missing_ok=True)
            except:
                pass

        progress_cb(90, "清理临时文件...")
        if result.returncode != 0:
            raise Exception(f"视频合成失败: {result.stderr[-300:]}")

        progress_cb(100, "完成")
        return {
            "success": True,
            "output_path": str(output_full),
            "filename": req.output_filename
        }

    jobs.run_async(job_id, do_work)
    return {"job_id": job_id, "message": "视频合成任务已提交，后台执行中"}


@app.post("/replace-audio-async")
async def replace_audio_async(req: ReplaceAudioRequest):
    """异步替换音轨（不烧录字幕），使用 FFmpeg -c:v copy 快速处理"""
    job_id = jobs.create("replace-audio", {
        "source_video_path": req.source_video_path,
        "audio_path": req.audio_path,
        "output_filename": req.output_filename,
    })

    def do_work(progress_cb):
        from pathlib import Path
        import subprocess

        progress_cb(10, "准备替换音轨...")
        source = Path(req.source_video_path)
        if not source.exists():
            raise Exception(f"视频文件不存在: {source}")

        audio = Path(req.audio_path)
        if not audio.exists():
            raise Exception(f"音频文件不存在: {req.audio_path}")

        output_dir = source.parent
        output_full = output_dir / req.output_filename

        progress_cb(30, "正在替换音轨...")
        result = subprocess.run(
            ["ffmpeg", "-y",
             "-i", str(source),
             "-i", str(audio),
             "-c:v", "copy",
             "-c:a", "aac", "-b:a", "128k",
             "-map", "0:v:0",
             "-map", "1:a:0",
             str(output_full)],
            capture_output=True, text=True, timeout=600
        )

        if result.returncode != 0:
            raise Exception(f"替换音轨失败: {result.stderr[-300:]}")

        progress_cb(100, "完成")
        return {
            "success": True,
            "output_path": str(output_full),
            "output_filename": req.output_filename
        }

    jobs.run_async(job_id, do_work)
    return {"job_id": job_id, "status": "started"}


@app.post("/burn-subtitles-async")
async def burn_subtitles_async(req: BurnSubtitlesRequest):
    """异步烧录字幕（不替换音轨），使用 FFmpeg subtitles 滤镜"""
    job_id = jobs.create("burn-subtitles", {
        "source_video_path": req.source_video_path,
        "srt_content": req.srt_content,
        "output_filename": req.output_filename,
    })

    def do_work(progress_cb):
        from pathlib import Path
        import subprocess

        progress_cb(10, "准备烧录字幕...")
        source = Path(req.source_video_path)
        if not source.exists():
            raise Exception(f"视频文件不存在: {source}")

        output_dir = source.parent
        output_full = output_dir / req.output_filename

        srt_name = f"temp_burn_{source.stem}_{int(time.time())}.srt"
        srt_path = output_dir / srt_name
        srt_path.write_text(req.srt_content, encoding='utf-8')

        progress_cb(30, "正在烧录字幕...")
        try:
            srt_path_ffmpeg = str(srt_path).replace('\\', '/').replace(':', '\\\\:')
            print(f"[Burn] SRT 原始路径: {srt_path}")
            print(f"[Burn] SRT 转义路径: {srt_path_ffmpeg}")

            result = subprocess.run(
                ["ffmpeg", "-y",
                 "-i", str(source),
                 "-vf", f"subtitles={srt_path_ffmpeg}:force_style=FontSize=24,BackColour=\\&H80000000,Outline=2,OutlineColour=\\&H00000000,BorderStyle=4",
                 "-c:v", "libx264", "-preset", "fast",
                 "-c:a", "copy",
                 str(output_full)],
                capture_output=True, text=True, timeout=600
            )
        finally:
            try:
                srt_path.unlink(missing_ok=True)
            except:
                pass

        if result.returncode != 0:
            raise Exception(f"烧录字幕失败: {result.stderr[-300:]}")

        progress_cb(100, "完成")
        return {
            "success": True,
            "output_path": str(output_full),
            "output_filename": req.output_filename
        }

    jobs.run_async(job_id, do_work)
    return {"job_id": job_id, "status": "started"}


@app.get("/tts/{audio_id}")
async def get_audio(audio_id: str):
    # 优先查找 WAV（Piper/MMS 输出），再查找 MP3（Edge 输出）
    for ext, mime in [(".wav", "audio/wav"), (".mp3", "audio/mpeg")]:
        audio_path = OUTPUT_DIR / f"tts_{audio_id}{ext}"
        if audio_path.exists():
            from fastapi.responses import FileResponse
            return FileResponse(audio_path, media_type=mime)
    for ext, mime in [(".wav", "audio/wav"), (".mp3", "audio/mpeg")]:
        audio_path = OUTPUT_DIR / f"segment_{audio_id}{ext}"
        if audio_path.exists():
            from fastapi.responses import FileResponse
            return FileResponse(audio_path, media_type=mime)
    raise HTTPException(status_code=404, detail="音频文件不存在")

class SpeakerDiarizationRequest(BaseModel):
    """说话人识别请求"""
    audio_url: str = Field(..., min_length=1, max_length=1000, pattern=r"^(https?://|file://).+$", description="音频URL")

class SpeakerMappingRequest(BaseModel):
    """说话人到声音的映射请求"""
    speakers: list[dict] = Field(..., min_length=1, description="说话人列表")
    language: str = Field("en", pattern=r"^[a-z]{2,3}$", description="语言代码")
    engine: str = Field("piper", pattern=r"^(piper|edge|mms|minimax)$", description="TTS引擎")

@app.post("/speaker-diarization")
async def speaker_diarization(audio: UploadFile = File(...)):
    """
    说话人识别
    调用说话人识别服务分析音频，返回说话人信息
    """
    try:
        # 转发到说话人识别服务
        files = {
            'audio': (audio.filename, await audio.read(), audio.content_type)
        }
        response = requests.post(
            "http://localhost:19006/diarize",
            files=files,
            timeout=60
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        
        return response.json()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"说话人识别失败：{str(e)}")

@app.post("/speaker-diarization-url")
async def speaker_diarization_url(request: SpeakerDiarizationRequest):
    """
    基于音频 URL 进行说话人识别
    支持 file:// 本地路径：读取文件后转发到说话人识别服务
    """
    try:
        audio_url = request.audio_url
        
        # 如果是本地文件路径，读取文件后通过文件上传方式转发
        if audio_url.startswith("file://"):
            local_path = audio_url[7:]  # 去掉 file:// 前缀
            # Windows 路径可能以 /C:/ 开头，需要处理
            if local_path.startswith("/") and len(local_path) > 2 and local_path[2] == ':':
                local_path = local_path[1:]  # 去掉开头的 /

            local_file = Path(local_path).resolve()

            # 路径白名单验证：只允许访问 output/ 和 uploads/ 目录
            ALLOWED_AUDIO_DIRS = [
                (Path(__file__).parent / "output").resolve(),
                (Path(__file__).parent / "uploads").resolve(),
            ]
            if not any(str(local_file).startswith(str(d)) for d in ALLOWED_AUDIO_DIRS):
                raise HTTPException(status_code=403, detail="非法路径：路径不在允许范围内")

            if not local_file.exists():
                raise HTTPException(status_code=400, detail=f"本地文件不存在: {local_path}")

            print(f"[Speaker] 使用本地文件: {local_path}")

            # 读取文件并转发到说话人识别服务
            with open(local_file, 'rb') as f:
                files = {'audio': (local_file.name, f, 'audio/wav')}
                response = requests.post(
                    "http://localhost:19006/diarize",
                    files=files,
                    timeout=120
                )
        else:
            response = requests.post(
                "http://localhost:19006/diarize-url",
                json={"audio_url": audio_url},
                timeout=60
            )
        
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        
        return response.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"说话人识别失败：{str(e)}")

@app.post("/speaker-to-voice")
async def speaker_to_voice(request: SpeakerMappingRequest):
    """
    说话人到声音的自动映射
    为每个说话人分配不同的声音
    如果指定引擎没有该语言的声音，自动降级到 Edge
    """
    try:
        engine = request.engine
        # 如果指定引擎没有该语言的声音，自动降级到 Edge
        if request.language not in VOICES.get(engine, {}) or not VOICES[engine][request.language]:
            if engine != "edge" and request.language in VOICES.get("edge", {}) and VOICES["edge"][request.language]:
                print(f"[TTS] 引擎 {engine} 不支持语言 {request.language}，自动降级到 Edge")
                engine = "edge"
        
        voices = VOICES[engine][request.language]
        
        if not voices:
            raise HTTPException(status_code=400, detail="该语言/引擎组合没有可用声音")
        
        # 为每个说话人分配声音
        mappings = []
        for i, speaker in enumerate(request.speakers):
            voice_index = i % len(voices)
            voice = list(voices.keys())[voice_index]
            mappings.append({
                "speaker_id": speaker["id"],
                "voice": voice,
                "voice_name": voices[voice]
            })
        
        return {
            "success": True,
            "mappings": mappings,
            "total_speakers": len(request.speakers),
            "total_voices": len(voices),
            "engine": engine  # 返回实际使用的引擎
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"声音映射失败：{str(e)}")

# ==================== GPT-SoVITS 端点 ====================

class GPTSynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000, description="要合成的文本")
    voice_id: str = Field("narrator", min_length=1, max_length=50, description="角色ID")
    speed_factor: float = Field(1.0, ge=0.5, le=2.0, description="语速因子")

class GPTBatchSynthesizeRequest(BaseModel):
    segments: list[dict] = Field(..., min_length=1, max_length=1000, description="字幕段列表")
    default_voice: str = Field("narrator", min_length=1, max_length=50, description="默认角色ID")

@app.get("/gptsovits/voices")
async def list_gptsovits_voices():
    """获取可用的 GPT-SoVITS 角色列表"""
    return {
        "voices": GPT_SOVITS_VOICES,
        "current_gpt": tts_state.gptsovits_current_gpt,
        "current_sovits": tts_state.gptsovits_current_sovits
    }

@app.post("/gptsovits/synthesize")
async def gptsovits_synthesize(req: GPTSynthesizeRequest):
    """
    GPT-SoVITS 语音合成
    voice_id: 角色ID（fulina/hutao/narrator 或自定义）
    speed_factor: 语速 (0.5 - 2.0)
    """
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用，请先启动 GPT-SoVITS（默认端口 9881）")
    if not req.text:
        raise HTTPException(status_code=400, detail="文本不能为空")

    audio_id = str(uuid.uuid4())
    audio_path = OUTPUT_DIR / f"gptsovits_{audio_id}.wav"

    try:
        duration = synthesize_gptsovits(req.text, req.voice_id, audio_path, req.speed_factor)
        return {
            "success": True,
            "audio_id": audio_id,
            "audio_path": str(audio_path),
            "audio_url": f"/tts/gptsovits_{audio_id}",
            "engine": "gptsovits",
            "voice_id": req.voice_id,
            "duration": duration
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"GPT-SoVITS 合成失败: {str(e)}")

@app.post("/gptsovits/synthesize-base64")
async def gptsovits_synthesize_base64(req: GPTSynthesizeRequest):
    """GPT-SoVITS 合成，返回 Base64 编码"""
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")

    audio_id = str(uuid.uuid4())
    audio_path = OUTPUT_DIR / f"gptsovits_{audio_id}.wav"

    try:
        duration = synthesize_gptsovits(req.text, req.voice_id, audio_path, req.speed_factor)
        with open(audio_path, "rb") as f:
            audio_base64 = base64.b64encode(f.read()).decode("utf-8")
        audio_path.unlink()
        return {
            "success": True,
            "audio_base64": audio_base64,
            "engine": "gptsovits",
            "voice_id": req.voice_id,
            "duration": duration,
            "format": "wav"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"GPT-SoVITS 合成失败: {str(e)}")

@app.post("/gptsovits/synthesize-batch")
async def gptsovits_synthesize_batch(req: GPTBatchSynthesizeRequest):
    """GPT-SoVITS 批量合成"""
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")

    try:
        results = []
        current_time = 0.0

        for i, segment in enumerate(req.segments):
            text = segment.get("text", "")
            if not text:
                continue

            voice_id = segment.get("voice_id", req.default_voice)
            speed_factor = segment.get("speed_factor", 1.0)
            audio_id = str(uuid.uuid4())
            audio_path = OUTPUT_DIR / f"gptsovits_segment_{audio_id}.wav"

            try:
                duration = synthesize_gptsovits(text, voice_id, audio_path, speed_factor)
            except Exception as e:
                print(f"[GPT-SoVITS] 批量合成第 {i} 条失败: {e}")
                # 失败时跳过或用占位符
                duration = 1.0
                results.append({
                    "index": i,
                    "text": text,
                    "voice_id": voice_id,
                    "audio_url": None,
                    "start_time": current_time,
                    "duration": duration,
                    "error": str(e)[:100]
                })
                current_time += duration
                continue

            results.append({
                "index": i,
                "text": text,
                "voice_id": voice_id,
                "audio_url": f"/tts/gptsovits_segment_{audio_id}",
                "start_time": current_time,
                "duration": duration
            })
            current_time += duration

        return {
            "success": True,
            "segments": results,
            "engine": "gptsovits",
            "total_duration": current_time
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"GPT-SoVITS 批量合成失败: {str(e)}")

@app.post("/gptsovits/synthesize-batch-stream")
async def gptsovits_synthesize_batch_stream(req: GPTBatchSynthesizeRequest):
    """GPT-SoVITS 流式批量合成（SSE）"""
    from fastapi.responses import StreamingResponse
    import json as _json

    def _sse(event: dict) -> str:
        return f"data: {_json.dumps(event, ensure_ascii=False)}\n\n"

    async def event_generator():
        try:
            results = []
            current_time = 0.0
            total = len(req.segments)

            yield _sse({'type': 'start', 'total': total, 'engine': 'gptsovits'})

            for i, segment in enumerate(req.segments):
                text = segment.get("text", "")
                if not text:
                    yield _sse({'type': 'progress', 'index': i, 'total': total, 'text': '', 'skipped': True})
                    continue

                voice_id = segment.get("voice_id", req.default_voice)
                speed_factor = segment.get("speed_factor", 1.0)
                audio_id = str(uuid.uuid4())
                audio_path = OUTPUT_DIR / f"gptsovits_segment_{audio_id}.wav"

                try:
                    duration = synthesize_gptsovits(text, voice_id, audio_path, speed_factor)
                except Exception as e:
                    print(f"[GPT-SoVITS] 流式合成第 {i} 条失败: {e}")
                    yield _sse({'type': 'error', 'index': i, 'message': str(e)[:100]})
                    continue

                seg_result = {
                    "index": i,
                    "text": text,
                    "voice_id": voice_id,
                    "audio_url": f"/tts/gptsovits_segment_{audio_id}",
                    "start_time": current_time,
                    "duration": duration
                }
                results.append(seg_result)
                current_time += duration

                yield _sse({'type': 'progress', 'index': i, 'total': total, 'text': text[:30], 'duration': duration, 'audio_url': seg_result['audio_url']})

            yield _sse({'type': 'done', 'segments': results, 'total_duration': current_time, 'engine': 'gptsovits'})

        except Exception as e:
            yield _sse({'type': 'error', 'message': str(e)[:200]})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        }
    )

@app.post("/gptsovits/set-voice")
async def gptsovits_set_voice(voice_id: str):
    """设置当前使用的角色声音"""
    if voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=400, detail=f"未知的 voice_id: {voice_id}")
    voice_config = GPT_SOVITS_VOICES[voice_id]
    return {
        "success": True,
        "voice_id": voice_id,
        "config": voice_config
    }

@app.get("/gptsovits/status")
async def gptsovits_status():
    """检查 GPT-SoVITS 服务状态"""
    check_gptsovits()
    return {
        "available": tts_state.gptsovits_available,
        "current_gpt": tts_state.gptsovits_current_gpt,
        "current_sovits": tts_state.gptsovits_current_sovits,
        "api_url": GPT_SOVITS_API_URL
    }

@app.get("/gptsovits/cloned-voices")
async def list_cloned_voices():
    """
    获取所有克隆声音列表。
    返回 voice_id、voice_name、prompt_lang、created_at，不包含敏感路径信息。
    """
    voices = []
    for voice_id, config in GPT_SOVITS_VOICES.items():
        if not voice_id.startswith("cloned_"):
            continue
        desc = config.get("desc", "")
        voice_name = desc.replace("克隆声音 - ", "") if desc.startswith("克隆声音 - ") else voice_id
        voices.append({
            "voice_id": voice_id,
            "voice_name": voice_name,
            "prompt_lang": config.get("prompt_lang", "zh"),
            "created_at": desc  # desc 中无时间信息，由前端或调用方维护；此处仅作占位
        })
    return {"voices": voices}


@app.delete("/gptsovits/cloned-voices/{voice_id}")
async def delete_cloned_voice(voice_id: str):
    """
    删除指定的克隆声音。
    删除对应的 ref_audio 文件，从 GPT_SOVITS_VOICES 中移除，并持久化配置。
    """
    if voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=404, detail=f"克隆声音不存在: {voice_id}")

    config = GPT_SOVITS_VOICES[voice_id]
    ref_audio = config.get("ref_audio", "")
    if ref_audio:
        try:
            Path(ref_audio).unlink(missing_ok=True)
        except Exception as e:
            logger.warning(f"删除参考音频文件失败: {e}")

    del GPT_SOVITS_VOICES[voice_id]
    save_cloned_voices()
    return {"success": True, "message": "已删除"}


class UpdateClonedVoiceRequest(BaseModel):
    """更新克隆声音请求"""
    voice_name: str = Field(..., min_length=1, max_length=50, description="新的声音名称")


@app.put("/gptsovits/cloned-voices/{voice_id}")
async def update_cloned_voice(voice_id: str, req: UpdateClonedVoiceRequest):
    """
    更新克隆声音的显示名称。
    修改 desc 字段并持久化配置。
    """
    if voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=404, detail=f"克隆声音不存在: {voice_id}")

    GPT_SOVITS_VOICES[voice_id]["desc"] = f"克隆声音 - {req.voice_name}"
    save_cloned_voices()

    return {
        "voice_id": voice_id,
        "voice_name": req.voice_name,
        "prompt_lang": GPT_SOVITS_VOICES[voice_id].get("prompt_lang", "zh"),
        "desc": GPT_SOVITS_VOICES[voice_id]["desc"]
    }


class PreviewClonedVoiceRequest(BaseModel):
    """预览克隆声音请求"""
    text: str = Field("这是一段测试音频，用于预览克隆声音的效果。", min_length=1, max_length=500, description="预览文本")


@app.post("/gptsovits/cloned-voices/{voice_id}/preview")
async def preview_cloned_voice(voice_id: str, req: PreviewClonedVoiceRequest = None):
    """
    预览克隆声音效果。
    使用 synthesize_gptsovits_cross_lang 合成示例音频，返回 base64 编码数据。
    """
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")

    if voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=404, detail=f"克隆声音不存在: {voice_id}")

    voice_config = GPT_SOVITS_VOICES[voice_id]
    ref_audio = voice_config.get("ref_audio", "")
    prompt_text = voice_config.get("prompt_text", "")
    prompt_lang = voice_config.get("prompt_lang", "zh")

    if not ref_audio or not prompt_text:
        raise HTTPException(status_code=400, detail="克隆声音配置不完整")

    preview_text = req.text if req else "这是一段测试音频，用于预览克隆声音的效果。"
    audio_id = str(uuid.uuid4())
    audio_path = OUTPUT_DIR / f"cloned_preview_{audio_id}.wav"

    try:
        duration = synthesize_gptsovits_cross_lang(
            text=preview_text,
            text_lang=prompt_lang,
            ref_audio_path=ref_audio,
            prompt_text=prompt_text,
            prompt_lang=prompt_lang,
            output=audio_path,
            speed_factor=1.0
        )
        with open(audio_path, "rb") as f:
            audio_base64 = base64.b64encode(f.read()).decode("utf-8")
        audio_path.unlink()
        return {
            "success": True,
            "audio_base64": audio_base64,
            "duration": duration,
            "format": "wav"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"预览合成失败: {str(e)}")

# ==================== 视频声音克隆 ====================
# 新流程：提取视频片段 → 克隆音色 → 生成多语言配音

def extract_speaker_reference_audio(video_path: str, speaker_segments: list, output_dir: Path) -> dict:
    """
    从视频中自动提取每个说话人的参考音频。
    对每个说话人，选择其最长的片段（或合并前3个片段）。
    使用 ffmpeg 截取音频为 16kHz 单声道 WAV。
    返回 {speaker_id: {"audio_path": str, "duration": float}}。
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    result = {}

    # 按 speaker_id 分组
    segments_by_speaker: dict = {}
    for seg in speaker_segments:
        sid = seg.get("speaker_id")
        if sid is None:
            continue
        segments_by_speaker.setdefault(sid, []).append(seg)

    for speaker_id, segments in segments_by_speaker.items():
        if not segments:
            continue
        # 选择最长片段
        segments.sort(key=lambda s: s.get("end_time", 0) - s.get("start_time", 0), reverse=True)
        best_seg = segments[0]
        start_time = float(best_seg.get("start_time", 0))
        end_time = float(best_seg.get("end_time", 0))
        duration = end_time - start_time
        if duration <= 0:
            continue

        output_path = output_dir / f"speaker_{speaker_id}_ref.wav"
        try:
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", video_path,
                    "-ss", str(start_time), "-t", str(duration),
                    "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1",
                    str(output_path)
                ],
                capture_output=True, text=True, timeout=60
            )
            if output_path.exists() and output_path.stat().st_size > 0:
                # 获取实际时长
                actual_duration = get_audio_duration(output_path)
                result[speaker_id] = {
                    "audio_path": str(output_path),
                    "duration": actual_duration
                }
        except Exception as e:
            logger.warning(f"提取说话人 {speaker_id} 参考音频失败: {e}")

    return result


class CloneVoiceRequest(BaseModel):
    """克隆声音请求：从视频提取的参考音频 + 对应文本"""
    ref_audio_b64: str = Field(..., min_length=100, description="参考音频（Base64，WAV/MP3）")
    prompt_text: str = Field(..., min_length=1, max_length=5000, description="参考音频说的内容")
    prompt_lang: str = Field("zh", pattern=r"^[a-z]{2,3}$", description="参考音频的语言")
    voice_name: str = Field("cloned", min_length=1, max_length=50, pattern=r"^[\w\-]+$", description="克隆声音的名称")

@app.post("/gptsovits/clone-voice")
async def clone_voice(req: CloneVoiceRequest):
    """
    从视频中提取的参考音频克隆声音。
    
    流程：
    1. 接收参考音频（Base64）和对应文本
    2. 保存到 references/ 目录
    3. 返回克隆声音ID，后续配音时使用此ID
    
    使用方式：
    1. 先用 "/extract-audio" 从视频提取一段干净的人声（5-15秒）
    2. 调用本接口克隆声音
    3. 用返回的 voice_id 调用合成接口生成多语言配音
    """
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用，请先启动 GPT-SoVITS（默认端口 9881）")
    
    try:
        # 解码音频
        audio_data = base64.b64decode(req.ref_audio_b64)

        # 质量检测
        quality = check_audio_quality(audio_data)
        if not quality["is_valid"]:
            raise HTTPException(status_code=400, detail={
                "message": "参考音频质量不合格",
                "errors": quality["errors"],
                "warnings": quality["warnings"],
                "duration": quality["duration"],
                "silence_ratio": quality["silence_ratio"]
            })

        # 生成唯一ID
        clone_id = str(uuid.uuid4())[:8]
        voice_id = f"cloned_{clone_id}"

        # 保存参考音频
        ref_dir = Path(__file__).parent / "references"
        ref_dir.mkdir(exist_ok=True)
        ref_path = ref_dir / f"{voice_id}.wav"

        with open(ref_path, "wb") as f:
            f.write(audio_data)
        
        # 注册到 GPT_SOVITS_VOICES（零样本克隆模式）
        GPT_SOVITS_VOICES[voice_id] = {
            "gpt_weights": "",           # 零样本模式不需要预训练模型
            "sovits_weights": "",
            "ref_audio": str(ref_path),
            "prompt_text": req.prompt_text,
            "prompt_lang": req.prompt_lang,
            "desc": f"克隆声音 - {req.voice_name}"
        }
        
        print(f"[GPT-SoVITS] 克隆声音成功: {voice_id} ({req.voice_name})")

        save_cloned_voices()

        return {
            "success": True,
            "voice_id": voice_id,
            "voice_name": req.voice_name,
            "ref_audio": str(ref_path),
            "prompt_text": req.prompt_text,
            "prompt_lang": req.prompt_lang,
            "message": "声音克隆成功，可使用返回的 voice_id 生成配音"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"声音克隆失败: {str(e)}")

class AutoCloneSpeakersRequest(BaseModel):
    """自动克隆说话人请求"""
    video_path: str = Field(..., min_length=1, description="视频文件路径")
    speakers: list[dict] = Field(..., min_length=1, description="说话人时间段列表，每个元素包含 speaker_id、start_time、end_time")
    subtitles: list[dict] = Field(default=[], description="字幕列表，用于匹配说话人文本")

class ExtractSpeakerReferenceRequest(BaseModel):
    """提取说话人参考音频请求"""
    speaker_id: int = Field(..., description="说话人ID")
    video_path: str = Field(..., min_length=1, description="视频文件路径")
    speaker_segments: list[dict] = Field(default=[], description="该说话人的字幕段列表")


@app.post("/extract-speaker-reference")
async def extract_speaker_reference(req: ExtractSpeakerReferenceRequest):
    """
    提取指定说话人的参考音频
    使用 SoniTranslate 策略：跳过前4段，选择7-12秒稳定段
    """
    video_file = Path(req.video_path)
    if not video_file.exists():
        raise HTTPException(status_code=400, detail=f"视频文件不存在: {req.video_path}")

    output_dir = Path(__file__).parent / "references" / "manual"
    output_dir.mkdir(parents=True, exist_ok=True)

    # 使用 ReferenceAudioExtractor
    from reference_audio import ReferenceAudioExtractor
    extractor = ReferenceAudioExtractor(output_dir=str(output_dir))

    # 如果没有提供 speaker_segments，调用说话人识别服务获取
    if not req.speaker_segments:
        # 需要先进行说话人识别
        # 这里简化处理，假设 req.speaker_segments 已提供
        raise HTTPException(status_code=400, detail="需要提供 speaker_segments 参数")

    result = extractor.extract_reference_audio(
        audio_path=req.video_path,
        segments=req.speaker_segments,
        speaker=f"SPEAKER_{req.speaker_id:02d}"
    )

    if not result:
        raise HTTPException(status_code=500, detail="提取参考音频失败")

    return {
        "success": True,
        "audio_path": result.audio_path,
        "duration": result.duration,
        "start_time": result.start_time,
        "end_time": result.end_time,
        "speaker_id": req.speaker_id
    }


@app.get("/audio/file")
async def get_audio_file(path: str):
    """
    获取音频文件
    用于前端预览参考音频
    """
    from fastapi.responses import FileResponse

    file_path = Path(path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="音频文件不存在")

    # 根据文件扩展名确定 media type
    if path.endswith('.wav'):
        media_type = 'audio/wav'
    elif path.endswith('.mp3'):
        media_type = 'audio/mpeg'
    else:
        media_type = 'audio/wav'

    return FileResponse(path, media_type=media_type)


class SeparateAudioRequest(BaseModel):
    """音频分离请求 - 使用 Demucs 分离人声和背景音乐"""
    audio_path: str = Field(..., min_length=1, description="音频文件路径")


class SeparateAudioResponse(BaseModel):
    """音频分离响应"""
    success: bool
    vocals_path: str
    accompaniment_path: str
    message: str = ""


@app.post("/separate-audio")
async def separate_audio(req: SeparateAudioRequest):
    """
    使用 Demucs 分离人声和背景音乐
    输入: { "audio_path": "xxx.wav" }
    输出: { "vocals_path": "xxx/vocals.wav", "accompaniment_path": "xxx/accompaniment.wav" }

    Demucs 输出格式: output_dir/htdemucs/input_filename/vocals.wav
    """
    audio_path = Path(req.audio_path)
    if not audio_path.exists():
        raise HTTPException(status_code=400, detail=f"音频文件不存在: {req.audio_path}")

    output_dir = audio_path.parent / "separated"
    output_dir.mkdir(parents=True, exist_ok=True)

    logger.info(f"[SeparateAudio] 开始分离: {req.audio_path}")

    # 执行 Demucs 分离
    try:
        result = subprocess.run(
            ["python", "-m", "demucs", "--two-stems", "vocals", "--out", str(output_dir), str(audio_path)],
            capture_output=True,
            text=True,
            timeout=600  # 10分钟超时
        )

        if result.returncode != 0:
            logger.error(f"[SeparateAudio] Demucs 执行失败: {result.stderr}")
            raise HTTPException(status_code=500, detail=f"Demucs 分离失败: {result.stderr}")

    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail="Demucs 分离超时（超过10分钟）")
    except FileNotFoundError:
        raise HTTPException(status_code=500, detail="Demucs 未安装，请执行: pip install demucs")

    # 解析输出路径 (Demucs 输出格式: output_dir/htdemucs/input_filename/)
    stem_dir = output_dir / "htdemucs" / audio_path.stem
    vocals_path = stem_dir / "vocals.wav"
    accompaniment_path = stem_dir / "accompaniment.wav"

    if not vocals_path.exists():
        raise HTTPException(status_code=500, detail=f"分离失败：vocals 文件未生成")

    logger.info(f"[SeparateAudio] 分离完成: vocals={vocals_path}, accompaniment={accompaniment_path}")

    return {
        "success": True,
        "vocals_path": str(vocals_path),
        "accompaniment_path": str(accompaniment_path) if accompaniment_path.exists() else "",
        "message": "分离成功"
    }


class MixBackgroundAudioRequest(BaseModel):
    """背景音混回请求"""
    dubbed_path: str = Field(..., min_length=1, description="配音音频路径")
    background_path: str = Field(..., min_length=1, description="背景音乐路径")
    dubbed_volume: float = Field(1.0, ge=0.0, le=2.0, description="配音音量增益")
    background_volume: float = Field(0.5, ge=0.0, le=2.0, description="背景音乐音量（默认-6dB）")


class MixBackgroundAudioResponse(BaseModel):
    """背景音混回响应"""
    success: bool
    mixed_path: str
    message: str = ""


@app.post("/mix-background-audio")
async def mix_background_audio(req: MixBackgroundAudioRequest):
    """
    将背景音乐混回配音音频
    使用 FFmpeg amix 混合两个音频流
    """
    dubbed_path = Path(req.dubbed_path)
    background_path = Path(req.background_path)

    if not dubbed_path.exists():
        raise HTTPException(status_code=400, detail=f"配音音频不存在: {req.dubbed_path}")

    if not background_path.exists():
        raise HTTPException(status_code=400, detail=f"背景音乐不存在: {req.background_path}")

    output_path = dubbed_path.parent / f"mixed_{dubbed_path.name}"

    logger.info(f"[MixBackground] 混回开始: dubbed={req.dubbed_path}, bg={req.background_path}")

    # 计算背景音衰减 dB 值
    bg_volume_db = -6 if req.background_volume == 0.5 else 20 * np.log10(req.background_volume) if req.background_volume > 0 else "-inf"

    # FFmpeg 混回命令
    # 1. 背景音音量调整 + padding 到配音长度
    # 2. 混合两个音频
    cmd = [
        "ffmpeg", "-y",
        "-i", str(dubbed_path),
        "-i", str(background_path),
        "-filter_complex",
        f"[1:a]volume={bg_volume_db}dB,apad=whole_dur=0[bg];"
        f"[0:a][bg]amix=inputs=2:duration=first:dropout_transition=2[out]",
        "-map", "[out]",
        "-acodec", "pcm_s16le",
        "-ar", "48000",
        str(output_path)
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)

        if result.returncode != 0:
            logger.error(f"[MixBackground] FFmpeg 混回失败: {result.stderr}")
            raise HTTPException(status_code=500, detail=f"混回失败: {result.stderr}")

    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail="混回处理超时（超过5分钟）")

    logger.info(f"[MixBackground] 混回完成: {output_path}")

    return {
        "success": True,
        "mixed_path": str(output_path),
        "message": "混回成功"
    }


class LipSyncRequest(BaseModel):
    """口型同步请求"""
    video_path: str = Field(..., min_length=1, description="人脸视频路径")
    audio_path: str = Field(..., min_length=1, description="配音音频路径")
    bbox_shift: list[int] = Field(default=[-1, -2, 2, 2], description="人脸框偏移量")


class LipSyncResponse(BaseModel):
    """口型同步响应"""
    success: bool
    video_path: str
    message: str = ""


@app.post("/lip-sync")
async def lip_sync(req: LipSyncRequest):
    """
    调用 MuseTalk 进行口型同步
    输入: { "video_path": "xxx.mp4", "audio_path": "xxx.wav" }
    输出: { "video_path": "xxx_lipsynced.mp4" }

    注意: MuseTalk 需要单独部署，运行在 localhost:7860
    """
    video_path = Path(req.video_path)
    audio_path = Path(req.audio_path)

    if not video_path.exists():
        raise HTTPException(status_code=400, detail=f"视频文件不存在: {req.video_path}")

    if not audio_path.exists():
        raise HTTPException(status_code=400, detail=f"音频文件不存在: {req.audio_path}")

    # 检查 MuseTalk 服务是否可用
    musetalk_url = "http://localhost:7860/lip_sync"

    logger.info(f"[LipSync] 开始口型同步: video={req.video_path}, audio={req.audio_path}")

    try:
        # 调用 MuseTalk HTTP API
        # 注意: 实际 MuseTalk 可能使用不同的 API 格式，这里假设标准 multipart 上传
        with open(video_path, 'rb') as f_video, open(audio_path, 'rb') as f_audio:
            files = {
                'video': (video_path.name, f_video, 'video/mp4'),
                'audio': (audio_path.name, f_audio, 'audio/wav')
            }
            data = {
                'bbox_shift': str(req.bbox_shift)
            }
            response = requests.post(
                musetalk_url,
                files=files,
                data=data,
                timeout=600  # 10分钟超时
            )

        if response.status_code != 200:
            logger.error(f"[LipSync] MuseTalk 调用失败: {response.text}")
            raise HTTPException(status_code=500, detail=f"MuseTalk 调用失败: {response.text}")

        result = response.json()
        logger.info(f"[LipSync] 口型同步完成: {result}")

        return {
            "success": True,
            "video_path": result.get("video_path", result.get("output_path", "")),
            "message": "口型同步成功"
        }

    except requests.exceptions.ConnectionError:
        raise HTTPException(
            status_code=503,
            detail="MuseTalk 服务未启动。请先部署 MuseTalk：python webui.py --port 7860"
        )
    except requests.exceptions.Timeout:
        raise HTTPException(status_code=500, detail="口型同步超时（超过10分钟）")


class SynthesizeWithCloneRequest(BaseModel):
    """用克隆声音合成配音"""
    text: str = Field(..., min_length=1, max_length=5000, description="要合成的文本")
    voice_id: str = Field(..., min_length=1, max_length=50, pattern=r"^cloned_\w+$", description="克隆声音ID")
    text_lang: str = Field("en", pattern=r"^[a-z]{2,3}$", description="合成文本的语言")
    speed_factor: float = Field(1.0, ge=0.5, le=2.0, description="语速因子")

class CloneBatchSynthesizeRequest(BaseModel):
    """用克隆声音批量合成"""
    segments: list[dict] = Field(..., min_length=1, max_length=1000, description="字幕段列表")
    voice_id: str = Field(..., min_length=1, max_length=50, pattern=r"^cloned_\w+$", description="克隆声音ID")
    text_lang: str = Field("en", pattern=r"^[a-z]{2,3}$", description="合成文本的语言")

@app.post("/gptsovits/auto-clone-speakers")
async def auto_clone_speakers(req: AutoCloneSpeakersRequest):
    """
    自动提取说话人参考音频并克隆声音。
    对每个说话人提取音频、质量检测、合格后自动注册为克隆声音。
    返回每个说话人的克隆结果列表。
    """
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")

    video_file = Path(req.video_path)
    if not video_file.exists():
        raise HTTPException(status_code=400, detail=f"视频文件不存在: {req.video_path}")

    output_dir = Path(__file__).parent / "references" / "auto_cloned"
    extracted = extract_speaker_reference_audio(req.video_path, req.speakers, output_dir)

    results = []
    for speaker_id, info in extracted.items():
        audio_path = info["audio_path"]
        duration = info["duration"]

        # 读取音频进行质量检测
        try:
            with open(audio_path, "rb") as f:
                audio_data = f.read()
            quality = check_audio_quality(audio_data)
        except Exception as e:
            results.append({
                "success": False,
                "speaker_id": speaker_id,
                "voice_id": None,
                "message": f"读取音频失败: {str(e)}"
            })
            continue

        if not quality["is_valid"]:
            results.append({
                "success": False,
                "speaker_id": speaker_id,
                "voice_id": None,
                "message": f"音频质量不合格: {', '.join(quality['errors'])}"
            })
            continue

        # 尝试从字幕中匹配该说话人时间段内的文本
        prompt_text = "这是一段参考音频。"
        prompt_lang = "zh"
        if req.subtitles:
            # 取该 speaker_id 对应时间段的中点，匹配最近的字幕
            speaker_segs = [s for s in req.speakers if s.get("speaker_id") == speaker_id]
            if speaker_segs:
                mid_time = (speaker_segs[0].get("start_time", 0) + speaker_segs[0].get("end_time", 0)) / 2
                best_sub = None
                best_dist = float("inf")
                for sub in req.subtitles:
                    sub_mid = (sub.get("start_time", 0) + sub.get("end_time", 0)) / 2
                    dist = abs(sub_mid - mid_time)
                    if dist < best_dist:
                        best_dist = dist
                        best_sub = sub
                if best_sub and best_sub.get("text"):
                    prompt_text = best_sub["text"]

        # 注册克隆声音
        clone_id = str(uuid.uuid4())[:8]
        voice_id = f"cloned_{clone_id}"
        GPT_SOVITS_VOICES[voice_id] = {
            "gpt_weights": "",
            "sovits_weights": "",
            "ref_audio": audio_path,
            "prompt_text": prompt_text,
            "prompt_lang": prompt_lang,
            "desc": f"克隆声音 - 说话人{speaker_id}"
        }
        save_cloned_voices()

        results.append({
            "success": True,
            "speaker_id": speaker_id,
            "voice_id": voice_id,
            "message": f"克隆成功，时长 {duration:.1f}s"
        })

    return {"results": results}


@app.post("/gptsovits/synthesize-with-cloned")
async def synthesize_with_cloned(req: SynthesizeWithCloneRequest):
    """
    使用克隆的声音合成配音（跨语言）。
    
    例：克隆了中文声音，可以生成英语配音：
    - prompt_lang: "zh"（参考音频是中文）
    - text_lang: "en"（生成英语配音）
    """
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")
    
    if req.voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=400, detail=f"未知的 voice_id: {req.voice_id}，请先调用 /clone-voice")
    
    voice_config = GPT_SOVITS_VOICES[req.voice_id]
    ref_audio = voice_config.get("ref_audio", "")
    prompt_text = voice_config.get("prompt_text", "")
    prompt_lang = voice_config.get("prompt_lang", "zh")
    
    if not ref_audio or not prompt_text:
        raise HTTPException(status_code=400, detail="克隆声音配置不完整，请重新克隆")
    
    audio_id = str(uuid.uuid4())
    audio_path = OUTPUT_DIR / f"cloned_{audio_id}.wav"
    
    try:
        # 调用 GPT-SoVITS 零样本克隆合成
        duration = synthesize_gptsovits_cross_lang(
            text=req.text,
            text_lang=req.text_lang,
            ref_audio_path=ref_audio,
            prompt_text=prompt_text,
            prompt_lang=prompt_lang,
            output=audio_path,
            speed_factor=req.speed_factor
        )
        
        return {
            "success": True,
            "audio_id": audio_id,
            "audio_path": str(audio_path),
            "audio_url": f"/tts/cloned_{audio_id}",
            "engine": "gptsovits",
            "voice_id": req.voice_id,
            "source_lang": prompt_lang,
            "target_lang": req.text_lang,
            "duration": duration
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"克隆配音合成失败: {str(e)}")

@app.post("/gptsovits/synthesize-with-cloned-base64")
async def synthesize_with_cloned_base64(req: SynthesizeWithCloneRequest):
    """用克隆声音合成配音，返回 Base64"""
    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")

    if req.voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=400, detail=f"未知的 voice_id: {req.voice_id}，请先调用 /clone-voice")

    voice_config = GPT_SOVITS_VOICES[req.voice_id]
    ref_audio = voice_config.get("ref_audio", "")
    prompt_text = voice_config.get("prompt_text", "")
    prompt_lang = voice_config.get("prompt_lang", "zh")

    audio_id = str(uuid.uuid4())
    audio_path = OUTPUT_DIR / f"cloned_{audio_id}.wav"

    try:
        duration = synthesize_gptsovits_cross_lang(
            text=req.text,
            text_lang=req.text_lang,
            ref_audio_path=ref_audio,
            prompt_text=prompt_text,
            prompt_lang=prompt_lang,
            output=audio_path,
            speed_factor=req.speed_factor
        )

        with open(audio_path, "rb") as f:
            audio_base64 = base64.b64encode(f.read()).decode("utf-8")
        audio_path.unlink()

        return {
            "success": True,
            "audio_base64": audio_base64,
            "engine": "gptsovits",
            "voice_id": req.voice_id,
            "source_lang": prompt_lang,
            "target_lang": req.text_lang,
            "duration": duration,
            "format": "wav"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"克隆配音合成失败: {str(e)}")

@app.post("/gptsovits/synthesize-with-cloned-batch-stream")
async def synthesize_with_cloned_batch_stream(req: CloneBatchSynthesizeRequest):
    """用克隆声音流式批量合成（SSE）"""
    from fastapi.responses import StreamingResponse
    import json as _json

    def _sse(event: dict) -> str:
        return f"data: {_json.dumps(event, ensure_ascii=False)}\n\n"

    if not tts_state.gptsovits_available:
        raise HTTPException(status_code=503, detail="GPT-SoVITS 服务不可用")

    if req.voice_id not in GPT_SOVITS_VOICES:
        raise HTTPException(status_code=400, detail=f"未知的 voice_id: {req.voice_id}，请先调用 /clone-voice")

    voice_config = GPT_SOVITS_VOICES[req.voice_id]
    ref_audio = voice_config.get("ref_audio", "")
    prompt_text = voice_config.get("prompt_text", "")
    prompt_lang = voice_config.get("prompt_lang", "zh")

    async def event_generator():
        try:
            results = []
            current_time = 0.0
            total = len(req.segments)

            yield _sse({'type': 'start', 'total': total, 'engine': 'gptsovits-cloned', 'voice_id': req.voice_id})

            for i, segment in enumerate(req.segments):
                text = segment.get("text", "")
                if not text:
                    yield _sse({'type': 'progress', 'index': i, 'total': total, 'text': '', 'skipped': True})
                    continue

                speed_factor = segment.get("speed_factor", 1.0)
                audio_id = str(uuid.uuid4())
                audio_path = OUTPUT_DIR / f"cloned_segment_{audio_id}.wav"

                try:
                    duration = synthesize_gptsovits_cross_lang(
                        text=text,
                        text_lang=req.text_lang,
                        ref_audio_path=ref_audio,
                        prompt_text=prompt_text,
                        prompt_lang=prompt_lang,
                        output=audio_path,
                        speed_factor=speed_factor
                    )
                except Exception as e:
                    print(f"[GPT-SoVITS] 克隆声音批量合成第 {i} 条失败: {e}")
                    yield _sse({'type': 'error', 'index': i, 'message': str(e)[:100]})
                    continue

                seg_result = {
                    "index": i,
                    "text": text,
                    "voice_id": req.voice_id,
                    "audio_url": f"/tts/cloned_segment_{audio_id}",
                    "start_time": current_time,
                    "duration": duration
                }
                results.append(seg_result)
                current_time += duration

                yield _sse({'type': 'progress', 'index': i, 'total': total, 'text': text[:30], 'duration': duration, 'audio_url': seg_result['audio_url']})

            yield _sse({'type': 'done', 'segments': results, 'total_duration': current_time, 'engine': 'gptsovits-cloned', 'voice_id': req.voice_id})

        except Exception as e:
            yield _sse({'type': 'error', 'message': str(e)[:200]})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        }
    )

def synthesize_gptsovits_cross_lang(
    text: str,
    text_lang: str,
    ref_audio_path: str,
    prompt_text: str,
    prompt_lang: str,
    output: Path,
    speed_factor: float = 1.0
) -> float:
    """
    GPT-SoVITS 跨语言合成（零样本克隆）。
    ref_audio_path: 参考音频路径
    prompt_text: 参考音频的文本
    prompt_lang: 参考音频的语言
    text_lang: 要合成文本的语言
    """
    import requests

    # GPT-SoVITS API 在 Windows 上解析含中文路径的 JSON 有问题，
    # 先把参考音频复制到临时文件（ASCII 路径）再使用
    import tempfile, shutil
    if ref_audio_path and os.path.exists(ref_audio_path):
        # 用短路径避免中文路径问题
        try:
            tmp_ref = tempfile.NamedTemporaryFile(suffix='.wav', delete=False)
            tmp_ref.close()
            shutil.copy2(ref_audio_path, tmp_ref.name)
            ref_audio_for_api = tmp_ref.name.replace('\\', '/')
        except Exception:
            ref_audio_for_api = ref_audio_path
    else:
        ref_audio_for_api = ref_audio_path

    payload = {
        "text": text,
        "text_language": text_lang,
        "refer_wav_path": ref_audio_for_api,
        "prompt_text": prompt_text,
        "prompt_language": prompt_lang,
        "top_k": 50,
        "top_p": 0.5,
        "temperature": 1.0,
        "speed_factor": speed_factor
    }
    
    resp = requests.post(
        f"{GPT_SOVITS_API_URL}/",
        json=payload,
        timeout=60
    )

    # 清理临时文件
    if ref_audio_for_api != ref_audio_path:
        try:
            os.remove(ref_audio_for_api)
        except Exception:
            pass

    if resp.status_code != 200:
        raise RuntimeError(f"GPT-SoVITS 合成失败: {resp.status_code} {resp.text}")

    audio_data = resp.content
    output.write_bytes(audio_data)
    duration = get_audio_duration(output)
    return duration

# ==================== 原有端点保持兼容 ====================

# 注册AI自动化路由
register_routes(app)

if __name__ == "__main__":
    import uvicorn
    print("\n" + "="*60)
    print("TTS API 服务 (三引擎版)")
    print("="*60)
    print("端口: 19005")
    print("引擎: Edge TTS + Piper TTS + GPT-SoVITS")
    print("说话人识别: http://localhost:19006")
    print("Index-TTS: http://127.0.0.1:9882")
    print("="*60 + "\n")
    uvicorn.run(app, host="0.0.0.0", port=19005)

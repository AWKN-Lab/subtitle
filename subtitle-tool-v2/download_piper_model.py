"""
Piper TTS 模型下载脚本
使用方法：python download_piper_model.py
"""

import os
import urllib.request
import tarfile
import sys
from pathlib import Path

# Piper 模型下载源 (Piper 项目官方)
MODELS = {
    "en_US_lessac_medium": {
        "url": "https://hf-mirror.com/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US_lessac_medium.onnx",
        "url_json": "https://hf-mirror.com/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US_lessac_medium.onnx.json",
        "description": "高质量英文语音 - American English, female voice (lessac)"
    },
    "en_US_joe_medium": {
        "url": "https://hf-mirror.com/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US_joe_medium.onnx",
        "url_json": "https://hf-mirror.com/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium/en_US_joe_medium.onnx.json",
        "description": "高质量英文语音 - American English, male voice (joe)"
    }
}

# 默认使用 lessac (女声)
DEFAULT_MODEL = "en_US_lessac_medium"

def get_models_dir():
    """获取模型存储目录"""
    # 优先用户目录
    home = Path.home()
    piper_dir = home / ".local" / "share" / "piper"
    piper_dir.mkdir(parents=True, exist_ok=True)
    return piper_dir

def download_file(url: str, dest_path: Path, description: str = "文件"):
    """下载文件"""
    print(f"[下载] {description}: {url}")

    try:
        urllib.request.urlretrieve(url, dest_path)
        print(f"[完成] 已保存到: {dest_path}")
        return True
    except Exception as e:
        print(f"[错误] 下载失败: {e}")
        return False

def extract_model(model_path: Path, extract_dir: Path):
    """解压模型（如需要）"""
    if model_path.suffix == '.tar':
        print(f"[解压] 正在解压模型...")
        try:
            with tarfile.open(model_path, 'r:*') as tar:
                tar.extractall(extract_dir)
            print(f"[完成] 已解压到: {extract_dir}")
            return True
        except Exception as e:
            print(f"[错误] 解压失败: {e}")
            return False
    return True

def download_model(model_name: str = DEFAULT_MODEL) -> bool:
    """下载指定的 Piper 模型"""
    if model_name not in MODELS:
        print(f"[错误] 未知模型: {model_name}")
        print(f"可用模型: {', '.join(MODELS.keys())}")
        return False

    model_info = MODELS[model_name]
    models_dir = get_models_dir()
    model_dir = models_dir / model_name
    model_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n{'='*60}")
    print(f"Piper TTS 模型下载器")
    print(f"{'='*60}")
    print(f"模型: {model_name}")
    print(f"描述: {model_info['description']}")
    print(f"目录: {model_dir}")
    print(f"{'='*60}\n")

    # 检查是否已存在
    onnx_path = model_dir / f"{model_name}.onnx"
    json_path = model_dir / f"{model_name}.onnx.json"

    if onnx_path.exists() and json_path.exists():
        print(f"[跳过] 模型已存在: {onnx_path}")
        return True

    # 下载模型文件
    print("\n[1/2] 下载模型文件 (.onnx)...")
    if not download_file(model_info["url"], onnx_path, "模型"):
        return False

    # 下载配置文件
    print("\n[2/2] 下载配置文件 (.json)...")
    if not download_file(model_info["url_json"], json_path, "配置"):
        return False

    print(f"\n{'='*60}")
    print(f"✅ 模型下载完成！")
    print(f"{'='*60}")
    print(f"模型路径: {onnx_path}")
    print(f"配置路径: {json_path}")
    print(f"\n使用方法:")
    print(f"  import piper_sdk as piper")
    print(f"  piper = piper.PiperSpeaker(onnx_path=str(onnx_path))")
    print(f"{'='*60}\n")

    return True

def install_piper():
    """安装 Piper Python SDK"""
    print("\n[安装] 正在安装 Piper SDK...")
    import subprocess
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "piper-tts", "-q"])
        print("[完成] Piper SDK 安装成功!")
        return True
    except subprocess.CalledProcessError as e:
        print(f"[错误] Piper SDK 安装失败: {e}")
        return False

def check_piper_installed():
    """检查 Piper 是否已安装"""
    try:
        import piper_sdk
        print("[检查] Piper SDK 已安装")
        return True
    except ImportError:
        print("[检查] Piper SDK 未安装")
        return install_piper()
        return False

if __name__ == "__main__":
    print("\n" + "="*60)
    print("Piper TTS 模型下载工具")
    print("="*60)

    # 检查依赖
    check_piper_installed()

    # 下载默认模型
    model_name = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_MODEL

    if model_name == "all":
        # 下载所有模型
        for name in MODELS.keys():
            print(f"\n{'#'*60}")
            print(f"下载模型: {name}")
            print(f"{'#'*60}")
            download_model(name)
    else:
        download_model(model_name)
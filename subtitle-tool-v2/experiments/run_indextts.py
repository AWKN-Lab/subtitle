#!/usr/bin/env python3
"""
启动器：使用 .glut Python 环境运行 indextts_api.py 的 uvicorn
"""
import subprocess
import sys
import os
from pathlib import Path

# .glut Python 路径
glut_python = Path(__file__).parent / "index-tts-250908" / "index-tts" / ".glut" / "python.exe"
api_script = Path(__file__).parent / "indextts_api.py"

if not glut_python.exists():
    print(f"错误: .glut Python 不存在: {glut_python}")
    sys.exit(1)

if not api_script.exists():
    print(f"错误: indextts_api.py 不存在: {api_script}")
    sys.exit(1)

# 设置环境变量，确保 .glut 的 DLL 可用
env = os.environ.copy()
glut_dir = glut_python.parent
env["PATH"] = str(glut_dir / "Scripts") + ";" + str(glut_dir) + ";" + env.get("PATH", "")

# 使用 .glut Python 运行 indextts_api.py
print(f"使用 .glut Python: {glut_python}")
print(f"工作目录: {Path(__file__).parent}")
print(f"启动 IndexTTS2 API Service (端口 9882)...")

# 直接运行脚本，uvicorn 会在脚本内启动
result = subprocess.run(
    [str(glut_python), str(api_script)],
    cwd=str(Path(__file__).parent),
    env=env
)
sys.exit(result.returncode)
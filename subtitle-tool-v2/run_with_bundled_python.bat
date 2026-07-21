@echo off
REM 使用 IndexTTS2 自带的 Python 3.10 运行 API 服务
REM 解决系统 Python 3.14 缺少 .glut 依赖的问题

cd /d "%~dp0"
"%~dp0..\index-tts-250908\index-tts\.glut\python.exe" indextts_api.py
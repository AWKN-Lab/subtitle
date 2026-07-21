@echo off
chcp 65001 >nul 2>&1
title 字幕工具 - 一键启动所有服务
echo ============================================
echo   字幕工具 - 一键启动服务
echo ============================================
echo.

cd /d "%~dp0"

echo [1/5] 启动后端服务 (端口 19003)...
start "Backend API (19003)" /MIN python backend_api.py
timeout /t 2 /nobreak >nul

echo [2/5] 启动 Whisper 转写服务 (端口 19002)...
start "Whisper API (19002)" /MIN python whisper_api.py
timeout /t 2 /nobreak >nul

echo [3/5] 启动翻译服务 (端口 19004)...
start "Translate API (19004)" /MIN python translate_api.py
timeout /t 2 /nobreak >nul

echo [4/5] 启动 TTS 配音服务 (端口 19005)...
start "TTS API (19005)" /MIN python tts_api.py
timeout /t 2 /nobreak >nul

echo [5/5] 启动说话人识别服务 (端口 19006, Mock模式)...
start "Speaker API (19006)" /MIN python speaker_diarization.py
timeout /t 2 /nobreak >nul

echo.
echo ============================================
echo   所有服务已启动！
echo ============================================
echo   - 后端 API:   http://localhost:19003
echo   - 转写:      http://localhost:19002
echo   - 翻译:      http://localhost:19004
echo   - 配音:      http://localhost:19005
echo   - 说话人:     http://localhost:19006 (Mock模式)
echo ============================================
echo.
echo 5 秒后自动启动 Tauri 应用...
timeout /t 5 /nobreak >nul

echo 启动 Tauri 应用...
start "" cmd /c "pnpm tauri dev"
echo.
echo 所有服务 + 应用已启动！此窗口可关闭。
timeout /t 5 /nobreak >nul

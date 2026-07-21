@echo off
chcp 65001 > nul
echo ============================================================
echo 视频字幕工具 - 后端服务启动脚本
echo ============================================================
echo.

cd /d "%~dp0"

echo [1/5] 启动 Backend API 服务 (端口 19003)...
start "Backend API" cmd /c "python backend_api.py"
timeout /t 2 /nobreak > nul

echo [2/5] 启动 Whisper API 服务 (端口 19002)...
start "Whisper API" cmd /c "python whisper_api.py"
timeout /t 2 /nobreak > nul

echo [3/5] 启动翻译服务 (端口 19004)...
start "Translate API" cmd /c "python translate_api.py"
timeout /t 2 /nobreak > nul

echo [4/5] 启动 TTS 配音服务 (端口 19005)...
start "TTS API" cmd /c "python tts_api.py"
timeout /t 2 /nobreak > nul

echo [5/5] 启动说话人识别服务 (端口 19006)...
start "Speaker Diarization" cmd /c "python speaker_diarization.py"
timeout /t 2 /nobreak > nul

echo.
echo ============================================================
echo 所有后端服务已启动！
echo ============================================================
echo.
echo 服务状态:
echo   - Backend API:   http://localhost:19003
echo   - Whisper API:   http://localhost:19002
echo   - Translate API: http://localhost:19004
echo   - TTS API:       http://localhost:19005
echo   - Speaker API:   http://localhost:19006
echo.
echo 按任意键打开浏览器测试...
pause > nul
start http://localhost:19003/health

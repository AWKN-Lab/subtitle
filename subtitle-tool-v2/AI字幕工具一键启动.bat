@echo off
chcp 65001 >nul
title AI字幕工具 - 启动器

echo ========================================
echo   AI字幕工具 - 一键启动
echo ========================================
echo.

cd /d "%~dp0"

echo [1/9] 启动后端API服务 (端口 19003)...
start "Backend_API" cmd /k "cd /d "%~dp0" && python backend_api.py"
timeout /t 1 >nul

echo [2/9] 启动Whisper服务 (端口 19002)...
start "Whisper_API" cmd /k "cd /d "%~dp0" && python whisper_api.py"
timeout /t 1 >nul

echo [3/9] 启动翻译服务 (端口 19004)...
start "Translate_API" cmd /k "cd /d "%~dp0" && python translate_api.py"
timeout /t 1 >nul

echo [4/9] 启动高质量翻译服务 (端口 19007)...
start "Translate_Quality_API" cmd /k "cd /d "%~dp0" && python translate_quality.py"
timeout /t 1 >nul

echo [5/9] 启动时间适配服务 (端口 19008)...
start "Time_Sync_API" cmd /k "cd /d "%~dp0" && python time_sync.py"
timeout /t 1 >nul

echo [6/9] 启动字幕切割服务 (端口 19009)...
start "Subtitle_Split_API" cmd /k "cd /d "%~dp0" && python subtitle_split.py"
timeout /t 1 >nul

echo [7/9] 启动断点恢复服务 (端口 19010)...
start "Breakpoint_API" cmd /k "cd /d "%~dp0" && python breakpoint_service.py"
timeout /t 1 >nul

echo [8/9] 启动Index-TTS服务 (端口 19005)...
start "IndexTTS_API" cmd /k "cd /d "%~dp0" && python indextts_api.py"
timeout /t 2 >nul

echo.
echo [9/9] 启动前端开发服务器...
echo.
echo ========================================
echo   准备就绪！
echo ========================================
echo.
echo 后端服务已在后台启动: 19002, 19003, 19004, 19005, 19007, 19008, 19009, 19010
echo 前端服务器即将启动...
echo.
echo 启动 Tauri 桌面应用请运行: pnpm tauri dev
echo.
timeout /t 3 >nul

start "Frontend_Dev" cmd /k "cd /d "%~dp0" && pnpm dev"

echo 前端开发服务器已启动!
pause
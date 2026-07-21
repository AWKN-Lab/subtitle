# AI 字幕工具 - 一键启动脚本
# 用法：右键点击此文件 -> "使用 PowerShell 运行"

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  AI 字幕工具 - 启动中..." -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 检查端口占用
function Test-Port {
    param($Port, $Name)
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Parse("127.0.0.1"), $Port)
    try {
        $listener.Start()
        $listener.Stop()
        Write-Host "[$Name] 端口 $Port - 可用" -ForegroundColor Green
        return $true
    } catch {
        Write-Host "[$Name] 端口 $Port - 已被占用" -ForegroundColor Yellow
        return $false
    }
}

Write-Host ""
Write-Host "检查端口占用..." -ForegroundColor Yellow
Test-Port 19002 "Whisper"
Test-Port 19003 "后端API"
Test-Port 19004 "翻译"
Test-Port 19005 "TTS"
Test-Port 19006 "Speaker"

Write-Host ""
Write-Host "启动后端服务..." -ForegroundColor Yellow

# 启动后端 API (端口 19003)
$backendJob = Start-Job -ScriptBlock {
    param($path)
    Set-Location $path
    python backend_api.py
} -ArgumentList $projectRoot

# 启动 Whisper API (端口 19002)
$whisperJob = Start-Job -ScriptBlock {
    param($path)
    Set-Location $path
    python whisper_api.py
} -ArgumentList $projectRoot

# 启动翻译 API (端口 19004)
$translateJob = Start-Job -ScriptBlock {
    param($path)
    Set-Location $path
    python translate_api.py
} -ArgumentList $projectRoot

# 启动 TTS API (端口 19005)
$ttsJob = Start-Job -ScriptBlock {
    param($path)
    Set-Location $path
    python tts_api.py
} -ArgumentList $projectRoot

# 启动 Speaker API (端口 19006)
$speakerJob = Start-Job -ScriptBlock {
    param($path)
    Set-Location $path
    python speaker_diarization.py
} -ArgumentList $projectRoot

Write-Host "后端服务已在后台启动 (Job IDs: $backendJob.Id, $whisperJob.Id, $translateJob.Id, $ttsJob.Id, $speakerJob.Id)" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  请手动执行以下命令启动前端和Tauri：" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host '  cd "' + $projectRoot + '"' -ForegroundColor White
Write-Host '  pnpm dev' -ForegroundColor Green
Write-Host ""
Write-Host "  (另开一个终端，运行 Tauri)" -ForegroundColor Yellow
Write-Host '  pnpm tauri dev' -ForegroundColor Green
Write-Host ""
Write-Host "按任意键退出..."
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")

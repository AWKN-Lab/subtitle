---
name: zyt-cli
description: 智影通CLI命令参考：服务启停、开发构建、测试、常见问题排查。当需要启动/停止服务或执行构建时使用此技能。
---

# 智影通CLI命令参考

## 服务启动矩阵

### 一键启动
```bash
cd "视频字幕/subtitle-tool-v2"
python launcher.py  # 依次启动所有Python服务+前端
# 或双击: AI字幕工具一键启动.bat
```

### 逐个启动（顺序重要）
```bash
# 1. Whisper转写 (必须先启动，依赖torch加载)
Start-Process python -ArgumentList "whisper_api.py" -WorkingDirectory "."

# 2. 后端API
Start-Process python -ArgumentList "backend_api.py" -WorkingDirectory "."

# 3. 翻译服务
Start-Process python -ArgumentList "translate_api.py" -WorkingDirectory "."

# 4. TTS合成
Start-Process python -ArgumentList "tts_api.py" -WorkingDirectory "."

# 5. Tauri前端 (最后启动)
npm run tauri:dev
```

### 检查服务状态
```bash
netstat -ano | findstr "19002 19003 19004 19005 18080"
```

## 开发命令
| 命令 | 用途 |
|------|------|
| npm run dev | Vite开发服务器(18080) |
| npm run tauri:dev | Tauri桌面应用开发模式 |
| npm run tauri:build | Tauri生产构建 |
| npm run typecheck | TypeScript类型检查 |

## 测试命令
| 命令 | 用途 |
|------|------|
| npx vitest run | 前端单元测试 |
| pytest test_*.py -v | Python后端测试 |
| python test_e2e.py | E2E集成测试 |

## 常见问题排查

### 端口占用
```bash
# 查占用
netstat -ano | findstr "19002"
# 杀进程
taskkill /PID {PID} /F
```

### 模型下载
- Whisper medium: 首次启动自动下载(1.42GB)
- Piper ONNX: models/目录下
- Argos翻译包: 首次翻译自动下载

### GPU OOM
- Index-TTS(GPT-SoVITS)需要4GB+显存
- 显存不足时: CUDA_VISIBLE_DEVICES="" python whisper_api.py (CPU模式)
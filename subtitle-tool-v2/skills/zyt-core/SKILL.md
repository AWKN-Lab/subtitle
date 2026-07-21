---
name: zyt-core
description: 智影通 (ZhiYingTong) AI视频字幕本地化桌面工具。提供视频导入→语音转写→翻译→配音→导出的完整流水线。使用React+Tauri+Python微服务架构。
---

# 智影通核心技能

## 项目定位
AI视频字幕本地化桌面应用，将任何视频通过Whisper语音转写→Argos/NLLB翻译→多引擎TTS配音→FFmpeg导出为翻译配音视频。

## 4步工作流
1. **导入视频** → 自动检测编码(HEVC→H.264代理片)
2. **语音转写** → Whisper medium模型，VAD过滤，OpenCC繁简转换
3. **翻译校对** → Argos批量翻译 / 三步LLM高质量翻译(直译→反思→意译)
4. **配音导出** → 5引擎TTS配音，Demucs人声分离，背景音保留

## 技术栈
- 前端: React 18 + TypeScript + Vite + Tailwind CSS + Zustand
- 桌面: Tauri 2 (Rust原生) + Electron 28 (备用)
- 后端: Python微服务 (FastAPI)

## 服务端口图
| 服务 | 端口 | 文件 | 功能 |
|------|------|------|------|
| Whisper转写 | 19002 | whisper_api.py | 语音→文字 |
| 后端API | 19003 | backend_api.py | FFmpeg视频处理 |
| 翻译服务 | 19004 | translate_api.py | Argos翻译 |
| TTS合成 | 19005 | tts_api.py | 5引擎语音合成 |
| 说话人分离 | 19006 | speaker_diarization.py | pyannote音频分离 |
| Index-TTS | 9882 | GPT-SoVITS服务 | 声音克隆 |

## 5条铁律
1. **Python服务必须先启动才能用** — 前端通过Vite代理(18080)访问后端，所有Python微服务必须提前启动
2. **MiniMax只能用异步TTS** — 模型speech-2.8-hd，接口POST /v1/t2a_async_v2，域名api.minimaxi.com。WebSocket TTS(配额0/0)和HTTP同步TTS(余额不足)都不可用
3. **HEVC视频需要代理片** — 浏览器无法预览H.265/HEVC，必须通过ffprobe检测编码后自动生成H.264代理片
4. **Whisper非英文不能用.en模型** — .en模型会翻译非英文输出，非英文必须用非.en模型(如medium而非medium.en)
5. **TTS引擎优先级** — Edge(在线，质量最高) > Piper(本地ONNX) > MMS(多语言) > GPT-SoVITS(克隆声音) > MiniMax(付费API)
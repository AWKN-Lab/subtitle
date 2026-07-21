---
name: zyt-media
description: 智影通媒体处理管道：语音转写(Whisper)、翻译(Argos/LLM)、配音(TTS)、声音克隆、人声分离(Demucs)。当需要处理视频音频时使用此技能。
---

# 智影通媒体处理

## 1. 转写管道
音频提取(FFmpeg) → Whisper medium模型 → VAD过滤(no_speech_threshold=0.6, logprob_threshold=-1.0, compression_ratio_threshold=2.4) → OpenCC繁→简转换(t2s) → 语言检测(混合语言自动标注) → 竖屏自动按逗号分条(max_chars=10)
- API: POST /api/transcribe (端口19002)
- 支持语言: 自动检测，手动指定

## 2. 翻译管道
**快速翻译**: Argos本地翻译 → POST /api/translate (端口19004)，超时5分钟
**高质量翻译**: 调用LLM三步管道 → 直译(direct)→反思(reflect)→意译(free) → POST /api/translate-quality
- 支持模型: Kimi/MiniMax/OpenAI
- 开发环境可降级到mock翻译

## 3. 配音管道
文本清洗(sanitize_text_for_tts) → 时间适配(多级策略) → TTS合成(5引擎选一) → 音轨替换(FFmpeg)
- 批量合成使用SSE流式进度
- 支持断点恢复(completedSegmentsRef)

## 4. 声音克隆管道
参考音频提取 → Whisper转录文本 → GPT-SoVITS克隆(端口9880) → 批量合成 → 自动分配声音
- 支持自动说话人分离+克隆(pyannote.audio)

## 5. 人声分离管道
Demucs分离(人声/背景音) → 配音替换人声 → 背景音混回
- 模型: htdemucs_ft
- 支持MuseTalk口型同步

## 关键注意事项
- 所有管道支持AbortController取消
- 断点恢复使用ref缓存已成功段
- 大文件走Tauri Rust本地命令(性能优于Python HTTP)
# 字幕工具 - 配音功能问题整理

## 一、测试结果总结

| 功能 | 状态 | 说明 |
|------|------|------|
| TTS 单条合成 | ✅ 正常 | `/synthesize` 端点工作正常 |
| TTS 批量合成 | ✅ 正常 | `/synthesize-batch` 端点工作正常 |
| 音频替换 | ✅ 正常 | `/replace-audio-async` 端点工作正常 |
| 烧录字幕 | ✅ 正常 | `/burn-subtitles-async` 端点工作正常 |

## 二、TTS API 端点说明

### 1. `/synthesize` - 单条合成
```json
请求体：
{
  "text": "配音文本",
  "voice": "zh-CN-XiaoxiaoNeural",
  "rate": "+0%",
  "engine": "edge"
}

响应：
{
  "success": true,
  "audio_id": "xxx",
  "audio_path": "C:\\path\\to\\file.mp3",
  "audio_url": "/tts/xxx",
  "engine": "edge"
}
```

### 2. `/synthesize-batch` - 批量合成
```json
请求体：
{
  "segments": [          // 注意：是 segments 不是 subtitles
    {"text": "第一句", "start_time": 0.0, "end_time": 2.0, "voice": "zh-CN-XiaoxiaoNeural"},
    {"text": "第二句", "start_time": 2.0, "end_time": 4.0, "voice": "zh-CN-XiaoxiaoNeural"}
  ],
  "default_voice": "zh-CN-XiaoxiaoNeural",
  "rate": "+0%",
  "engine": "edge"
}

响应：
{
  "success": true,
  "segments": [
    {"index": 0, "text": "第一句", "voice": "zh-CN-XiaoxiaoNeural", "audio_url": "/tts/xxx", "start_time": 0.0, "duration": 2.0},
    {"index": 1, "text": "第二句", "voice": "zh-CN-XiaoxiaoNeural", "audio_url": "/tts/xxx2", "start_time": 2.0, "duration": 2.0}
  ]
}
```

### 3. `/replace-audio-async` - 音频替换
```json
请求体：
{
  "source_video_path": "C:\\path\\to\\video.mp4",
  "audio_path": "C:\\path\\to\\audio.mp3",
  "output_filename": "output.mp4"
}

响应：
{
  "job_id": "xxx",
  "status": "started"
}
```

### 4. `/burn-subtitles-async` - 烧录字幕
```json
请求体：
{
  "source_video_path": "C:\\path\\to\\video.mp4",
  "srt_content": "1\n00:00:00,000 --> 00:00:02,000\n字幕内容\n",
  "output_filename": "output_burned.mp4"
}

响应：
{
  "job_id": "xxx",
  "status": "started"
}
```

## 三、FFmpeg 音轨替换命令（已修复）

**旧命令（有Bug）**：
```
ffmpeg -y -i source.mp4 -i audio.mp3 \
  -c:v copy -c:a aac -b:a 128k \
  -map 0:v:0 -map 1:a:0 \      # 可能无法正确替换音轨
  -shortest output.mp4
```

**新命令（已修复）**：
```
ffmpeg -y -i source.mp4 -i audio.mp3 \
  -map 0:v           \           # 保留源视频所有视频流
  -map -0:a          \           # 移除源视频所有音轨
  -map 1:a           \           # 只使用新音频
  -c:v copy          \           # 视频流直接复制
  -c:a aac -b:a 128k \           # 音频转为AAC
  -shortest output.mp4
```

## 四、常见问题排查

### 1. TTS 服务未启动
```
症状：HTTPConnectionError - 由于目标计算机积极拒绝
解决：运行 python launcher.py start
```

### 2. Edge TTS 失败
```
症状：No audio was received
解决：检查网络连接，或使用 MiniMax 作为备选引擎
```

### 3. 批量合成字段名错误
```
症状：Field required [body, segments]
原因：使用了 subtitles 而非 segments
```

### 4. 音轨替换后仍有原配音
```
原因：FFmpeg -map 参数顺序问题
解决：使用新命令（-map 0:v, -map -0:a, -map 1:a）
```

## 五、服务端口对应

| 服务 | 端口 | 检查命令 |
|------|------|----------|
| Whisper 转写 | 19002 | `curl http://localhost:19002/health` |
| 后端 API | 19003 | `curl http://localhost:19003/api/health` |
| 翻译 API | 19004 | `curl http://localhost:19004/health` |
| TTS 配音 | 19005 | `curl http://localhost:19005/health` |
| 说话人识别 | 19006 | `curl http://localhost:19006/health` |

## 六、启动命令

```bash
cd C:\Users\10919\Desktop\AI\视频字幕\subtitle-tool-v2
python launcher.py start      # 启动所有服务
python launcher.py check      # 检查服务状态
```

## 七、状态检查

```bash
# 单个服务健康检查
curl http://localhost:19005/health

# 预期响应：
{
  "status": "healthy",
  "engines": {
    "edge": true,
    "piper": true,
    "gptsovits": false,
    "minimax": false
  }
}
```

## 八、已知限制

1. **MiniMax 引擎**：默认未启用，需要配置 API Key
2. **GPT-SoVITS 引擎**：默认未启用，需要配置
3. **视频格式**：仅支持 MP4/MKV 等 FFmpeg 支持的格式
4. **音频格式**：TTS 生成的音频为 MP3 格式

## 九、修复记录

| 日期 | 问题 | 修复内容 |
|------|------|----------|
| 2026-04-20 | 音轨替换后仍有原配音 | 修改 FFmpeg -map 参数为 `-map 0:v -map -0:a -map 1:a` |
| 2026-04-20 | 项目数据隔离失效 | 统一 localStorage 键名为 `project_${projectId}` |
| 2026-04-20 | 项目ID传递丢失 | Workspace.tsx 支持从 location.state.taskId 获取 projectId |

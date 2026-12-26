# 智音通 - 接口文档

## 版本历史

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|----------|
| v0.1.0 | 2026-05-01 | AWKN-Lab | 初始版本 |

---

## 概述

智音通后端服务包含 4 个独立 FastAPI 微服务，分别处理语音识别、字幕处理、翻译和 TTS 合成。

---

## 服务端口

| 服务 | 端口 | 描述 |
|------|------|------|
| whisper_api | 9002 | 语音转文字 |
| backend_api | 9003 | 音频提取、视频封装、字幕烧录 |
| translate_api | 9004 | 多语言翻译 |
| tts_api | 9005 | 英文配音合成 |

---

## 接口列表

### 1. 说话人识别 (speaker_diarization.py)

#### POST /diarize
**功能描述**：对音频进行说话人分离识别

**请求**
```
POST /diarize
Content-Type: multipart/form-data

file: audio.wav (音频文件)
min_speakers: 1 (可选，默认1)
max_speakers: 5 (可选，默认5)
```

**响应**
```json
{
  "data": {
    "segments": [
      {
        "start": 0.0,
        "end": 5.5,
        "speaker": "SPEAKER_00",
        "text": "Hello world"
      }
    ]
  },
  "error": null
}
```

**错误码**
| 错误码 | 说明 |
|--------|------|
| VALIDATION_ERROR | 参数校验失败 |
| PROCESSING_ERROR | 处理失败 |
| SERVICE_UNAVAILABLE | pyannote.audio 未安装或 HF_TOKEN 未设置 |

---

#### POST /diarize-url
**功能描述**：通过 URL 进行说话人识别

**请求**
```json
{
  "audio_url": "string",
  "min_speakers": 1,
  "max_speakers": 5
}
```

**响应**
```json
{
  "data": {
    "segments": [...]
  },
  "error": null
}
```

---

### 2. TTS 合成 (tts_api.py)

#### GET /health
**功能描述**：检查 TTS 服务健康状态

**响应**
```json
{
  "data": {
    "status": "healthy",
    "engines": {
      "edge_tts": true,
      "piper": false,
      "gpt_sovits": false,
      "index_tts": false
    },
    "cloned_voices_count": 17
  },
  "error": null
}
```

---

#### POST /synthesize
**功能描述**：单条 TTS 合成

**请求**
```json
{
  "text": "string",
  "voice": "string",
  "engine": "edge|piper|gpt_sovits|index",
  "output_path": "string"
}
```

**响应**
```json
{
  "data": {
    "audio_path": "/path/to/audio.wav",
    "duration": 2.5
  },
  "error": null
}
```

---

#### POST /synthesize-batch
**功能描述**：批量 TTS 合成（同步）

**请求**
```json
{
  "segments": [
    {
      "id": 1,
      "text": "string",
      "speaker": "SPEAKER_00",
      "voice": "string",
      "start_time": 0.0,
      "end_time": 5.5
    }
  ],
  "engine": "edge|piper|gpt_sovits|index"
}
```

**响应**
```json
{
  "data": {
    "results": [
      {
        "id": 1,
        "audio_path": "/path/to/seg_1.wav",
        "duration": 2.5
      }
    ]
  },
  "error": null
}
```

---

#### POST /synthesize-batch-stream
**功能描述**：批量 TTS 合成（流式，SSE）

**请求**
```json
{
  "segments": [...],
  "engine": "edge"
}
```

**响应** (SSE)
```
data: {"id": 1, "status": "processing", "text": "..."}
data: {"id": 1, "status": "completed", "audio_path": "/path/to/seg_1.wav"}
data: {"id": 2, "status": "processing", "text": "..."}
...
```

---

#### POST /merge-audio
**功能描述**：合并多段音频为完整音轨

**请求**
```json
{
  "segments": [
    {
      "audio_path": "/path/to/seg_1.wav",
      "start_time": 0.0,
      "end_time": 5.5
    }
  ],
  "output_path": "/path/to/merged.wav",
  "crossfade_ms": 50
}
```

**响应**
```json
{
  "data": {
    "audio_path": "/path/to/merged.wav",
    "duration": 120.5
  },
  "error": null
}
```

---

#### POST /clone-voice
**功能描述**：克隆声音

**请求**
```json
{
  "name": "string",
  "reference_audio_path": "/path/to/ref.wav",
  "description": "string"
}
```

**响应**
```json
{
  "data": {
    "voice_id": "clone_001",
    "name": "克隆声音名称"
  },
  "error": null
}
```

---

#### POST /replace-audio-async
**功能描述**：异步替换视频音轨

**请求**
```json
{
  "video_path": "/path/to/video.mp4",
  "audio_path": "/path/to/audio.wav",
  "output_path": "/path/to/output.mp4"
}
```

**响应**
```json
{
  "data": {
    "task_id": "uuid",
    "status": "processing"
  },
  "error": null
}
```

---

#### POST /burn-subtitles-async
**功能描述**：异步烧录字幕到视频

**请求**
```json
{
  "video_path": "/path/to/video.mp4",
  "subtitle_path": "/path/to/subtitle.srt",
  "output_path": "/path/to/output.mp4",
  "font_size": 48,
  "font_color": "#FFFFFF"
}
```

**响应**
```json
{
  "data": {
    "task_id": "uuid",
    "status": "processing"
  },
  "error": null
}
```

---

### 3. 翻译服务 (translate_api.py)

#### POST /translate
**功能描述**：翻译文本

**请求**
```json
{
  "text": "string",
  "source_lang": "zh",
  "target_lang": "en"
}
```

**响应**
```json
{
  "data": {
    "translated_text": "string",
    "source_lang": "zh",
    "target_lang": "en"
  },
  "error": null
}
```

---

#### POST /translate-batch
**功能描述**：批量翻译

**请求**
```json
{
  "segments": [
    {
      "id": 1,
      "text": "string",
      "start_time": 0.0,
      "end_time": 5.5
    }
  ],
  "source_lang": "zh",
  "target_lang": "en"
}
```

**响应**
```json
{
  "data": {
    "results": [
      {
        "id": 1,
        "translated_text": "string",
        "duration": 2.5
      }
    ]
  },
  "error": null
}
```

---

### 4. 后端服务 (backend_api.py)

#### POST /extract-audio
**功能描述**：从视频提取音频

**请求**
```json
{
  "video_path": "/path/to/video.mp4",
  "output_path": "/path/to/audio.wav"
}
```

**响应**
```json
{
  "data": {
    "audio_path": "/path/to/audio.wav",
    "duration": 120.5
  },
  "error": null
}
```

---

## 错误响应格式

```json
{
  "data": null,
  "error": {
    "code": "ERROR_CODE",
    "message": "错误描述",
    "details": {}
  }
}
```

**常用错误码**：
| 错误码 | 说明 |
|--------|------|
| VALIDATION_ERROR | 参数校验失败 |
| NOT_FOUND | 资源不存在 |
| PROCESSING_ERROR | 处理失败 |
| SERVICE_UNAVAILABLE | 服务不可用 |
| INTERNAL_ERROR | 内部错误 |

---

## 分页规范

列表接口支持分页：

```json
{
  "data": {
    "items": [...],
    "meta": {
      "total": 100,
      "limit": 20,
      "offset": 0,
      "hasMore": true
    }
  }
}
```

**默认 limit**: 20
**最大 limit**: 100

---

## 认证与授权

当前版本未实现认证，所有接口公开。

**未来计划**：
- API Key 认证
- 端点限流

---

## 限流配置

| 端点类型 | 限制 |
|---------|------|
| 常规 API | 100 请求/分钟 |
| 认证端点 | 20 请求/分钟 |
| 大文件上传 | 10 请求/分钟 |

## 独立时间适配服务：字幕批处理

`subtitle-tool-v2/time_sync.py` 的 `POST /adapt-timing` 从请求体的 `segments` 读取字幕。空列表返回 HTTP 200、`success: true` 和空结果；非空列表按输入顺序送入现有时间适配器。缺少 `segments` 或字幕缺少 `duration` 仍由请求模型返回 HTTP 422。本变更不新增桌面入口，不改变时长、文本压缩或供应商选择规则。

在已装项目依赖的环境，从 `subtitle-tool-v2` 目录执行：

```sh
python -m unittest discover -s tests -p test_time_sync_api.py -v
```

八项离线服务用例覆盖空列表、单条、批量、超长字幕、两种无效输入、时长预览和服务信息。相同用例在基线 `88b9912` 上四项合规请求返回 500，修复后八项通过。测试通过 ASGI 调用实际路由，不调用在线模型；不代替 Windows 安装或桌面联调验收。

---
name: zyt-dub
description: 智影通TTS配音引擎选择指南：5引擎(Edge/Piper/MMS/GPT-SoVITS/MiniMax)兼容矩阵、决策树、代码示例。当需要选择配音引擎时使用此技能。
---

# 智影通配音引擎选择指南

## 5引擎兼容矩阵

| 引擎 | 类型 | 中文 | 英文 | 日文 | 韩文 | 质量 | 速度 | 费用 |
|------|------|------|------|------|------|------|------|------|
| Edge TTS | 在线 | ✅ | ✅ | ✅ | ✅ | 高 | 快 | 免费 |
| Piper TTS | 本地 | ✅ | ✅ | ❌ | ❌ | 中 | 快 | 免费 |
| MMS | 本地 | ✅ | ✅ | ✅ | ✅ | 低 | 快 | 免费 |
| GPT-SoVITS | 本地 | ✅ | ❌ | ❌ | ❌ | 高 | 慢 | 免费 |
| MiniMax | API | ✅ | ✅ | ✅ | ✅ | 极高 | 中 | 付费 |

## 引擎选择决策树
1. 需要克隆声音？ → GPT-SoVITS(必须)
2. 免费且高质量？ → Edge TTS(首选)
3. Edge不可用？ → Piper TTS(离线fallback)
4. 非中英文？ → MMS(多语言)
5. 追求最高质量+预算？ → MiniMax异步TTS

## MiniMax异步TTS正确调用方式
```python
# 1. 提交合成任务
POST https://api.minimaxi.com/v1/t2a_async_v2
Headers: Authorization: Bearer {API_KEY}
Body: { "model": "speech-2.8-hd", "text": "...", "voice_setting": {...} }
# 返回: { "task_id": "...", "status": "Processing" }

# 2. 轮询查询状态
GET https://api.minimaxi.com/v1/files/retrieve_content?file_id={file_id}
# 返回: { "status": "Success", ... } 注意status是字符串!

# 禁止使用:
# - WebSocket TTS (wss://api.minimaxi.com/ws/v1/t2a_v2) — 配额0/0
# - HTTP同步TTS (POST /v1/text_to_speech) — 余额不足
```

## GPT-SoVITS克隆声音使用
- 服务端口: 9880 (Index-TTS API)
- 需要GPU支持，内存不足时降级
- 克隆流程: 参考音频→Whisper转录→克隆API→批量合成
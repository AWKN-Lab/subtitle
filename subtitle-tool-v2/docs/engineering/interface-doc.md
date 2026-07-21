# 接口文档（Interface Document）

> 文档编号：DOC-IFACE-001
> 对应工程文档：user-management-design.md / homepage-upgrade-design.md / ai-assistant-upgrade-design.md / audio-foreign-upgrade-design.md
> 版本：v1.0
> 更新时间：2026-05-27

---

## 一、认证相关接口

### 1.1 用户名密码登录

```
POST /api/v1/auth/login
Content-Type: application/json
```

请求体：
```json
{
  "username": "admin",
  "password": "admin123456"
}
```

响应 200：
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user_id": 1,
  "role": "admin",
  "expires_in": 86400
}
```

错误 401：
```json
{"detail": "用户名或密码错误"}
```

### 1.2 用户注册

```
POST /api/v1/auth/register
Content-Type: application/json
```

请求体：
```json
{
  "username": "testuser",
  "password": "test123456",
  "phone": "13800138000",
  "nickname": "测试用户"
}
```

响应 200：
```json
{
  "user_id": 2,
  "username": "testuser",
  "role": "user"
}
```

### 1.3 发送手机验证码

```
POST /api/v1/auth/send-code
Content-Type: application/json
```

请求体：
```json
{
  "phone": "13800138000",
  "code_type": 1
}
```

响应 200：
```json
{"code": 200, "message": "验证码已发送"}
```

错误 429：
```json
{"detail": "发送过于频繁，请稍后再试"}
```

### 1.4 手机验证码登录

```
POST /api/v1/auth/login-phone
Content-Type: application/json
```

请求体：
```json
{
  "phone": "13800138000",
  "code": "123456"
}
```

响应 200：
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user_id": 2,
  "role": "user",
  "expires_in": 86400
}
```

### 1.5 获取微信扫码二维码

```
GET /api/v1/auth/wechat-qrcode
```

响应 200：
```json
{
  "url": "https://open.weixin.qq.com/connect/qrconnect?appid=...&state=abc123",
  "state": "abc123"
}
```

错误 503：
```json
{"detail": "微信开放平台未配置，请设置 WX_OPEN_APP_ID 环境变量"}
```

### 1.6 微信扫码回调

```
POST /api/v1/auth/wechat-callback
Content-Type: application/json
```

请求体：
```json
{"code": "021abc", "state": "abc123"}
```

响应 200：
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user_id": 3,
  "role": "user",
  "expires_in": 86400
}
```

### 1.7 获取当前用户信息

```
GET /api/v1/auth/me
Authorization: Bearer <token>
```

响应 200：
```json
{
  "id": 1,
  "username": "admin",
  "phone": null,
  "nickname": "系统管理员",
  "avatar_url": null,
  "role": "admin",
  "vip_level": "free",
  "balance": 0,
  "created_at": "2026-05-24T10:00:00",
  "last_login_at": "2026-05-24T15:30:00"
}
```

---

## 二、Admin 管理接口

### 2.1 用户列表

```
GET /api/v1/admin/users?page=1&page_size=20&search=关键词
Authorization: Bearer <admin_token>
```

响应 200：
```json
{
  "total": 42,
  "page": 1,
  "page_size": 20,
  "users": [
    {
      "id": 1,
      "username": "admin",
      "phone": null,
      "nickname": "系统管理员",
      "avatar_url": null,
      "role": "admin",
      "vip_level": "free",
      "balance": 0,
      "wechat_openid": null,
      "created_at": "2026-05-24T10:00:00",
      "last_login_at": "2026-05-24T15:30:00"
    }
  ]
}
```

### 2.2 修改用户角色

```
PUT /api/v1/admin/users/{user_id}/role
Authorization: Bearer <admin_token>
Content-Type: application/json
```

请求体：
```json
{"role": "admin"}
```

响应 200：
```json
{"code": 200, "message": "用户角色已更新为 admin"}
```

### 2.3 删除用户

```
DELETE /api/v1/admin/users/{user_id}
Authorization: Bearer <admin_token>
```

响应 200：
```json
{"code": 200, "message": "用户已删除"}
```

### 2.4 批量删除用户

```
POST /api/v1/admin/users/batch-delete
Authorization: Bearer <admin_token>
Content-Type: application/json
```

请求体：
```json
{"user_ids": [2, 3, 5]}
```

响应 200：
```json
{"code": 200, "message": "已删除 3 个用户", "deleted_count": 3}
```

### 2.5 统计信息

```
GET /api/v1/admin/stats
Authorization: Bearer <admin_token>
```

响应 200：
```json
{
  "total_users": 42,
  "admin_count": 2,
  "vip_count": 15,
  "active_weekly": 28
}
```

---

## 三、首页升级接口（DOC-HOME-001）

### 3.1 获取用户偏好

```
GET /api/v1/users/me/preferences
Authorization: Bearer <token>
```

响应 200：
```json
{
  "preference": {
    "preferred_source_lang": "auto",
    "preferred_target_lang": "en",
    "preferred_engine": "edge",
    "preferred_voice": null
  }
}
```

### 3.2 更新用户偏好

```
PUT /api/v1/users/me/preferences
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：
```json
{
  "preferred_source_lang": "zh",
  "preferred_target_lang": "ja",
  "preferred_engine": "minimax",
  "preferred_voice": "Aiden"
}
```

响应 200：
```json
{"success": true}
```

### 3.3 获取用户历史任务

```
GET /api/v1/users/me/history?limit=10
Authorization: Bearer <token>
```

响应 200：
```json
{
  "tasks": [
    {
      "id": 1,
      "project_id": 1,
      "video_name": "test.mp4",
      "status": "done",
      "progress": 100,
      "created_at": "2026-05-27T10:00:00",
      "thumbnail_path": "/uploads/thumbnails/task_1.jpg"
    }
  ]
}
```

### 3.4 引擎推荐

```
GET /api/v1/engines/recommend?source_lang=zh&target_lang=en&task_type=transcribe
```

响应 200：
```json
{
  "engines": [
    {
      "engine_id": "edge",
      "status": "available",
      "success_rate": 0.98,
      "latency_ms": 120,
      "recommended": true
    }
  ],
  "recommended": {
    "engine_id": "edge",
    "status": "available",
    "success_rate": 0.98,
    "latency_ms": 120,
    "recommended": true
  }
}
```

### 3.5 引擎健康度

```
GET /api/v1/engines/health
```

响应 200：
```json
{
  "engines": [
    {
      "engine_id": "edge",
      "language": "en",
      "status": "available",
      "success_rate": 0.98,
      "latency_ms": 120,
      "checked_at": "2026-05-27T10:00:00"
    }
  ]
}
```

### 3.6 生成任务缩略图

```
POST /api/v1/tasks/{task_id}/thumbnail
Content-Type: application/json
```

请求体：
```json
{"video_path": "/uploads/test.mp4"}
```

响应 200：
```json
{"success": true, "thumbnail_path": "/uploads/thumbnails/task_1.jpg"}
```

---

## 四、AI 助手接口（DOC-AI-002）

### 4.1 获取对话上下文

```
GET /api/v1/ai/context?session_id=abc123
Authorization: Bearer <token>
```

响应 200：
```json
{
  "context": {
    "currentTaskId": null,
    "lastAction": "upload",
    "preferredLang": "zh-en",
    "history": []
  }
}
```

### 4.2 更新对话上下文

```
POST /api/v1/ai/context
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：
```json
{
  "session_id": "abc123",
  "context_json": {"currentTaskId": "task_1", "lastAction": "translate"}
}
```

响应 200：
```json
{"success": true}
```

### 4.3 获取最近任务上下文

```
GET /api/v1/ai/context/last-task
Authorization: Bearer <token>
```

响应 200：
```json
{
  "task": {
    "id": 1,
    "project_id": 1,
    "status": "processing",
    "progress": 65,
    "name": "test.mp4"
  }
}
```

### 4.4 解析用户意图

```
POST /api/v1/ai/parse-intent
Content-Type: application/json
```

请求体：
```json
{"text": "把这段视频翻译成英语"}
```

响应 200：
```json
{
  "matches": [
    {
      "intent": "translate",
      "confidence": 0.8,
      "params": {"target_lang": "en"},
      "suggested_action": "开始翻译到 en"
    }
  ],
  "top_match": {
    "intent": "translate",
    "confidence": 0.8,
    "params": {"target_lang": "en"},
    "suggested_action": "开始翻译到 en"
  },
  "fallback_suggestions": null
}
```

---

## 五、音频处理接口（DOC-AUDIO-003）

### 5.1 获取声音预览

```
GET /api/v1/voices/preview/{voice_id}?engine_id=minimax&language=en
```

响应：audio/mpeg 音频流

### 5.2 音频音量归一化

```
POST /api/v1/audio/normalize
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：
```json
{
  "audio_path": "/output/dubbed.mp3",
  "target_lufs": -16.0
}
```

响应 200：
```json
{
  "success": true,
  "output_path": "/output/normalized_dubbed.mp3",
  "status": "processing"
}
```

### 5.3 音频降噪

```
POST /api/v1/audio/denoise
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：
```json
{
  "audio_path": "/output/dubbed.mp3",
  "strength": 0.5
}
```

响应 200：
```json
{
  "success": true,
  "output_path": "/output/denoised_dubbed.mp3",
  "status": "processing"
}
```

### 5.4 BGM 混音

```
POST /api/v1/audio/mix
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：
```json
{
  "dubbed_audio_path": "/output/dubbed.mp3",
  "original_video_path": "/uploads/video.mp4",
  "bgm_volume_ratio": 0.3
}
```

响应 200：
```json
{
  "success": true,
  "output_path": "/output/mixed_dubbed.mp3",
  "status": "processing"
}
```

---

## 六、现有核心接口

### 6.1 提取音频

```
POST /api/extract-audio
Content-Type: multipart/form-data
```

参数：`video: File`

响应 200：
```json
{
  "success": true,
  "audio_path": "/output/test.wav",
  "audio_filename": "test.wav",
  "duration": 120.5,
  "message": "音频提取成功"
}
```

### 6.2 转写字幕

```
POST /api/transcribe
Content-Type: multipart/form-data
```

参数：`audio: File`

响应 200：
```json
{"segments": [{"start": 0, "end": 5, "text": "Hello world"}]}
```

### 6.3 翻译字幕

```
POST /api/translate
Content-Type: application/json
```

请求体：
```json
{
  "segments": [{"start": 0, "end": 5, "text": "Hello"}],
  "target_lang": "zh"
}
```

### 6.4 替换音轨

```
POST /api/replace-audio
Content-Type: multipart/form-data
```

参数：`video: File`, `audio: File`

响应 200：
```json
{
  "success": true,
  "output_path": "/output/test_dubbed.mp4",
  "output_filename": "test_dubbed.mp4",
  "message": "音轨替换成功"
}
```

### 6.5 烧录字幕

```
POST /api/burn-subtitles
Content-Type: application/json
```

请求体：
```json
{
  "video_path": "/uploads/test.mp4",
  "subtitle_content": "1\n00:00:00,000 --> 00:00:05,000\nHello\n",
  "output_path": ""
}
```

### 6.6 健康检查

```
GET /api/health
```

响应 200：
```json
{
  "status": "healthy",
  "ffmpeg": true,
  "database": true,
  "database_error": null,
  "version": "1.0.0"
}
```

---

## 七、错误码统一规范

| 状态码 | 含义 | 典型场景 |
|--------|------|----------|
| 200 | 成功 | 正常响应 |
| 400 | 请求参数错误 | 缺少必填字段、格式错误 |
| 401 | 未认证 | 缺少 Token、Token 过期 |
| 403 | 无权限 | 非管理员访问 Admin 接口 |
| 404 | 资源不存在 | 用户不存在、任务不存在 |
| 429 | 请求过于频繁 | 短信验证码发送过快 |
| 500 | 服务器内部错误 | 数据库异常、FFmpeg 失败 |
| 503 | 服务未配置 | 微信/短信服务未配置 |

---

*文档版本：v1.0*
*创建时间：2026-05-27*

# 智影字幕通 Web 版技术架构设计

## 一、项目概述

### 1.1 目标
将桌面版智影字幕通完整迁移到 Web 平台，支持用户通过浏览器完成视频字幕转写、翻译、配音、克隆等全流程操作。

### 1.2 核心需求
- **部署方式**：自建服务器
- **功能范围**：完整对齐桌面版
- **用户体系**：邮箱注册/登录 + JWT 认证
- **文件处理**：视频上传到服务器 → 服务端处理 → 下载结果

---

## 二、技术选型

### 2.1 前端技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| React | 18.x | UI 框架（复用桌面版组件） |
| Vite | 5.x | 构建工具 |
| Tailwind CSS | 3.x | 样式框架 |
| Zustand | 4.x | 状态管理 |
| React Router | 6.x | 路由 |
| Axios | 1.x | HTTP 客户端 |
| React Query | 5.x | 数据缓存与同步 |

### 2.2 后端技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| FastAPI | 0.109+ | Web 框架（复用现有 Python 服务） |
| SQLAlchemy | 2.x | ORM |
| PostgreSQL | 15+ | 主数据库 |
| Redis | 7+ | 缓存 + 任务队列 |
| Celery | 5.x | 异步任务队列 |
| JWT | - | 用户认证 |
| SMTP | - | 邮箱验证码发送 |

### 2.3 基础设施

| 组件 | 用途 |
|------|------|
| Nginx | 反向代理 + 静态文件 + 流媒体 |
| Docker | 容器化部署 |
| FFmpeg | 视频处理（服务端） |
| Whisper | 语音识别（复用现有 whisper_api） |
| GPT-SoVITS | 声音克隆（复用现有 tts_api） |

---

## 三、系统架构

```
┌─────────────────────────────────────────────────────────────────────┐
│                           用户浏览器                                  │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │                    React Web Application                      │   │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐       │   │
│  │  │ 视频上传 │ │ 字幕编辑 │ │ 配音面板 │ │ 导出下载 │       │   │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘       │   │
│  └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ HTTPS
┌─────────────────────────────────────────────────────────────────────┐
│                              Nginx                                   │
│  ┌─────────────────────┐  ┌─────────────────────┐                  │
│  │   静态文件服务       │  │   反向代理 /api      │                  │
│  │   /static/*         │  │   → backend:8000    │                  │
│  └─────────────────────┘  └─────────────────────┘                  │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        FastAPI Backend (8000)                        │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                      API Gateway Layer                        │  │
│  │  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌───────────┐ │  │
│  │  │ /auth/*    │ │ /files/*   │ │ /tasks/*   │ │ /api/*    │ │  │
│  │  │ 用户认证   │ │ 文件管理   │ │ 任务管理   │ │ 业务API   │ │  │
│  │  └────────────┘ └────────────┘ └────────────┘ └───────────┘ │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                │                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                     Service Layer                             │  │
│  │  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌───────────┐ │  │
│  │  │ UserService│ │FileService │ │TaskService │ │DubService │ │  │
│  │  └────────────┘ └────────────┘ └────────────┘ └───────────┘ │  │
│  └──────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
         │                    │                    │
         ▼                    ▼                    ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────┐
│   PostgreSQL    │  │     Redis       │  │   Python Services       │
│   (用户数据)     │  │ (缓存+队列)      │  │ ┌─────────────────────┐ │
│                 │  │                 │  │ │ whisper_api:19002   │ │
│  - users        │  │  - sessions     │  │ │ backend_api:19003   │ │
│  - tasks        │  │  - task_queue   │  │ │ translate_api:19004 │ │
│  - files        │  │  - cache        │  │ │ tts_api:19005       │ │
│                 │  │                 │  │ │ speaker_api:19006   │ │
│                 │  │                 │  │ └─────────────────────┘ │
└─────────────────┘  └─────────────────┘  └─────────────────────────┘
```

---

## 四、核心模块设计

### 4.1 用户认证模块

```
POST /auth/register
  - 邮箱 + 密码 + 验证码
  - 发送验证码到邮箱
  - 验证后创建用户

POST /auth/login
  - 邮箱 + 密码
  - 返回 JWT Token

POST /auth/send-code
  - 发送邮箱验证码

GET /auth/profile
  - 获取当前用户信息

POST /auth/logout
  - 登出（清除 session）
```

### 4.2 文件管理模块

```
POST /files/upload
  - 上传视频文件
  - 支持分片上传（大文件）
  - 返回 file_id

GET /files/{file_id}
  - 获取文件信息

GET /files/{file_id}/download
  - 下载文件

DELETE /files/{file_id}
  - 删除文件

GET /files/{file_id}/preview
  - 流媒体预览（Range 请求）
```

### 4.3 任务管理模块

```
POST /tasks/create
  - 创建处理任务
  - 参数：file_id, task_type, options
  - 返回 task_id

GET /tasks/{task_id}
  - 获取任务状态

GET /tasks/{task_id}/result
  - 获取任务结果

DELETE /tasks/{task_id}
  - 取消任务

GET /tasks
  - 获取用户任务列表
```

### 4.4 业务 API 模块（封装现有服务）

```
POST /api/transcribe
  - 调用 whisper_api
  - 返回字幕 JSON

POST /api/translate
  - 调用 translate_api
  - 返回翻译结果

POST /api/tts
  - 调用 tts_api
  - 返回音频文件

POST /api/speaker-diarization
  - 调用 speaker_api
  - 返回说话人分段

POST /api/extract-audio
  - FFmpeg 提取音频

POST /api/compose-video
  - FFmpeg 合成视频
```

---

## 五、数据库设计

### 5.1 用户表 (users)

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    nickname VARCHAR(100),
    avatar_url VARCHAR(500),
    is_active BOOLEAN DEFAULT true,
    is_verified BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 5.2 任务表 (tasks)

```sql
CREATE TABLE tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    task_type VARCHAR(50) NOT NULL,  -- transcribe, translate, tts, compose
    status VARCHAR(20) DEFAULT 'pending',  -- pending, processing, completed, failed
    input_file_id UUID,
    output_file_id UUID,
    options JSONB,  -- 任务参数
    result JSONB,   -- 任务结果
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP
);
```

### 5.3 文件表 (files)

```sql
CREATE TABLE files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    filename VARCHAR(255) NOT NULL,
    original_name VARCHAR(255),
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT,
    mime_type VARCHAR(100),
    file_type VARCHAR(20),  -- video, audio, subtitle, other
    metadata JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## 六、任务队列设计

### 6.1 Celery 任务定义

```python
# tasks/video_tasks.py

@celery_app.task(bind=True)
def process_transcribe(self, task_id: str, file_path: str, options: dict):
    """字幕转写任务"""
    # 1. 调用 whisper_api
    # 2. 保存结果到数据库
    # 3. 更新任务状态

@celery_app.task(bind=True)
def process_translate(self, task_id: str, subtitle_path: str, options: dict):
    """翻译任务"""

@celery_app.task(bind=True)
def process_tts(self, task_id: str, text: str, voice_options: dict):
    """TTS 配音任务"""

@celery_app.task(bind=True)
def process_compose(self, task_id: str, video_path: str, audio_paths: list, subtitle_path: str):
    """视频合成任务"""
```

### 6.2 任务状态流转

```
pending → processing → completed
                    ↘ failed
                    ↘ cancelled
```

---

## 七、前端适配方案

### 7.1 去除 Tauri 依赖

| 桌面版能力 | Web 版替代方案 |
|-----------|---------------|
| `window.__TAURI__.open()` | `<input type="file">` + 拖拽上传 |
| `window.__TAURI__.save()` | 浏览器下载 `<a download>` |
| `convertFileSrc()` | 服务端流媒体 `/files/{id}/preview` |
| 本地 FFmpeg | 服务端 FFmpeg API |
| 本地 Python 服务 | 服务端 API 封装 |

### 7.2 组件适配清单

| 组件 | 改动点 |
|------|--------|
| `Home.tsx` | 文件选择 → 文件上传 |
| `Workspace.tsx` | 视频预览 → 流媒体播放 |
| `DubbingPanel.tsx` | TTS 调用 → API 请求 |
| `SubtitleEditor.tsx` | 无需改动 |
| `ExportResult.tsx` | 导出 → 下载 |

---

## 八、部署方案

### 8.1 Docker Compose

```yaml
version: '3.8'
services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf
      - ./ssl:/etc/nginx/ssl
      - uploads:/var/www/uploads

  backend:
    build: ./backend
    ports:
      - "8000:8000"
    environment:
      - DATABASE_URL=postgresql://user:pass@db:5432/subtitle
      - REDIS_URL=redis://redis:6379
    volumes:
      - uploads:/app/uploads

  celery-worker:
    build: ./backend
    command: celery -A app.celery_app worker -l info
    environment:
      - DATABASE_URL=postgresql://user:pass@db:5432/subtitle
      - REDIS_URL=redis://redis:6379
    volumes:
      - uploads:/app/uploads

  whisper-api:
    build: ./services/whisper_api
    ports:
      - "19002:19002"

  translate-api:
    build: ./services/translate_api
    ports:
      - "19004:19004"

  tts-api:
    build: ./services/tts_api
    ports:
      - "19005:19005"

  speaker-api:
    build: ./services/speaker_api
    ports:
      - "19006:19006"

  db:
    image: postgres:15-alpine
    environment:
      - POSTGRES_DB=subtitle
      - POSTGRES_USER=user
      - POSTGRES_PASSWORD=pass
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    volumes:
      - redisdata:/data

volumes:
  uploads:
  pgdata:
  redisdata:
```

### 8.2 Nginx 配置

```nginx
server {
    listen 80;
    server_name subtitle.awkn.cn;

    # 前端静态文件
    location / {
        root /var/www/frontend;
        try_files $uri $uri/ /index.html;
    }

    # API 代理
    location /api/ {
        proxy_pass http://backend:8000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # 文件上传大小限制
    client_max_body_size 2G;

    # 流媒体支持
    location /files/ {
        proxy_pass http://backend:8000/files/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        
        # Range 请求支持
        proxy_set_header Range $http_range;
        proxy_set_header If-Range $http_if_range;
    }
}
```

---

## 九、开发计划

| 阶段 | 内容 | 预计时间 |
|------|------|----------|
| Phase 1 | 后端基础架构（用户认证+文件管理） | 2天 |
| Phase 2 | 任务队列+现有服务封装 | 2天 |
| Phase 3 | 前端适配+组件迁移 | 3天 |
| Phase 4 | Docker 部署+测试 | 1天 |

---

## 十、风险与对策

| 风险 | 影响 | 对策 |
|------|------|------|
| 大文件上传超时 | 用户无法上传大视频 | 分片上传 + 断点续传 |
| 视频处理耗时 | 用户等待时间长 | 异步任务 + WebSocket 进度推送 |
| 并发处理压力 | 服务崩溃 | 任务队列限流 + 水平扩展 |
| 存储空间不足 | 无法保存文件 | 定期清理 + 对象存储 |

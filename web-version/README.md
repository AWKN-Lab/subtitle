# 智影字幕通 Web 版

将桌面版智影字幕通完整迁移到 Web 平台。

## 项目结构

```
web-version/
├── backend/                 # FastAPI 后端
│   ├── app/
│   │   ├── api/            # API 路由
│   │   ├── core/           # 核心配置
│   │   ├── models/         # 数据模型
│   │   ├── services/       # 业务服务
│   │   ├── tasks/          # Celery 任务
│   │   └── main.py         # 应用入口
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/                # React 前端
│   ├── src/
│   │   ├── components/     # 组件
│   │   ├── pages/          # 页面
│   │   ├── services/       # API 服务
│   │   ├── stores/         # 状态管理
│   │   └── App.tsx
│   ├── package.json
│   └── Dockerfile
├── services/                # Python 微服务（复用桌面版）
│   ├── whisper_api/
│   ├── translate_api/
│   ├── tts_api/
│   └── speaker_api/
├── docs/
│   └── ARCHITECTURE.md     # 架构设计文档
├── docker-compose.yml
└── .env.example
```

## 快速开始

### 1. 环境准备

```bash
# 安装依赖
# 后端
cd backend
pip install -r requirements.txt

# 前端
cd frontend
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env 填写实际配置
```

### 3. 启动服务

**开发模式：**

```bash
# 启动数据库和 Redis
docker-compose up db redis

# 启动后端
cd backend
uvicorn app.main:app --reload

# 启动前端
cd frontend
npm run dev
```

**生产模式：**

```bash
docker-compose up -d
```

### 4. 访问应用

- 前端: http://localhost
- API 文档: http://localhost:8000/docs

## 功能清单

### 已完成

- [x] 用户认证（邮箱注册/登录/JWT）
- [x] 文件上传/下载
- [x] 任务管理
- [x] Celery 异步任务队列
- [x] Docker 部署方案

### 待完成

- [ ] 工作区完整功能（视频预览、字幕编辑）
- [ ] 翻译功能集成
- [ ] TTS 配音集成
- [ ] 说话人识别集成
- [ ] WebSocket 进度推送
- [ ] 分片上传（大文件）

## API 端点

### 认证

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/auth/send-code | 发送验证码 |
| POST | /api/auth/register | 用户注册 |
| POST | /api/auth/login | 用户登录 |
| GET | /api/auth/profile | 获取用户信息 |
| POST | /api/auth/logout | 登出 |

### 文件

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/files/upload | 上传文件 |
| GET | /api/files/{id} | 获取文件信息 |
| GET | /api/files/{id}/download | 下载文件 |
| GET | /api/files/{id}/preview | 流媒体预览 |
| DELETE | /api/files/{id} | 删除文件 |

### 任务

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/tasks/create | 创建任务 |
| GET | /api/tasks/{id} | 获取任务详情 |
| GET | /api/tasks | 获取任务列表 |
| DELETE | /api/tasks/{id} | 取消任务 |

### 业务

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/api/transcribe | 字幕转写 |
| POST | /api/api/translate | 翻译 |
| POST | /api/api/tts | TTS 配音 |
| POST | /api/api/speaker-diarization | 说话人识别 |

## 技术栈

- **前端**: React 18 + Vite + Tailwind CSS + Zustand + React Query
- **后端**: FastAPI + SQLAlchemy + PostgreSQL + Redis + Celery
- **部署**: Docker + Nginx
- **AI 服务**: Whisper + GPT-SoVITS + Argos Translate

## 注意事项

1. **GPU 支持**: whisper_api、tts_api、speaker_api 需要 NVIDIA GPU
2. **大文件上传**: Nginx 配置了 2GB 上传限制
3. **邮箱配置**: 需要配置 SMTP 服务发送验证码
4. **生产环境**: 务必修改 JWT_SECRET_KEY

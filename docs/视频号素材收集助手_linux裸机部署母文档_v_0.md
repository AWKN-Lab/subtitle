# 视频号素材收集助手 Linux 裸机部署母文档 v0.1｜无 Docker 版

## 0. 文档定位

### 0.1 文档目标

本文件用于指导项目在 **Linux 云服务器** 上进行无 Docker 部署。

部署方式统一改为：

```text
Linux ECS
+
Python venv
+
FastAPI
+
Uvicorn / Gunicorn
+
systemd
+
Nginx
+
PostgreSQL / RDS PostgreSQL
+
阿里云 OSS
```

### 0.2 明确废弃

以下内容在本项目部署文档中废弃：

```text
Docker
Docker Compose
容器镜像构建
容器编排
Kubernetes
云开发 CloudBase
腾讯云函数
```

### 0.3 部署主链路

```text
代码拉取到 Linux 服务器
↓
创建 Python 虚拟环境 venv
↓
安装依赖
↓
配置 .env
↓
执行 Alembic 数据库迁移
↓
用 Gunicorn + Uvicorn Worker 启动 FastAPI
↓
systemd 托管服务
↓
Nginx 反向代理到 127.0.0.1:8000
↓
HTTPS 域名对外访问
```

---

# 1. 服务器基础假设

## 1.1 服务器类型

```text
阿里云 ECS
Linux 系统
无 Docker
有 root 或 sudo 权限
```

## 1.2 支持系统

优先支持：

```text
Ubuntu 22.04 / 24.04
Alibaba Cloud Linux 3
CentOS Stream / Rocky Linux / AlmaLinux
```

## 1.3 推荐目录

```text
/www/video-material-assistant
├── backend
├── logs
├── scripts
├── backups
└── runtime
```

## 1.4 推荐用户

不要直接用 root 运行业务服务。

建议创建专用用户：

```text
appuser
```

---

# 2. Linux 基础环境安装

## 2.1 Ubuntu / Debian 系

```bash
sudo apt update
sudo apt install -y \
  git \
  nginx \
  python3 \
  python3-venv \
  python3-pip \
  build-essential \
  libpq-dev \
  postgresql-client \
  supervisor \
  curl \
  unzip
```

## 2.2 Alibaba Cloud Linux / RHEL 系

```bash
sudo yum update -y
sudo yum install -y \
  git \
  nginx \
  python3 \
  python3-pip \
  gcc \
  gcc-c++ \
  make \
  postgresql \
  postgresql-devel \
  curl \
  unzip
```

如果 Python 版本过低，建议单独安装 Python 3.11 或 Python 3.12。

---

# 3. 项目目录初始化

## 3.1 创建目录

```bash
sudo mkdir -p /www/video-material-assistant
sudo mkdir -p /www/video-material-assistant/logs
sudo mkdir -p /www/video-material-assistant/backups
sudo mkdir -p /www/video-material-assistant/runtime
sudo chown -R appuser:appuser /www/video-material-assistant
```

## 3.2 拉取代码

```bash
cd /www/video-material-assistant
git clone <your-git-repo-url> backend
cd backend
```

如果仓库结构是 monorepo：

```text
video-material-assistant/
├── backend
└── miniprogram
```

则部署时只进入：

```bash
cd /www/video-material-assistant/backend
```

---

# 4. Python 虚拟环境

## 4.1 创建 venv

```bash
cd /www/video-material-assistant/backend
python3 -m venv .venv
```

## 4.2 激活 venv

```bash
source .venv/bin/activate
```

## 4.3 升级 pip

```bash
pip install --upgrade pip setuptools wheel
```

## 4.4 安装依赖

如果使用 requirements.txt：

```bash
pip install -r requirements.txt
```

如果使用 pyproject.toml + poetry：

```bash
pip install poetry
poetry install --only main
```

MVP 推荐先用 requirements.txt，降低部署门槛。

---

# 5. requirements.txt 建议

MVP 依赖建议：

```txt
fastapi
uvicorn[standard]
gunicorn
SQLAlchemy>=2.0
asyncpg
alembic
pydantic>=2.0
pydantic-settings
python-dotenv
httpx
cryptography
pycryptodome
alibabacloud-oss-v2
python-multipart
loguru
```

说明：

```text
fastapi：API 框架
uvicorn：ASGI Server
gunicorn：进程管理与多 worker
SQLAlchemy：ORM
asyncpg：PostgreSQL 异步驱动
alembic：数据库迁移
pydantic-settings：配置管理
httpx：调用企业微信 API
cryptography / pycryptodome：企业微信回调解密
alibabacloud-oss-v2：OSS 上传签名与对象管理
python-multipart：处理上传相关表单
loguru：日志
```

---

# 6. 环境变量配置

## 6.1 .env 路径

```text
/www/video-material-assistant/backend/.env
```

## 6.2 .env 示例

```bash
APP_ENV=production
APP_VERSION=0.2.0
APP_HOST=127.0.0.1
APP_PORT=8000
APP_BASE_URL=https://api.yourdomain.com

DATABASE_URL=postgresql+asyncpg://user:password@host:5432/video_material

WECOM_CORP_ID=wwxxxx
WECOM_KF_SECRET=xxxxx
WECOM_TOKEN=xxxxx
WECOM_AES_KEY=xxxxx
WECOM_OPEN_KFID=wkxxxx

MINI_APPID=wx_xxxxx
MINI_SECRET=xxxxx
MINI_CARD_PAGE=pages/material-detail/index
CARD_THUMB_MEDIA_ID=xxxxx

ALIYUN_ACCESS_KEY_ID=xxxxx
ALIYUN_ACCESS_KEY_SECRET=xxxxx
ALIYUN_OSS_REGION=cn-hangzhou
ALIYUN_OSS_BUCKET=your-bucket
ALIYUN_OSS_ENDPOINT=https://oss-cn-hangzhou.aliyuncs.com
ALIYUN_OSS_PUBLIC_HOST=https://static.yourdomain.com

MATERIAL_TOKEN_SECRET=xxxxx
JWT_SECRET=xxxxx

LOG_LEVEL=INFO
```

## 6.3 权限要求

```bash
chmod 600 /www/video-material-assistant/backend/.env
chown appuser:appuser /www/video-material-assistant/backend/.env
```

---

# 7. PostgreSQL / RDS PostgreSQL

## 7.1 推荐优先级

正式使用优先：

```text
阿里云 RDS PostgreSQL
```

本地测试或内部验证可用：

```text
ECS 自建 PostgreSQL
```

## 7.2 创建数据库

```sql
CREATE DATABASE video_material;
CREATE USER video_user WITH PASSWORD 'strong_password';
GRANT ALL PRIVILEGES ON DATABASE video_material TO video_user;
```

## 7.3 启用扩展

连接数据库后执行：

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

## 7.4 Alembic 迁移

```bash
cd /www/video-material-assistant/backend
source .venv/bin/activate
alembic upgrade head
```

## 7.5 验收标准

```text
数据库连接成功
核心表创建成功
pgcrypto 扩展可用
Alembic 版本表存在
```

---

# 8. FastAPI 本地启动验证

## 8.1 直接启动

```bash
cd /www/video-material-assistant/backend
source .venv/bin/activate
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

## 8.2 测试健康检查

```bash
curl http://127.0.0.1:8000/health
```

预期：

```json
{
  "status": "ok"
}
```

---

# 9. Gunicorn + Uvicorn Worker

## 9.1 启动命令

```bash
cd /www/video-material-assistant/backend
source .venv/bin/activate

gunicorn app.main:app \
  -k uvicorn.workers.UvicornWorker \
  -w 2 \
  -b 127.0.0.1:8000 \
  --timeout 120 \
  --access-logfile /www/video-material-assistant/logs/access.log \
  --error-logfile /www/video-material-assistant/logs/error.log
```

## 9.2 worker 数量建议

MVP：

```text
2核4G：2 workers
4核8G：3—4 workers
```

如果后续 ASR / OCR 跑在同机，不要把 API worker 开太多，避免抢 CPU / 内存。

---

# 10. systemd 服务托管

## 10.1 服务文件路径

```text
/etc/systemd/system/video-material-api.service
```

## 10.2 service 文件

```ini
[Unit]
Description=Video Material Assistant FastAPI Service
After=network.target

[Service]
User=appuser
Group=appuser
WorkingDirectory=/www/video-material-assistant/backend
EnvironmentFile=/www/video-material-assistant/backend/.env
ExecStart=/www/video-material-assistant/backend/.venv/bin/gunicorn app.main:app \
  -k uvicorn.workers.UvicornWorker \
  -w 2 \
  -b 127.0.0.1:8000 \
  --timeout 120 \
  --access-logfile /www/video-material-assistant/logs/access.log \
  --error-logfile /www/video-material-assistant/logs/error.log
Restart=always
RestartSec=5
KillSignal=SIGQUIT
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

## 10.3 加载并启动

```bash
sudo systemctl daemon-reload
sudo systemctl enable video-material-api
sudo systemctl start video-material-api
```

## 10.4 查看状态

```bash
sudo systemctl status video-material-api
```

## 10.5 查看日志

```bash
journalctl -u video-material-api -f
```

## 10.6 重启服务

```bash
sudo systemctl restart video-material-api
```

---

# 11. Nginx 反向代理

## 11.1 配置文件路径

Ubuntu / Debian：

```text
/etc/nginx/sites-available/video-material.conf
```

Alibaba Cloud Linux / RHEL 系：

```text
/etc/nginx/conf.d/video-material.conf
```

## 11.2 Nginx 配置

```nginx
server {
    listen 80;
    server_name api.yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.yourdomain.com;

    ssl_certificate /etc/nginx/ssl/api.yourdomain.com.pem;
    ssl_certificate_key /etc/nginx/ssl/api.yourdomain.com.key;

    client_max_body_size 20m;

    location /api/ {
        proxy_pass http://127.0.0.1:8000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /health {
        proxy_pass http://127.0.0.1:8000/health;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 11.3 启用配置

Ubuntu / Debian：

```bash
sudo ln -s /etc/nginx/sites-available/video-material.conf /etc/nginx/sites-enabled/video-material.conf
sudo nginx -t
sudo systemctl reload nginx
```

Alibaba Cloud Linux / RHEL 系：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## 11.4 验收

```bash
curl https://api.yourdomain.com/health
```

---

# 12. SSL 证书

## 12.1 证书路径

```text
/etc/nginx/ssl/api.yourdomain.com.pem
/etc/nginx/ssl/api.yourdomain.com.key
```

## 12.2 权限

```bash
sudo chmod 600 /etc/nginx/ssl/api.yourdomain.com.key
sudo chmod 644 /etc/nginx/ssl/api.yourdomain.com.pem
```

## 12.3 注意

企业微信回调、小程序合法域名都要求 HTTPS。

证书过期会导致：

```text
企业微信回调失败
小程序 request 失败
OSS 回调或下载异常
```

---

# 13. 阿里云安全组

## 13.1 必开端口

```text
80：HTTP，用于跳转 HTTPS
443：HTTPS，正式业务接口
22：SSH，仅允许固定 IP 更安全
```

## 13.2 不建议对公网开放

```text
8000：FastAPI 内部端口
5432：PostgreSQL
6379：Redis，如后续使用
```

## 13.3 端口策略

```text
公网只暴露 80 / 443
内部服务全部绑定 127.0.0.1
数据库优先走内网地址
```

---

# 14. 发布流程

## 14.1 第一次部署

```bash
cd /www/video-material-assistant/backend
git pull
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip setuptools wheel
pip install -r requirements.txt
alembic upgrade head
sudo systemctl restart video-material-api
sudo nginx -t
sudo systemctl reload nginx
curl https://api.yourdomain.com/health
```

## 14.2 日常更新

```bash
cd /www/video-material-assistant/backend
git pull
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
sudo systemctl restart video-material-api
curl https://api.yourdomain.com/health
```

## 14.3 回滚方式

```bash
git log --oneline
git checkout <previous_commit>
source .venv/bin/activate
pip install -r requirements.txt
sudo systemctl restart video-material-api
```

数据库 migration 回滚需谨慎。

生产环境不建议随意执行：

```bash
alembic downgrade
```

---

# 15. 日志与排错

## 15.1 systemd 日志

```bash
journalctl -u video-material-api -f
```

## 15.2 Gunicorn 日志

```bash
tail -f /www/video-material-assistant/logs/access.log
tail -f /www/video-material-assistant/logs/error.log
```

## 15.3 Nginx 日志

Ubuntu / Debian：

```bash
tail -f /var/log/nginx/access.log
tail -f /var/log/nginx/error.log
```

## 15.4 常见问题

### 15.4.1 502 Bad Gateway

检查：

```bash
sudo systemctl status video-material-api
curl http://127.0.0.1:8000/health
sudo nginx -t
```

### 15.4.2 企业微信 URL 验证失败

检查：

```text
HTTPS 是否正常
Token 是否一致
EncodingAESKey 是否一致
Nginx 是否转发 query string
后端解密逻辑是否正确
```

### 15.4.3 小程序请求失败

检查：

```text
小程序后台 request 合法域名是否配置
证书是否有效
接口是否 HTTPS
Nginx 是否转发正常
```

### 15.4.4 数据库连接失败

检查：

```text
DATABASE_URL 是否正确
RDS 白名单是否放行 ECS 内网 IP
PostgreSQL 用户密码是否正确
数据库是否已创建
```

### 15.4.5 OSS 上传失败

检查：

```text
OSS Bucket CORS
AccessKey 权限
policy 是否过期
fileType / fileSize 是否被后端拦截
小程序 uploadFile 合法域名
```

---

# 16. 备份策略

## 16.1 数据库备份

如果使用 RDS：

```text
启用自动备份
保留至少 7 天
上线前手动备份一次
```

如果自建 PostgreSQL：

```bash
pg_dump "$DATABASE_URL" > /www/video-material-assistant/backups/video_material_$(date +%F).sql
```

## 16.2 .env 备份

`.env` 不提交 Git。

建议加密保存到公司密码管理工具。

## 16.3 OSS 备份

OSS 本身保存对象文件。

建议后续设置生命周期策略：

```text
软删除素材 30 天后清理对应 OSS 文件
```

---

# 17. 生产前验收清单

## 17.1 服务器

```text
Linux 基础环境完成
Python venv 可用
systemd 服务可启动
Nginx 配置通过
HTTPS 证书有效
安全组只开放必要端口
```

## 17.2 后端

```text
/health 正常
.env 完整
数据库连接正常
Alembic migration 完成
企业微信回调验证通过
日志可查看
```

## 17.3 小程序

```text
request 合法域名配置完成
uploadFile 合法域名配置完成
downloadFile 合法域名配置完成
真机可访问 API
真机可上传视频
```

## 17.4 企业微信

```text
客服账号可用
回调 URL 验证通过
能接收用户消息
能回复小程序卡片
```

---

# 18. 最终判断

本项目当前部署路线正式定为：

```text
Linux 裸机部署
+
Python venv
+
FastAPI
+
Gunicorn/Uvicorn
+
systemd
+
Nginx
```

不使用 Docker。

所有后续工程文档、开发任务、接口部署说明都以这条路线为准。


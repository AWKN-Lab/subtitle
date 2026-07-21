# 部署说明文档（Deployment Document）

> 文档编号：DOC-DEPLOY-001
> 对应工程文档：user-management-design.md / homepage-upgrade-design.md / ai-assistant-upgrade-design.md / audio-foreign-upgrade-design.md
> 版本：v1.0
> 更新时间：2026-05-27

---

## 一、部署前检查清单

### 1.1 环境确认

| 检查项 | 命令 | 预期结果 |
|--------|------|----------|
| Python 版本 | `python --version` | >= 3.10 |
| Node.js 版本 | `node --version` | >= 18 |
| FFmpeg 安装 | `ffmpeg -version` | 正常输出版本 |
| SQLite 版本 | `sqlite3 --version` | >= 3.35 |

### 1.2 依赖安装

```bash
# Python 依赖
pip install -r requirements.txt
# 新增依赖（DOC-USER）
pip install PyJWT qrcode alibabacloud-dysmsapi20170525

# 前端依赖
npm install
# 新增依赖（DOC-USER）
npm install qrcode @types/qrcode
```

### 1.3 环境变量配置

复制 `.env.example` 为 `.env` 并填写：

```env
# JWT 认证（必需）
JWT_SECRET=your-jwt-secret-key-at-least-32-chars

# 阿里云短信（P1可选）
SMS_PROVIDER=aliyun
ALIYUN_ACCESS_KEY_ID=
ALIYUN_ACCESS_KEY_SECRET=
ALIYUN_SIGN_NAME=
ALIYUN_TEMPLATE_CODE=

# 微信开放平台（P1可选）
WX_OPEN_APP_ID=
WX_OPEN_APP_SECRET=
WX_OPEN_REDIRECT_URI=

# CORS 配置（生产环境必需）
CORS_ORIGINS=https://awkn.cn,https://www.awkn.cn
```

---

## 二、数据库部署

### 2.1 初始化数据库

```bash
python -c "from src.database.connection import init_database; init_database()"
```

### 2.2 创建管理员账户

```bash
python scripts/seed_admin.py
```

默认管理员：`admin / admin123456`

**注意**：登录后立即修改密码！

### 2.3 验证数据库结构

```bash
python -c "
from src.database.connection import get_connection
with get_connection() as conn:
    cursor = conn.cursor()
    cursor.execute(\"SELECT name FROM sqlite_master WHERE type='table'\")
    tables = [r['name'] for r in cursor.fetchall()]
    print('Tables:', tables)
"
```

预期输出包含：
- user_account, media_file, video_project, processing_job, job_artifact
- audit_log, auth_token, sms_verification, wechat_oauth_state
- vip_product, payment_order, user_vip, user_wallet, wallet_transaction
- activation_code, referral_relation, withdraw_request

---

## 三、后端部署

### 3.1 开发环境启动

```bash
python backend_api.py
```

服务地址：`http://localhost:19003`

### 3.2 生产环境部署（PM2）

```bash
# 安装 PM2
npm install -g pm2

# 创建 PM2 配置文件 ecosystem.config.js
module.exports = {
  apps: [{
    name: 'subtitle-tool-api',
    script: 'backend_api.py',
    interpreter: 'python',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      JWT_SECRET: 'your-production-secret',
      CORS_ORIGINS: 'https://awkn.cn'
    }
  }]
};

# 启动
pm2 start ecosystem.config.js

# 保存配置
pm2 save
pm2 startup
```

### 3.3 Docker 部署（可选）

```dockerfile
# Dockerfile
FROM python:3.10-slim

WORKDIR /app

# 安装 FFmpeg
RUN apt-get update && apt-get install -y ffmpeg

# 复制依赖
COPY requirements.txt .
RUN pip install -r requirements.txt

# 复制代码
COPY . .

# 暴露端口
EXPOSE 19003

# 启动命令
CMD ["python", "backend_api.py"]
```

```bash
# 构建镜像
docker build -t subtitle-tool:v1.0 .

# 运行容器
docker run -d \
  -p 19003:19003 \
  -v $(pwd)/uploads:/app/uploads \
  -v $(pwd)/output:/app/output \
  -e JWT_SECRET=your-secret \
  subtitle-tool:v1.0
```

---

## 四、前端部署

### 4.1 构建生产包

```bash
# 设置后端 API 地址（生产环境）
export VITE_BACKEND_URL=https://awkn.cn/api

# 构建
npm run build

# 输出目录：dist/
```

### 4.2 Nginx 配置

```nginx
server {
    listen 80;
    server_name awkn.cn;
    
    # 重定向到 HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name awkn.cn;
    
    # SSL 证书
    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;
    
    # 前端静态文件
    location / {
        root /var/www/subtitle-tool/dist;
        index index.html;
        try_files $uri $uri/ /index.html;
    }
    
    # 后端 API 代理
    location /api/ {
        proxy_pass http://localhost:19003/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # WebSocket 支持（如需）
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
    
    # 上传文件访问
    location /uploads/ {
        alias /app/uploads/;
    }
    
    # 输出文件访问
    location /output/ {
        alias /app/output/;
    }
}
```

### 4.3 验证部署

```bash
# 检查后端健康
curl https://awkn.cn/api/health

# 检查前端
curl https://awkn.cn/

# 检查 API 端点
curl -X POST https://awkn.cn/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin123456"}'
```

---

## 五、服务依赖启动顺序

```
1. SQLite 数据库（自动初始化）
2. Python 后端服务（端口 19003）
3. Whisper 服务（端口 19002，如使用本地）
4. 翻译服务（端口 19004，如使用本地）
5. TTS 服务（Edge/Piper/MiniMax/GPT-SoVITS/MMS）
6. Nginx 反向代理（端口 80/443）
```

---

## 六、回滚方案

### 6.1 数据库回滚

```bash
# 备份当前数据库
cp src/database/app.db src/database/app.db.backup.$(date +%Y%m%d_%H%M%S)

# 如需回滚，恢复备份
cp src/database/app.db.backup.xxx src/database/app.db
```

### 6.2 代码回滚

```bash
# Git 回滚到上一个版本
git reset --hard HEAD~1

# 或回滚到指定标签
git checkout v1.0.0
```

### 6.3 服务回滚

```bash
# PM2 重启上一个版本
pm2 restart subtitle-tool-api

# Docker 回滚
docker stop subtitle-tool
docker rm subtitle-tool
docker run -d --name subtitle-tool subtitle-tool:v0.9
```

---

## 七、监控与日志

### 7.1 日志位置

| 服务 | 日志路径 |
|------|----------|
| 后端 API | `logs/tts_api.log.YYYY-MM-DD` |
| PM2 | `~/.pm2/logs/` |
| Nginx | `/var/log/nginx/access.log` `/var/log/nginx/error.log` |

### 7.2 健康检查

```bash
# 后端健康检查
curl -f http://localhost:19003/api/health || echo "Backend unhealthy"

# 数据库检查
python -c "from src.database.connection import check_database; print(check_database())"

# FFmpeg 检查
ffmpeg -version > /dev/null 2>&1 && echo "FFmpeg OK" || echo "FFmpeg missing"
```

### 7.3 告警项

- 后端服务 5xx 错误率 > 1%
- 数据库连接失败
- 磁盘使用率 > 80%
- 内存使用率 > 90%

---

## 八、扩容方案

### 8.1 水平扩容

```bash
# PM2 多实例
pm2 start backend_api.py -i 4  # 4个实例

# Nginx 负载均衡
upstream subtitle_backend {
    server 127.0.0.1:19003;
    server 127.0.0.1:19004;
    server 127.0.0.1:19005;
    server 127.0.0.1:19006;
}
```

### 8.2 垂直扩容

- 增加服务器内存（推荐 >= 8GB）
- 使用 SSD 存储数据库
- 启用 FFmpeg 硬件加速（NVENC/QuickSync）

---

*文档版本：v1.0*
*创建时间：2026-05-27*

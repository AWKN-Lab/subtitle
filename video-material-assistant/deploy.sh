#!/bin/bash
set -e

APP_NAME="baocong"
APP_DIR="/opt/$APP_NAME"
APP_USER="baocong"
PYTHON_VERSION="3.12"

echo "=== 豹存部署脚本 (PM2) ==="

if ! command -v python3 &> /dev/null; then
    echo "安装 Python $PYTHON_VERSION..."
    apt update && apt install -y python${PYTHON_VERSION} python${PYTHON_VERSION}-venv python3-pip
fi

if ! command -v node &> /dev/null; then
    echo "安装 Node.js..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt install -y nodejs
fi

if ! command -v pm2 &> /dev/null; then
    echo "安装 PM2..."
    npm install -g pm2
fi

if ! id "$APP_USER" &> /dev/null; then
    useradd -r -s /bin/false "$APP_USER"
fi

mkdir -p "$APP_DIR"
cp -r backend/* "$APP_DIR/"
cp .env "$APP_DIR/.env"
cp ecosystem.config.js "$APP_DIR/"

cd "$APP_DIR"

python${PYTHON_VERSION} -m venv venv
source venv/bin/activate
pip install --no-cache-dir -r requirements.txt

chown -R "$APP_USER:$APP_USER" "$APP_DIR"

cd "$APP_DIR"
pm2 start ecosystem.config.js --env production
pm2 save
pm2 startup

echo "=== 部署完成 ==="
echo "服务状态: pm2 status"
echo "查看日志: pm2 logs $APP_NAME"
echo "重启服务: pm2 restart $APP_NAME"

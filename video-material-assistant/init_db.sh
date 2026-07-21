#!/bin/bash
set -e

DB_NAME="bao_cun"
DB_USER="baocong"
DB_PASS="CHANGE_ME_IN_PRODUCTION"
APP_DIR="/opt/baocong"

echo "=== PostgreSQL 初始化 ==="

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" | grep -q 1; then
    sudo -u postgres psql << EOF
CREATE USER $DB_USER WITH PASSWORD '$DB_PASS';
EOF
    echo "用户 $DB_USER 创建完成"
else
    echo "用户 $DB_USER 已存在，跳过"
fi

if ! sudo -u postgres psql -lqt | cut -d \| -f 1 | grep -qw $DB_NAME; then
    sudo -u postgres psql << EOF
CREATE DATABASE $DB_NAME OWNER $DB_USER;
EOF
    echo "数据库 $DB_NAME 创建完成"
else
    echo "数据库 $DB_NAME 已存在，跳过"
fi

sudo -u postgres psql << EOF
GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;
EOF

echo "=== 创建表结构 ==="

if [ -d "$APP_DIR" ] && [ -f "$APP_DIR/.env" ]; then
    cd "$APP_DIR"
    source venv/bin/activate
    python -c "
from app.database import get_engine, Base
from app.models import RawMessage, Material, User, ReplyLog, OperationLog, Tag
engine = get_engine()
Base.metadata.create_all(bind=engine)
print('表结构创建完成')
"
else
    echo "警告: $APP_DIR 不存在或 .env 未配置"
    echo "请先运行 deploy.sh 部署应用"
    echo "然后手动执行表创建: cd $APP_DIR && source venv/bin/activate && python -c 'from app.database import get_engine, Base; from app.models import *; Base.metadata.create_all(bind=get_engine())'"
fi

echo ""
echo "=== 初始化完成 ==="
echo "请更新 .env 中的 DATABASE_URL:"
echo "DATABASE_URL=postgresql://$DB_USER:$DB_PASS@localhost:5432/$DB_NAME"

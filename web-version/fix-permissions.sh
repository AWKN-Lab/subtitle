#!/bin/bash
# 智影通静态文件权限修复脚本
# 每分钟由 cron 自动执行，确保 Nginx 可读取静态资源
# 根因：scp/cp 默认创建的目录权限是 700，Nginx 用户无法访问

FRONTEND_DIR="/var/www/subtitle-tool/frontend"

if [ ! -d "$FRONTEND_DIR" ]; then
    exit 0
fi

BAD_DIRS=$(find "$FRONTEND_DIR" -type d ! -perm -o+r 2>/dev/null | head -1)
BAD_FILES=$(find "$FRONTEND_DIR" -type f ! -perm -o+r 2>/dev/null | head -1)

if [ -n "$BAD_DIRS" ] || [ -n "$BAD_FILES" ]; then
    find "$FRONTEND_DIR" -type d -exec chmod 755 {} \;
    find "$FRONTEND_DIR" -type f -exec chmod 644 {} \;
    echo "[$(date)] Fixed permissions (detected restricted dirs/files)"
fi

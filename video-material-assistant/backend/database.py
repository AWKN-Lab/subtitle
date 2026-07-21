# 包装层：将 app.database 导出到 backend.database
# 解决 main.py 使用 from .database 导入的问题

import sys
import os

# 将 backend 目录加入 path 以便导入 app
backend_dir = os.path.dirname(os.path.abspath(__file__))
project_root = os.path.dirname(backend_dir)
if project_root not in sys.path:
    sys.path.insert(0, project_root)

from app.database import (
    get_engine,
    get_session_local,
    Base,
    get_db,
)

__all__ = ['get_engine', 'get_session_local', 'Base', 'get_db']
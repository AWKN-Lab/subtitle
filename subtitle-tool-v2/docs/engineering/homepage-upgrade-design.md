# 工程文档：首页升级（HomePage Upgrade）

> 文档编号：DOC-HOME-001
> 对应计划：Phase 2 主线 A — 首页升级
> 技术栈：React 18 + TypeScript + Vite + Tailwind CSS + FastAPI + SQLite

---

## 一、技术约束

| 约束项 | 值 |
|--------|-----|
| 数据库 | SQLite，同步连接，上下文管理器模式 (`get_connection()`) |
| 表名 | 与实际 schema.sql 一致，新表：`user_preference`、`task_thumbnail`、`engine_health_log` |
| 框架 | FastAPI，所有新端点为异步 (`async def`) |
| 认证 | JWT Bearer Token，`sub` 字段为字符串，PyJWT 2.12+ |
| 前端状态 | Zustand，`useAuthStore` 已存在，追加偏好状态 |
| 路由 | React Router v6，BrowserRouter |
| 构建 | `npm run typecheck` 零错误，`npm run lint:ox` 零错误 |

---

## 二、数据库变更

### 2.1 新增表

```sql
-- 用户偏好设置
CREATE TABLE IF NOT EXISTS user_preference (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    preferred_source_lang TEXT DEFAULT 'auto',
    preferred_target_lang TEXT DEFAULT 'en',
    preferred_engine TEXT DEFAULT 'edge',
    preferred_voice TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id)
);

-- 任务缩略图
CREATE TABLE IF NOT EXISTS task_thumbnail (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    thumbnail_path TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(task_id)
);

-- 引擎健康度统计
CREATE TABLE IF NOT EXISTS engine_health_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    engine_id TEXT NOT NULL,
    language TEXT,
    status TEXT NOT NULL CHECK(status IN ('available', 'unavailable', 'degraded')),
    latency_ms INTEGER,
    success_rate REAL,
    checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 2.2 索引

```sql
CREATE INDEX IF NOT EXISTS idx_engine_health_engine ON engine_health_log(engine_id, checked_at);
```

### 2.3 迁移方式

在 `connection.py` 的 `_run_migrations` 中追加：

```python
# DOC-HOME-001 迁移
_new_tables = [
    """CREATE TABLE IF NOT EXISTS user_preference (...)""",
    """CREATE TABLE IF NOT EXISTS task_thumbnail (...)""",
    """CREATE TABLE IF NOT EXISTS engine_health_log (...)""",
]
for stmt in _new_tables:
    try:
        cursor.execute(stmt)
    except sqlite3.OperationalError:
        pass

# 索引
cursor.execute("CREATE INDEX IF NOT EXISTS idx_engine_health_engine ON engine_health_log(engine_id, checked_at)")
conn.commit()
```

---

## 三、API 设计

### 3.1 用户偏好 API

**文件**：`src/api/v1/preferences.py`

```python
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection

router = APIRouter(prefix="/users", tags=["users"])

class UserPreference(BaseModel):
    preferred_source_lang: str = "auto"
    preferred_target_lang: str = "en"
    preferred_engine: str = "edge"
    preferred_voice: str | None = None

@router.get("/me/preferences")
async def get_preferences(user_id: int = Depends(require_auth_async)):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM user_preference WHERE user_id = ?", (user_id,)
        ).fetchone()
    if not row:
        return {"preference": None}
    return {"preference": dict(row)}

@router.put("/me/preferences")
async def update_preferences(
    pref: UserPreference,
    user_id: int = Depends(require_auth_async)
):
    with get_connection() as conn:
        conn.execute("""
            INSERT INTO user_preference (user_id, preferred_source_lang, preferred_target_lang, preferred_engine, preferred_voice, updated_at)
            VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                preferred_source_lang = excluded.preferred_source_lang,
                preferred_target_lang = excluded.preferred_target_lang,
                preferred_engine = excluded.preferred_engine,
                preferred_voice = excluded.preferred_voice,
                updated_at = CURRENT_TIMESTAMP
        """, (user_id, pref.preferred_source_lang, pref.preferred_target_lang, pref.preferred_engine, pref.preferred_voice))
        conn.commit()
    return {"success": True}
```

### 3.2 用户历史任务 API

**文件**：`src/api/v1/preferences.py`（追加）

```python
@router.get("/me/history")
async def get_user_history(
    limit: int = 10,
    user_id: int = Depends(require_auth_async)
):
    with get_connection() as conn:
        rows = conn.execute("""
            SELECT pj.id, pj.project_id, vp.name as video_name, pj.status, pj.progress, pj.created_at, tt.thumbnail_path
            FROM processing_job pj
            LEFT JOIN video_project vp ON pj.project_id = vp.id
            LEFT JOIN task_thumbnail tt ON pj.id = tt.task_id
            WHERE pj.user_id = ?
            ORDER BY pj.created_at DESC
            LIMIT ?
        """, (user_id, limit)).fetchall()
    return {"tasks": [dict(r) for r in rows]}
```

### 3.3 引擎推荐 API

**文件**：`src/api/v1/engines.py`

```python
from fastapi import APIRouter, Query
from src.database.connection import get_connection

router = APIRouter(prefix="/engines", tags=["engines"])

@router.get("/recommend")
async def recommend_engine(
    source_lang: str = Query(...),
    target_lang: str = Query(...),
    task_type: str = Query("transcribe")  # transcribe | translate | dubbing
):
    """
    根据语言组合和任务类型推荐最优引擎
    策略：
    1. 查询 engine_health_log 获取最近 24h 的可用性和成功率
    2. 根据语言支持矩阵过滤
    3. 按成功率 > 延迟 > 成本排序
    """
    with get_connection() as conn:
        rows = conn.execute("""
            SELECT engine_id, status, success_rate, latency_ms
            FROM engine_health_log
            WHERE checked_at > datetime('now', '-1 day')
            AND (language = ? OR language IS NULL)
            ORDER BY success_rate DESC, latency_ms ASC
        """, (target_lang,)).fetchall()
    
    # 语言支持矩阵（硬编码，后续可配置化）
    LANG_SUPPORT = {
        "edge": ["zh", "en", "ja", "ko", "tl", "th", "vi", "id", "ms", "ru", "fr", "de", "es", "pt", "it", "hi", "ar", "tr", "nl", "pl", "uk"],
        "piper": ["en", "zh"],
        "minimax": ["zh", "en"],
        "gptsovits": ["zh", "en", "ja"],
        "mms": ["en", "zh", "ja", "ko", "tl", "th", "vi", "id", "ms", "ru", "fr", "de", "es", "pt", "it", "hi", "ar", "tr", "nl", "pl", "uk"],
    }
    
    available = []
    for r in rows:
        engine_id = r["engine_id"]
        if target_lang in LANG_SUPPORT.get(engine_id, []):
            available.append({
                "engine_id": engine_id,
                "status": r["status"],
                "success_rate": r["success_rate"],
                "latency_ms": r["latency_ms"],
                "recommended": False
            })
    
    if available:
        available[0]["recommended"] = True
    
    return {"engines": available, "recommended": available[0] if available else None}

@router.get("/health")
async def get_engine_health():
    with get_connection() as conn:
        rows = conn.execute("""
            SELECT engine_id, language, status, success_rate, latency_ms, checked_at
            FROM engine_health_log
            WHERE checked_at > datetime('now', '-1 day')
            ORDER BY checked_at DESC
        """).fetchall()
    return {"engines": [dict(r) for r in rows]}
```

### 3.4 任务缩略图 API

**文件**：`src/api/v1/engines.py`（追加）或独立文件

```python
import subprocess
from pathlib import Path

UPLOAD_DIR = Path(__file__).parent.parent.parent.parent / "uploads"
THUMBNAIL_DIR = UPLOAD_DIR / "thumbnails"
THUMBNAIL_DIR.mkdir(exist_ok=True)

@router.post("/tasks/{task_id}/thumbnail")
async def generate_thumbnail(task_id: str, video_path: str):
    """生成视频首帧缩略图"""
    thumbnail_path = THUMBNAIL_DIR / f"{task_id}.jpg"
    try:
        subprocess.run([
            "ffmpeg", "-i", video_path, "-ss", "00:00:01", "-vframes", "1",
            "-vf", "scale=160:120", str(thumbnail_path)
        ], check=True, capture_output=True, timeout=30)
        
        with get_connection() as conn:
            conn.execute("""
                INSERT INTO task_thumbnail (task_id, thumbnail_path)
                VALUES (?, ?)
                ON CONFLICT(task_id) DO UPDATE SET thumbnail_path = excluded.thumbnail_path
            """, (task_id, str(thumbnail_path)))
            conn.commit()
        return {"success": True, "thumbnail_path": str(thumbnail_path)}
    except Exception as e:
        return {"success": False, "error": str(e)}
```

---

## 四、前端组件设计

### 4.1 新增组件清单

| 组件 | 文件 | 用途 |
|------|------|------|
| BatchImportZone | `components/BatchImportZone.tsx` | 批量文件拖拽上传区 |
| TaskThumbnail | `components/TaskThumbnail.tsx` | 任务缩略图展示（80x60） |
| EngineRecommendation | `components/EngineRecommendation.tsx` | 引擎智能推荐卡片 |
| LanguageMarquee | `components/LanguageMarquee.tsx` | 支持语言滚动展示 |

### 4.2 BatchImportZone 接口

```typescript
interface BatchImportZoneProps {
  onFilesSelected: (files: File[]) => void;
  maxFiles?: number;
  acceptedTypes?: string[];
}
```

### 4.3 EngineRecommendation 接口

```typescript
interface EngineRecommendationProps {
  sourceLang: string;
  targetLang: string;
  taskType: "transcribe" | "translate" | "dubbing";
  onEngineSelect: (engineId: string) => void;
}
```

### 4.4 Home.tsx 修改点

```typescript
// 新增状态
const [importMode, setImportMode] = useState<"single" | "batch">("single");
const [engineRecommendations, setEngineRecommendations] = useState<EngineInfo[]>([]);
const [showQuickActions, setShowQuickActions] = useState(true);

// 新增快捷操作
const quickActions = [
  { icon: "🎬", label: "继续上次任务", action: () => navigate("/workspace", { state: { resumeLast: true } }) },
  { icon: "⚡", label: "一键中英互转", action: () => navigate("/one-click", { state: { preset: "zh-en" } }) },
  { icon: "🎤", label: "只生成配音", action: () => navigate("/workspace", { state: { mode: "dubbing-only" } }) },
];
```

---

## 五、状态管理增强

### 5.1 useAuthStore 追加

```typescript
// src/hooks/useAuthStore.ts 追加
interface UserPreferences {
  preferredSourceLang: string;
  preferredTargetLang: string;
  preferredEngine: string;
  preferredVoice: string | null;
}

// 在 store 中增加
preferences: UserPreferences | null;
fetchPreferences: () => Promise<void>;
updatePreferences: (prefs: Partial<UserPreferences>) => Promise<void>;
recentTasks: RecentTask[];
fetchRecentTasks: () => Promise<void>;
```

---

## 六、验收标准

| # | 验收项 | 验证方式 |
|---|--------|----------|
| 1 | 首页显示「单个视频」/「批量处理」Tab 切换 | 视觉确认 + 点击测试 |
| 2 | 批量模式支持多文件选择 | 选择 3+ 文件，确认进入 BatchTaskPage |
| 3 | 最近任务显示缩略图 | 有视频的任务显示首帧，无则显示默认图标 |
| 4 | 引擎智能推荐 | 根据语言组合推荐，推荐项有「推荐」标签 |
| 5 | 信任信号：语言滚动展示 | 首页显示「支持 23 种语言」滚动条 |
| 6 | 快捷操作栏 | 点击「继续上次任务」「一键中英互转」等进入对应流程 |
| 7 | API 测试 | `/engines/recommend?source_lang=zh&target_lang=en` 返回推荐结果 |
| 8 | 类型检查 | `npm run typecheck` 零错误 |

---

## 七、依赖项

| 依赖 | 说明 |
|------|------|
| DOC-HOME-001 前置 | 用户认证体系已完整（JWT + user_account 表扩展） |
| 外部依赖 | FFmpeg 用于缩略图生成（已依赖） |
| 数据依赖 | engine_health_log 初期可用模拟数据填充 |

---

*文档版本：v1.0*
*创建时间：2026-05-27*

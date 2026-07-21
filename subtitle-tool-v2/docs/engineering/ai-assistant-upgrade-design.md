# 工程文档：AI 助手升级（AI Assistant Upgrade）

> 文档编号：DOC-AI-002
> 对应计划：Phase 2 主线 A — AI 助手升级
> 技术栈：React 18 + TypeScript + Vite + FastAPI + SQLite

---

## 一、技术约束

| 约束项 | 值 |
|--------|-----|
| 数据库 | SQLite，同步连接，上下文管理器模式 (`get_connection()`) |
| 框架 | FastAPI，所有新端点为异步 (`async def`) |
| 认证 | JWT Bearer Token，`sub` 字段为字符串，PyJWT 2.12+ |
| 前端状态 | Zustand，`useAuthStore` 已存在 |
| AI 服务 | 现有 `aiAutomationService.ts` + `aiAssistantService.ts` |
| 构建 | `npm run typecheck` 零错误，`npm run lint:ox` 零错误 |

---

## 二、现状分析

### 2.1 当前 AI 助手开场白（来自线上页面抓取）

```
你好！我是智影字幕通 AI 助手 🎬
我可以帮你处理视频字幕，支持以下方式：
📎 上传视频 — 点击下方上传按钮或拖拽文件
🔗 视频链接 — 粘贴 B站/抖音/YouTube 等链接
💬 文字指令 — 直接告诉我你想做什么
试试上传一个视频，或者粘贴视频链接吧！
```

### 2.2 当前快捷选项

- 上传视频
- 视频链接
- 文字指令

### 2.3 问题诊断

1. **无用户状态感知**：新用户/老用户/有进行中任务的用户看到同一套开场白
2. **无上下文记忆**：用户说「我上次那个视频」无法关联
3. **建议过于笼统**：「试试上传一个视频」没有场景化引导
4. **快捷选项不足**：只有 3 个基础选项
5. **错误兜底弱**：无法理解时只返回「我不明白」

---

## 三、数据库变更

### 3.1 新增表

```sql
-- AI 对话上下文（短期记忆）
CREATE TABLE IF NOT EXISTS ai_conversation_context (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    session_id TEXT NOT NULL,
    context_json TEXT NOT NULL,  -- JSON: { currentTaskId, lastAction, preferredLang, history }
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
    UNIQUE(user_id, session_id)
);

-- 用户意图识别日志（用于优化）
CREATE TABLE IF NOT EXISTS ai_intent_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    input_text TEXT NOT NULL,
    matched_intent TEXT,
    confidence REAL,
    handled BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 3.2 索引

```sql
CREATE INDEX IF NOT EXISTS idx_ai_context_user ON ai_conversation_context(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_ai_intent_user ON ai_intent_log(user_id, created_at);
```

---

## 四、API 设计

### 4.1 AI 对话上下文 API

**文件**：`src/api/v1/ai_context.py`

```python
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from src.api.v1.auth import require_auth_async, get_optional_user_id
from src.database.connection import get_connection
import json

router = APIRouter(prefix="/ai", tags=["ai"])

class ContextUpdate(BaseModel):
    session_id: str
    context_json: dict

@router.get("/context")
async def get_context(
    session_id: str,
    user_id: int = Depends(require_auth_async)
):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT context_json FROM ai_conversation_context WHERE user_id = ? AND session_id = ?",
            (user_id, session_id)
        ).fetchone()
    if not row:
        return {"context": None}
    return {"context": json.loads(row["context_json"])}

@router.post("/context")
async def update_context(
    update: ContextUpdate,
    user_id: int = Depends(require_auth_async)
):
    with get_connection() as conn:
        conn.execute("""
            INSERT INTO ai_conversation_context (user_id, session_id, context_json, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id, session_id) DO UPDATE SET
                context_json = excluded.context_json,
                updated_at = CURRENT_TIMESTAMP
        """, (user_id, update.session_id, json.dumps(update.context_json)))
        conn.commit()
    return {"success": True}

@router.get("/context/last-task")
async def get_last_task_context(user_id: int = Depends(require_auth_async)):
    """获取用户最近一个未完成的任务上下文"""
    with get_connection() as conn:
        row = conn.execute("""
            SELECT pj.id, pj.project_id, pj.status, pj.progress, vp.name
            FROM processing_job pj
            LEFT JOIN video_project vp ON pj.project_id = vp.id
            WHERE pj.user_id = ? AND pj.status IN ('pending', 'processing')
            ORDER BY pj.updated_at DESC
            LIMIT 1
        """, (user_id,)).fetchone()
    if not row:
        return {"task": None}
    return {"task": dict(row)}
```

### 4.2 意图识别 API

**文件**：`src/api/v1/ai_context.py`（追加）

```python
from typing import List

class IntentMatch(BaseModel):
    intent: str
    confidence: float
    params: dict
    suggested_action: str

# 意图模板（硬编码，后续可配置化）
INTENT_TEMPLATES = [
    {"pattern": ["翻译", "转成", "变成"], "intent": "translate", "extract_lang": True},
    {"pattern": ["配音", "声音", "朗读"], "intent": "dubbing", "extract_voice": True},
    {"pattern": ["字幕", "加字", "文字"], "intent": "subtitle"},
    {"pattern": ["继续", "上次", "刚才"], "intent": "resume_last"},
    {"pattern": ["批量", "多个", "一起"], "intent": "batch"},
    {"pattern": ["导出", "下载", "保存"], "intent": "export"},
    {"pattern": ["帮助", "怎么", "如何"], "intent": "help"},
]

@router.post("/parse-intent")
async def parse_intent(
    text: str,
    user_id: int = Depends(get_optional_user_id)
):
    """
    解析用户自然语言意图
    返回匹配到的意图、置信度和建议操作
    """
    text_lower = text.lower()
    matches: List[IntentMatch] = []
    
    for template in INTENT_TEMPLATES:
        matched_keywords = [p for p in template["pattern"] if p in text_lower]
        if matched_keywords:
            confidence = min(1.0, len(matched_keywords) / len(template["pattern"]) + 0.3)
            params = {}
            
            # 提取语言参数
            if template.get("extract_lang"):
                for lang_code, lang_name in LANG_OPTIONS.items():
                    if lang_name in text or lang_code in text:
                        params["target_lang"] = lang_code
                        break
            
            matches.append(IntentMatch(
                intent=template["intent"],
                confidence=confidence,
                params=params,
                suggested_action=_get_suggested_action(template["intent"], params)
            ))
    
    # 按置信度排序
    matches.sort(key=lambda x: x.confidence, reverse=True)
    
    # 记录日志
    if user_id:
        with get_connection() as conn:
            conn.execute(
                "INSERT INTO ai_intent_log (user_id, input_text, matched_intent, confidence) VALUES (?, ?, ?, ?)",
                (user_id, text, matches[0].intent if matches else None, matches[0].confidence if matches else 0)
            )
            conn.commit()
    
    return {
        "matches": matches[:3],
        "top_match": matches[0] if matches else None,
        "fallback_suggestions": _get_fallback_suggestions(text) if not matches else None
    }

def _get_suggested_action(intent: str, params: dict) -> str:
    actions = {
        "translate": f"开始翻译到 {params.get('target_lang', '目标语言')}",
        "dubbing": "开始生成配音",
        "subtitle": "开始生成字幕",
        "resume_last": "继续上次任务",
        "batch": "进入批量处理模式",
        "export": "导出当前项目",
        "help": "显示帮助信息",
    }
    return actions.get(intent, "执行操作")

def _get_fallback_suggestions(text: str) -> List[str]:
    """当意图无法识别时，给出引导式建议"""
    return [
        "你可以说：『把这段视频翻译成英语』",
        "或者：『给这个视频生成配音』",
        "也可以：『继续处理上次那个视频』",
    ]
```

---

## 五、前端组件设计

### 5.1 AIAutomationPanel 修改

**文件**：`src/components/AIAutomationPanel.tsx`

```typescript
// 新增状态
const [userContext, setUserContext] = useState<UserContext | null>(null);
const [greetingType, setGreetingType] = useState<"new" | "returning" | "has_task">("new");
const [quickActions, setQuickActions] = useState<QuickAction[]>([]);

// 场景化开场白
const GREETINGS = {
  new: [
    "欢迎！你是想做字幕翻译、配音，还是一键转写？告诉我你的视频语言和目标语言，我帮你选最快的方式。",
    "你好！我是智影字幕通 AI 助手。上传视频、粘贴链接，或者直接告诉我你想做什么，我都能帮你。",
    "欢迎第一次使用！支持 23 种语言互转，你想从哪种语言转到哪种语言？",
  ],
  returning: [
    "欢迎回来！今天已经处理了 {task_count} 个视频，要试试批量模式吗？",
    "欢迎回来！你上次常用的『{last_preset}』 preset，要再用一次吗？",
    "欢迎回来！有什么新视频需要处理吗？",
  ],
  has_task: [
    "你上次的『{video_name}』{task_type}还在处理中（{progress}%），要看看进度吗？",
    "你有一个进行中的任务：『{video_name}』，要继续处理吗？",
    "检测到你有未完成的任务，要继续还是开始新任务？",
  ],
};

// 快捷选项
const QUICK_ACTIONS = [
  { icon: "📎", label: "上传视频", action: "upload" },
  { icon: "📋", label: "继续上次", action: "resume" },
  { icon: "⚡", label: "一键中英互转", action: "preset_zh_en" },
  { icon: "🎤", label: "只生成配音", action: "dubbing_only" },
  { icon: "❓", label: "帮我选方案", action: "help_choose" },
  { icon: "🕐", label: "历史任务", action: "history" },
];
```

### 5.2 新增组件

| 组件 | 文件 | 用途 |
|------|------|------|
| SmartGreeting | `components/SmartGreeting.tsx` | 根据用户状态显示场景化开场白 |
| IntentSuggestion | `components/IntentSuggestion.tsx` | 意图识别后的操作建议卡片 |
| FallbackGuide | `components/FallbackGuide.tsx` | 无法理解时的引导式回复 |

---

## 六、状态管理

### 6.1 useAuthStore 追加

```typescript
interface AIContextState {
  sessionId: string;
  currentTaskId: string | null;
  lastAction: string | null;
  greetingShown: boolean;
}

// 在 store 中增加
aiContext: AIContextState;
setAIContext: (ctx: Partial<AIContextState>) => void;
fetchLastTask: () => Promise<LastTask | null>;
```

---

## 七、验收标准

| # | 验收项 | 验证方式 |
|---|--------|----------|
| 1 | 新用户看到欢迎开场白 | 清除 localStorage 后刷新，确认显示新用户文案 |
| 2 | 有进行中任务的用户看到任务状态 | 创建任务后不完成，返回首页，确认显示任务进度 |
| 3 | 老用户看到个性化欢迎 | 登录后显示「欢迎回来」+ 上次使用的 preset |
| 4 | 快捷选项 6 个全部可用 | 点击每个选项，确认进入对应流程 |
| 5 | 「继续上次任务」正确关联 | 点击后进入 Workspace 并恢复上次任务状态 |
| 6 | 意图识别准确率 > 80% | 测试 20 条常见指令，统计匹配率 |
| 7 | 无法理解时给出引导建议 | 输入乱码，确认显示 3 个操作建议 |
| 8 | 类型检查 | `npm run typecheck` 零错误 |

---

## 八、依赖项

| 依赖 | 说明 |
|------|------|
| DOC-AI-002 前置 | 用户认证体系已完整 |
| DOC-HOME-001 | 共享 `user_preference` 表和 `processing_job` 查询 |
| 外部依赖 | 无新增外部依赖 |

---

*文档版本：v1.0*
*创建时间：2026-05-27*

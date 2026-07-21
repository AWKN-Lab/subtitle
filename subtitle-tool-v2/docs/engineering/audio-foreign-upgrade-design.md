# 工程文档：音频转外语能力提升（Audio Foreign Language Upgrade）

> 文档编号：DOC-AUDIO-003
> 对应计划：Phase 3 主线 B — 音频转外语能力提升
> 技术栈：React 18 + TypeScript + Vite + FastAPI + FFmpeg + SQLite

---

## 一、技术约束

| 约束项 | 值 |
|--------|-----|
| 数据库 | SQLite，同步连接，上下文管理器模式 (`get_connection()`) |
| 框架 | FastAPI，所有新端点为异步 (`async def`) |
| 认证 | JWT Bearer Token，`sub` 字段为字符串，PyJWT 2.12+ |
| 音频处理 | FFmpeg（已依赖）+ 可选 RNNoise |
| TTS 引擎 | Edge / Piper / MiniMax / GPT-SoVITS / MMS |
| 构建 | `npm run typecheck` 零错误，`npm run lint:ox` 零错误 |

---

## 二、现状分析

### 2.1 当前声音映射问题（来自源码 `DubbingPanel.tsx`）

**MiniMax 引擎**：
```typescript
minimax: {
  zh: [{ value: "Aiden", label: "Aiden (男声, 中文自然)" }, { value: "Emily", label: "Emily (女声, 中文自然)" }],
  en: [{ value: "Aiden", label: "Aiden (Male, English)" }, { value: "Emily", label: "Emily (Female, English)" }],
  fil: [{ value: "Aiden", label: "Aiden (默认)" }],  // ❌ 回退到默认
  ja: [{ value: "Aiden", label: "Aiden (默认)" }],   // ❌ 回退到默认
}
```

**GPT-SoVITS 引擎**：
```typescript
gptsovits: {
  zh: [...],  // ✅ 有角色
  en: [...],  // ✅ 有角色
  fil: [{ value: "narrator", label: "Narrator (默认)" }],  // ❌ 只有默认
  ja: [{ value: "ja_default", label: "日语默认角色" }],     // ❌ 只有默认
}
```

**Piper 引擎**：
```typescript
piper: {
  en: [...],  // ✅
  zh: [...],  // ✅
  fil: [],    // ❌ 空数组
  ja: [],     // ❌ 空数组
}
```

### 2.2 问题诊断

1. **MiniMax 非中英语言回退到默认声音**：用户不知道「默认」是什么
2. **GPT-SoVITS 非中英日只有默认角色**：缺乏多样性
3. **Piper 不支持日语/韩语/菲律宾语**：空数组导致前端无选项
4. **无声音预览**：用户无法试听再选择
5. **无音频后处理**：音量不均、无降噪、无 BGM 混音
6. **无情感控制**：所有 TTS 都是中性朗读

---

## 三、数据库变更

### 3.1 新增表

```sql
-- 声音预览缓存
CREATE TABLE IF NOT EXISTS voice_preview (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    voice_id TEXT NOT NULL,
    engine_id TEXT NOT NULL,
    language TEXT NOT NULL,
    preview_path TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(voice_id, engine_id, language)
);

-- 音频后处理任务
CREATE TABLE IF NOT EXISTS audio_postprocess_job (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    source_audio_path TEXT NOT NULL,
    output_audio_path TEXT,
    process_type TEXT NOT NULL CHECK(process_type IN ('normalize', 'denoise', 'mix')),
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'done', 'failed')),
    params_json TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);
```

### 3.2 索引

```sql
CREATE INDEX IF NOT EXISTS idx_voice_preview_lookup ON voice_preview(voice_id, engine_id, language);
CREATE INDEX IF NOT EXISTS idx_audio_postprocess_user ON audio_postprocess_job(user_id, status);
```

---

## 四、API 设计

### 4.1 声音预览 API

**文件**：`src/api/v1/voices.py`

```python
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pathlib import Path

router = APIRouter(prefix="/voices", tags=["voices"])

PREVIEW_DIR = Path(__file__).parent.parent.parent.parent / "uploads" / "voice_previews"
PREVIEW_DIR.mkdir(exist_ok=True)

@router.get("/preview/{voice_id}")
async def get_voice_preview(voice_id: str, engine_id: str, language: str = "en"):
    """获取声音预览音频"""
    # 检查缓存
    with get_connection() as conn:
        row = conn.execute(
            "SELECT preview_path FROM voice_preview WHERE voice_id = ? AND engine_id = ? AND language = ?",
            (voice_id, engine_id, language)
        ).fetchone()
    
    if row and Path(row["preview_path"]).exists():
        return FileResponse(row["preview_path"], media_type="audio/mpeg")
    
    # 生成预览（调用 TTS 生成 3 秒示例）
    preview_path = PREVIEW_DIR / f"{engine_id}_{voice_id}_{language}.mp3"
    # TODO: 调用对应 TTS 引擎生成预览
    
    return FileResponse(preview_path, media_type="audio/mpeg")
```

### 4.2 音频后处理 API

**文件**：`src/api/v1/audio_postprocess.py`

```python
from fastapi import APIRouter, Depends, BackgroundTasks
from pydantic import BaseModel
from src.api.v1.auth import require_auth_async
from src.database.connection import get_connection
import subprocess
from pathlib import Path

router = APIRouter(prefix="/audio", tags=["audio"])

OUTPUT_DIR = Path(__file__).parent.parent.parent.parent / "output"

class NormalizeRequest(BaseModel):
    audio_path: str
    target_lufs: float = -16.0

class DenoiseRequest(BaseModel):
    audio_path: str
    strength: float = 0.5

class MixRequest(BaseModel):
    dubbed_audio_path: str
    original_video_path: str
    bgm_volume_ratio: float = 0.3  # BGM 音量比例

@router.post("/normalize")
async def normalize_audio(
    req: NormalizeRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_auth_async)
):
    """音频音量归一化（目标 LUFS）"""
    output_path = OUTPUT_DIR / f"normalized_{Path(req.audio_path).name}"
    
    # FFmpeg loudnorm 滤镜
    cmd = [
        "ffmpeg", "-i", req.audio_path,
        "-af", f"loudnorm=I={req.target_lufs}:TP=-1.5:LRA=11",
        "-y", str(output_path)
    ]
    
    background_tasks.add_task(_run_ffmpeg, cmd, output_path)
    return {"success": True, "output_path": str(output_path), "status": "processing"}

@router.post("/denoise")
async def denoise_audio(
    req: DenoiseRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_auth_async)
):
    """音频降噪"""
    output_path = OUTPUT_DIR / f"denoised_{Path(req.audio_path).name}"
    
    # 使用 FFmpeg afftdn 滤镜
    cmd = [
        "ffmpeg", "-i", req.audio_path,
        "-af", f"afftdn=nf={req.strength * -20}:tn=1",
        "-y", str(output_path)
    ]
    
    background_tasks.add_task(_run_ffmpeg, cmd, output_path)
    return {"success": True, "output_path": str(output_path), "status": "processing"}

@router.post("/mix")
async def mix_audio(
    req: MixRequest,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(require_auth_async)
):
    """配音与原视频 BGM 混音"""
    output_path = OUTPUT_DIR / f"mixed_{Path(req.dubbed_audio_path).name}"
    
    # 提取原视频音频 → 与配音混音
    cmd = [
        "ffmpeg", "-i", req.original_video_path, "-i", req.dubbed_audio_path,
        "-filter_complex", f"[0:a]volume={req.bgm_volume_ratio}[bgm];[bgm][1:a]amix=inputs=2:duration=first",
        "-y", str(output_path)
    ]
    
    background_tasks.add_task(_run_ffmpeg, cmd, output_path)
    return {"success": True, "output_path": str(output_path), "status": "processing"}

def _run_ffmpeg(cmd: list, output_path: Path):
    try:
        subprocess.run(cmd, check=True, capture_output=True, timeout=300)
    except subprocess.CalledProcessError as e:
        print(f"[Audio Postprocess] FFmpeg failed: {e.stderr.decode()}")
```

---

## 五、前端组件设计

### 5.1 DubbingPanel 修改

**文件**：`src/components/DubbingPanel.tsx`

```typescript
// 新增：情感标签映射
const EMOTION_LABELS: Record<string, { label: string; ssml_tag?: string }> = {
  natural: { label: "自然" },
  news: { label: "新闻播报" },
  gentle: { label: "温柔" },
  excited: { label: "激动" },
  serious: { label: "严肃" },
};

// 新增：声音预览
const handleVoicePreview = async (voiceId: string, engineId: string) => {
  const audio = new Audio(`/api/voices/preview/${voiceId}?engine_id=${engineId}&language=${targetLanguage}`);
  audio.play();
};

// 新增：音频后处理选项
const [postProcessOptions, setPostProcessOptions] = useState({
  normalize: true,
  denoise: false,
  mixBgm: true,
  bgmVolumeRatio: 0.3,
  emotion: "natural",
});
```

### 5.2 TTSEngineSelector 修改

**文件**：`src/components/TTSEngineSelector.tsx`

```typescript
// 新增：健康度显示
const getHealthBadge = (engine: TTSEngineInfo) => {
  if (!engine.available) return <span className="badge-unavailable">不可用</span>;
  if (engine.successRate && engine.successRate > 0.9) return <span className="badge-excellent">优秀</span>;
  if (engine.successRate && engine.successRate > 0.7) return <span className="badge-good">良好</span>;
  return <span className="badge-degraded">不稳定</span>;
};

// 新增：不支持语言提示
const getLanguageSupportWarning = (engineId: string, lang: string) => {
  const unsupported = {
    piper: ["ja", "ko", "tl", "th", "vi", "id", "ms"],
    minimax: ["tl", "th", "vi", "id", "ms", "ru", "fr", "de", "es", "pt", "it", "hi", "ar", "tr", "nl", "pl", "uk"],
    gptsovits: ["tl", "th", "vi", "id", "ms", "ru", "fr", "de", "es", "pt", "it", "hi", "ar", "tr", "nl", "pl", "uk"],
  };
  if (unsupported[engineId]?.includes(lang)) {
    return `该引擎暂不支持 ${LANG_OPTIONS[lang]}，已自动切换至 Edge`;
  }
  return null;
};
```

### 5.3 新增组件

| 组件 | 文件 | 用途 |
|------|------|------|
| VoicePreviewPlayer | `components/VoicePreviewPlayer.tsx` | 声音试听播放器 |
| AudioPostProcessPanel | `components/AudioPostProcessPanel.tsx` | 音频后处理选项面板 |
| EmotionSelector | `components/EmotionSelector.tsx` | 情感标签选择器 |

---

## 六、声音映射补齐方案

### 6.1 MiniMax 多语言声音矩阵

```typescript
// 补齐后的 minimax voices
minimax: {
  zh: [
    { value: "Aiden", label: "Aiden (男声, 中文自然)" },
    { value: "Emily", label: "Emily (女声, 中文自然)" },
  ],
  en: [
    { value: "Aiden", label: "Aiden (Male, English)" },
    { value: "Emily", label: "Emily (Female, English)" },
  ],
  ja: [
    { value: "Aiden", label: "Aiden (日语男声)" },
    { value: "Emily", label: "Emily (日语女声)" },
  ],
  ko: [
    { value: "Aiden", label: "Aiden (韩语男声)" },
    { value: "Emily", label: "Emily (韩语女声)" },
  ],
  fil: [
    { value: "Aiden", label: "Aiden (菲律宾语男声)" },
    { value: "Emily", label: "Emily (菲律宾语女声)" },
  ],
  // ... 其他语言同理
}
```

### 6.2 GPT-SoVITS 多语言映射

```typescript
// 补齐后的 gptsovits voices
gptsovits: {
  zh: [...],  // 保持不变
  en: [...],  // 保持不变
  ja: [...],  // 保持不变
  fil: [
    { value: "narrator", label: "Narrator (旁白, 通用)" },
    { value: "fulina", label: "Fulina (女神音, 通用)" },
  ],
  ko: [
    { value: "narrator", label: "Narrator (旁白, 通用)" },
    { value: "fulina", label: "Fulina (女神音, 通用)" },
  ],
  // ... 其他语言使用 narrator + fulina 作为通用角色
}
```

### 6.3 Piper 不支持语言处理

```typescript
// 当用户选择 Piper + 不支持语言时：
// 1. 前端显示提示：「Piper 暂不支持 XX 语，已自动切换至 Edge」
// 2. 自动将引擎切换为 edge
// 3. 保留用户选择的声音（通过 PIPER_VOICE_MAP 映射到 Edge 对应声音）
```

---

## 七、验收标准

| # | 验收项 | 验证方式 |
|---|--------|----------|
| 1 | MiniMax 各语言有 ≥2 个声音选项 | 检查所有语言下拉框 |
| 2 | GPT-SoVITS 非中英日语言有 narrator + 一个角色 | 检查 fil/ko/th 等语言选项 |
| 3 | Piper 选择不支持语言时自动切换并提示 | 选择 Piper + 日语，确认提示和自动切换 |
| 4 | 声音预览可播放 | 点击每个声音的「试听」按钮，确认播放 3 秒音频 |
| 5 | 音量归一化输出一致 | 处理前后音频音量差异 < 3dB |
| 6 | 降噪效果可感知 | 处理前后背景噪音降低 ≥10dB |
| 7 | BGM 混音可调比例 | 调整 BGM 音量比例，确认混音输出变化 |
| 8 | 情感标签可切换 | 选择不同情感，确认 TTS 输出有差异 |
| 9 | 类型检查 | `npm run typecheck` 零错误 |

---

## 八、依赖项

| 依赖 | 说明 |
|------|------|
| DOC-AUDIO-003 前置 | TTS 引擎服务已运行 |
| 外部依赖 | FFmpeg（已依赖） |
| 可选依赖 | RNNoise（降噪增强） |

---

*文档版本：v1.0*
*创建时间：2026-05-27*

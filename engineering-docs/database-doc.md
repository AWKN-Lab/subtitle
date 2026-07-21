# 智音通 - 数据库设计

## 版本历史

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|----------|
| v0.1.0 | 2026-05-01 | AWKN-Lab | 初始版本 |

---

## 设计原则

1. **本地存储优先**：智音通定位为本地化工具，主要使用文件系统存储
2. **JSON 文件存储**：项目配置、任务状态等使用 JSON 文件
3. **SQLite 辅助**：需要结构化查询的数据（如任务历史、用户偏好）使用 SQLite

---

## 数据存储架构

### 文件系统存储

| 类型 | 路径 | 说明 |
|------|------|------|
| 项目配置 | `projects/{project_id}/config.json` | 项目级配置 |
| 字幕文件 | `projects/{project_id}/subtitles/` | SRT/JSON 格式 |
| 音频文件 | `projects/{project_id}/audio/` | WAV/MP3/OGG |
| 视频文件 | `projects/{project_id}/video/` | MP4/MKV |
| 日志文件 | `logs/` | 应用日志 |
| 缓存文件 | `cache/` | 临时文件 |

### 数据库存储 (SQLite)

| 表 | 说明 |
|------|------|
| project | 项目信息 |
| task | 任务记录 |
| speaker | 说话人信息 |
| voice_clone | 克隆声音记录 |

---

## 表结构

### project (项目表)

**描述**：存储项目基本信息

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | TEXT | PK | 项目UUID |
| name | TEXT | NOT NULL | 项目名称 |
| source_video_path | TEXT | | 源视频路径 |
| created_at | DATETIME | NOT NULL | 创建时间 |
| updated_at | DATETIME | NOT NULL | 更新时间 |
| status | TEXT | DEFAULT 'draft' | 项目状态 |

**索引**
- `idx_status` (status) - 按状态查询

---

### task (任务表)

**描述**：存储任务执行记录

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | TEXT | PK | 任务UUID |
| project_id | TEXT | FK | 关联项目 |
| task_type | TEXT | NOT NULL | 任务类型 (transcribe/diarize/translate/tts/merge) |
| status | TEXT | NOT NULL | 状态 (pending/processing/completed/failed) |
| input_params | TEXT | | 输入参数 (JSON) |
| output_result | TEXT | | 输出结果 (JSON) |
| error_message | TEXT | | 错误信息 |
| started_at | DATETIME | | 开始时间 |
| completed_at | DATETIME | | 完成时间 |
| created_at | DATETIME | NOT NULL | 创建时间 |

**索引**
- `idx_project_id` (project_id) - 项目查询
- `idx_status` (status) - 状态查询

---

### speaker (说话人表)

**描述**：存储说话人信息

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | TEXT | PK | 说话人UUID |
| project_id | TEXT | FK | 关联项目 |
| speaker_name | TEXT | NOT NULL | 说话人名称 (如 SPEAKER_00) |
| speaker_index | INTEGER | NOT NULL | 说话人索引 |
| reference_audio_path | TEXT | | 参考音频路径 |
| tts_voice | TEXT | | TTS 音色名称 |
| tts_engine | TEXT | | TTS 引擎 |
| created_at | DATETIME | NOT NULL | 创建时间 |

**索引**
- `idx_project_id` (project_id) - 项目查询

---

### voice_clone (克隆声音表)

**描述**：存储已克隆的声音

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | TEXT | PK | 声音UUID |
| name | TEXT | NOT NULL UNIQUE | 声音名称 |
| description | TEXT | | 描述 |
| reference_audio_path | TEXT | NOT NULL | 参考音频路径 |
| engine | TEXT | NOT NULL | 所属引擎 |
| created_at | DATETIME | NOT NULL | 创建时间 |

**索引**
- `uk_name` (name) - 唯一名称

---

## SQL 建表语句

```sql
-- 项目表
CREATE TABLE project (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source_video_path TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'draft',
    INDEX idx_status (status)
);

-- 任务表
CREATE TABLE task (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    status TEXT NOT NULL,
    input_params TEXT,
    output_result TEXT,
    error_message TEXT,
    started_at DATETIME,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES project(id),
    INDEX idx_project_id (project_id),
    INDEX idx_status (status)
);

-- 说话人表
CREATE TABLE speaker (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    speaker_name TEXT NOT NULL,
    speaker_index INTEGER NOT NULL,
    reference_audio_path TEXT,
    tts_voice TEXT,
    tts_engine TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES project(id),
    INDEX idx_project_id (project_id)
);

-- 克隆声音表
CREATE TABLE voice_clone (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    reference_audio_path TEXT NOT NULL,
    engine TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_name (name)
);
```

---

## 数据流设计

### 项目数据流

```mermaid
erDiagram
    PROJECT ||--o{ TASK : "has"
    PROJECT ||--o{ SPEAKER : "contains"
    SPEAKER ||--o{ VOICE_CLONE : "uses"
```

### 任务状态流转

```mermaid
stateDiagram-v2
    [*] --> pending : 创建任务
    pending --> processing : 开始执行
    processing --> completed : 执行成功
    processing --> failed : 执行失败
    completed --> [*]
    failed --> pending : 重试
```

---

## 缓存策略

### 短期缓存 (24小时)

- WhisperX 模型推理结果
- 说话人识别中间结果
- 翻译中间结果

### 长期缓存 (7天)

- 克隆声音参考音频
- 已完成的 TTS 音频段

### 清理策略

- 启动时清理超过 7 天的缓存
- 磁盘空间不足时优先清理缓存

---

## 备份与恢复

### 数据备份

| 数据类型 | 备份频率 | 备份位置 |
|---------|---------|---------|
| 项目配置 | 实时 | 随项目目录 |
| 数据库 | 每日 | `backups/` 目录 |
| 克隆声音 | 每周 | `backups/voices/` |

### 恢复机制

- 项目崩溃时从 `config.json` 恢复
- 数据库损坏从最新备份恢复

---

## 性能优化

### 索引优化

- 项目按状态查询：`idx_status`
- 任务按项目查询：`idx_project_id`
- 说话人按项目查询：`idx_project_id`

### 连接池

- 最大连接数：10
- 空闲超时：300秒

---

## 安全性

### 数据隔离

- 每个项目数据独立存储
- 临时文件使用后删除

### 敏感信息

- API Token 不存储在数据库
- 参考音频路径加密存储
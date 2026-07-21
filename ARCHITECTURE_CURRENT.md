# 智影字幕通 v1.3｜当前架构基线

## 1. 运行单元

```text
React WebView
  ├─ Tauri Commands
  │    ├─ File / FFmpeg
  │    ├─ Runtime Supervisor
  │    └─ Local-path ASR uploader
  └─ Local Gateway :19001
       ├─ Capability Registry
       ├─ SQLite Job Store
       ├─ Artifact Registry
       └─ Worker Adapters
            ├─ Whisper :19002
            ├─ Backend :19003
            ├─ Translate :19004
            ├─ TTS :19005
            └─ Speaker :19006
```

## 2. 责任边界

### React WebView

- 负责界面、编辑交互、任务展示和用户授权动作。
- 核心请求统一调用 Gateway Client。
- 不持有大文件字节，不生成生产模拟结果。
- 不直接判断模型可用性。

### Tauri

- 负责桌面文件权限、FFmpeg、本地路径上传和 Python 子进程生命周期。
- 每次运行生成 Gateway 会话令牌。
- 应用退出时回收受管子进程。
- 拒绝接管未知 Gateway 进程。

### Local Gateway

- 仅监听回环地址。
- 通过 `X-Subtitle-Session` 鉴权。
- 提供 `/v1/health`、`/v1/capabilities`、Job 与 Artifact 接口。
- 将 Worker 的多套错误与能力状态归一化。
- SQLite 为 Job 与 Artifact 元数据事实源。

### Worker

- 执行单一领域能力。
- 返回真实 readiness、capability 和失败原因。
- 不直接向前端暴露生产入口。
- 重任务离开 FastAPI 事件循环。

## 3. 数据流

### ASR

```text
用户授权视频路径
→ Tauri FFmpeg 提取音频
→ Rust multipart 原路径上传
→ Gateway 鉴权与代理
→ Whisper 分块落盘
→ Worker 推理
→ 字幕 JSON Artifact
```

### 翻译

```text
字幕 Revision
→ Gateway Job
→ Translation Provider
→ 完整性校验
→ Translation Artifact
→ 用户确认后写入项目 Revision
```

### 导出

```text
字幕 Revision + 用户授权输出路径
→ Export Job
→ Rust FFmpeg
→ ffprobe 校验
→ Export Artifact
```

## 4. 状态事实源

| 数据 | 事实源 | 前端角色 |
|---|---|---|
| Job | Gateway SQLite | 订阅与展示 |
| Artifact | Gateway SQLite + 文件系统 | 引用与预览 |
| Runtime | Tauri Supervisor | 查询与诊断 |
| Capability | Gateway 聚合 | 控制入口 |
| 项目与字幕 | v1.3 过渡期为现有存储；后续迁移 SQLite | UI 缓存 |

## 5. 已知过渡层

- Worker 暂时使用固定内部端口。
- 部分旧页面仍直接使用本地存储。
- TTS、声音克隆与支付代码仍保留在仓库。
- Python Runtime、FFmpeg 和模型尚未完整进入安装资源。

过渡层必须在 `KNOWN_ISSUES.md` 登记，并设置删除条件。
# Transcription Skill

## 前置检查

- `read_project(view=capabilities)` 中 ASR 为 ready。
- 输入 Artifact 存在且为受支持媒体。
- 获取当前 `expected_revision`。

## 执行

1. 调用 `transcribe_media` 获取 Job ID。
2. 调用 `track_job`，按媒体时长计算等待窗口。
3. 用户取消时调用 `cancel_job`。
4. succeeded 后读取输出 Artifact 和新 Revision。
5. 抽样检查首段、中段、末段时间轴。

## 失败处理

`model_missing`、`runtime_unreachable`、`out_of_memory`、`unsupported_media` 必须返回可执行修复动作；禁止生成模拟字幕。

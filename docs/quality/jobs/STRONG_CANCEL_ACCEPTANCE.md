# v1.3 ASR 强取消验收契约

## 目标

用户取消 ASR Job 后，Whisper 推理计算必须停止，当前结果不得写入 Artifact，Worker 恢复后可继续处理新任务。

## 状态契约

1. Gateway 将 Job 置为 `cancelling / worker_cancel_requested`；
2. Gateway 携带 Worker 控制令牌调用 Whisper 取消接口；
3. Whisper 确认 Job ID，并终止承载当前推理的模型进程；
4. Whisper 启动新的模型进程，generation 增加；
5. Gateway 取消本地协程并等待退出；
6. Job 进入 `cancelled`，`output_refs` 为空；
7. Worker 未确认停止时，Job 进入 `failed / cancel_not_confirmed`，禁止报告 cancelled。

## 验收证据

- 旧推理 PID 已退出；
- 新推理 PID 与旧 PID 不同；
- generation 与 restart_count 增加；
- 被取消调用返回 `WhisperEngineCancelled`；
- 取消后新 Job 可成功完成；
- Gateway 在 Worker 确认前不会取消自身任务；
- Worker 拒绝或不可达时，Gateway 输出 `CANCEL_NOT_CONFIRMED`；
- Worker 控制接口仅监听本机服务并要求控制令牌；
- 应用退出后模型子进程完成回收。

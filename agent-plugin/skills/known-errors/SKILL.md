# Known Errors Skill

| 错误码 | Agent 动作 |
|---|---|
| REVISION_CONFLICT | 重新读取项目，停止覆盖 |
| CAPABILITY_UNAVAILABLE | 展示配置、模型或运行时修复动作 |
| RUNTIME_UNREACHABLE | 查询 Runtime 状态与日志目录 |
| MODEL_MISSING | 引导安装或选择可用模型 |
| OUT_OF_MEMORY | 降级模型、分段处理或停止任务 |
| ARTIFACT_NOT_FOUND | 重新注册媒体，禁止猜测路径 |
| OUTPUT_PATH_DENIED | 请求用户重新授权目录 |
| JOB_INTERRUPTED | 读取 Job 详情，根据 resumable 决定重试 |
| VERIFICATION_FAILED | 保留输出为失败 Artifact，不写入正式项目状态 |

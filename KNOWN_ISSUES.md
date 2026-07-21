# 智影字幕通 v1.3｜已知问题

| ID | 级别 | 状态 | 问题 | 关闭条件 |
|---|---|---|---|---|
| SEC-001 | P0 | Open | 已泄露凭据仍存在于 Git 历史，旧凭据撤销状态未登记 | 旧凭据调用失败；历史扫描通过；协作者重新克隆 |
| PKG-001 | P0 | Open | 安装包尚未携带可用 Python Runtime | Windows Sandbox 无 Python 环境可完成 ASR |
| PKG-002 | P0 | Open | FFmpeg / ffprobe 尚未作为受控安装资源 | 安装后版本检查与导出矩阵通过 |
| PKG-003 | P1 | Open | Whisper、Piper、pyannote 等模型缺少统一安装器和校验 | 模型清单、哈希、下载/离线安装、回滚通过 |
| JOB-001 | P1 | Partial | Gateway 可取消请求，模型进程级强制取消尚未完成 | 取消 ASR 后 Worker 停止或安全重启；无结果落库 |
| JOB-002 | P1 | Open | Export 与 TTS 尚未全部迁移统一 Job/Artifact | 核心长任务全部使用统一状态机 |
| DATA-001 | P1 | Open | 项目和字幕仍分散在 localStorage、sessionStorage、IndexedDB | SQLite 项目迁移与兼容读取通过 |
| PORT-001 | P1 | Open | Worker 内部仍使用固定 19002—19006 | Supervisor 动态分配端口并写入 Gateway manifest |
| SCOPE-001 | P1 | In Progress | 暂停模块代码仍在主仓库 | 默认路由和主导航隐藏；独立 archive/experimental 边界生效 |
| DEP-001 | P1 | Open | npm 审计报告存在依赖漏洞 | 高危为 0；其余有风险接受记录 |
| DEP-002 | P1 | Open | `fluent-ffmpeg` 已停止维护 | 前端调用迁移到 Rust FFmpeg 或受维护适配层 |
| TEST-001 | P0 | Open | 尚无 Windows Sandbox 干净安装 E2E 证据 | 核心链路连续三次通过并归档工件 |
| SIGN-001 | P1 | Open | Windows 安装包签名与时间戳未配置 | 签名验证和 SmartScreen 策略确认 |
| DIAG-001 | P1 | Open | 用户诊断包尚未完成 | 一键导出脱敏日志、版本、能力和 Job 摘要 |

## 更新规则

- 每个问题必须关联工作包、验收证据和关闭提交。
- `Partial` 需要明确已完成部分与剩余风险。
- 发布前重新核对所有 P0。
- 新增已知问题时禁止使用模糊状态词。
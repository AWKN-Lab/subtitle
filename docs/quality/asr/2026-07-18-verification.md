# ASR 原始路径链路整改验收

> 日期：2026-07-18  
> 平台：Windows Server 2025

## 验收结果

| 检查项 | 退出码 | 结果 |
|---|---:|---|
| Rust 自动格式化 | 0 | 通过 |
| Rust 格式复检 | 0 | 通过 |
| Rust 单元测试 | 0 | 9/9 通过 |
| Whisper Python 语法 | 0 | 通过 |
| ASR 原始路径静态契约 | 0 | 通过 |
| npm ci | 0 | 通过 |
| TypeScript typecheck | 0 | 通过 |

## 已验证链路

- Tauri 环境调用 `transcribe_local_audio`，前端不读取音频字节。
- Rust 使用 `IpAddr::is_loopback()` 校验 IPv4 与 IPv6 回环地址。
- Rust 通过本地文件路径构建 multipart，设置连接超时、总超时和文件大小上限。
- Whisper 按块写入系统临时目录，禁止整文件读入内存。
- Whisper 模型加载与推理进入工作线程。
- 模型、CPU 线程、beam size、上传上限和临时目录均可配置。
- 字幕时间轴采用 Whisper 原生分段。
- 当前树密钥扫描保持启用。

## 非阻断项

npm 审计报告 9 个依赖漏洞；`fluent-ffmpeg` 已停止维护。两项进入独立依赖治理工作包。

## 后续工作包

任务中途取消、进度事件和服务进程托管进入统一 Job/Gateway 工作包。

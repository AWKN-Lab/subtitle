# v1.3 Recovery 自包含运行时打包契约验收

> 日期：2026-07-19  
> 平台：Windows Server 2025

## 已完成

- Python Runtime、FFmpeg、FFprobe、模型与 Python 服务源码统一进入 runtime bundle。
- staging 过程生成文件尺寸和 SHA-256 清单，并采用临时目录原子替换。
- Tauri 将 staged bundle 映射到安装资源目录 `runtime`。
- 桌面端优先读取安装资源清单，并按清单定位 Python、服务脚本、FFmpeg 和模型目录。
- Whisper 使用安装包注入的离线模型目录。
- 正式 Tauri 构建在 runtime bundle 缺失、文件不全或哈希错误时终止。
- 测试覆盖正常 staging、完整性验证与文件篡改拒绝。

## 验收结果

Python 语法、打包契约、依赖契约、产品范围、密钥扫描、npm ci、TypeScript、Vite、Rust 格式与 Rust 测试退出码全部为 0。

## 发布边界

仓库只保存生产工具和资源契约。大型 Python、FFmpeg 与模型二进制由发布环境注入，后续安装包工作包负责真实资源装配、NSIS 构建和干净机验证。

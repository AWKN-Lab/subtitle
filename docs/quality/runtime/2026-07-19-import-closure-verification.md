# v1.3 Recovery Python 启动闭包验收

> 日期：2026-07-19  
> 平台：Windows Server 2025 / Python 3.12

## 已完成

- Backend 默认使用 `recovery` profile。
- Recovery 启动期间不加载任何 `src.*` 扩张模块。
- 账号、支付、素材、旧 Agent、旧任务引擎与商业化路由只在显式 `legacy` profile 注册。
- 默认自动启动服务收敛为 Whisper、Backend 与轻量 Translate。
- TTS、说话人分离只在显式请求或配置后启动。
- Core 与 ASR 顶层依赖采用精确版本，Windows Python 3.12 解析结果固化为平台锁文件。

## 验收结果

最小依赖安装、pip check、Backend import smoke、ASR import、打包契约、依赖契约、产品范围、密钥扫描、npm、TypeScript、Vite、Rust 格式与 9 项 Rust 测试退出码全部为 0。

## Windows 锁文件净化

平台锁文件由全新 Python 3.12 虚拟环境解析生成。门禁拒绝 `pipx`、`argcomplete`、`platformdirs`、`userpath` 等 Runner 环境污染包；隔离安装、pip check、ASR import 和全量工程回归均通过。

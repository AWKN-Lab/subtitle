# 智影字幕通 Agent Plugin

当前目录是 v1.4 契约草案，不包含可连接生产数据的 MCP Server。

## 安全边界

- 仅连接本机 Local Gateway。
- 会话令牌由 Tauri 每次启动生成。
- 不直接访问 Worker 端口。
- 不上传用户媒体到外部服务，除非 Capability 明确声明并由用户确认。
- 写操作必须携带项目 Revision。

## 实施顺序

1. 完成 v1.3 安装与核心链路门禁。
2. 实现只读 MCP 工具。
3. 实现带 Revision 的字幕编辑工具。
4. 实现 Job/Artifact 工具。
5. 通过双证据验收后开放 Agent 写权限。

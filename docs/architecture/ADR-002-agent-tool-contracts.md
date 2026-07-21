# ADR-002｜Agent 工具契约与 Skill 分层

- 状态：Accepted for v1.4 planning
- 日期：2026-07-19
- 适用产品：智影字幕通

## 决策

Agent 通过本地 MCP Adapter 调用 Local Gateway；不直接读写 SQLite、Worker 端口、字幕文件或 FFmpeg 命令。

```text
Codex / Claude / ChatGPT
          │ MCP
  Zhiying MCP Adapter
          │
Local Gateway + Session Token
          │
Project / Revision / Job / Artifact / Capability
          │
  Deterministic Workers
```

## 核心约束

1. 所有写操作先读取当前项目 Revision。
2. 写操作携带 `expected_revision`；版本不一致返回 `REVISION_CONFLICT`。
3. 大文件只传 Artifact ID 或用户授权路径，禁止 Base64。
4. 长任务返回 Job ID；Agent 只能查询、取消或等待。
5. Provider、模型和设备能力通过 Capability 判断。
6. 任务成功响应不能替代结果验收。
7. 验收同时包含结构证据与视觉/媒体证据。
8. 自动修改必须保留可回滚 Revision。

## v1.3 与 v1.4 边界

v1.3 继续完成安装、运行时和字幕闭环。v1.4 才实现 MCP Adapter 与 Agent 插件。本文档只冻结接口契约，不把自然语言剪辑、生成视频、素材推荐或云端编辑器加入 v1.3。

## 研究来源与独立实现

本决策参考公开 Agent 视频工作流的工具化、Skill 化与双证据验收思路。所有契约、命名、Schema 和实现均为智影字幕通独立设计，不复制第三方 GPL 代码或文档正文。

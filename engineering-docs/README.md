# 智音通 - 工程文档

> 本目录包含智音通项目的完整工程文档，基于 DSPBRSE 方法论和开源项目研究生成。

---

## 文档列表

| 文档 | 说明 |
|------|------|
| [interface-doc.md](interface-doc.md) | 接口文档 - 4 个后端服务的 API 设计 |
| [database-doc.md](database-doc.md) | 数据库设计 - SQLite 表结构和数据流 |
| [testcase-doc.md](testcase-doc.md) | 测试用例 - 核心功能的测试用例 |
| [flowchart-doc.md](flowchart-doc.md) | 流程图 - Mermaid 格式的系统流程图 |

---

## 版本历史

| 版本 | 日期 | 变更内容 |
|------|------|----------|
| v0.1.0 | 2026-05-01 | 初始版本，包含 4 种工程文档 |

---

## 基于开源研究的技术方案

本工程文档基于以下开源项目的最佳实践：

| 开源项目 | 借鉴模块 | 应用场景 |
|---------|---------|---------|
| SoniTranslate | pyannote + WhisperX 集成 | 说话人识别 |
| pyvideotrans | TTS 适配层设计 | 多引擎 TTS 分流 |
| ZastTranslate | Demucs 背景音保留 | 音频合并 |
| VideoLingo | 语速调整 | 翻译时长适配 |

---

## 服务架构

```
whisper_api :9002  →  语音转文字
backend_api :9003  →  音频提取、视频封装、字幕烧录
translate_api :9004 →  多语言翻译
tts_api :9005     →  TTS 合成、音频合并
```

---

## 核心功能测试

1. **TC-DIAR-001/002** - 说话人识别测试
2. **TC-TTS-005** - 多 speaker 分别配音
3. **TC-MERGE-001** - 音频合并
4. **TC-BIND-001** - 说话人-字幕绑定

---

## 后续计划

- [ ] 根据实施进度更新文档版本
- [ ] 添加 API 变更记录
- [ ] 更新测试覆盖率报告
- [ ] 补充性能测试文档
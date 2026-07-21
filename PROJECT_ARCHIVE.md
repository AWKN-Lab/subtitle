# 智影字幕通 - 项目建档文档

> 项目路径: `c:\Users\10919\Desktop\AWKN-Lab\视频字幕`
> 建档日期: 2026-05-05
> 版本: v1.2.0-筹备（2026-06-02 更新）

---

## 一、项目概述

### 1.1 项目定位
**智影字幕通**（又名"智音通"）是一款基于 **Tauri + React + Python** 的桌面端视频字幕处理工具，提供从视频导入到多语言配音导出的全链路闭环解决方案。

### 1.2 核心功能
| 功能模块 | 说明 |
|---------|------|
| 视频导入 | 支持拖拽和文件选择导入 |
| 音频提取 | FFmpeg 本地提取，支持多种格式 |
| 语音转写 | OpenAI Whisper 本地转写，支持多语言 |
| 字幕编辑 | 时间轴编辑、内容编辑、样式调整 |
| 多语言翻译 | Argos Translate 支持 15+ 语言互译 |
| 字幕样式 | 字体、颜色、位置、背景自定义 |
| 视频导出 | 封装导出、字幕烧录、音轨替换 |
| AI 配音 | 支持 Edge TTS / Piper / GPT-SoVITS 三引擎 |
| 语音克隆 | GPT-SoVITS 高质量声音克隆 |
| 说话人识别 | pyannote 多说话人分离 |

### 1.3 差异化优势
- ✅ **AGENT/API 连接能力** - 竞品无此能力
- ✅ **声音克隆** - 支持 GPT-SoVITS 高质量克隆
- ✅ **免费字幕额度** - 对比剪映 VIP 收费（每月5次免费）
- ✅ **全本地化处理** - 保护隐私，无需上传云端

### 1.4 附属项目

| 项目 | 说明 |
|------|------|
| **video-material-assistant/** | 视频号素材收集助手（FastAPI 后端 + 微信小程序），用于微信聊天消息解析、素材采集、OSS 存储、多端查看 |
| **subtitle-tool-v2/** | 主项目目录（Tauri + React + Python 后端服务集群） |
| **index-tts-250908/** | IndexTTS 语音克隆引擎（独立模块，大文件需 .gitignore 排除） |

---

## 二、技术架构

### 2.1 技术栈
| 层级 | 技术 | 版本 | 说明 |
|------|------|------|------|
| 桌面框架 | Tauri | 2.x | Rust 后端 + Web 前端 |
| 前端框架 | React | 18.3.1 | Vite 构建 |
| 开发语言 | TypeScript | 5.3.3 | 类型安全 |
| 样式方案 | Tailwind CSS | 3.4.1 | 原子化 CSS |
| 状态管理 | Zustand | 4.5.0 | 轻量状态管理 |
| 后端服务 | Python FastAPI | - | 5 个独立服务 |
| 音频处理 | FFmpeg | - | 音频提取、视频处理 |
| 语音识别 | OpenAI Whisper | - | 本地转写 |
| 翻译引擎 | Argos Translate | - | 开源翻译 |
| TTS 引擎 | Edge TTS / Piper / GPT-SoVITS | - | 多引擎支持 |

### 2.2 服务架构
```
┌─────────────────────────────────────────────────────────────────┐
│                        Tauri 桌面应用                             │
├─────────────────────────────────────────────────────────────────┤
│  React 前端 → 组件层 → 服务层 → Rust 命令层                        │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│                      Python 后端服务集群                          │
├─────────────────────────────────────────────────────────────────┤
│  whisper_api    :19002  →  语音转文字 (Whisper AI)               │
│  backend_api    :19003  →  音频提取、视频封装、字幕烧录            │
│  translate_api  :19004  →  多语言翻译 (Argos MT)                 │
│  tts_api        :19005  →  TTS 合成、音频合并                     │
│  speaker_api    :19006  →  说话人识别 (pyannote)                 │
└─────────────────────────────────────────────────────────────────┘
```

### 2.3 项目结构
```
视频字幕/
├── subtitle-tool-v2/           # 主项目目录
│   ├── src/                    # React 前端源码
│   │   ├── components/         # UI 组件
│   │   ├── pages/              # 页面组件
│   │   ├── services/           # 服务层
│   │   └── styles/             # 样式文件
│   ├── src-tauri/              # Tauri Rust 后端
│   ├── electron/               # Electron 配置（备用）
│   ├── docs/                   # 项目文档
│   ├── output/                 # 输出文件目录
│   ├── uploads/                # 上传文件目录
│   ├── *.py                    # Python 后端服务
│   └── package.json            # Node 依赖
│
├── engineering-docs/           # 工程文档
│   ├── README.md               # 文档索引
│   ├── interface-doc.md        # 接口文档
│   ├── database-doc.md         # 数据库设计
│   ├── testcase-doc.md         # 测试用例
│   └── flowchart-doc.md        # 流程图
│
├── .workbuddy/                 # 项目记忆与计划
│   ├── memory/                 # 踩坑记录与经验
│   ├── plans/                  # 执行计划
│   └── teams/                  # 团队配置
│
└── index-tts-250908/           # IndexTTS 语音克隆（独立模块）
    └── index-tts/

├── video-material-assistant/   # 视频号素材收集助手（FastAPI + 微信小程序）
│   ├── backend/                # FastAPI 后端服务
│   ├── miniprogram/            # 微信小程序前端
│   ├── deploy.sh               # 部署脚本
│   ├── nginx.conf              # Nginx 配置
│   └── ecosystem.config.js     # PM2 进程管理
```

---

## 三、关键配置文件

### 3.1 前端配置
| 文件 | 说明 |
|------|------|
| `package.json` | Node 依赖、脚本命令 |
| `vite.config.ts` | Vite 构建配置（端口 18080） |
| `tsconfig.json` | TypeScript 配置 |
| `tailwind.config.js` | Tailwind CSS 配置 |
| `electron-builder.json` | Electron 打包配置 |

### 3.2 Tauri 配置
| 文件 | 说明 |
|------|------|
| `src-tauri/Cargo.toml` | Rust 依赖配置 |
| `src-tauri/tauri.conf.json` | Tauri 应用配置 |
| `src-tauri/src/main.rs` | Rust 主程序 |

### 3.3 Python 后端
| 文件 | 端口 | 功能 |
|------|------|------|
| `whisper_api.py` | 19002 | Whisper 语音转写 |
| `backend_api.py` | 19003 | 音频提取、视频处理 |
| `translate_api.py` | 19004 | Argos 翻译服务 |
| `tts_api.py` | 19005 | TTS 配音服务 |
| `speaker_diarization.py` | 19006 | 说话人识别 |

---

## 四、开发环境

### 4.1 前置依赖
- **Node.js** >= 18
- **pnpm** >= 8
- **Python** >= 3.10
- **Rust** >= 1.70
- **FFmpeg** (系统 PATH 中)

### 4.2 安装命令
```bash
# 前端依赖
cd subtitle-tool-v2
pnpm install

# Python 依赖
pip install -r requirements.txt
```

### 4.3 启动命令
```bash
# 方式一：Tauri 开发模式（推荐）
pnpm run tauri:dev

# 方式二：Electron 开发模式
pnpm run electron:dev

# 方式三：纯前端开发
pnpm run dev
```

### 4.4 后端服务启动
```bash
# 一键启动所有服务（Windows）
双击运行 "启动后端服务.bat"

# 或手动启动各服务
python whisper_api.py      # 端口 19002
python backend_api.py       # 端口 19003
python translate_api.py     # 端口 19004
python tts_api.py          # 端口 19005
```

---

## 五、功能模块详情

### 5.1 转写模块 (Whisper)
- **技术**: OpenAI Whisper 本地模型
- **支持语言**: 中文、英语、日语、韩语等 99+ 语言
- **特性**: 自动语言检测、时间戳对齐

### 5.2 翻译模块 (Argos)
- **技术**: Argos Translate + stanza 分词
- **支持语言对**:
  - 中文 ↔ 英语
  - 英语 → 日语/韩语/泰语/越南语/马来语/印尼语/俄语/法语/德语/西班牙语/葡萄牙语/意大利语/印地语/阿拉伯语/土耳其语/荷兰语/波兰语/乌克兰语
- **注意**: 需联网下载语言包

### 5.3 配音模块 (TTS)
| 引擎 | 特点 | 适用场景 |
|------|------|----------|
| Edge TTS | 在线、音质好、多语言 | 通用场景 |
| Piper | 本地、轻量、英文 | 离线英文配音 |
| GPT-SoVITS | GPU克隆、高保真 | 声音克隆 |

### 5.4 说话人识别
- **技术**: pyannote.audio
- **功能**: 自动分离多说话人
- **要求**: 需下载模型文件（HuggingFace）

---

## 六、重要文档索引

### 6.1 工程文档 (`engineering-docs/`)
| 文档 | 内容 |
|------|------|
| `interface-doc.md` | 4 个后端服务的 API 设计 |
| `database-doc.md` | SQLite 表结构和数据流 |
| `testcase-doc.md` | 核心功能测试用例 |
| `flowchart-doc.md` | Mermaid 系统流程图 |

### 6.2 项目记忆 (`.workbuddy/memory/`)
| 文档 | 内容 |
|------|------|
| `MEMORY.md` | 项目关键技术决策和踩坑记录 |
| `2026-04-*.md` | 按日期的开发日志 |

### 6.3 项目复盘 (`subtitle-tool-v2/`)
| 文档 | 内容 |
|------|------|
| `PROJECT_REVIEW.md` | 项目深度复盘报告 |
| `DUBBING_ISSUES.md` | 配音功能问题记录 |

### 6.4 路演资料 (`subtitle-tool-v2/docs/`)
| 文档 | 内容 |
|------|------|
| `roadshow-ppt-content.md` | 路演PPT内容大纲 |
| `roadshow-ppt/` | 路演PPT文件 |
| `voice-clone-research.md` | 语音克隆调研 |
| `voice-clone-usage-guide.md` | 语音克隆使用指南 |

### 6.5 项目档案 (`docs/legacy/`)
| 目录 | 文档 | 内容 |
|------|------|------|
| 01-项目架构与选型 | `产品方向与竞品分析.md` | HeyGen/Rask/ElevenLabs/CapCut 对标、智音通差异化定位 |
| 02-开发流程规范 | `开发进度日志.md` | 阶段1-9实现记录（v0.1.0→v0.5.0） |
| 02-开发流程规范 | `待办修复计划.md` | VoiceOptions扩展、ErrorBoundary、类型补充 |
| 05-问题解决方案库 | `问题记录汇总.md` | 33项修复统计（P0×5/P1×8/闭环×3/P2×10/遗留×7） |
| 05-问题解决方案库 | `IndexTTS2故障诊断报告.md` | StreamingResponse挂死根因分析 |
| 05-问题解决方案库 | `克隆生成问题完整修复包.md` | IndexTTS2完整修复方案（三段式API+manifest续跑） |
| 05-问题解决方案库 | `IndexTTS2修复方案详细分析.md` | 7层深层架构问题+验收矩阵 |
| 06-可复用资产 | `开源项目下载清单.md` | 五层架构开源选型（WhisperX/InternVL/CLIP等） |
| 08-技能迁移报告 | `产品升级路线图-VideoIntelligenceLayer.md` | 双塔理解+切片打标+渲染计划系统设计 |

---

## 七、关键踩坑记录

### 7.1 React Invalid Hook Call 黑屏
- **症状**: 页面白屏，`Cannot read properties of null (reading 'useState')`
- **根因**: pnpm 严格符号链接导致 React 多实例
- **修复**: `vite.config.ts` 添加 `resolve.dedupe: ['react', 'react-dom']`

### 7.2 HEVC 视频播放问题
- **方案**: 原路径存源文件 + 本地生成 H.264 代理片
- **实现**: Rust 命令 `generate_proxy_video`，双轨制架构

### 7.3 TTS 配音链路问题
- **SSE 解析**: `buffer.split('\n')` → `split('\n\n')`
- **音频格式**: Piper→WAV / Edge→MP3
- **Piper 降级**: Piper 不可用时自动降级 Edge
- **Python 闭包陷阱**: 避免闭包内赋值同名变量

### 7.4 播放控制架构
- **原则**: 播放控制单一真理来源（useVideoPlayback hook）
- **修复**: 用 `isPlayingRef` 打破闭包，删除双状态竞态

### 7.5 IndexTTS2 StreamingResponse 挂死
- **症状**: 合成成功但客户端600s超时，d01成功后d02-d11全部失败
- **根因**: `async def` 里直接跑GPU阻塞推理，堵住FastAPI event loop；`StreamingResponse` 生成器未正常flush
- **修复方案**: `/synthesize` 改为返回 JSON `audio_path`（非流式）；加 `asyncio.Lock()` 全局推理锁；`asyncio.to_thread()` 隔离阻塞调用
- **详细文档**: `docs/legacy/05-问题解决方案库/克隆生成问题完整修复包.md`

### 7.6 IndexTTS2 批量合成不稳定
- **症状**: 89字节JSON错误文件被当成wav；多段并发打爆服务
- **根因**: 无文件完整性校验、输出文件名不唯一、无manifest续跑机制
- **修复方案**: wav校验（大小>1KB+wave可读+duration>0）；`job_id/segment_id/speaker_id` 强唯一命名；`manifest.json` 记录每段状态支持续跑

### 7.7 extract_audio_segment 命令缺失
- **症状**: `Command extract_audio_segment not found`，多人配音参考音频无法提取
- **根因**: 前端调用但Tauri后端未注册该命令
- **修复**: 在 `src-tauri/src/main.rs` 添加 `#[tauri::command]`，调用ffmpeg提取wav（mono/16kHz/pcm_s16le）

### 7.8 P0-P2 批量修复（25项）
- **P0 严重Bug×5**: Base64栈溢出、闭包引用错误、URL校验、轮询清理、JSON.parse
- **P1 重要Bug×8**: 定时器清理、硬编码URL、大文件限制、debug开关、剪贴板限频
- **闭环测试×3**: DubbingPanel→Workspace断连、扩展名硬编码、非Tauri降级
- **P2 代码质量×10**: 类型安全、重复逻辑提取、泛型化、空catch块
- **状态**: 代码层已修复，待验收
- **详细文档**: `docs/legacy/05-问题解决方案库/问题记录汇总.md`

---

## 八、后续计划

### 8.1 待解决问题（优先级排序）

> 以下按优先级排序，已按当前 git 仓库状态更新

1. **Git 仓库清理**（P0）- 历史中有 100MB+ 大文件记录，需 .gitignore 修正 + git filter-branch 彻底清理
   - .gitignore 中 `# index-tts-250908/` 和 `# jianyin_agent_extracted/` 两条规则被注释
   - `.gitmodules` 残留子模块脏数据（index-tts-250908/index-tts）
   - 根目录散落 ~20 个文件（.mp4、.png、测试脚本、日志）
2. **IndexTTS2 服务闭环**: StreamingResponse→JSON audio_path 改造（P0）
3. **pyannote 退出Mock模式**: 下载模型，真实多人说话人识别（P0）
4. **修复验收**: 25项已修复代码逐项验证（P1）
5. **翻译功能**: Argos 网络依赖，考虑 deep-translator 替代（P2）
6. **单元测试**: 补充自动化测试（P3）

### 8.2 产品升级路线（Video Intelligence Layer）
- [x] 阶段1-9: 多人配音闭环（WhisperX+pyannote+Demucs+口型同步+高质量翻译+时间适配+断点恢复）
- [ ] Video Intelligence Layer MVP: 声画双塔理解→切片打标→渲染计划JSON
- [ ] 详细设计见 `docs/legacy/08-技能迁移报告/产品升级路线图-VideoIntelligenceLayer.md`

---

## 九、团队与贡献

| 角色 | 说明 |
|------|------|
| 开发团队 | AWKN LAB |
| 项目负责人 | Lay Chen |
| 技术栈 | Tauri + React + Python |

---

## 十、相关资源

### 10.1 开源参考
| 项目 | 借鉴模块 | 应用场景 |
|------|----------|----------|
| SoniTranslate | pyannote + WhisperX | 说话人识别 |
| pyvideotrans | TTS 适配层设计 | 多引擎 TTS 分流 |
| ZastTranslate | Demucs 背景音保留 | 音频合并 |
| VideoLingo | 语速调整 | 翻译时长适配 |

### 10.2 外部依赖
- **HuggingFace**: pyannote 模型下载
- **Argos Translate**: 翻译语言包
- **Piper**: TTS 模型

---

> 本文档为项目建档汇总，详细技术细节请参考各子目录文档。

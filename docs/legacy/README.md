# 智影通 遗留文档索引

> 此目录为项目历史文档归档，按类别分目录存放。
> 最后更新：2026-05-24
> 当前版本：v1.1.0（用户管理 · JWT认证 · Admin面板 · 三方式登录）

---

## 版本演进

| 版本 | 日期 | 里程碑 |
|------|------|--------|
| v0.1.0 | 2026-04 | 桌面版 Tauri 原型 |
| v0.6.0 | 2026-05-17 | 10 服务架构 · 5 TTS 引擎 · 9 前端页面 |
| v1.0.0 | 2026-05-23 | Web 版上线 · 聊天式交互 · 结果下载 · 调整抽屉 · 重跑 |
| v1.1.0 | 2026-05-24 | JWT认证 · 用户管理 · Admin面板 · 手机/微信登录 · 剪映小助手能力吸收 |

---

## 当前架构（v1.1.0 Web 版）

### 服务拓扑

```
浏览器 (https://awkn.cn/subtitle/)
  │
  ├── /subtitle/ ──→ Nginx 静态托管 (React SPA)
  │
  └── /subtitle/api/ ──→ Nginx 反代 ──→ FastAPI 后端 (:19003)
        │
        ├── /v1/auth/*     认证 (JWT 24h · 密码/手机/微信三方式)
        ├── /v1/files/*    文件上传/下载 (500MB)
        ├── /v1/jobs/*     任务 CRUD + artifacts + download + retry + rerun
        ├── /v1/video-url/* 视频链接解析 (yt-dlp 7平台)
        ├── /v1/admin/*    管理后台 (用户列表/角色修改/批量删除/统计)
        ├── /v1/media/*    Pexels 素材搜索
        │
        ├── /sse/jobs/*    SSE 实时状态推送
        │
        └── JobExecutor (5秒轮询 SQLite)
              ├── Whisper  (:19002) 语音转写
              ├── Translate(:19004) MiniMax LLM 翻译
              ├── TTS      (:19005) 5引擎(edge/piper/mms/gptsovits/minimax)
              └── ffmpeg   音视频合并/字幕烧录
```

### PM2 进程清单

| 进程名 | 端口 | 状态 | 说明 |
|--------|------|------|------|
| subtitle-backend | 19003 | online | FastAPI 主服务 + JobExecutor |
| subtitle-whisper | 19002 | online | Whisper 语音转写 |
| subtitle-translate | 19004 | online | MiniMax LLM 翻译 |
| subtitle-tts | 19005 | online | TTS 合成 (edge/piper/minimax) |
| subtitle-speaker | 19006 | stopped | 说话人识别（小内存服务器不启动） |

### 数据库（SQLite）

| 表 | 用途 |
|----|------|
| user_account | 用户 (username/password_hash/phone/nickname/avatar_url/role/vip_level/vip_expire_at/balance/wechat_openid/last_login_at) |
| media_file | 上传文件 |
| video_project | 视频项目 |
| processing_job | 处理任务 (steps/options/status/progress) |
| job_artifact | 任务产物 (type/path/content/size) |
| audit_log | 审计日志 |
| auth_token | JWT Token（旧表，JWT上线后不再使用） |
| sms_verification | 短信验证码（5分钟过期） |
| wechat_oauth_state | 微信 OAuth state（5分钟过期） |

### 前端技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| React | 18.2 | UI 框架 |
| Zustand | 4.5 | 状态管理（含 useAuthStore） |
| Vite | 5.4 | 构建 |
| Tailwind CSS | 3.4 | 样式 |
| Axios | 1.6 | HTTP 客户端 |
| lucide-react | 0.312 | 图标 |
| qrcode | 1.5 | 微信二维码生成 |

### 后端技术栈

| 技术 | 用途 |
|------|------|
| FastAPI | Web 框架 |
| SQLite | 数据库 |
| PyJWT 2.8+ | JWT HS256 认证 |
| edge-tts | Edge 在线语音 |
| piper-tts | Piper 本地语音 |
| ffmpeg-python | 音视频处理 |
| yt-dlp | 视频下载 |
| alibabacloud-dysmsapi | 阿里云短信（可选） |

---

## v1.1.0 新增能力（相比 v1.0.0）

| 能力 | 说明 |
|------|------|
| JWT Bearer 认证 | 替换 SHA256 自哈希 token，标准 HS256 签名，24h 过期 |
| 用户表扩展 | 新增 9 列：phone/nickname/avatar_url/role/vip_level/vip_expire_at/balance/wechat_openid/last_login_at |
| Admin 管理面板 | 6 个 API：用户列表/详情/角色修改/删除/批量删除/统计 |
| 手机验证码登录 | 阿里云 SMS + 开发模式（控制台打印验证码） |
| 微信扫码登录 | 微信开放平台 OAuth2（需配置 AppID） |
| 三方式登录页 | 密码/手机/微信三 Tab，Zustand useAuthStore 状态管理 |
| AdminPage 前端 | 统计卡片+用户列表+搜索+批量删除+角色修改+分页 |
| 管理员种子脚本 | `scripts/seed_admin.py` 创建初始 admin 账户 |
| 剪映小助手能力吸收 | 批量用户管理（rm_user.py）→ admin.py，微信扫码+手机验证码（UserProfile.js）→ LoginPage.tsx |

---

## v1.0.0 新增能力（相比 v0.6.0）

| 能力 | 说明 |
|------|------|
| Web 版上线 | 从 Tauri 桌面版迁移到 React SPA，部署在 awkn.cn/subtitle/ |
| 聊天式交互 | 10 种意图识别 + 4 种处理模式 (transcribe/translate/tts/full_pipeline) |
| SSE 实时推送 | EventSource 订阅任务进度，支持 token query 参数 |
| 结果下载 | 完成态自动获取产物列表，支持 SRT/MP3/MP4 下载 |
| 调整抽屉 | 右侧 4 Tab：结果下载/翻译调整/配音调整/合成调整 |
| 重跑任务 | POST /jobs/{id}/rerun，支持 translate/synthesize/merge 三类重跑 |
| 重试失败任务 | POST /jobs/{id}/retry，将 failed/cancelled 重置为 pending |
| 产物下载 API | GET /jobs/{id}/artifacts/{aid}/download，含路径遍历防护 |
| 登录弹窗 | 先看产品再登录，使用时弹出 LoginModal |
| 翻译走 MiniMax | 移除 argostranslate/torch 依赖，纯 MiniMax LLM API |
| 权限守护 | cron 每分钟自动修复 scp 导致的 403 权限问题 |

---

## 目录结构

```
legacy/
├── 01-项目架构与选型/     # 产品方向、竞品分析、架构决策
├── 02-开发流程规范/       # 进度日志、待办修复计划
├── 05-问题解决方案库/     # 问题汇总、故障诊断、修复方案
├── 06-可复用资产/         # 开源项目下载清单、技术选型参考
├── 07-深度复盘/           # 项目深度复盘报告（PDCA）
└── 08-技能迁移报告/       # 产品升级路线图、架构演进规划
```

---

## 01-项目架构与选型

| 文档 | 说明 | 关键内容 |
|------|------|----------|
| [产品方向与竞品分析](01-项目架构与选型/产品方向与竞品分析.md) | 产品定位分析与 v2.0 架构全景 | v2.0 十服务端口表（19002-19010+9882）、5 引擎 TTS 矩阵（Edge/Piper/GPT-SoVITS/MMS/MiniMax）、9 前端页面表、IndexTTS2 修复进度追踪、clone 失败根因（reference_audio.py 绕过）、基础设施问题（bat 端口/.env 键名/adaptTimingUrl 旧端口） |

---

## 02-开发流程规范

| 文档 | 说明 | 关键内容 |
|------|------|----------|
| [开发进度日志](02-开发流程规范/开发进度日志.md) | 智音通 v0.1.0 → v0.6.0 完整开发进度 | v0.6.0（2026-05-08~17）TTS 5 引擎扩展、9 前端页面、IndexTTS2 v2.0 修复、AI 自动化、质量检测；2026-05-04 IndexTTS2 故障诊断；2026-05-05 项目归档；已知问题表（bat 端口/.env 键名/adaptTimingUrl/MiniMax 明文 Key）；端口统一 9002→19002 |
| [待办修复计划](02-开发流程规范/待办修复计划.md) | 代码审查修复清单（7 项） | F1 VoiceOptions 扩展 ✅、F2 ErrorBoundary ✅、F3 SpeakerInfo 类型导出 ⏳、F4 bat 端口错误 🔴、F5 .env 键名不匹配 🔴、F6 adaptTimingUrl 旧端口 🟡、F7 MiniMax API Key 明文 🔴 |

---

## 05-问题解决方案库

| 文档 | 说明 | 关键内容 |
|------|------|----------|
| [问题记录汇总](05-问题解决方案库/问题记录汇总.md) | 39 项问题全景汇总 | IndexTTS2 已修复 7 项 + 待验证 3 项；基础设施问题 6 项（INFRA-1~6：bat 端口/.env 键名/adaptTimingUrl/MiniMax 明文/Argos 离线/pyannote Mock）；P0 5 项、P1 8 项、闭环 3 项、P2 10 项；Video Intelligence Layer 五层架构 + 形容词向量库 + OPC 吸收策略 |
| [IndexTTS2修复方案详细分析](05-问题解决方案库/IndexTTS2修复方案详细分析.md) | 修复真实性验收 + 主链路闭环方案 | 基础设施验收（Git/pyannote/Argos）、P0/P1/闭环逐项验收标准、IndexTTS2 最小修复目标（JSON audio_path）、10 个关键验收点 |
| [IndexTTS2故障诊断报告](05-问题解决方案库/IndexTTS2故障诊断报告.md) | IndexTTS2 服务故障诊断 | StreamingResponse 挂死根因分析、服务架构图、clone-voice/synthesize 超时链路、FileResponse/aiofiles 两种修复方案 |

---

## 06-可复用资产

| 文档 | 说明 | 关键内容 |
|------|------|----------|
| [开源项目下载清单](06-可复用资产/开源项目下载清单.md) | 五层架构开源项目选型与融合清单 | 6 个已下载项目（WhisperX、RapidASR、InternLM、InternVL3-8B、CLIP、Qwen3-TTS）、5 层技术选型矩阵、5 个已实现 Adapter、third_party 目录结构、jobs/ 任务目录规范 |

---

## 07-深度复盘

| 文档 | 说明 | 关键内容 |
|------|------|----------|
| [2026-05-24 项目深度复盘](07-深度复盘/2026-05-24-项目深度复盘.md) | v0.1.0→v1.1.0 全周期 PDCA 复盘 | 一句话结论、三层根因分析、5条编号经验、防复发机制、行动清单 |

---

## 08-技能迁移报告

| 文档 | 说明 | 关键内容 |
|------|------|----------|
| [产品升级路线图-VideoIntelligenceLayer](08-技能迁移报告/产品升级路线图-VideoIntelligenceLayer.md) | Video Intelligence Layer 完整工程路线图 | 双塔架构（音频文本塔 + 视觉理解塔）、融合切片层、切片打标层、渲染计划层、形容词向量库、8 维评分系统、10 个工程模块拆分、MVP 6 阶段开发顺序 |
| [智音通产品升级路线](08-技能迁移报告/智音通产品升级路线.md) | 智音通产品升级全景规划（含 2026-05-18 状态更新） | **顶部新增状态更新**：v0.6.0 进展（7/10 IndexTTS2 修复、5 Adapter 代码完成、端口统一）；6 项新基础设施问题；原文档：当前层→升级层、OPC 吸收、VAF 格式、10 个缺失模块、A/B 双线推进策略 |

---

## 文档关系图

```
产品方向与竞品分析 ──→ 开发进度日志 ──→ 待办修复计划
        │                    │
        ▼                    ▼
  问题记录汇总 ←────  IndexTTS2故障诊断报告
        │                    │
        ├──→ IndexTTS2修复方案详细分析
        │
        ├──→ 开源项目下载清单
        │
        ├──→ 产品升级路线图-VideoIntelligenceLayer
        │           │
        │           └──→ 智音通产品升级路线
        │
        └──→ 07-深度复盘/2026-05-24-项目深度复盘.md
```

---

## 快速导航

| 想了解什么 | 看哪篇 |
|-----------|--------|
| 项目为什么是现在这个架构 | `01-项目架构与选型/产品方向与竞品分析.md` |
| 开发做到了哪个阶段 | `02-开发流程规范/开发进度日志.md` |
| 还有哪些已知问题 | `05-问题解决方案库/问题记录汇总.md` |
| IndexTTS2 为什么总挂 | `05-问题解决方案库/IndexTTS2故障诊断报告.md` |
| 怎么验收修复是否真做好了 | `05-问题解决方案库/IndexTTS2修复方案详细分析.md` |
| 用了哪些开源项目 | `06-可复用资产/开源项目下载清单.md` |
| 下一代系统怎么设计 | `08-技能迁移报告/产品升级路线图-VideoIntelligenceLayer.md` |
| 产品终局是什么 + 当前进展 | `08-技能迁移报告/智音通产品升级路线.md` |
| 当前最紧急的修复项 | `02-开发流程规范/待办修复计划.md` |
| 项目全周期得失与经验 | `07-深度复盘/2026-05-24-项目深度复盘.md` |
| Web 版架构和 API | `../web-version/docs/智影通-结果下载与调整抽屉-工程文档.md` |
| 旧版工程文档 | `../engineering-docs/README.md` |
| 用户管理技术方案 | `../subtitle-tool-v2/docs/engineering/user-management-design.md` |
| 支付体系技术方案 | `../subtitle-tool-v2/docs/engineering/payment-system-design.md` |
| 剪映草稿导出技术方案 | `../subtitle-tool-v2/docs/engineering/jianyin-draft-export-design.md` |
| 素材搜索技术方案 | `../subtitle-tool-v2/docs/engineering/media-search-design.md` |

---

## 已知问题（v1.1.0 当前）

| ID | 问题 | 严重度 | 状态 |
|----|------|--------|------|
| F4 | bat 启动脚本端口错误 | 🔴 高 | 桌面版问题，Web 版不受影响 |
| F5 | .env 键名不匹配 | 🔴 高 | 桌面版问题，Web 版不受影响 |
| F7 | MiniMax API Key 明文存储 | 🔴 高 | 待修复，需迁移到环境变量 |
| SSE | EventSource 不支持自定义 Header | 🟡 中 | 已通过 query token + 可选认证绕过 |
| SIZE | 旧 artifact size=0 | 🟡 中 | 已回填历史数据，executor 已修复 |
| SPEAKER | 说话人识别服务未启动 | 🟢 低 | 小内存服务器约束，暂不启动 |
| AUTH-TOKEN | auth_token 旧表残留 | 🟢 低 | JWT 上线后不再使用，待清理 |
| SCHEMA | schema.sql 迁移标记后内容被跳过 | 🟡 中 | 已修复（sms_verification/wechat_oauth_state 移到标记前） |

---

## 代码规模统计（v1.1.0）

| 目录 | 文件数 | 说明 |
|------|--------|------|
| src/api/v1/ | 8 .py | auth + admin + files + jobs + media_search + video_url + jianyin_export + __init__ |
| src/components/ | 31 .tsx | 18 核心组件 + 11 reserve 组件 + 1 测试 + DubbingPanel |
| src/pages/ | 11 .tsx | Home + Workspace + LoginPage + AdminPage + 7 其他 |
| src/services/ | 29 | 25 TS 服务 + 2 Python 服务 + 2 缓存 |
| tests/ | 14 .py | 覆盖 13 个模块 |
| experiments/ | 59 .py | 语音合成/视频合成实验脚本 |
| docs/engineering/ | 5 .md | 用户管理/支付体系/素材搜索/剪映导出/Bootstrap UI |

---

## 部署信息

| 项目 | 值 |
|------|-----|
| 服务器 | 8.148.245.29 (阿里云) |
| 域名 | awkn.cn/subtitle/ |
| Nginx 配置 | /etc/nginx/conf.d/awkn.cn.conf |
| 前端目录 | /var/www/subtitle-tool/frontend/ |
| 后端目录 | /var/www/subtitle-tool/backend/ |
| 数据库 | /var/www/subtitle-tool/backend/src/database/subtitle_tool.db |
| 权限守护 | cron 每分钟执行 /var/www/subtitle-tool/fix-permissions.sh |
| 管理员 | 10919669@qq.com |

---

*索引由 AWKN-Lab 自动生成 · 最后更新 2026-05-24*

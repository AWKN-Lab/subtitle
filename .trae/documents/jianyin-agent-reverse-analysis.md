# 剪映小助手逆向分析 & 视频字幕WEB版吸收计划

## 一、剪映小助手（jianyin_agent）项目架构总览

### 1.1 技术栈
| 层 | 技术 |
|---|---|
| 桌面壳 | Electron（nodeIntegration: true, contextIsolation: false） |
| 前端 | React 17 + React Router 5 (HashRouter) + Bootstrap 5 |
| 后端通信 | 纯 REST API（远端 `https://ts-api.fyshark.com/api`） |
| 本地存储 | localStorage（用户信息、草稿路径、Cookie） |
| 媒体处理 | fluent-ffmpeg（本地 ffmpeg 二进制） |
| 剪映草稿 | 直接操作 draft_content.json + draft_meta_info.json |

### 1.2 核心模块地图

```
jianyin_agent
├── main.js                    # Electron 主进程，注册协议 jianyingAssistant://
├── preload.js                 # 空壳，仅 log
├── src/
│   ├── App.js                 # React 入口，Navbar + 路由
│   ├── api/
│   │   ├── ApiService.js      # 全部后端 API 封装（~490行，50+ 接口）
│   │   └── LocalDataService.js# localStorage 读写封装
│   ├── nodeapi/               # ⭐ Electron 主进程核心（IPC Handler）
│   │   ├── ipcHandlers.js     # IPC 路由注册
│   │   ├── anime/             # 动漫草稿导出
│   │   │   ├── animeHandler.js
│   │   │   └── jianyin_export.js
│   │   ├── jitang/            # 鸡汤草稿导出
│   │   │   ├── jitangHandler.js
│   │   │   ├── jianyin_export.js
│   │   │   ├── rad_animations.js  # ⭐ 随机动画选择器
│   │   │   └── download.js        # ⭐ 远程草稿下载+解析
│   │   ├── drafts/            # ⭐⭐⭐ 剪映草稿核心操作库
│   │   │   ├── drafts_task.js      # 创建/读取/保存草稿
│   │   │   ├── add_text.js         # 添加字幕素材
│   │   │   ├── add_audio.js        # 添加音频素材
│   │   │   ├── add_video.js        # 添加视频/图片素材
│   │   │   ├── add_tracks.js       # 添加轨道
│   │   │   ├── add_tracks_segments.js # 添加轨道片段
│   │   │   ├── add_text_animations.js  # 文字动画
│   │   │   ├── add_video_animations.js # 视频/图片动画
│   │   │   ├── add_video_effects.js    # 视频特效
│   │   │   ├── add_keyframes_v2.js     # ⭐ 关键帧动画（Ken Burns）
│   │   │   └── data/                   # ⭐⭐ 动画/特效资源库
│   │   │       ├── texiao/             # 特效 JSON（20+ 类别）
│   │   │       ├── text/               # 文字动画 JSON（入场/出场/循环）
│   │   │       ├── video/              # 视频动画 JSON（入场/出场/组合）
│   │   │       └── zhuanchang/         # 转场动画 JSON（13+ 类别）
│   │   ├── video/
│   │   │   ├── ffmpegHandler.js   # ffmpeg 操作封装
│   │   │   └── ffmpegConfig.js    # ffmpeg 路径配置
│   │   └── scene/
│   │       └── auto_scene.js      # 自动场景（调用外部 Python）
│   └── pages/
│       └── batch/
│           ├── draftList.js          # 草稿历史列表
│           ├── ExportJianyinModal.js # 导出选项弹窗
│           └── SetJianYinPathModal.js# 剪映路径设置
└── jianyin/template/              # 草稿模板文件
    ├── draft_content.json         # 空白草稿结构
    ├── draft_meta_info.json       # 草稿元信息
    ├── attachment_pc_common.json
    └── draft_agency_config.json
```

### 1.3 核心业务流程

**流程A：鸡汤/动漫 → 剪映草稿导出**
1. 用户在扣子(Coze)笔记本中创建内容（文本+音频+图片）
2. 点击"导出剪映"→ IPC 调用 `jitang-task-export-jianyin` / `anime-task-export-jianyin`
3. Handler 下载远程资源（音频 mp3、图片 png、视频 mp4）到本地 resource_data 目录
4. 用 ffmpeg 获取音频时长、图片/视频分辨率
5. 创建剪映草稿目录（复制 template → 修改 draft_meta_info）
6. 往 draft_content.json 中添加：音频轨道 + 字幕轨道 + 图片/视频轨道 + 特效轨道
7. 随机选择入场/出场/循环动画和特效
8. 保存 JSON → 打开文件夹

**流程B：远程草稿下载**
1. 用户提供剪映草稿 URL
2. 后端 API 解析草稿 JSON
3. 下载其中所有音频/视频/图片资源到本地
4. 替换路径为 `##_draftpath_placeholder_##/` 前缀
5. 保存到本地剪映草稿目录

---

## 二、两个项目的剪映草稿模块对比

### 2.1 结构对比

| 维度 | 剪映小助手（JS/Node） | 视频字幕WEB版（Python） |
|---|---|---|
| 语言 | JavaScript (Node.js) | Python 3.10+ |
| 草稿创建 | `create_draft_file()` 复制模板 | `create_draft_file()` 复制模板 ✅ 相同 |
| 添加字幕 | `add_text()` | `add_text()` ✅ 相同 |
| 添加音频 | `add_audio()` | `add_audio()` ✅ 相同 |
| 添加视频 | `add_video()` | `add_video()` ✅ 相同 |
| 添加轨道 | `add_tracks()` | `add_new_tracks()` ✅ 相同 |
| 添加片段 | `add_tracks_segments()` | `add_new_segments()` ✅ 相同 |
| 关键帧动画 | `add_keyframes_v2()` | `keyframes.py` ✅ 已有 |
| 文字样式 | `generateStyledText()` 关键词高亮 | `styled_text.py` ✅ 已有 |
| 动画资源 | JS 文件内嵌 JSON 数据 | JSON 文件 + 懒加载缓存 ✅ 已有 |
| 特效资源 | 20+ 类别 JSON 文件 | `video_effects.json` ⚠️ 较少 |
| 转场资源 | 13+ 类别 JSON 文件 | ❌ 无 |
| 远程草稿下载 | `download.js` 完整实现 | ❌ 无 |
| ffmpeg 操作 | 本地 ffmpeg 二进制 | 后端 Python ffmpeg |
| 草稿路径占位符 | `##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##` | 相同 ✅ |

### 2.2 结论：我们的 Python 版本已经是从剪映小助手移植过来的

对比两个项目的 `add_text`、`add_audio`、`add_video`、`add_tracks`、`add_tracks_segments`、`add_keyframes_v2`/`keyframes.py`，**结构和字段完全一致**，说明我们的 `jianyin_draft` 模块已经是从剪映小助手 JS 版本翻译成 Python 的。

---

## 三、⭐ 剪映小助手有但我们还没有的能力（可吸收项）

### 3.1 🔴 高价值 — 直接可吸收

#### A. 转场动画资源库（zhuanchang/）
- **现状**：剪映小助手有 13 个转场动画 JSON（叠化、分割、光效、鼓掌、幻灯片、互动emoji、MG动画、模糊、扭曲、拍摄、运镜、自然、综艺）
- **我们**：完全没有转场能力
- **吸收方式**：将 13 个 JSON 文件整合为 `transitions.json`，新增 `add_transition()` 函数
- **价值**：让剪映导出支持转场效果，大幅提升视频专业度

#### B. 远程草稿下载与解析（download.js）
- **现状**：剪映小助手可以输入 URL → 后端解析 → 下载资源 → 重建本地草稿
- **我们**：只能本地创建草稿，不能从远程 URL 导入
- **吸收方式**：
  1. 后端新增 `/api/v1/jianyin/import-draft` 接口
  2. 实现 URL 解析 → 资源下载 → 路径替换 → 保存草稿的完整流程
  3. 前端新增"导入剪映草稿"入口
- **价值**：用户可以从剪映分享链接直接导入草稿到我们的系统

#### C. 随机动画选择器（rad_animations.js）
- **现状**：剪映小助手在导出时自动随机选择入场/出场/循环动画
- **我们**：需要用户手动指定 resource_id，或留空不用动画
- **吸收方式**：新增 `random_animations.py`，实现按类型随机选择动画
- **价值**：降低用户使用门槛，一键导出就有动画效果

#### D. 字幕按标点智能拆分（splitText in anime/jianyin_export.js）
- **现状**：剪映小助手的动漫模式会按标点拆分长字幕为多段，每段独立时间轴
- **我们**：一段字幕对应整段音频时长，长字幕显示效果差
- **吸收方式**：在 `jianyin_export.py` 中新增 `split_text_by_punctuation()` 函数
- **价值**：长字幕自动拆分，每段显示时间更合理

### 3.2 🟡 中等价值 — 可选择性吸收

#### E. 视频按字幕切片（splitVideoBySrt in ffmpegHandler.js）
- **现状**：剪映小助手可以按 SRT 字幕时间轴把视频切成片段
- **我们**：没有这个能力
- **吸收方式**：后端新增视频切片功能
- **价值**：配合剪映导出，可以把原视频按字幕切分后逐段替换

#### F. 视频按固定间隔切片（splitVideoByFixedInterval）
- **同上**，按固定秒数切片

#### G. 视频截帧（getVideoImageHandler / extractFramesFromVideoArea）
- **现状**：剪映小助手可以从视频指定位置截取一帧或区域截帧
- **我们**：没有
- **吸收方式**：后端用 ffmpeg 实现截帧
- **价值**：自动生成视频封面、缩略图

#### H. 自定义协议唤起（jianyingAssistant://）
- **现状**：剪映小助手注册了 `jianyingAssistant://` 协议，可以从浏览器直接唤起客户端并传递 drafId
- **我们**：WEB 版不需要，但如果做桌面版可以参考
- **价值**：低（WEB 版不适用）

### 3.3 🟢 低价值 — 暂不需要

#### I. 扣子(Coze)笔记本集成
- 剪映小助手深度集成了扣子 API，用于管理 Bot、命令、合集
- 我们是字幕工具，不需要

#### J. 云算力/钱包/支付系统
- 剪映小助手有完整的付费体系
- 我们暂不需要

#### K. AI 客服组件（AIKefu）
- 浮动客服按钮
- 可以后续考虑

#### L. 镜像市场/模板广场
- 社区分享功能
- 可以后续考虑

---

## 四、实施计划

### Step 1：吸收转场动画资源库
- **目标**：将 13 个转场 JSON 整合为 `transitions.json`，新增 `add_transition()` API
- **产出**：
  1. `jianyin_draft/data/transitions.json`（整合 13 个 JSON）
  2. `jianyin_draft/transitions.py`（新增 `add_transition()` 函数）
  3. `jianyin_draft/__init__.py` 导出新函数
- **验收**：能通过 `add_transition(draft_content, resource_id)` 添加转场到草稿
- **风险**：低
- **回滚**：删除新增文件即可

### Step 2：新增随机动画选择器
- **目标**：导出时自动随机选择入场/出场/循环动画和特效
- **产出**：
  1. `jianyin_draft/random_animations.py`
  2. 支持按类型（text_in/text_out/text_loop/video_in/video_out/video_loop/effect）随机选择
  3. 支持 VIP 过滤
- **验收**：调用 `random_text_animation("in")` 返回有效的 resource_id
- **风险**：低
- **回滚**：删除新增文件

### Step 3：字幕智能拆分
- **目标**：长字幕按标点拆分为多段，每段独立时间轴
- **产出**：
  1. `jianyin_draft/text_split.py`（`split_text_by_punctuation()` 函数）
  2. 修改 `jianyin_export.py` 支持拆分模式
- **验收**：一段 30 字字幕拆分为 3-4 段，每段时间按字数比例分配
- **风险**：中（时间轴精度需验证）
- **回滚**：还原 `jianyin_export.py`

### Step 4：远程草稿导入
- **目标**：支持从 URL 导入剪映草稿
- **产出**：
  1. 后端 API `/api/v1/jianyin/import-draft`
  2. 前端"导入草稿"入口
  3. 资源下载 + 路径替换逻辑
- **验收**：输入剪映分享 URL → 自动下载资源 → 生成可用的本地草稿
- **风险**：中（URL 格式可能变化、资源下载可能失败）
- **回滚**：删除新增 API 和前端入口

### Step 5：视频切片与截帧（可选）
- **目标**：按字幕/固定间隔切片视频，截取指定帧
- **产出**：
  1. 后端视频处理 API
  2. ffmpeg 封装函数
- **验收**：输入视频+字幕 → 输出切片视频列表
- **风险**：低
- **回滚**：删除新增 API

---

## 五、关键发现：剪映草稿 JSON 结构核心字段

从 `draft_content.json` 模板和代码中提取的关键结构：

```
draft_content.json
├── canvas_config: { width, height, ratio }
├── fps: 30.0
├── materials:
│   ├── audios[]       # 音频素材
│   ├── videos[]       # 视频/图片素材
│   ├── texts[]        # 字幕素材
│   ├── material_animations[]  # 动画（文字/视频共用）
│   ├── video_effects[]        # 特效
│   ├── canvases[]             # 画布背景
│   ├── speeds[]               # 速度
│   └── sound_channel_mappings[] # 声道映射
├── keyframes:
│   └── videos[]       # 关键帧数据
└── tracks[]           # 轨道
    ├── type: "video" | "audio" | "text" | "effect"
    └── segments[]     # 片段
        ├── material_id    # 关联素材 ID
        ├── target_timerange: { start, duration }  # 时间轴位置（微秒）
        ├── source_timerange: { start, duration }   # 源素材范围
        ├── clip: { transform, scale, rotation, alpha }
        ├── extra_material_refs[]  # 关联动画/特效 ID
        └── keyframe_refs[]        # 关联关键帧 ID
```

**路径占位符**：`##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##`
- 剪映打开草稿时会自动替换为草稿目录的实际路径
- 所有素材的 path 字段都使用此占位符作为相对路径前缀

**时间单位**：微秒（1秒 = 1,000,000 微秒）

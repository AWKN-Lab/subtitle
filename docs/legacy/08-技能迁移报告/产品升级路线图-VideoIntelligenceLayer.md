好，继续。
我把下一步收成一份**可直接执行的验收与修复顺序**，目标是：**先确认哪些真修好了，再把 TTS2、多说话人、合并输出这条主链路跑通。**

# 一、当前总判断

你现在有四类问题：

| 类型                          | 状态                 | 处理优先级 |
| --------------------------- | ------------------ | ----: |
| IndexTTS2 服务                | 明确未闭环              |    P0 |
| Git / pyannote / Argos 基础设施 | 明确有遗留              | P0/P1 |
| P0/P1/闭环修复项                 | 报告显示已修复，但未验收       |    P1 |
| P2 代码质量                     | 已修复一部分，遗留 26 处 any |    P3 |

报告里已经写明：IndexTTS2 仍持续出现 clone 超时、synthesize 无响应、89 字节错误文件、服务崩溃；同时 P0/P1/闭环/P2 多项被标记为已修复，但基础设施还有 Git 损坏、pyannote Mock、Argos 依赖等未处理项。

---

# 二、第一步：先做“修复真实性验收”

## 目标

不要继续堆修复。
先确认这 25 项所谓“已修复”是否真的通过。

## 验收输出

生成一个文件：

```text
docs/repair-verification-report.md
```

内容按这个格式：

```md
# AWKN-Lab 修复验收报告

## 1. 基础设施验收

| 项目 | 命令 | 结果 | 结论 | 日志 |
|---|---|---|---|---|

## 2. P0 验收

| 编号 | 问题 | 测试方式 | 实际结果 | 结论 |
|---|---|---|---|---|

## 3. P1 验收

...

## 4. 闭环链路验收

...

## 5. 阻塞项

...

## 6. 下一步修复优先级

...
```

---

# 三、第二步：基础设施先验收

## 1、Git 仓库

报告里写了 `.git/objects/pack/` index 损坏，影响 `git log/status/diff`，优先级高。

先执行：

```bash
git status
git log --oneline -5
git diff --stat
git fsck --full
```

### 判断标准

| 结果                       | 处理                    |
| ------------------------ | --------------------- |
| 全部正常                     | 继续验收代码                |
| `git status/log/diff` 报错 | 先修 Git                |
| `git fsck` 有坏对象          | 备份当前目录，再重建仓库或重新 clone |

### Git 修复建议

先备份：

```bash
cd C:\Users\10919\Desktop\AWKN-Lab\视频字幕
xcopy subtitle-tool-v2 subtitle-tool-v2-backup /E /I /H
```

然后尝试：

```bash
git fsck --full
git gc --prune=now
git repack -a -d
```

如果仍失败，建议：

```text
1. 新 clone 一份干净仓库
2. 把当前工作区 src / electron / src-tauri / scripts / docs 等改动复制进去
3. 用文件对比工具确认差异
4. 重新建立可审计仓库
```

这个必须先做。否则你不知道 25 项修复到底改了哪些文件。

---

## 2、pyannote

报告明确写了：`pyannote 模型未下载，speaker_diarization.py 运行在 Mock 模式`。

这会直接影响你的核心难题：

```text
自动识别多个说话人
给每条字幕绑定 speaker_id
每个 speaker 自动提取参考音频
每个 speaker 分别克隆配音
```

### 验收命令

准备一个双人/多人音频：

```bash
python speaker_diarization.py --input test_multi_speaker.wav --output output/diarization_test.json
```

### 必须满足

```text
1. 日志不能出现 Mock / fallback / dummy speaker
2. 输出至少 speaker_0、speaker_1
3. 每个 speaker 有 start/end 时间段
4. 输出 JSON 能被 DubbingPanel 或后续脚本读取
```

### 输出示例

```json
{
  "speakers": [
    {
      "speaker_id": "speaker_0",
      "segments": [
        { "start": 1.24, "end": 4.82 }
      ]
    },
    {
      "speaker_id": "speaker_1",
      "segments": [
        { "start": 5.10, "end": 8.31 }
      ]
    }
  ]
}
```

如果 pyannote 还在 Mock 模式，多人配音链路暂时只能算 UI 层跑通，不能算产品能力跑通。

---

## 3、Argos 翻译

报告里写了：Argos 翻译有网络依赖，离线环境不可用。

先验：

```bash
python test_argos_offline.py
```

如果没有测试脚本，就让 AI 编程助手补一个最小测试：

```python
import argostranslate.package
import argostranslate.translate

print(argostranslate.translate.translate("hello", "en", "zh"))
```

### 判断标准

| 结果      | 结论          |
| ------- | ----------- |
| 离线可翻译   | 本地翻译闭环成立    |
| 需要联网下载包 | 离线闭环不成立     |
| 报模型缺失   | 需要内置语言包安装流程 |

---

# 四、第三步：验 P0 已修复项

报告里 P0 有 5 项，均标记已修复。
现在逐项验收。

## P0-1：Base64 大文件栈溢出

### 测试

导入 300MB-500MB 视频，执行：

```text
视频导入 → 音频提取 → 字幕识别准备
```

### 通过标准

```text
1. 控制台没有 Maximum call stack size exceeded
2. 页面不卡死
3. 任务能继续进入下一阶段
```

---

## P0-2：OneClickPage 闭包引用错误

### 测试

```text
导入视频
执行一键转写
执行字幕翻译
导出字幕
检查导出字幕是否包含翻译内容
```

### 通过标准

```text
UI 里看到的 translatedText
导出文件里也存在
```

---

## P0-3：openExternal URL 校验

### 测试输入

```js
openExternal("javascript:alert(1)")
openExternal("file:///C:/Windows/System32/calc.exe")
openExternal("https://example.com")
```

### 通过标准

```text
javascript: 拒绝
file: 拒绝
https: 允许
```

---

## P0-4：轮询循环卸载清理

### 测试

```text
打开 DubbingPanel
启动轮询任务
任务未完成时切换页面 / 关闭面板
观察控制台
```

### 通过标准

```text
1. 没有 setState on unmounted component
2. 轮询停止
3. 不再继续请求后端
```

---

## P0-5：localStorage 坏数据白屏

### 测试

在控制台写入坏 JSON：

```js
localStorage.setItem("workspace-state", "{bad json")
location.reload()
```

### 通过标准

```text
1. 页面不白屏
2. 损坏数据被清除
3. 控制台有可读错误日志
```

---

# 五、第四步：验闭环修复

报告里闭环测试修复了 3 项：DubbingPanel 到 Workspace 导出断连、扩展名硬编码、非 Tauri 环境音频提取降级。

## 1、DubbingPanel → Workspace

### 测试

```text
生成一段配音
点击完成 / 导出
回到 Workspace
检查 Workspace 是否拿到配音结果
```

### 必须拿到

```text
1. dubbing audio path
2. subtitle path
3. source video path
4. output video path
5. task status
```

---

## 2、扩展名

### 测试

分别输入：

```text
test.mp4
test.mov
test.mkv
```

### 通过标准

```text
1. 不再硬编码 .mp3
2. 输出扩展名符合导出目标
3. UI 文案和真实文件一致
```

---

## 3、非 Tauri 环境降级

### 测试

在 Electron 环境执行：

```text
音频提取
视频转字幕
配音合成
```

### 通过标准

```text
1. 不调用不存在的 Tauri invoke
2. 能走 Electron / ffmpeg 降级逻辑
3. 失败时给明确错误
```

---

# 六、第五步：修 IndexTTS2 主阻塞

这一块已经明确未闭环。

## 最小修复目标

```text
/synthesize 不再返回音频流
改为返回 JSON audio_path
```

### 服务端返回

```json
{
  "success": true,
  "job_id": "dialogue_001",
  "segment_id": "d02",
  "speaker_id": "hutao",
  "audio_path": "C:/.../output/tts/dialogue_001/d02_hutao.wav",
  "file_size": 192421,
  "duration": 4.13,
  "elapsed_ms": 182000
}
```

## 必须加 5 个保护

```text
1. 全局 tts_lock，同一时间只允许一个 IndexTTS2 infer
2. asyncio.to_thread 或同步接口，避免堵住 FastAPI event loop
3. wav 文件校验：存在、大小 > 1KB、wave 可读、duration > 0
4. manifest.json 记录每段状态
5. 客户端禁止把 response.content 直接写成 wav
```

## 验收

```text
d01 已成功，跳过
d02-d11 逐段续跑
每段返回 audio_path
不再出现 89 字节 wav
最终合并 dialogue_merged.wav
```

---

# 七、第六步：修多人配音前置链路

这一块和 IndexTTS2 是上下游关系。

## 必须跑通的链路

```text
视频输入
  ↓
音频提取
  ↓
pyannote 真实 diarization
  ↓
字幕段绑定 speaker_id
  ↓
extract_audio_segment 提取每个 speaker 的 reference.wav
  ↓
每个 speaker 绑定 reference_audio
  ↓
IndexTTS2 按 speaker 分别合成
  ↓
按时间线合并
```

## 重点检查

### 1、`extract_audio_segment`

你之前报过：

```text
Command extract_audio_segment not found
```

这个必须验。

### 2、speaker reference

每个 speaker 必须有：

```json
{
  "speaker_id": "speaker_0",
  "reference_audio": "C:/.../speaker_0_ref.wav",
  "duration": 12.3
}
```

### 3、字幕绑定 speaker

每条字幕必须有：

```json
{
  "id": "seg_001",
  "start": 1.2,
  "end": 3.8,
  "speaker_id": "speaker_0",
  "translated_text": "..."
}
```

没有 `speaker_id`，后面只能乱配音。

---

# 八、给 AI 编程助手的继续执行任务包

直接复制给它：

```text
请继续处理 AWKN-Lab / subtitle-tool-v2 项目。当前不要新增功能，先做修复真实性验收与主链路闭环。

一、读取 docs/问题记录汇总(2).md，按其中标记的“已修复”和“未处理”建立验收清单。

二、先验基础设施：
1. 执行 git status、git log --oneline -5、git diff --stat、git fsck --full。
2. 如果 Git 仓库损坏，停止代码验收，输出 Git 修复方案。
3. 检查 pyannote 是否真实加载模型，speaker_diarization.py 不允许 Mock 模式冒充成功。
4. 检查 Argos 离线翻译是否可用。

三、验收 P0：
1. Base64 大文件转换，用 300MB-500MB 视频测试。
2. OneClickPage 翻译结果导出，确认 translatedText 不丢。
3. openExternal URL 白名单，javascript: 和 file: 必须拒绝。
4. DubbingPanel 轮询卸载清理，切页后不得 setState。
5. localStorage 坏 JSON 不得白屏。

四、验收闭环：
1. DubbingPanel 生成结果必须传到 Workspace。
2. 输出扩展名不得硬编码 .mp3。
3. Electron 非 Tauri 环境音频提取必须走降级逻辑。

五、修 IndexTTS2：
1. indextts_api.py 的 /synthesize 不再使用 StreamingResponse。
2. /synthesize 返回 JSON：success、job_id、segment_id、speaker_id、audio_path、file_size、duration、elapsed_ms、error。
3. 增加全局 tts_lock，IndexTTS2 推理并发数固定为 1。
4. tts_engine.infer 使用 asyncio.to_thread 或改同步接口。
5. 合成完成后校验 wav：存在、大小 > 1024、wave 可读、duration > 0。
6. 客户端禁止把 response.content 直接写入 wav，避免 89 字节 JSON 错误文件。
7. 增加 manifest.json，支持 d02-d11 失败段续跑，d01 成功段跳过。
8. 增加 /status 健康检查。

六、修多人配音前置：
1. 确认 Tauri/Electron 中存在 extract_audio_segment。
2. 如果不存在，补命令并注册。
3. 用 ffmpeg 提取 speaker reference：mono、16000Hz、pcm_s16le。
4. 确认每个 speaker 有 reference_audio。
5. 确认每条字幕有 speaker_id。
6. DubbingPanel 合成 IndexTTS2 时必须串行，不允许 Promise.all 并发。

七、输出 docs/repair-verification-report.md：
每项必须包含：
- 测试命令
- 测试输入
- 实际结果
- 日志位置
- 结论：通过 / 失败 / 未验证 / 阻塞
- 下一步修复建议
```

---

# 九、你自己看结果时，只看这 10 个验收点

不要被“修了 25 项”带偏。
你只看这 10 个：

```text
1. git status 能不能跑
2. d02 能不能合成
3. d02 返回的是 audio_path 还是 wav 流
4. 有没有再生成 89 字节 wav
5. d01 能不能跳过，d02-d11 能不能续跑
6. /status 能不能返回 busy / ready
7. pyannote 是否退出 Mock 模式
8. extract_audio_segment 是否存在
9. 每条字幕是否有 speaker_id
10. DubbingPanel 能不能把结果传回 Workspace
```

这 10 个过了，智音通的主链路才算站住。






我先看 OPC 仓库本身，再把它放进你“智音通/视频自动生产系统”的技术路线里判断：哪些能直接吸收，哪些只是启发，哪些需要你另建模块。

Thought for 24s

老板，你这个判断是对的，而且已经从“字幕工具”进入了自动视频生产系统的核心层。

一、OPC 值得吸收，但它解决的是“工具链编排”，还没到你的终局

OPC 这个仓库本身定位是“一人公司系列教程”，opc-cli 里明确写了多引擎 TTS、ASR、AI 图片生成、视频剪辑等能力；README 里写到 TTS 支持 edge-tts 和 Qwen，本地 ASR 基于 Qwen3-ASR/Forced Alignment，能生成 SRT/ASS 卡拉 OK 字幕，并支持 Linux CUDA、macOS MLX 的跨平台命令一致性。

它对你的价值主要有三块：

CLI 技能包形态：把 TTS、ASR、Cut、Image、Prompt KG 变成一套可被 Agent 调用的命令。
ASR + Forced Alignment：字词级时间戳，适合做精准剪辑、删废词、卡拉 OK 字幕。
可恢复 Pipeline：它的 ASR 分成 ASR/Forced Alignment、Sentence Breaking、CSV Fix、Render 四阶段，中间文件可保存，可从任意阶段恢复。

但它目前更像一个创作者工具链样板。
你的目标更大：让系统理解视频内容，再自动决定怎么切、怎么标、怎么配声、怎么上 B-roll、怎么加视觉特效、怎么进入渲染系统。

二、你的关键判断：单靠语义切割不够

你说的这句话很重要：

语义识别切割 + 视觉识别切割 + 形容词向量化，才能做到切片打标精准。

这条路是对的。

单纯 ASR 切割只能知道：

他说了什么
哪几个字在几秒出现
哪些废词可以删

但自动视频生产还需要知道：

画面正在发生什么
这个画面是什么情绪
这个片段适合什么节奏
该补什么 B-roll
该用什么视觉特效
这段文案在整个视频框架里承担什么作用

所以你的系统应该从“音频字幕工具”升级为：

声画双塔理解 + 剪辑决策 + 渲染指令生成系统。

三、建议你把系统分成 5 层
1、音频文本塔：理解“说了什么”

这一层吸收 OPC / Qwen3-ASR 的能力。

OPC 的 ASR pipeline 已经有：ASR + Forced Alignment、断句、CSV 修正、渲染 SRT/ASS，中间文件还能恢复执行。
Qwen3-ASR 官方资料也明确提到 Qwen3-ForcedAligner-0.6B 能做词、句子、段落等粒度的时间戳预测，并支持 11 种语言、最长 300 秒语音对齐。

这一层输出：

{
  "segment_id": "seg_001",
  "start": 12.34,
  "end": 18.92,
  "text": "今天我想讲一个很多人忽略的问题",
  "words": [
    { "text": "今天", "start": 12.34, "end": 12.72 },
    { "text": "我想", "start": 12.73, "end": 13.02 }
  ],
  "semantic_role": "开场钩子",
  "keywords": ["问题", "忽略"],
  "filler_words": []
}

它解决：

精准字幕
废词删除
字词级剪辑
卡拉 OK 字幕
文案结构识别
2、视觉理解塔：理解“画面是什么”

这一层不能只靠 ASR。
要接视觉模型，比如 Qwen-VL、InternVL、Gemini Vision、GLM-4.5V、Florence-2、CLIP/SigLIP 这类能力。

每 1-3 秒抽帧，识别：

主体：人、物、场景
动作：讲解、展示、走路、操作、沉默
画面质量：清晰、模糊、抖动、空镜
情绪：紧张、温暖、专业、压抑、治愈
镜头类型：近景、中景、特写、俯拍、横移
可用性：主画面 / B-roll / 废片 / 转场素材

输出：

{
  "shot_id": "shot_008",
  "start": 12.00,
  "end": 19.00,
  "objects": ["speaker", "desk", "laptop"],
  "scene": "indoor_office",
  "action": "talking_head",
  "camera": "medium_close_up",
  "visual_quality": 0.82,
  "emotion": ["serious", "focused"],
  "usable_as": ["main_talk", "explain_segment"]
}

它解决：

画面切点
镜头可用性
B-roll 匹配
画面情绪识别
自动选素材
3、形容词向量层：把“感觉”变成可计算标签

你提到“形容词向量化”，这个非常关键。

因为视频质感很多时候不是名词决定的，是形容词决定的：

高级
克制
温暖
紧张
治愈
专业
松弛
有冲突
有压迫感
有科技感
有生活感

这些词如果只当标签，系统无法精准匹配。
要把它们变成向量，用来连接三件事：

文案情绪
画面风格
渲染特效

例如：

{
  "adjective_vector": {
    "professional": 0.86,
    "warm": 0.22,
    "dramatic": 0.41,
    "premium": 0.78,
    "urgent": 0.35,
    "healing": 0.08
  }
}

然后系统可以自动判断：

专业感高 → 字幕用稳重样式
紧张感高 → 节奏加快、鼓点增强
温暖感高 → 色温偏暖、B-roll 选生活场景
高级感高 → 少动效、大留白、慢转场

这一层是你系统区别于“电子垃圾自动剪辑”的关键。

4、声画融合层：决定“怎么切”

这一层把文本塔和视觉塔合并。

核心不是按固定时长切片，而是按三类边界切：

语义边界：一句话讲完、观点转折、案例开始
视觉边界：镜头变化、画面失焦、动作结束
节奏边界：停顿、重音、废词、情绪变化

融合后输出：

{
  "clip_id": "clip_001",
  "start": 12.34,
  "end": 18.92,
  "cut_reason": ["semantic_complete", "visual_stable", "good_pacing"],
  "content_role": "痛点提出",
  "visual_role": "main_talking_head",
  "emotion": "serious",
  "score": 0.91,
  "recommended_action": {
    "keep": true,
    "remove_fillers": true,
    "add_broll": true,
    "broll_query": "office worker frustrated with software workflow",
    "caption_style": "professional_emphasis"
  }
}

这才是真正能送进渲染系统的结构化资产。

5、渲染指令层：把理解结果变成视频工程

最后输出给你的渲染系统：

{
  "timeline": [
    {
      "type": "main_video",
      "source": "input.mp4",
      "start": 12.34,
      "end": 18.92,
      "track": "V1"
    },
    {
      "type": "broll",
      "query": "AI workflow dashboard close-up",
      "start": 14.10,
      "end": 17.80,
      "track": "V2",
      "blend": "cutaway"
    },
    {
      "type": "caption",
      "text": "很多视频失败，不是内容不够，而是声画没有同步",
      "start": 12.40,
      "end": 16.80,
      "style": "premium_bold"
    },
    {
      "type": "effect",
      "name": "keyword_highlight",
      "target": "声画同步",
      "intensity": 0.72
    }
  ]
}

你的系统最终不该只导出字幕或音频。
应该导出：

剪辑决策 JSON
字幕 SRT/ASS
音频轨
B-roll 搜索词
视觉特效指令
渲染工程文件
四、OPC 应该怎么吸收进智音通
1、先吸收 CLI 技能包设计

OPC 的 SKILL.md 明确把 TTS、ASR、字幕、图片生成、Prompt KG、视频剪辑等写成可触发的 AI 创作工具链，适合被 Agent 调用。

你可以照这个思路做：

zyt asr
zyt tts
zyt diarize
zyt align
zyt cut
zyt tag
zyt render-plan
zyt export

每个命令都能被 Claude Code / Codex / TRAE / WorkBuddy 调用。

2、吸收 ASR 四阶段 Pipeline

OPC 的 ASR 有四阶段：

ASR + Forced Alignment
Sentence Breaking
CSV Fix
Pre-render validation
Render

而且它强调每阶段保存中间文件，可从任意阶段恢复。

你应该升级成：

Stage 1：音频抽取
Stage 2：ASR + 字词级时间戳
Stage 3：说话人识别
Stage 4：语义切片
Stage 5：视觉切片
Stage 6：声画融合
Stage 7：切片打标
Stage 8：B-roll / 特效规划
Stage 9：TTS / 配音 / 声画同步
Stage 10：渲染工程输出
3、吸收 Cut 命令思路

OPC 的 SKILL.md 里写了 Cut 命令基于 ASR 字词级时间戳做视频剪辑，并可启动剪辑 Web 界面。

你可以先做一个轻量版：

删除废词：
然后、那个、呃、嗯、就是说、对吧

删除长停顿：
silence > 700ms

保留重音句：
关键词 + 音量峰值 + 语义角色

输出：

{
  "remove_ranges": [
    { "start": 22.14, "end": 22.48, "reason": "filler_word: 然后" },
    { "start": 39.20, "end": 40.10, "reason": "long_silence" }
  ]
}
五、你的系统要补 OPC 没有覆盖的 4 个核心模块
1、视觉切割模型

输入视频帧，输出 shot/scene/action/emotion。

最小可行方案：

每 1 秒抽帧
用视觉模型生成 caption
用 CLIP/SigLIP 向量化
聚类相似帧
检测场景变化
输出 visual segment
2、语义结构识别

把口播内容拆成：

开场钩子
背景铺垫
痛点提出
观点判断
案例解释
方法步骤
结论收束
行动引导
3、形容词向量库

建立一套视频风格词表：

专业、温暖、高级、紧张、克制、科技、生活、冲突、治愈、热血、冷静、压迫、松弛

每个词都映射到：

字幕样式
B-roll 类型
色彩倾向
节奏强度
转场方式
音乐类型
特效强度
4、渲染计划生成器

把分析结果转成你的渲染系统能吃的 JSON。

这一步决定最终是否自动化。

六、建议你现在定一个新模块：Video Intelligence Layer

智音通现在可以分两条线：

A 线：语音配音线
ASR → 翻译 → TTS → 多人配音 → 合并 → 烧录

B 线：视频智能生产线
ASR → 视觉理解 → 双塔切片 → 标签生成 → B-roll → 特效 → 渲染计划

你刚刚说的东西，属于 B 线。

模块名建议：

Video Intelligence Layer
视频智能理解层

下面分 6 个子模块：

1. AudioTextAnalyzer：语音文本分析
2. VisualAnalyzer：视觉理解
3. SemanticSegmenter：语义切片
4. VisualSegmenter：视觉切片
5. ClipTagger：切片打标
6. RenderPlanner：渲染计划生成
七、给 AI 编程助手的任务包

你可以直接给它：

请调研并吸收 xiaotianfotos/OPC 的 opc-cli 设计，但不要直接照搬。目标是为智音通新增 Video Intelligence Layer，用于自动化视频切片、打标、B-roll 匹配和渲染计划生成。

一、先阅读 OPC 的 opc-cli：
1. README.md
2. SKILL.md
3. scripts/opc.py
4. ASR pipeline 相关代码
5. Cut 相关代码
6. TTS qwen / edge-tts 相关代码

二、输出吸收报告：
1. OPC 可直接借鉴的架构点
2. OPC 不适合直接迁移的部分
3. 对智音通当前 TTS/ASR/剪辑链路的启发
4. 是否可作为外部 CLI 调用，而非直接集成代码

三、为智音通设计 Video Intelligence Layer：
1. AudioTextAnalyzer：基于 ASR + 字词级时间戳
2. VisualAnalyzer：抽帧 + 视觉模型识别
3. SemanticSegmenter：按语义结构切片
4. VisualSegmenter：按画面变化切片
5. FusionSegmenter：融合语义边界、视觉边界、节奏边界
6. ClipTagger：输出主题、情绪、风格、可用性、B-roll需求
7. RenderPlanner：生成渲染 JSON

四、定义核心数据结构：
1. TranscriptSegment
2. WordTimestamp
3. VisualShot
4. ClipSegment
5. AdjectiveVector
6. BrollRequest
7. RenderPlan

五、先做 MVP：
1. 输入一个口播视频
2. 抽取音频
3. ASR 得到字词级时间戳
4. 每 1 秒抽帧
5. 用视觉模型给每帧生成描述
6. 语义切片
7. 视觉切片
8. 融合成 clip_segments.json
9. 给每个切片打标签
10. 输出 render_plan.json

六、验收标准：
1. 能删除“然后、那个、嗯、呃”等废词并保留时间线
2. 能识别开场、痛点、方法、案例、结论等文案结构
3. 能识别画面主体、动作、场景、镜头类型
4. 能给每个切片输出情绪和风格标签
5. 能生成 B-roll 搜索词
6. 能输出可被视频渲染系统消费的 render_plan.json
八、我的判断

OPC 对你最有价值的地方不是 Qwen3-TTS 本身。
最有价值的是这三个：

1. 把能力封装成 CLI 技能包
2. 把 ASR 做成可恢复 Pipeline
3. 把字词级时间戳接到 Cut 剪辑

你的下一代系统要走：

ASR 时间戳
+ 语义结构识别
+ 视觉理解
+ 形容词向量化
+ B-roll 规划
+ 渲染 JSON

这条路才会把智音通从“字幕配音工具”推到“自动视频生产系统”。

一句话定方向：

智音通的终局，不是把视频翻译出来，而是把素材理解成可计算、可编辑、可渲染的生产资产。





老板，还有，而且我建议你从现在开始把它分成 **三条主线**：

> **一条修智音通当前产品闭环；一条吸收 OPC 的技能包能力；一条升级成“自动视频生产系统”。**

OPC 目前已经确认有价值：它是 Apache-2.0 开源仓库，`opc-cli` 里有 TTS、ASR、Qwen3-TTS、edge-tts、Qwen3-ASR、Forced Alignment、SRT/ASS 输出、四阶段 ASR Pipeline，并且每阶段保存中间文件、支持从指定阶段恢复。([GitHub][1])

# 一、还缺一个“视频理解标准格式”

你现在最大的问题，已经从“能不能识别字幕”升级成：

```text
识别出来的内容，如何变成后续系统可用的生产资产？
```

所以要定义一个统一中间格式，建议叫：

```text
VAF：Video Asset Format
视频资产中间格式
```

它要统一承载：

1. 原视频信息；
2. 音频信息；
3. 字词级时间戳；
4. 说话人；
5. 语义切片；
6. 视觉切片；
7. 镜头标签；
8. 情绪标签；
9. 风格标签；
10. B-roll 需求；
11. 字幕样式；
12. 配音配置；
13. 渲染指令。

最小结构：

```json
{
  "video_id": "job_001",
  "source": "input.mp4",
  "clips": [
    {
      "clip_id": "clip_001",
      "start": 12.34,
      "end": 18.92,
      "text": "这段讲的是用户痛点",
      "speaker_id": "speaker_0",
      "semantic_role": "痛点提出",
      "visual_role": "口播主镜头",
      "emotion_tags": ["严肃", "克制"],
      "style_tags": ["专业", "高信任"],
      "adjective_vector": {
        "professional": 0.91,
        "warm": 0.22,
        "urgent": 0.48,
        "premium": 0.76
      },
      "broll": {
        "need": true,
        "query": "办公场景中用户面对复杂软件流程感到困惑",
        "placement": "cover_middle"
      },
      "render_actions": [
        {
          "type": "caption_keyword_highlight",
          "target": "用户痛点"
        }
      ]
    }
  ]
}
```

没有这个格式，后面每个模块都会各说各话。

---

# 二、还缺一个“切片评分系统”

自动切片不能只靠模型感觉。
每个片段要有分数。

建议每个切片打 6 个分：

```text
1. 语义完整度
2. 信息密度
3. 画面可用度
4. 声音清晰度
5. 情绪强度
6. 传播价值
```

示例：

```json
{
  "clip_id": "clip_003",
  "scores": {
    "semantic_completeness": 0.86,
    "information_density": 0.79,
    "visual_quality": 0.72,
    "audio_clarity": 0.91,
    "emotion_strength": 0.64,
    "viral_potential": 0.58
  },
  "decision": "keep",
  "reason": ["观点完整", "声音清楚", "画面稳定"]
}
```

这样系统才能判断：

```text
保留
删除
压缩
补 B-roll
加字幕强调
加转场
做短视频切片
```

否则自动化剪辑一定会变成“剪得很勤快，但没价值”。

---

# 三、还缺一个“文案框架识别器”

你说“声画同步和文案框架、视觉特效、B-roll 一起”，这里必须做文案结构识别。

口播视频不能只分句，要识别每句话在整条视频里的作用。

建议固定 10 类：

```text
1. 开场钩子
2. 背景铺垫
3. 痛点提出
4. 核心判断
5. 原因解释
6. 案例证明
7. 方法步骤
8. 风险提醒
9. 结论收束
10. 行动引导
```

例如：

```json
{
  "text": "很多视频看起来很努力，但用户根本看不下去。",
  "semantic_role": "痛点提出",
  "recommended_visual": "用户快速划走视频的手机画面",
  "caption_style": "strong_warning",
  "effect": "quick_zoom"
}
```

这会直接服务你的 B-roll 和特效系统。

---

# 四、还缺一个“B-roll 资产检索层”

系统不能每次都临时想 B-roll。
你需要自己的 B-roll 资产库。

每个素材都要打标签：

```json
{
  "asset_id": "broll_0231",
  "path": "assets/broll/office/frustrated_user.mp4",
  "scene": "办公室",
  "objects": ["电脑", "员工", "屏幕"],
  "emotion": ["困惑", "焦虑"],
  "style": ["真实", "商务"],
  "usable_for": ["痛点", "效率低", "流程复杂"],
  "camera": "medium_shot",
  "duration": 4.8
}
```

然后你的 RenderPlanner 才能做：

```text
文案：用户被复杂流程卡住
  ↓
检索 B-roll：办公室 + 困惑 + 软件界面 + 中景
  ↓
插入 V2 轨道
```

这一步会决定成片有没有质感。

---

# 五、还缺一个“视觉特效规则库”

视觉特效不能随便加。
要和文案角色绑定。

建议先做一张规则表：

```text
开场钩子 → 大字标题 / 快速推近 / 节奏点
痛点提出 → 关键词高亮 / 暗色遮罩 / 短促音效
核心判断 → 居中字幕 / 背景虚化 / 停顿强调
方法步骤 → 编号动效 / 分屏 / 流程箭头
案例证明 → 数据卡片 / 图片叠层 / 时间线
结论收束 → 慢推 / 留白 / logo 或行动按钮
```

系统输出：

```json
{
  "semantic_role": "核心判断",
  "effect_plan": [
    {
      "effect": "center_title",
      "text": "声画必须同步",
      "start": 32.1,
      "end": 35.4,
      "intensity": 0.7
    }
  ]
}
```

这样特效才服务内容，不会乱炫技。

---

# 六、还缺一个“声音设计层”

现在你重点在 TTS 和克隆。
但视频生产系统里，声音不止是配音。

要拆成：

```text
1. 主人声
2. 翻译配音
3. 背景音乐
4. 环境声
5. 转场音效
6. 关键词音效
7. 音量 ducking
8. 响度标准化
```

OPC 的 Qwen3-TTS 支持情绪/风格指令、声音设计、声音克隆参数；这部分可以吸收成你的“声音设计面板”。([GitHub][2])

建议输出：

```json
{
  "audio_plan": {
    "voice": {
      "engine": "qwen_tts",
      "emotion": "认真、带歉意",
      "speaker": "Vivian"
    },
    "music": {
      "mood": "克制、专业",
      "volume": -24
    },
    "ducking": {
      "enabled": true,
      "voice_priority": true
    },
    "sfx": [
      {
        "type": "keyword_pop",
        "target": "自动化生产"
      }
    ]
  }
}
```

---

# 七、还缺一个“人审入口”

全自动是终局，MVP 必须有人审。

建议保留 5 个可编辑点：

```text
1. 字幕文本
2. 翻译文本
3. speaker 归属
4. 切片边界
5. B-roll / 特效推荐
```

界面上可以做成：

```text
左侧：视频预览
中间：时间线切片
右侧：标签 / B-roll / 特效 / 配音
底部：渲染轨道
```

用户只需要改关键点。
系统负责生成初稿，人负责最后判断。

这会让产品从“AI 玩具”变成“生产工具”。

---

# 八、还缺一个“评测集”

你现在每次修完都不知道好不好。
必须建立固定测试集。

建议准备 6 类视频：

```text
1. 单人口播
2. 双人访谈
3. 多人会议
4. 带背景音乐的视频
5. 带大量废词的口播
6. 有画面切换和 B-roll 的成片
```

每类视频固定验收：

```text
ASR 准确率
字词时间戳误差
废词删除准确率
speaker 识别准确率
切片边界合理度
B-roll 推荐相关性
渲染计划可执行率
最终视频主观评分
```

Qwen3-ASR 官方技术报告提到它包含 ASR 模型和 Forced Aligner，Forced Aligner 能做 11 种语言的文本-语音对齐，适合放入你的字词级时间戳评测链路。([arXiv][3])

---

# 九、还缺一个“任务队列与断点恢复”

OPC 这点值得学，它 ASR Pipeline 每阶段保存中间文件，并支持从指定阶段恢复。([GitHub][2])

你的系统也必须这样：

```text
job/
  01_audio_extract.json
  02_asr_raw.json
  03_words_aligned.json
  04_speaker_diarization.json
  05_semantic_segments.json
  06_visual_shots.json
  07_fusion_clips.json
  08_clip_tags.json
  09_render_plan.json
  10_output_manifest.json
```

每一步可重跑：

```text
从 ASR 重跑
从视觉分析重跑
从切片融合重跑
从渲染计划重跑
```

这和你当前 IndexTTS2 的 manifest 思路一致。
以后所有模块都要 manifest 化。

---

# 十、还缺一个“模型路由器”

你的系统会有很多模型：

```text
ASR：Qwen3-ASR / WhisperX / faster-whisper
TTS：IndexTTS2 / Qwen3-TTS / Edge TTS / Piper / CosyVoice
视觉：Qwen-VL / InternVL / Gemini / GLM-V
说话人：pyannote / ECAPA / SpeechBrain
向量：CLIP / SigLIP / bge / text-embedding
翻译：Qwen / DeepSeek / Argos / NLLB
```

需要一个 ModelRouter：

```json
{
  "task": "word_alignment",
  "preferred": "qwen3_forced_aligner",
  "fallback": ["whisperx"],
  "device": "cuda",
  "max_retry": 2
}
```

它解决：

```text
哪个任务用哪个模型
失败后怎么降级
CPU/GPU 怎么分配
本地/云端怎么切换
```

---

# 十一、下一步建议：新增一个“视频智能母文档”

你现在不要把这些内容塞进当前 TTS 修复文档。
建议单独建一份母文档：

```text
《智音通 Video Intelligence Layer 母文档》
```

结构：

```text
一、产品定位
二、终局能力
三、系统架构
四、核心数据格式 VAF
五、双塔分析流程
六、切片评分系统
七、形容词向量库
八、B-roll 资产库
九、特效规则库
十、声音设计层
十一、渲染计划 JSON
十二、MVP 开发顺序
十三、验收标准
```

---

# 十二、当前最应该做的 3 件事

## 1、继续修主链路

```text
IndexTTS2 返回 audio_path
manifest 续跑
pyannote 退出 Mock
extract_audio_segment 跑通
```

## 2、下载 OPC 做技术吸收

先跑通：

```bash
git clone https://github.com/xiaotianfotos/OPC.git
cd OPC/opc-cli
uv sync
uv run python scripts/opc.py --help
```

重点看：

```text
TTS 命令
ASR 四阶段 Pipeline
json 输出
resume-from
CSV fix
SRT/ASS 渲染
```

## 3、开新模块：Video Intelligence Layer MVP

MVP 只做 5 件事：

```text
1. ASR 字词级时间戳
2. 每秒抽帧视觉描述
3. 语义切片
4. 视觉切片
5. 输出 clip_segments.json + render_plan.json
```

---

# 十三、给你一句最终判断

现在的关键升级点是：

> **把视频从“文件”变成“可计算的生产资产”。**

一旦每个片段都有语义、画面、情绪、风格、B-roll、特效、配音、渲染指令，你的视频系统就能真正进入自动化生产。
这才会摆脱“电子垃圾式自动剪辑”。

[1]: https://github.com/xiaotianfotos/OPC "GitHub - xiaotianfotos/OPC: 一人公司系列教程 · GitHub"
[2]: https://github.com/xiaotianfotos/OPC/tree/main/opc-cli "OPC/opc-cli at main · xiaotianfotos/OPC · GitHub"
[3]: https://arxiv.org/abs/2601.21337?utm_source=chatgpt.com "Qwen3-ASR Technical Report"



老板，继续往下——现在要把这套东西从“想法”压成**工程路线图**。

# 一、总判断

智音通现在已经有两个产品层级：

## 1、当前层：视频字幕配音工具

目标是把这条链路跑稳：

```text
视频 / 音频
→ ASR 转字幕
→ 字幕翻译
→ TTS 配音
→ 多人说话人识别
→ 多人分别克隆
→ 音频合并
→ 字幕烧录
→ 输出视频
```

这一层的核心是：

> **稳定、可续跑、可定位失败。**

## 2、升级层：自动视频生产系统

目标是把素材变成可计算资产：

```text
视频素材
→ 声音理解
→ 文本理解
→ 视觉理解
→ 双塔切片
→ 切片打标
→ B-roll 匹配
→ 特效规划
→ 配音 / 字幕 / 音乐
→ 渲染计划
→ 自动成片
```

这一层的核心是：

> **理解内容，生成视频工程。**

你现在不能把两条线混在一起做。
先稳住第一层，再开第二层 MVP。

---

# 二、下一阶段系统名建议

建议把升级模块命名为：

```text
智音通 Video Intelligence Layer
视频智能理解层
```

它不要直接改动现有配音主链路，先作为独立模块输出 JSON。

## 目标输出

```text
clip_segments.json
render_plan.json
asset_tags.json
```

它先不直接渲染视频，只负责告诉系统：

```text
哪里该切
为什么切
这段讲什么
画面是什么
适合什么 B-roll
适合什么字幕样式
适合什么特效
适合什么音乐和声音处理
```

---

# 三、核心架构：双塔 + 融合 + 渲染计划

## 1、音频文本塔

负责理解“说了什么”。

### 输入

```text
原视频音频
ASR 结果
字词级时间戳
说话人结果
字幕文本
翻译文本
```

### 输出

```json
{
  "segment_id": "txt_001",
  "start": 12.34,
  "end": 18.92,
  "text": "很多视频的问题，是声画没有同步。",
  "words": [
    { "word": "很多", "start": 12.34, "end": 12.58 },
    { "word": "视频", "start": 12.59, "end": 12.83 }
  ],
  "speaker_id": "speaker_0",
  "semantic_role": "核心判断",
  "keywords": ["视频", "声画同步"],
  "filler_words": [],
  "emotion": "严肃",
  "importance_score": 0.86
}
```

### 主要能力

```text
1. 字幕识别
2. 字词级时间戳
3. 废词识别
4. 语义断句
5. 文案结构识别
6. 关键词提取
7. 情绪识别
8. 重要性评分
```

---

## 2、视觉理解塔

负责理解“画面是什么”。

### 输入

```text
视频帧
镜头切换点
画面截图
视觉模型描述
```

### 输出

```json
{
  "shot_id": "shot_001",
  "start": 12.00,
  "end": 19.00,
  "scene": "办公室",
  "objects": ["人物", "电脑", "桌面"],
  "action": "口播讲解",
  "camera": "中近景",
  "visual_quality": 0.82,
  "motion_level": 0.31,
  "style_tags": ["商务", "专业", "克制"],
  "emotion_tags": ["严肃", "专注"],
  "usable_as": ["主画面", "解释段落"]
}
```

### 主要能力

```text
1. 抽帧
2. 镜头切换检测
3. 主体识别
4. 场景识别
5. 动作识别
6. 画面质量评分
7. 镜头类型识别
8. 情绪风格识别
```

---

## 3、融合切片层

负责决定“怎么切”。

### 输入

```text
音频文本塔结果
视觉理解塔结果
停顿点
废词点
镜头切换点
语义边界
```

### 输出

```json
{
  "clip_id": "clip_001",
  "start": 12.34,
  "end": 18.92,
  "text": "很多视频的问题，是声画没有同步。",
  "cut_reason": [
    "语义完整",
    "画面稳定",
    "无废词",
    "适合作为核心判断"
  ],
  "semantic_role": "核心判断",
  "visual_role": "主口播",
  "keep_score": 0.91,
  "action": "keep",
  "need_broll": true,
  "need_effect": true
}
```

### 切片边界规则

```text
1. 语义完整优先
2. 镜头变化辅助
3. 停顿点可作为自然切口
4. 废词区间可删除
5. 画面失焦区间降低权重
6. 重音关键词附近保留
7. 情绪变化点可作为转场点
```

---

## 4、切片打标层

负责判断“这段有什么用”。

### 标签体系

```text
内容标签：
开场、痛点、判断、案例、方法、数据、总结、行动引导

画面标签：
口播、产品演示、场景空镜、人物动作、资料画面、屏幕录制

情绪标签：
严肃、温暖、紧张、兴奋、克制、治愈、压迫、松弛

风格标签：
商务、高级、科技、生活、教育、短视频感、纪录片感

生产标签：
主画面、B-roll、转场、废片、补充素材、封面候选
```

### 输出示例

```json
{
  "clip_id": "clip_001",
  "tags": {
    "content": ["核心判断"],
    "visual": ["口播", "中近景"],
    "emotion": ["严肃", "克制"],
    "style": ["商务", "专业"],
    "production": ["主画面", "需补B-roll"]
  }
}
```

---

## 5、渲染计划层

负责把理解结果变成工程指令。

### 输出

```json
{
  "render_plan_id": "plan_001",
  "timeline": [
    {
      "type": "main_video",
      "source": "input.mp4",
      "start": 12.34,
      "end": 18.92,
      "track": "V1"
    },
    {
      "type": "caption",
      "text": "很多视频的问题，是声画没有同步。",
      "start": 12.34,
      "end": 18.92,
      "style": "core_judgment_bold"
    },
    {
      "type": "broll_request",
      "query": "创作者在电脑前剪辑视频，画面专业克制",
      "start": 14.00,
      "end": 17.50,
      "track": "V2"
    },
    {
      "type": "effect",
      "name": "keyword_highlight",
      "target": "声画同步",
      "start": 15.20,
      "end": 16.80,
      "intensity": 0.7
    }
  ]
}
```

---

# 四、形容词向量库要单独做

你刚刚提到“形容词向量化”，这块值得单独设计。

## 1、为什么要做

视频审美很多时候靠形容词驱动：

```text
高级
克制
专业
温暖
紧张
热血
治愈
科技
真实
压迫
松弛
生活感
商业感
纪录片感
```

这些词要变成可计算参数。

## 2、形容词向量结构

```json
{
  "professional": 0.86,
  "premium": 0.72,
  "warm": 0.18,
  "urgent": 0.42,
  "dramatic": 0.38,
  "healing": 0.05,
  "tech": 0.66,
  "documentary": 0.31
}
```

## 3、向量如何驱动视频

| 形容词 | 字幕        | B-roll   | 特效      | 音乐      |
| --- | --------- | -------- | ------- | ------- |
| 高级  | 留白、大字、少颜色 | 商务、空间、细节 | 慢推、淡入   | 低频、克制   |
| 紧张  | 高对比、短句    | 快节奏、冲突画面 | 闪切、震动   | 鼓点、压迫   |
| 温暖  | 圆角、柔和     | 生活、人脸、光线 | 慢转场     | 木吉他、轻音乐 |
| 科技  | 网格、蓝色、线框  | 屏幕、代码、设备 | HUD、扫描线 | 电子氛围    |

这就是“视觉特效不乱加”的基础。

---

# 五、MVP 不要做太大

第一版只做 **口播视频智能切片**。

## MVP 输入

```text
一个 1-5 分钟口播视频
```

## MVP 输出

```text
1. 字幕文件
2. 字词级时间戳
3. 废词删除建议
4. 语义切片
5. 抽帧视觉描述
6. 双塔融合切片
7. clip_segments.json
8. render_plan.json
```

## MVP 不做

```text
1. 暂不做完整自动渲染
2. 暂不做复杂 B-roll 自动下载
3. 暂不做口型同步
4. 暂不做多机位复杂剪辑
5. 暂不做全自动成片发布
```

先让系统能正确“理解视频”，再进入自动渲染。

---

# 六、开发顺序

## 阶段 1：建立中间格式

### 目标

建立 `Video Asset Format`。

### 文件

```text
src/types/videoAsset.ts
src/types/renderPlan.ts
src/types/clipSegment.ts
```

### 产物

```text
video_asset.json
clip_segments.json
render_plan.json
```

---

## 阶段 2：接 ASR 字词级时间戳

### 目标

吸收 OPC 的 ASR / Forced Alignment 思路。

### 产物

```text
words_aligned.json
transcript_segments.json
```

### 验收

```text
1. 每个词都有 start/end
2. 字幕能按词级时间戳精准切
3. 能定位“然后、那个、嗯、呃”
```

---

## 阶段 3：做语义切片

### 目标

把口播拆成结构段。

### 结构标签

```text
开场钩子
痛点提出
核心判断
原因解释
案例证明
方法步骤
结论收束
行动引导
```

### 产物

```text
semantic_segments.json
```

---

## 阶段 4：做视觉切片

### 目标

每秒抽帧，生成视觉描述。

### 产物

```text
visual_shots.json
```

### 每帧描述

```text
场景
主体
动作
镜头类型
画面质量
情绪风格
可用性
```

---

## 阶段 5：双塔融合

### 目标

把语义切片和视觉切片合并成生产切片。

### 产物

```text
clip_segments.json
```

### 每个切片包含

```text
start/end
text
semantic_role
visual_role
emotion_tags
style_tags
keep_score
broll_need
effect_need
```

---

## 阶段 6：生成渲染计划

### 目标

让后续渲染系统能直接消费。

### 产物

```text
render_plan.json
```

### 内容

```text
视频轨
字幕轨
B-roll 请求
特效指令
音频处理
转场建议
```

---

# 七、数据库/文件结构建议

建议每个任务一个目录：

```text
jobs/
  job_20260504_001/
    input/
      source.mp4
    audio/
      extracted.wav
    asr/
      raw_transcript.json
      words_aligned.json
    diarization/
      speakers.json
    semantic/
      semantic_segments.json
    visual/
      frames/
      visual_shots.json
    fusion/
      clip_segments.json
    render/
      render_plan.json
    output/
      final.mp4
      subtitles.srt
    manifest.json
```

`manifest.json` 记录每一步状态：

```json
{
  "job_id": "job_20260504_001",
  "status": "processing",
  "stages": {
    "audio_extract": "success",
    "asr": "success",
    "semantic_segment": "success",
    "visual_analyze": "failed",
    "fusion": "pending",
    "render_plan": "pending"
  },
  "last_error": {
    "stage": "visual_analyze",
    "message": "视觉模型请求失败"
  }
}
```

这样所有任务都能续跑。

---

# 八、工程模块拆分

建议新增：

```text
src/services/videoIntelligence/
  audioTextAnalyzer.ts
  visualAnalyzer.ts
  semanticSegmenter.ts
  visualSegmenter.ts
  fusionSegmenter.ts
  clipTagger.ts
  renderPlanner.ts
  adjectiveVector.ts
  brollPlanner.ts
  manifestService.ts
```

每个模块只做一件事。

## 1、audioTextAnalyzer.ts

```text
输入 ASR
输出 transcript_segments + word timestamps
```

## 2、visualAnalyzer.ts

```text
抽帧
调用视觉模型
输出 visual_shots
```

## 3、semanticSegmenter.ts

```text
识别文案结构
输出 semantic_segments
```

## 4、visualSegmenter.ts

```text
按画面变化切 shot
输出 visual_segments
```

## 5、fusionSegmenter.ts

```text
融合语义边界和视觉边界
输出 clip_segments
```

## 6、clipTagger.ts

```text
给切片打标签和评分
```

## 7、renderPlanner.ts

```text
生成 render_plan.json
```

---

# 九、评分系统第一版

每个 clip 先打 8 个分：

```json
{
  "scores": {
    "semantic_completeness": 0.88,
    "information_density": 0.79,
    "visual_quality": 0.72,
    "audio_clarity": 0.91,
    "emotion_strength": 0.64,
    "style_consistency": 0.76,
    "broll_matchability": 0.83,
    "renderability": 0.87
  }
}
```

## 决策规则

```text
综合分 > 0.80：保留
0.60 - 0.80：保留但建议补 B-roll 或字幕强化
0.40 - 0.60：可压缩
< 0.40：建议删除
```

---

# 十、质量验收标准

第一版只看 10 个指标：

```text
1. 废词识别准确率
2. 字词时间戳误差
3. 语义切片完整度
4. 视觉切片合理度
5. 声画边界匹配度
6. 切片标签可用率
7. B-roll 搜索词可用率
8. 特效建议合理度
9. render_plan 可执行率
10. 人工修改次数
```

最终目标：

```text
人工只改 20% 以内
80% 初稿由系统完成
```

---

# 十一、继续给 AI 编程助手的任务包

直接丢给 Cursor / Claude Code / TRAE：

```text
请为智音通新增 Video Intelligence Layer MVP。目标不是直接自动渲染成片，而是把口播视频理解成可计算、可编辑、可渲染的生产资产。

一、建立核心类型文件：
1. src/types/videoAsset.ts
2. src/types/clipSegment.ts
3. src/types/renderPlan.ts
4. src/types/visualShot.ts
5. src/types/adjectiveVector.ts

二、定义核心数据结构：
1. VideoAsset
2. TranscriptSegment
3. WordTimestamp
4. VisualShot
5. SemanticSegment
6. ClipSegment
7. ClipScore
8. BrollRequest
9. EffectPlan
10. RenderPlan

三、新增服务目录：
src/services/videoIntelligence/

包含：
1. audioTextAnalyzer.ts
2. semanticSegmenter.ts
3. visualAnalyzer.ts
4. visualSegmenter.ts
5. fusionSegmenter.ts
6. clipTagger.ts
7. adjectiveVector.ts
8. brollPlanner.ts
9. renderPlanner.ts
10. manifestService.ts

四、MVP 流程：
1. 输入一个口播视频
2. 从现有 ASR 结果中读取字幕和词级时间戳
3. 识别废词：然后、那个、嗯、呃、就是说、对吧
4. 按语义角色切片：开场、痛点、判断、原因、案例、方法、总结、行动
5. 每 1 秒抽帧
6. 为每帧生成 visualShot，可先用 mock，再预留视觉模型接口
7. 融合 semanticSegment 和 visualShot，生成 clip_segments.json
8. 给每个 clip 打分：
   semantic_completeness、information_density、visual_quality、audio_clarity、emotion_strength、style_consistency、broll_matchability、renderability
9. 根据分数生成 keep/compress/remove/rewrite 建议
10. 生成 render_plan.json

五、输出文件目录：
jobs/{job_id}/
  asr/words_aligned.json
  semantic/semantic_segments.json
  visual/visual_shots.json
  fusion/clip_segments.json
  render/render_plan.json
  manifest.json

六、验收标准：
1. 能读取一个已有字幕 JSON
2. 能识别废词并输出 remove_ranges
3. 能生成 semantic_segments.json
4. 能生成 visual_shots.json
5. 能生成 clip_segments.json
6. 能生成 render_plan.json
7. manifest 能记录每一步 success/failed/pending
8. 任一步失败后可以从失败阶段重跑
9. 不影响当前 TTS / DubbingPanel 主链路
10. 所有新增模块有最小单元测试
```

---

# 十二、最重要的边界

当前不要让开发助手一口气做：

```text
完整自动剪辑
完整自动渲染
完整 B-roll 下载
完整特效系统
完整模型训练
```

现在只做：

```text
视频理解 JSON
切片 JSON
渲染计划 JSON
```

这一步做好，后面渲染系统、B-roll 系统、特效系统都能接。

---

# 十三、最终收口

你现在要同时推进两件事：

## A. 智音通当前主链路

```text
TTS2 服务稳定
pyannote 真实说话人识别
extract_audio_segment
多人配音
音频合并
视频烧录
```

## B. Video Intelligence Layer MVP

```text
ASR 字词级时间戳
语义切片
视觉切片
形容词向量
切片打标
渲染计划
```

一个负责**把视频处理出来**。
一个负责**把视频理解清楚**。

最终两条线会合并成：

```text
视频输入
→ 理解
→ 切片
→ 配音
→ B-roll
→ 特效
→ 渲染
→ 成片
```

这才是智音通从“字幕配音工具”走向“自动视频生产系统”的正确路线。



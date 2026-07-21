# 语音克隆能力确认与 IndexTTS 集成计划

## 一、当前项目语音克隆能力确认

### 1.1 各引擎克隆能力

| 引擎 | 声音克隆 | 中文 | 英文 | 日语 |
|------|:---:|:---:|:---:|:---:|
| **GPT-SoVITS** | ✅ 零样本克隆 | ✅ | ✅ | ✅（需手动提供参考音频） |
| **Edge TTS** | ❌ | ✅ 预设 | ✅ 预设 | ✅ 预设（Nanami/Keita） |
| **Piper TTS** | ❌ | ✅ 预设 | ✅ 预设 | ❌ 无模型 |
| **MiniMax** | ❌ | ✅ 预设 | ✅ 预设 | ⚠️ 复用中文声音 |

### 1.2 日语克隆结论

**日语克隆是支持的，但有限制：**

- ✅ GPT-SoVITS 引擎支持日语克隆（`prompt_lang: "ja"`）
- ✅ 前端 DubbingPanel 已有日语选项
- ✅ 跨语言克隆可用（中文声音→日语输出）
- ⚠️ 预置参考音频 `ja_default.wav` **文件缺失**，无法开箱即用
- ⚠️ 需用户手动提供 5-15 秒日语参考音频
- ⚠️ 默认引擎路由将日语指向 Edge TTS，需手动切换到 GPT-SoVITS
- ⚠️ Piper 无日语模型，无法作为降级方案

### 1.3 中文/英文克隆结论

**中文和英文克隆完全支持：**
- ✅ GPT-SoVITS 预置了中文角色（芙宁娜/胡桃/旁白）和英文角色
- ✅ 参考音频文件存在
- ✅ 克隆流程完整（提取参考音频→克隆→合成）

---

## 二、IndexTTS 项目评估

### 2.1 项目概况

**IndexTTS2** 是 B站（IndexTeam）开源的工业级零样本 TTS 系统，SOTA 水平。

| 维度 | 评估 |
|---|---|
| 中文 TTS 质量 | **SOTA**（WER 0.821, MOS 4.01） |
| 英文 TTS 质量 | 优秀（WER 1.606） |
| 日语支持 | ❌ **不支持** |
| 语音克隆 | 零样本，SOTA 水平（音色 MOS 4.20） |
| 情感控制 | 4种模式（参考音频/情感音频/向量/文本描述），业界领先 |
| GPU 需求 | 必须，预估 8-12GB 显存（FP16） |

### 2.2 对我们项目有用吗？

**结论：有用，但不是解决日语克隆的方案。**

| 场景 | IndexTTS 能否帮助 |
|---|---|
| 中文语音克隆质量提升 | ✅ **显著提升**，零样本克隆 MOS 4.01 vs GPT-SoVITS |
| 英文语音克隆质量提升 | ✅ 提升 |
| 情感可控配音 | ✅ **独有能力**，GPT-SoVITS 没有 |
| 日语配音/克隆 | ❌ **不支持** |
| 替代 GPT-SoVITS | ⚠️ 互补而非替代，GPT-SoVITS 微调后对特定角色还原度更高 |

### 2.3 集成方案（推荐：作为第6个 TTS 引擎）

在 `tts_api.py` 中新增 `indextts` 引擎，定位为"高质量中文语音克隆+情感可控配音"引擎：

**集成步骤：**

1. **后端集成**（tts_api.py）
   - 新增 IndexTTSState 状态管理
   - 新增 `/indextts/status` 健康检查
   - 新增 `/indextts/synthesize` 单段合成
   - 新增 `/indextts/synthesize-batch-stream` 流式批量合成
   - 新增 `/indextts/clone-voice` 克隆接口
   - 新增情感控制参数（emo_mode, emo_alpha, emo_vector, emo_text）

2. **前端集成**（ttsService.ts + DubbingPanel.tsx）
   - ttsService 新增 IndexTTS 引擎选项
   - DubbingPanel 新增情感控制面板
   - 克隆声音管理器兼容 IndexTTS

3. **引擎路由**
   - 中文/英文 + 克隆需求 → 优先 IndexTTS
   - 日语 → Edge TTS（预设）或 GPT-SoVITS（克隆）
   - 无 GPU → Piper 降级

---

## 三、当前需修复的问题（优先级高于集成 IndexTTS）

### 3.1 日语克隆缺失的参考音频

- `references/ja_default.wav` 文件不存在
- 需要录制或获取一段 5-15 秒的日语参考音频放入该路径

### 3.2 VoiceAssignmentPanel 日语声音缺失

- VoiceAssignmentPanel.tsx 的 VOICES 配置中 gptsovits 和 piper 都没有 `ja` 键
- 需要补充日语声音选项

### 3.3 引擎路由优化

- `resolve_engine("ja", "gptsovits")` 默认返回 `"edge"`
- 应该在用户选择 GPT-SoVITS 时尊重用户选择

---

## 四、执行计划

### 阶段一：修复日语克隆现有问题（优先）

| 步骤 | 内容 | 修改文件 |
|------|------|---------|
| 1 | 补充 `ja_default.wav` 参考音频（需用户提供或录制） | `references/ja_default.wav` |
| 2 | VoiceAssignmentPanel 补充日语声音选项 | `VoiceAssignmentPanel.tsx` |
| 3 | 修复引擎路由：用户选 GPT-SoVITS 时不应被覆盖为 Edge | `tts_api.py` 的 `resolve_engine` |

### 阶段二：集成 IndexTTS（后续）

| 步骤 | 内容 | 修改文件 |
|------|------|---------|
| 4 | 后端新增 IndexTTS 引擎状态管理和合成函数 | `tts_api.py` |
| 5 | 后端新增 IndexTTS API 端点 | `tts_api.py` |
| 6 | 前端 ttsService 新增 IndexTTS 支持 | `ttsService.ts` |
| 7 | 前端 DubbingPanel 新增 IndexTTS 引擎选项和情感控制 | `DubbingPanel.tsx` |
| 8 | 集成测试 | - |

### 阶段三：422 错误修复验证

| 步骤 | 内容 |
|------|------|
| 9 | 重启后端，重新测试配音流程，查看调试日志定位 422 原因 |

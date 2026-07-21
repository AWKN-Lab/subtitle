# 智音通 - 测试用例

## 版本历史

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|----------|
| v0.1.0 | 2026-05-01 | AWKN-Lab | 初始版本 |

---

## 测试范围

本测试用例覆盖智音通核心多人配音闭环功能，包含以下模块：
1. 说话人识别 (speaker_diarization)
2. TTS 合成 (tts_api)
3. 音频合并 (merge-audio)
4. 字幕绑定 (speaker-subtitle binding)

---

## 测试用例

### 模块 1: 说话人识别

#### TC-DIAR-001: 正常单说话人识别

| 字段 | 内容 |
|------|------|
| 用例ID | TC-DIAR-001 |
| 用例名称 | 正常单说话人识别 |
| 前置条件 | pyannote.audio 已安装，HF_TOKEN 已设置 |
| 输入 | 单人音频文件 (test_audio.wav) |
| 测试步骤 | 1. 调用 /diarize 接口<br>2. 传入单人音频文件<br>3. 设置 min_speakers=1, max_speakers=2 |
| 预期输出 | 返回 segments，speaker 统一为 SPEAKER_00 |
| 优先级 | P0 |
| 备注 | |

---

#### TC-DIAR-002: 正常多说话人识别

| 字段 | 内容 |
|------|------|
| 用例ID | TC-DIAR-002 |
| 用例名称 | 正常多说话人识别 |
| 前置条件 | pyannote.audio 已安装，HF_TOKEN 已设置 |
| 输入 | 双人对话音频文件 |
| 测试步骤 | 1. 调用 /diarize 接口<br>2. 传入双人对话音频<br>3. 设置 min_speakers=1, max_speakers=3 |
| 预期输出 | 返回 segments，speaker 包含 SPEAKER_00 和 SPEAKER_01 |
| 优先级 | P0 |
| 备注 | 需要准备包含两人对话的测试音频 |

---

#### TC-DIAR-003: 无 HF_TOKEN 降级

| 字段 | 内容 |
|------|------|
| 用例ID | TC-DIAR-003 |
| 用例名称 | 无 HF_TOKEN 时降级为 Mock 模式 |
| 前置条件 | HF_TOKEN 未设置或无效 |
| 输入 | 任意音频文件 |
| 测试步骤 | 1. 确保未设置 HF_TOKEN<br>2. 调用 /diarize 接口 |
| 预期输出 | 返回单一 speaker (SPEAKER_00) 的模拟数据，服务正常响应 |
| 优先级 | P1 |
| 备注 | 验证降级逻辑不影响服务可用性 |

---

#### TC-DIAR-004: 空音频文件

| 字段 | 内容 |
|------|------|
| 用例ID | TC-DIAR-004 |
| 用例名称 | 空音频文件处理 |
| 前置条件 | 无 |
| 输入 | 空文件或无效音频 |
| 测试步骤 | 1. 调用 /diarize 接口<br>2. 传入空文件 |
| 预期输出 | 返回错误码 PROCESSING_ERROR |
| 优先级 | P1 |
| 备注 | |

---

#### TC-DIAR-005: speaker 名称格式

| 字段 | 内容 |
|------|------|
| 用例ID | TC-DIAR-005 |
| 用例名称 | 验证 speaker 名称格式 |
| 前置条件 | pyannote.audio 正常工作 |
| 输入 | 多人对话音频 |
| 测试步骤 | 1. 调用 /diarize 接口<br>2. 检查返回的 speaker 字段格式 |
| 预期输出 | speaker 名称格式为 SPEAKER_XX (两位数字，如 SPEAKER_00, SPEAKER_01) |
| 优先级 | P1 |
| 备注 | 验证与前端约定的格式一致 |

---

### 模块 2: TTS 合成

#### TC-TTS-001: Edge TTS 正常合成

| 字段 | 内容 |
|------|------|
| 用例ID | TC-TTS-001 |
| 用例名称 | Edge TTS 单条合成 |
| 前置条件 | Edge TTS 可用 |
| 输入 | text="Hello world", voice="en-US-AriaNeural" |
| 测试步骤 | 1. 调用 /synthesize 接口<br>2. 设置 engine="edge"<br>3. 检查返回的 audio_path |
| 预期输出 | 返回 audio_path，文件存在且可播放 |
| 优先级 | P0 |
| 备注 | |

---

#### TC-TTS-002: Piper TTS 本地合成

| 字段 | 内容 |
|------|------|
| 用例ID | TC-TTS-002 |
| 用例名称 | Piper TTS 本地合成 |
| 前置条件 | Piper 已安装并配置 |
| 输入 | text="Hello world", voice="en_US-lessac" |
| 测试步骤 | 1. 调用 /synthesize 接口<br>2. 设置 engine="piper"<br>3. 检查返回的 audio_path |
| 预期输出 | 返回 audio_path，本地生成 |
| 优先级 | P1 |
| 备注 | |

---

#### TC-TTS-003: GPT-SoVITS 批量合成

| 字段 | 内容 |
|------|------|
| 用例ID | TC-TTS-003 |
| 用例名称 | GPT-SoVITS 批量合成 |
| 前置条件 | Index-TTS 服务运行在 localhost:9882 |
| 输入 | 5 条字幕片段，engine="gpt_sovits" |
| 测试步骤 | 1. 调用 /synthesize-batch 接口<br>2. 传入 5 条 segments<br>3. 检查所有返回 |
| 预期输出 | 返回 5 条 results，每条包含 audio_path |
| 优先级 | P0 |
| 备注 | |

---

#### TC-TTS-004: 流式批量合成

| 字段 | 内容 |
|------|------|
| 用例ID | TC-TTS-004 |
| 用例名称 | SSE 流式批量合成 |
| 前置条件 | Edge TTS 可用 |
| 输入 | 10 条字幕片段 |
| 测试步骤 | 1. 调用 /synthesize-batch-stream 接口<br>2. 检查 SSE 返回的事件流 |
| 预期输出 | 每条完成时返回事件，包含 id、status、audio_path |
| 优先级 | P1 |
| 备注 | 验证进度反馈 |

---

#### TC-TTS-005: 不同 speaker 使用不同 voice

| 字段 | 内容 |
|------|------|
| 用例ID | TC-TTS-005 |
| 用例名称 | 多 speaker 分别配音 |
| 前置条件 | 已克隆多个声音 |
| 输入 | segment: {speaker="SPEAKER_00", voice="clone_001"}, segment: {speaker="SPEAKER_01", voice="clone_002"} |
| 测试步骤 | 1. 调用 /synthesize-batch 接口<br>2. 传入不同 speaker 的 segments<br>3. 检查生成的音频 |
| 预期输出 | SPEAKER_00 使用 clone_001 的音色，SPEAKER_01 使用 clone_002 的音色 |
| 优先级 | P0 |
| 备注 | 核心功能测试 |

---

### 模块 3: 音频合并

#### TC-MERGE-001: 正常音频合并

| 字段 | 内容 |
|------|------|
| 用例ID | TC-MERGE-001 |
| 用例名称 | 正常音频合并 |
| 前置条件 | 已生成多段 TTS 音频 |
| 输入 | 3 段音频，crossfade_ms=50 |
| 测试步骤 | 1. 调用 /merge-audio 接口<br>2. 传入 3 段音频的路径和时间<br>3. 检查输出的完整音轨 |
| 预期输出 | 返回 audio_path，文件时长约等于最后一段的 end_time |
| 优先级 | P0 |
| 备注 | |

---

#### TC-MERGE-002: 带静音间隔的合并

| 字段 | 内容 |
|------|------|
| 用例ID | TC-MERGE-002 |
| 用例名称 | 带静音间隔的音频合并 |
| 前置条件 | 音频段之间有间隙 |
| 输入 | segment1: start=0, end=5, segment2: start=8, end=12 (有 3 秒间隙) |
| 测试步骤 | 1. 调用 /merge-audio 接口<br>2. 检查输出的音频 |
| 预期输出 | 5-8 秒之间有 3 秒静音 |
| 优先级 | P0 |
| 备注 | 验证时间线精确性 |

---

#### TC-MERGE-003: 交叉淡入淡出

| 字段 | 内容 |
|------|------|
| 用例ID | TC-MERGE-003 |
| 用例名称 | 50ms 交叉淡入淡出合并 |
| 前置条件 | 音频段有重叠 |
| 输入 | segment1: start=0, end=5, segment2: start=4.9, end=9 (0.1 秒重叠) |
| 测试步骤 | 1. 调用 /merge-audio 接口，设置 crossfade_ms=50<br>2. 检查输出的音频在 4.9-5.0 秒区间 |
| 预期输出 | 交叉淡入淡出平滑过渡，无爆音 |
| 优先级 | P1 |
| 备注 | |

---

#### TC-MERGE-004: 空音频列表

| 字段 | 内容 |
|------|------|
| 用例ID | TC-MERGE-004 |
| 用例名称 | 空音频列表处理 |
| 前置条件 | 无 |
| 输入 | segments=[] |
| 测试步骤 | 1. 调用 /merge-audio 接口<br>2. 传入空数组 |
| 预期输出 | 返回错误码 VALIDATION_ERROR |
| 优先级 | P1 |
| 备注 | |

---

### 模块 4: 说话人-字幕绑定

#### TC-BIND-001: 正常 speaker-subtitle 绑定

| 字段 | 内容 |
|------|------|
| 用例ID | TC-BIND-001 |
| 用例名称 | 基于时间 overlap 绑定 speaker |
| 前置条件 | 已完成说话人识别和字幕识别 |
| 输入 | subtitles: [{start: 0, end: 5, text: "Hello"}, ...], speakers: [{start: 0, end: 3, speaker: "SPEAKER_00"}, ...] |
| 测试步骤 | 1. 调用绑定算法<br>2. 检查每条字幕的 speaker_id |
| 预期输出 | 每条字幕分配到 overlap 最大的 speaker |
| 优先级 | P0 |
| 备注 | 核心算法测试 |

---

#### TC-BIND-002: 单 speaker 视频

| 字段 | 内容 |
|------|------|
| 用例ID | TC-BIND-002 |
| 用例名称 | 单 speaker 视频所有字幕绑定 SPEAKER_00 |
| 前置条件 | 单人视频 |
| 输入 | 10 条字幕，单 speaker 识别结果 |
| 测试步骤 | 1. 调用绑定算法<br>2. 检查所有字幕的 speaker_id |
| 预期输出 | 所有字幕的 speaker_id 都是 SPEAKER_00 |
| 优先级 | P0 |
| 备注 | |

---

#### TC-BIND-003: 多 speaker 交替

| 字段 | 内容 |
|------|------|
| 用例ID | TC-BIND-003 |
| 用例名称 | 两人交替对话的绑定 |
| 前置条件 | 双人对话视频 |
| 输入 | 交替的字幕段和 speaker 段 |
| 测试步骤 | 1. 调用绑定算法<br>2. 检查每条字幕的 speaker_id |
| 预期输出 | 交替绑定 SPEAKER_00 和 SPEAKER_01 |
| 优先级 | P0 |
| 备注 | |

---

### 模块 5: 参考音频提取

#### TC-REF-001: 自动提取参考音频

| 字段 | 内容 |
|------|------|
| 用例ID | TC-REF-001 |
| 用例名称 | 为每个 speaker 提取 7-12 秒参考音频 |
| 前置条件 | 已完成说话人识别 |
| 输入 | speaker: SPEAKER_00, segments: [{start:0, end:5}, {start:6, end:10}, ...] |
| 测试步骤 | 1. 调用参考音频提取逻辑<br>2. 检查输出文件 |
| 预期输出 | 生成 7-12 秒的参考音频文件 |
| 优先级 | P0 |
| 备注 | 参考 SoniTranslate 的选择逻辑 |

---

#### TC-REF-002: 跳过前 4 段

| 字段 | 内容 |
|------|------|
| 用例ID | TC-REF-002 |
| 用例名称 | 跳过前 4 个 segment 的不稳定部分 |
| 前置条件 | speaker 有 10+ 个 segments |
| 输入 | speaker: SPEAKER_00, segments: [...10+ segments...] |
| 测试步骤 | 1. 调用参考音频提取逻辑<br>2. 检查选择的 segment |
| 预期输出 | 不选择前 4 个 segment |
| 优先级 | P1 |
| 备注 | |

---

## 边界值测试

### 说话人数量边界

| 用例ID | 场景 | 输入 | 预期输出 |
|--------|------|------|----------|
| TC-DIAR-EXT-01 | min=0 | min_speakers=0 | 错误码 VALIDATION_ERROR |
| TC-DIAR-EXT-02 | min>max | min_speakers=5, max_speakers=2 | 错误码 VALIDATION_ERROR |
| TC-DIAR-EXT-03 | 超过支持数量 | min=1, max_speakers=20 | 最多识别 12 个 speaker |

### 音频时长边界

| 用例ID | 场景 | 输入 | 预期输出 |
|--------|------|------|----------|
| TC-TTS-EXT-01 | 空文本 | text="" | 错误码 VALIDATION_ERROR |
| TC-TTS-EXT-02 | 超长文本 | text=5000+ 字符 | 返回或报错（根据引擎限制） |
| TC-MERGE-EXT-01 | 100+ 音频段 | 100+ segments | 正常处理或超时 |

---

## 测试数据准备

### 测试音频文件

```bash
# 单人音频
cp test_audio.wav projects/test_project/audio/speaker_00_sample.wav

# 双人对话音频
# 需要准备包含两人交替说话的测试音频
```

### 测试字幕

```json
{
  "segments": [
    {"id": 1, "start": 0.0, "end": 5.5, "text": "Hello, how are you?", "speaker": "SPEAKER_00"},
    {"id": 2, "start": 5.8, "end": 10.2, "text": "I'm fine, thank you.", "speaker": "SPEAKER_01"}
  ]
}
```

---

## 测试报告模板

```markdown
## 测试报告 - 智音通多人配音功能

### 执行摘要
- 总用例：{{total}}
- 通过：{{passed}}
- 失败：{{failed}}
- 通过率：{{pass_rate}}%

### 测试结果

| 用例ID | 结果 | 原因 |
|--------|------|------|
| TC-DIAR-001 | ✅ 通过 | |
| TC-DIAR-002 | ❌ 失败 | pyannote 模型未下载 |
| ... | ... | ... |

### 失败用例分析

| 用例ID | 失败原因 | 解决方案 |
|--------|----------|----------|
| TC-DIAR-002 | HF_TOKEN 未设置 | 设置环境变量后重试 |

### 风险评估
- 高风险：{{high_risk}}
- 中风险：{{medium_risk}}
- 低风险：{{low_risk}}

### 下一步
- [ ] 修复失败的用例
- [ ] 增加边界测试
- [ ] 集成测试
```
# 智音通 - 流程图

## 版本历史

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|----------|
| v0.1.0 | 2026-05-01 | AWKN-Lab | 初始版本 |

---

## 一、多人配音核心流程

### 1.1 端到端配音流程

```mermaid
graph TB
    A[视频输入] --> B[音频提取<br/>FFmpeg]
    B --> C[语音识别<br/>WhisperX]
    C --> D{pyannote 可用?}
    D -->|是| E[说话人识别<br/>DiarizationPipeline]
    D -->|否| F[Mock 单speaker]
    E --> G[speaker_id 分配]
    F --> G
    G --> H[字幕与speaker绑定<br/>overlap算法]
    H --> I[翻译+时长优化]
    I --> J{每个speaker}
    J -->|speaker_0| K1[提取参考音频<br/>7-12秒稳定段]
    J -->|speaker_1| K2[提取参考音频]
    J -->|speaker_n| Kn[提取参考音频]
    K1 --> L1[TTS 合成<br/>clone_001]
    K2 --> L2[TTS 合成<br/>clone_002]
    Kn --> Ln[TTS 合成<br/>clone_n]
    L1 --> M[音频合并<br/>时间线对齐]
    L2 --> M
    Ln --> M
    M --> N[混回背景音<br/>Demucs - 可选]
    N --> O[字幕烧录]
    O --> P[导出 MP4/SRT]
    P --> Q[完成]
```

### 1.2 说话人识别流程

```mermaid
graph LR
    A[音频文件] --> B[加载 pyannote 模型]
    B --> C[DiarizationPipeline]
    C --> D[assign_word_speakers]
    D --> E{HF_TOKEN 有效?}
    E -->|是| F[真实 diarization]
    E -->|否| G[降级为 Mock]
    F --> H[输出 segments<br/>speaker_id]
    G --> H
    H --> I[返回结果]
```

### 1.3 参考音频提取流程

```mermaid
graph TB
    A[原始音频] --> B[获取 speaker segments]
    B --> C[过滤该 speaker]
    C --> D{segment 数量 > 4?}
    D -->|否| E[使用第1个 segment]
    D -->|是| F[跳过前4个]
    F --> G{寻找 7-12 秒段?}
    G -->|找到| H[选择该段]
    G -->|未找到| I[扩大范围 5-15秒]
    I --> G
    H --> J[加 1 秒 buffer]
    J --> K[截取音频片段]
    K --> L[保存到 refs/]
```

---

## 二、TTS 合成流程

### 2.1 多引擎 TTS 分流

```mermaid
graph TB
    A[字幕 segments] --> B[按 speaker 分组]
    B --> C[检查每个 segment 的 tts_engine]
    C --> D{engine type?}
    D -->|Edge| E[edge_tts 引擎]
    D -->|Piper| F[piper 引擎]
    D -->|GPT-SoVITS| G[gpt_sovits 引擎]
    D -->|Index| H[index_tts 引擎]
    E --> I[生成音频]
    F --> I
    G --> I
    H --> I
    I --> J[保存到 audio/]
```

### 2.2 批量合成流程

```mermaid
graph LR
    A[segments 列表] --> B[创建线程池<br/>max_workers=8]
    B --> C[分发任务]
    C --> D[并行执行 TTS]
    D --> E{全部完成?}
    E -->|否| D
    E -->|是| F[收集结果]
    F --> G[返回 audio_paths]
```

---

## 三、音频合并流程

### 3.1 时间线合并

```mermaid
graph TB
    A[audio_paths 列表] --> B[创建空白音频<br/>total_duration]
    B --> C[遍历 segments]
    C --> D[读取音频文件]
    D --> E[计算 start_position]
    E --> F{与上一段重叠?}
    F -->|是| G[50ms 交叉淡入]
    F -->|否| H[插入静音]
    G --> I[叠加音频]
    H --> I
    I --> C
    C -->|遍历完成| J[导出完整音轨]
```

### 3.2 交叉淡入淡出处理

```mermaid
graph LR
    A[segment_i] --> B[end_i vs start_i+1]
    B --> C{重叠?}
    C -->|是| D[计算 overlap]
    D --> E[fade_out = overlap]
    E --> F[fade_in = overlap]
    F --> G[linear fade 混合]
    C -->|否| H[添加静音填充]
    G --> I[合并完成]
    H --> I
```

---

## 四、说话人-字幕绑定流程

### 4.1 overlap 算法

```mermaid
graph TB
    A[字幕 segments] --> B[Speaker diarization]
    B --> C[遍历每个字幕]
    C --> D[遍历每个 speaker 段]
    D --> E[计算 overlap]
    E --> F[累加到 speakers overlap 映射]
    D --> C
    C --> G[选择 overlap 最大的 speaker]
    G --> H[绑定到字幕]
    H --> I{还有字幕?}
    I -->|是| C
    I -->|否| J[返回绑定结果]
```

---

## 五、阶段暂停续跑流程

### 5.1 多阶段任务流

```mermaid
graph TB
    A[开始] --> B[prepare<br/>准备阶段]
    B --> C{用户暂停?}
    C -->|是| D[等待用户确认]
    D --> E[用户确认继续]
    E --> C
    C -->|否| F[recogn<br/>语音识别]
    F --> G{diarization 启用?}
    G -->|是| H[diariz<br/>说话人识别]
    G -->|否| I[跳过后续 speaker 处理]
    H --> I
    I --> J{翻译前暂停?}
    J -->|是| K[用户校对字幕]
    K --> L[确认继续]
    L --> M[translate<br/>翻译]
    M --> N{dubbing 启用?}
    N -->|是| O[用户选择 TTS 引擎]
    O --> P[dubbing<br/>配音合成]
    N -->|否| Q[跳过]
    P --> R[align<br/>音视频对齐]
    Q --> R
    R --> S[assembling<br/>组装]
    S --> T[task_done<br/>完成]
```

---

## 六、状态机

### 6.1 项目状态

```mermaid
stateDiagram-v2
    [*] --> draft : 创建项目
    draft --> processing : 开始处理
    processing --> paused : 用户暂停
    paused --> processing : 继续处理
    processing --> completed : 处理完成
    processing --> failed : 处理失败
    completed --> [*]
    failed --> processing : 重试
    failed --> draft : 重新开始
```

### 6.2 任务状态

```mermaid
stateDiagram-v2
    [*] --> pending : 创建任务
    pending --> processing : 开始执行
    processing --> completed : 执行成功
    processing --> failed : 执行失败
    completed --> [*]
    failed --> pending : 重试
```

---

## 七、时序图

### 7.1 多人配音完整时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant F as 前端
    participant WA as Whisper API
    participant DI as Diarization
    participant TR as Translate API
    participant TT as TTS API
    participant MG as Merge API

    U->>F: 上传视频
    F->>WA: 提取音频
    WA-->>F: audio.wav
    F->>DI: 说话人识别
    DI-->>F: speakers=[SPEAKER_00, SPEAKER_01]
    F->>F: 绑定 speaker 到字幕
    F->>TR: 翻译字幕
    TR-->>F: translated_segments
    F->>TT: 批量合成 SPEAKER_00
    TT-->>F: audio_00/*.wav
    F->>TT: 批量合成 SPEAKER_01
    TT-->>F: audio_01/*.wav
    F->>MG: 合并音频
    MG-->>F: merged_audio.wav
    F->>U: 返回结果
```

---

## 八、架构图

### 8.1 系统架构

```mermaid
graph TB
    subgraph 前端
        A[React UI] --> B[Zustand 状态]
        B --> C[Tauri Commands]
    end

    subgraph 后端服务
        D[whisper_api :9002] --> E[WhisperX]
        F[backend_api :9003] --> G[FFmpeg]
        H[translate_api :9004] --> I[Argos Translate]
        J[tts_api :9005] --> K[TTS Engines]
    end

    subgraph 存储
        L[(SQLite)]
        M[(文件系统)]
    end

    C --> D
    C --> F
    C --> H
    C --> J
    J --> K
    K --> M
    D --> M
    F --> M
```

---

## 九、数据流图

### 9.1 项目数据流

```mermaid
graph LR
    A[视频输入] --> B[音频提取]
    B --> C[语音识别]
    C --> D[说话人分离]
    D --> E[字幕绑定]
    E --> F[翻译]
    F --> G[TTS合成]
    G --> H[音频合并]
    H --> I[视频封装]
    I --> J[输出]

    subgraph 中间数据
        E -.-> K[subtitles.json]
        G -.-> L[audio_segments/]
        H -.-> M[merged_audio.wav]
    end
```
老板，补充后我判断：

# 一、TTS2 之外，不能按“已修复”直接相信

报告里写了 **P0 5 个、P1 8 个、闭环 3 个、P2 9 个已经修复**，合计 25 项，涉及 16 个修改文件、4 个新建文件。

但这里有一个关键问题：

> **报告只记录“修了什么”，没有记录“怎么验收、验收结果、是否回归通过”。**

所以现在状态应定义为：

```text
TTS2：明确未修复，仍是主阻塞
P0/P1/闭环/P2：代码层声称已修复，但需要验收
基础设施：明确未处理，且会影响你判断修复是否真实
```

# 二、除了 TTS2，最危险的是这 3 个基础设施问题

报告里遗留问题写得很清楚：

| 问题                   | 当前判断 | 对产品影响                           |
| -------------------- | ---- | ------------------------------- |
| Git 仓库 pack index 损坏 | 高优先级 | 你无法可靠看 diff、log、status，等于无法审计修复 |
| pyannote 模型未下载       | 中优先级 | 说话人识别还在 Mock 模式，多人配音不能算真跑通      |
| Argos 翻译网络依赖         | 中优先级 | 离线环境翻译不可用，离线闭环不成立               |

这些都在未处理列表里。

这里最关键的是 **pyannote**。

你现在卡的核心之一是：

```text
自动克隆视频多个音频语音
字幕多人分别转语音
```

如果 `speaker_diarization.py` 还在 Mock 模式，那多人说话人识别根本没有真实发生。
所以哪怕 DubbingPanel、TTS、音频合成都修了，**多人分别转语音这条链路仍然不算修好**。

# 三、当前真实状态表

## 1、明确未修复

```text
1. IndexTTS2 StreamingResponse / FileResponse / audio_path 返回问题
2. d02-d11 仍未合成
3. 服务健康检查仍待添加
4. pyannote 模型未下载，多人识别仍是 Mock
5. Git 仓库损坏，修复审计不可靠
6. Argos 离线翻译依赖未闭环
```

报告里当前任务状态仍显示：d01 成功，d02-d11 都待合成。

## 2、声称已修复，但需要验收

```text
1. Base64 大文件栈溢出
2. OneClickPage 翻译内容丢失
3. openExternal URL 安全校验
4. 轮询卸载后 setState
5. localStorage 损坏白屏
6. setInterval / AI 轮询清理
7. 硬编码 localhost
8. 大文件 500MB 限制
9. DubbingPanel → Workspace 导出断连
10. 非 Tauri 环境音频提取降级
```

这些在报告里已经归入 P0、P1、闭环测试修复、P2 修复。

# 四、下一步不要继续“感觉修好了”，要做验收矩阵

建议你让 AI 编程助手直接做一份 **修复验收报告**。
标准只有一个：

> **每个“已修复”必须有可复现测试。**

## 1、先验 Git

因为 Git 损坏会影响所有判断。

```bash
git status
git log --oneline -5
git diff --stat
git fsck --full
```

验收标准：

```text
1. git status 可执行
2. git diff 可查看
3. git log 可查看
4. git fsck 无关键对象损坏
```

如果失败，先修 Git。否则你无法确认这些 P0/P1 是否真的改到代码里。

---

## 2、验 P0

### P0-1：Base64 大文件栈溢出

验收：

```text
导入一个 300MB-500MB 视频
执行音频提取 / 字幕处理
控制台不得出现 Maximum call stack size exceeded
```

### P0-2：OneClickPage 闭包旧 state

验收：

```text
一键转写 → 翻译 → 合并字幕
检查导出的字幕每条都有 translatedText
不能出现翻译结果在 UI 有、导出后丢失
```

### P0-3：openExternal URL 校验

验收：

```text
openExternal("javascript:alert(1)") 必须被拒绝
openExternal("file:///C:/...") 必须被拒绝
openExternal("https://example.com") 可以打开
```

### P0-4 / P1-6 / P1-7：轮询和定时器清理

验收：

```text
启动配音任务
任务进行中切换页面 / 关闭组件
控制台不得出现 setState on unmounted component
网络轮询必须停止
```

### P0-5：localStorage 损坏白屏

验收：

```js
localStorage.setItem("xxx", "{bad json")
刷新页面
```

结果：

```text
页面不能白屏
损坏数据应清除
控制台有错误日志
```

---

## 3、验闭环链路

### 闭环-1：DubbingPanel → Workspace 导出

验收：

```text
生成一段配音
点击完成 / 导出到 Workspace
Workspace 必须拿到：
1. 音频路径
2. 字幕路径
3. 视频路径
4. 任务状态
```

### 闭环-2：扩展名

验收：

```text
输入 mp4 → 输出 mp4
输入 mov → 输出 mov 或明确转 mp4
不能无脑写死 mp3
```

### 闭环-3：非 Tauri 环境降级

验收：

```text
Electron 环境下执行音频提取
不能调用不存在的 Tauri invoke
必须走 Electron/ffmpeg 降级逻辑
```

---

# 五、你真正要盯住的不是 P2，而是 pyannote

P2 的 any 类型、JSDoc、DubbingPanel 拆分，短期不影响主链路。

你现在主线是：

```text
视频 → 字幕 → 翻译 → 多人识别 → 每人克隆 → 每句配音 → 合并 → 烧录
```

其中 **pyannote 未下载 = 多人识别不成立**。
所以多人配音的下一步必须验：

```bash
python speaker_diarization.py --input test_multi_speaker.wav
```

验收标准：

```text
1. 不出现 Mock 模式提示
2. 输出 speaker_0 / speaker_1 / speaker_2
3. 每个 speaker 有起止时间
4. 字幕段能绑定 speaker_id
5. 每个 speaker 能提取 reference.wav
```

如果这一项没过，`自动克隆视频多个音频语音` 仍然没真正解决。

# 六、给 AI 编程助手的验收任务包

你可以直接丢给它：

```text
请基于《问题记录汇总(2).md》对 AWKN-Lab 视频字幕工具做修复验收，不要继续改功能，先验证已修复项是否真实闭环。

一、先检查基础设施
1. 执行 git status / git log / git diff / git fsck --full。
2. 如果 Git 仓库 pack index 损坏，先输出修复方案，不继续做代码验收。
3. 检查 pyannote 是否真实加载模型，禁止 Mock 模式冒充成功。
4. 检查 Argos 翻译在离线环境是否可用，不可用则标为未闭环。

二、验收 P0
1. Base64 大文件转换：用 300MB-500MB 视频测试，不得栈溢出。
2. OneClickPage 翻译结果：确认导出字幕包含 translatedText。
3. openExternal：javascript: / file: 必须被拒绝，http/https 可通过。
4. DubbingPanel 轮询卸载：组件卸载后不得继续 setState。
5. localStorage 损坏：写入坏 JSON 后刷新不得白屏。

三、验收 P1
1. 所有 setInterval / polling 必须在 useEffect cleanup 或 mountedRef 中清理。
2. TTS_API_URL 常量必须替代硬编码 localhost。
3. aiService 大文件限制必须生效，超过 500MB 有明确提示。
4. debug 开关必须只在 DEV 环境生效。
5. 剪贴板操作必须有 500ms 限频。

四、验收闭环
1. DubbingPanel 生成结果必须能传到 Workspace。
2. 输出扩展名不能固定为 mp3，应根据原始文件或导出目标决定。
3. Electron 非 Tauri 环境下音频提取必须走降级路径，不得调用不存在的 Tauri 命令。

五、验收多人配音前置
1. speaker_diarization.py 必须退出 Mock 模式。
2. 测试双人音频，必须输出至少 speaker_0 / speaker_1。
3. 字幕段必须绑定 speaker_id。
4. 每个 speaker 必须能生成 reference_audio。
5. DubbingPanel 不得再出现 Command extract_audio_segment not found。

六、输出格式
请输出一份验收报告：
- 已验证通过
- 未验证
- 验证失败
- 阻塞项
- 下一步修复优先级
每一项必须附测试命令、测试输入、实际结果、日志位置。
```

# 七、我的最终判断

现在不要把“已修复”当成事实。

更准确的状态是：

```text
TTS2：明确未闭环
Git：明确有风险，先修
pyannote：明确未闭环，多人配音不能算成
Argos：离线翻译未闭环
P0/P1/闭环/P2：代码声称已修复，需要逐项验收
```

优先级：

```text
1. 修 Git，恢复审计能力
2. 修 IndexTTS2 返回与续跑
3. 让 pyannote 退出 Mock 模式
4. 验 P0/P1/闭环测试
5. 再处理 Argos 离线翻译
6. P2 类型和拆分最后做
```

从长远来看，智音通现在最缺的不是继续加功能，而是一套**可验证、可续跑、可定位失败的工程闭环**。

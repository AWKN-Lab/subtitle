# Verification Skill

## 双证据原则

### 结构证据

- Project Revision
- Job 终态
- Artifact 路径、大小、格式、哈希
- 字幕段数、时间范围、语言
- ffprobe 结果

### 媒体证据

- 开头、中间、结尾指定帧截图
- 字幕安全区和遮挡检查
- 音轨存在性与静音检测

仅有 HTTP 200、Job succeeded 或文件存在，均不能单独判定交付成功。

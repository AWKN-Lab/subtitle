# Export Skill

## 导出类型

- SRT
- 软字幕视频
- 硬字幕视频

## 执行

1. 读取项目 Revision 和目标字幕轨。
2. 确认用户授权输出路径。
3. 创建 Export Job。
4. 跟踪 Job 到终态。
5. 调用 `verify_result`。

## 必须验证

- 输出文件存在且非空。
- ffprobe 可读取。
- 时长与源视频差异在阈值内。
- SRT 文本和时间轴与 Revision 一致。
- 硬字幕抽样帧可见。

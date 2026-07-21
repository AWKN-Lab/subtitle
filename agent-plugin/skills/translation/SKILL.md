# Translation Skill

## 前置检查

- Provider Capability 为 ready。
- 显示 `data_leaves_device`。
- 明确源语言、目标语言和 segment 范围。

## 执行与验收

1. 创建 Translation Job。
2. 等待终态。
3. 校验结果 ID 完整、数量一致、无空译文。
4. 保持原始时间轴。
5. 用户确认后才写入项目 Revision。

禁止使用原文填充缺失译文，禁止截断文本伪装成功。

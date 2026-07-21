# 智影字幕通 v1.3 Recovery Release｜产品范围

> 主产品：智影字幕通  
> 内部实验模块：智音通  
> 版本目标：恢复稳定安装、可信结果与核心字幕交付能力

## 1. 唯一主任务

用户在 Windows 桌面端完成：

`导入视频 → 提取音频 → 本地转写 → 字幕编辑/质检 → 可选翻译 → 导出 SRT/软字幕/硬字幕视频`

所有研发优先级、导航入口、发布门禁均以该链路为准。

## 2. 功能分级

| 级别 | 模块 | v1.3 默认状态 |
|---|---|---|
| Core | 视频导入、代理片、音频提取、本地 ASR、字幕编辑、字幕质检、SRT 导出、硬字幕导出 | 启用 |
| Recovery | 翻译 Provider、模板校准、软字幕封装、运行时诊断 | 按能力启用 |
| Experimental | 智音通 TTS、多人配音、声音克隆、说话人识别 | 默认隐藏 |
| Paused | 一键自动生产、批量任务、项目分组、抖音导入、素材平台、Web 登录、管理后台、短信、支付 | 暂停 |

暂停表示：代码保留、主导航隐藏、默认构建不进入核心操作路径、发布验收不为其背书。

## 3. 能力呈现规则

每个入口必须读取 Capability 注册表：

- `ready`：允许使用。
- `configuration_missing`：显示配置动作。
- `model_missing`：显示模型安装动作。
- `unreachable`：显示服务诊断动作。
- `experimental`：显示实验标识和设备要求。
- `disabled`：入口隐藏或禁用。

在线翻译、在线 TTS 等能力在任务开始前显示数据离机提示。

## 4. Feature Flags

恢复性版本默认值：

```text
VITE_FEATURE_BATCH_TASKS=false
VITE_FEATURE_PROJECT_GROUPS=false
VITE_FEATURE_ONE_CLICK=false
VITE_FEATURE_DOUYIN_IMPORT=false
VITE_FEATURE_EXAMPLES=false
VITE_FEATURE_BANNERS=false
VITE_FEATURE_WEB_COMMERCIAL=false
VITE_FEATURE_EXPERIMENTAL_DUBBING=false
VITE_FEATURE_TEMPLATE_CALIBRATION=true
```

Feature Flag 只控制入口和路由。业务能力仍需通过 Gateway Capability 校验。

## 5. 本版本不承诺

- 大型声音克隆模型在 CPU 设备可用。
- 所有机器达到实时转写速度。
- 无网络环境使用在线翻译或 Edge TTS。
- 支付、会员、管理后台进入正式交付。
- 自动剪辑与素材推荐进入默认流程。

## 6. 范围变更规则

新增模块需同时满足：

1. 有明确用户结果；
2. 不降低核心链路稳定性；
3. 有独立 Capability、Job、Artifact 和错误码；
4. 有自动化验收证据；
5. 通过恢复性版本发布门禁。

未满足以上条件的模块只能进入 Experimental 或 Paused。
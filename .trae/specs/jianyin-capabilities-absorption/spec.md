# 剪映小助手能力吸收 Spec

## Why
视频字幕WEB版已完成剪映小助手核心能力的第1轮吸收（转场动画、随机动画、字幕拆分、远程草稿导入），仍有大量高价值的前台交互和业务能力待吸收，需要系统化推进。

## What Changes
- P0：抖音无水印下载（素材采集入口）
- P0：Excel/CSV批量导入（批量任务创建）
- P0：多媒体内容自动渲染（AI对话结果预览）
- P1：下载日志实时显示（任务进度透明化）
- P1：案例草稿快速输入（降低新用户上手门槛）
- P1：轮播Banner运营位（产品增长基础设施）
- P1：版本检测更新（Tauri桌面端必需）
- P2：Coze Bot集成（AI工作流扩展）
- P2：模板广场+评分（UGC社区）
- P2：微信扫码登录（降低注册门槛）
- P3：VIP二维码支付（支付流程完善）
- P3：AI客服浮动按钮（降低客服成本）

## Impact
- Affected specs: 视频字幕WEB版前端交互体系、用户导入流程、素材采集体系、运营体系
- Affected code:
  - 前端：`src/components/`, `src/pages/`, `src/services/`
  - 后端：`src/api/v1/`, `src/services/`

## ADDED Requirements

### Requirement: 抖音视频无水印下载
系统 SHALL 提供从抖音分享链接提取并下载无水印视频的能力。

#### Scenario: 成功下载抖音视频
- **WHEN** 用户粘贴抖音分享链接并点击"导入"
- **THEN** 系统解析链接 → 下载无水印视频 → 保存到临时目录 → 返回文件路径

#### Scenario: 链接解析失败
- **WHEN** 用户粘贴无效抖音链接
- **THEN** 系统返回错误提示："无法解析该链接，请确保是有效的抖音分享链接"

### Requirement: Excel/CSV批量导入
系统 SHALL 支持从Excel/CSV文件批量创建字幕任务。

#### Scenario: 批量导入成功
- **WHEN** 用户上传Excel/CSV文件并点击"批量导入"
- **THEN** 系统解析文件 → 每行生成一条任务 → 显示导入结果（成功N条，失败M条）

#### Scenario: 文件格式错误
- **WHEN** 用户上传不支持的文件格式
- **THEN** 系统返回错误提示："请上传.xlsx或.csv格式文件"

### Requirement: 多媒体内容自动渲染
系统 SHALL 根据内容类型自动渲染对应的预览组件。

#### Scenario: 内容类型判断
- **WHEN** AI对话返回音频/图片/视频URL
- **THEN** 系统根据URL后缀判断类型 → 渲染对应的 `<audio>` / `<img>` / `<video>` 组件

### Requirement: 下载日志实时显示
系统 SHALL 在任务处理过程中实时显示详细日志。

#### Scenario: 日志实时滚动
- **WHEN** 任务正在处理
- **THEN** 系统通过SSE推送日志 → 前端虚拟列表滚动显示（带时间戳+状态图标）

### Requirement: 案例草稿快速输入
系统 SHALL 提供预设案例，点击一键填入参数。

#### Scenario: 点击案例填充
- **WHEN** 用户点击"英语课程字幕"案例
- **THEN** 输入框自动填入示例文本，参数自动设置为字幕场景的默认值

### Requirement: 轮播Banner运营位
系统 SHALL 支持后台配置的轮播Banner展示。

#### Scenario: Banner展示
- **WHEN** 用户访问首页
- **THEN** 系统从后端获取Banner配置 → 渲染轮播Carousel → 支持点击跳转

### Requirement: 版本检测更新
系统 SHALL 在启动时检测并提示更新。

#### Scenario: 版本检测
- **WHEN** 应用启动
- **THEN** 系统请求版本API → 对比本地版本 → 若有新版本，弹窗提示更新

### Requirement: Coze Bot集成
系统 SHALL 支持通过Coze API调用自定义Bot。

#### Scenario: Bot切换
- **WHEN** 用户在AI面板选择不同Bot
- **THEN** 系统使用对应Bot的API Key调用Coze API → 返回Bot特有的回复风格

### Requirement: 模板广场+评分
系统 SHALL 提供模板搜索、分类、评分和无限滚动展示。

#### Scenario: 模板浏览
- **WHEN** 用户访问模板广场
- **THEN** 系统返回模板列表（瀑布流/无限滚动）→ 支持搜索/分类/排序/评分

### Requirement: 微信扫码登录
系统 SHALL 支持微信扫码快速登录。

#### Scenario: 扫码登录成功
- **WHEN** 用户用微信扫描二维码
- **THEN** 系统通过回调获取OpenID → 创建/登录用户 → 跳转首页

### Requirement: VIP二维码支付
系统 SHALL 支持微信/支付宝二维码支付，轮询订单状态。

#### Scenario: 支付成功回调
- **WHEN** 用户扫码支付后
- **THEN** 前端轮询订单状态 → 支付成功 → 更新VIP状态 → 显示成功提示

### Requirement: AI客服浮动按钮
系统 SHALL 提供右下角浮动AI客服按钮。

#### Scenario: 客服对话
- **WHEN** 用户点击客服按钮
- **THEN** 展开对话窗口 → 用户输入问题 → 系统调用LLM回复

## MODIFIED Requirements
（无现有功能修改，均为新增）

## REMOVED Requirements
（无删除功能）
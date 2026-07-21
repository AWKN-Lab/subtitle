# 视频号素材收集助手 PRD 母文档 v0.2

> **版本变更说明**
> - v0.2：基于开源组件深度核验，更新技术栈推荐（FastAPI + 阿里云服务器），明确视频下载工具不进云端主链路，澄清 VideoTranscriptAPI 许可证限制
> - v0.1：初始版本

## 0. 任务卡

### 0.1 任务名称

视频号素材收集助手，暂定名：豹存 / 抓豹同类产品。

### 0.2 最终目标

做一个面向运营人员、私域团队、内容团队的视频号素材沉淀工具。

用户把视频号卡片、视频文件或链接发给企业微信客服 / 企业微信素材助手后，系统自动生成一条素材记录，并回传一张小程序卡片。用户点击小程序卡片后，可以查看素材、复制文案、上传或绑定视频文件、分类管理、二次改写和团队共享。

### 0.3 一句话定位

把微信里刷到的视频号内容，变成团队可复用、可复制、可管理的素材资产。

### 0.4 第一版交付物

1. 企业微信客服接入服务。
2. 视频号卡片 / 链接 / 小程序卡片 / 视频文件消息解析服务。
3. 素材入库服务。
4. 自动回复小程序卡片服务。
5. 微信小程序素材详情页。
6. 素材列表与搜索页面。
7. 后台素材管理页。
8. 消息日志与失败重试机制。

### 0.5 第一版验收标准

1. 用户向企业微信客服发送视频号相关内容后，10秒内收到小程序卡片。
2. 小程序卡片可打开素材详情页。
3. 素材详情页可展示账号名、标题、描述文案、来源类型、保存时间。
4. 用户可一键复制文案。
5. 用户可上传视频文件补齐素材。
6. 后台可查看原始消息、解析结果、回复结果。
7. 重复转发同一条素材时，系统能识别重复并提示“已保存”。
8. 不承诺自动下载任意视频号原视频。

### 0.6 当前版本边界

第一版重点做“文案素材库”和“素材沉淀链路”。

视频文件只做三种合规补齐方式：

1. 用户上传视频文件。
2. 企业自有视频号内容授权同步。
3. 本地工具下载后手动导入。

不把非官方视频号无水印下载作为主链路，不在产品文案里承诺“一键下载任意视频号原视频”。

---

# 1. 产品背景

## 1.1 用户真实状态

运营人员每天在微信、视频号、朋友圈、社群里看到大量可参考内容，但这些内容很快消失在聊天流、收藏夹和截图里。

他们遇到的问题不是“没有素材”，而是：

1. 好内容看过就丢。
2. 文案复制麻烦。
3. 视频文件难沉淀。
4. 团队之间重复找、重复发、重复改。
5. 老板和运营无法形成统一素材库。
6. 爆款经验无法复用。

## 1.2 产品机会

视频号内容越来越成为私域运营、知识付费、招商获客、直播带货、本地生活、企业号运营的重要素材来源。

但微信生态内缺少一个低摩擦素材入口。用户更需要“顺手转发一下就保存”，而不是打开后台、复制链接、填写表单、再上传素材。

产品机会在于：

1. 用企业微信承接用户最顺手的转发动线。
2. 用小程序承接查看、复制、上传、管理。
3. 用后台承接团队沉淀、标签分类、复用统计。
4. 用 AI 承接文案改写、标题生成、素材再创作。

## 1.3 产品核心判断

第一版的核心价值是“转发即入库，文案可复用”。

视频下载不是第一性价值。视频自动下载能力不稳定，且存在平台规则风险。产品主线应建立在官方稳定能力上，再把视频文件作为补齐能力。

---

# 2. 产品定位

## 2.1 产品名称

暂定：豹存。

备选名：

1. 抓豹素材库。
2. 视频号素材助手。
3. 灵感豹。
4. 秒存豹。
5. 豹剪素材库。

## 2.2 产品定义

豹存是一款基于企业微信和微信小程序的视频号素材收集工具。用户转发视频号卡片、视频链接或视频文件给企业微信素材助手后，系统自动解析并保存素材信息，再回传小程序卡片，帮助用户快速复制文案、补齐视频、分类管理和团队复用。

## 2.3 核心用户

### 2.3.1 个人运营

目标：看到好视频后快速保存，后续复制文案、模仿选题、改写发布。

### 2.3.2 私域团队

目标：团队成员统一沉淀素材，避免内容资产散落在个人微信里。

### 2.3.3 内容公司 / MCN

目标：建立素材库、选题库、爆款库、账号观察库。

### 2.3.4 本地生活商家

目标：保存同行视频、达人视频、团购视频，快速改写成自己的内容。

### 2.3.5 企业号运营团队

目标：把领导、销售、市场同事看到的好内容统一沉淀，形成企业内容资产。

## 2.4 核心购买理由

1. 看到好内容，转发一下就保存。
2. 文案不用反复截图、转存、手打。
3. 团队素材集中管理，减少重复找素材。
4. 好内容能变成选题库、文案库、案例库。
5. 后续可接 AI 改写，直接进入内容生产。

---

# 3. 产品原则

## 3.1 第一性原则

产品的核心动作是“降低素材沉淀成本”。

用户不愿意打开后台填表，用户愿意顺手转发。

因此，所有功能都围绕一个主链路：

```text
看到视频号内容
↓
转发给企业微信素材助手
↓
系统自动保存
↓
回传小程序卡片
↓
点击查看、复制、补齐、复用
```

## 3.2 边界原则

1. 官方稳定能力放主链路。
2. 非官方解析能力不写入核心承诺。
3. 文案提取优先于视频下载。
4. 小程序页面只传素材 ID，不传长文案和视频真实地址。
5. 后端保存素材数据，前端只做展示和操作。
6. 用户授权和企业合规要前置设计。

## 3.3 体验原则

1. 入口要轻：用户只需要转发。
2. 返回要快：10秒内回小程序卡片。
3. 内容要准：文案、账号名、来源类型不能乱。
4. 失败要可解释：无法下载视频时直接提示补齐方式。
5. 管理要清：素材能按标签、账号、来源、时间检索。

---

# 4. 版本规划

## 4.1 MVP：文案素材库版

目标：跑通转发入库与小程序回传。

### 必做功能

1. 企业微信客服接入。
2. 消息回调验签。
3. 拉取客服消息。
4. 识别文本、链接、小程序卡片、视频文件、视频号相关卡片。
5. 生成素材记录。
6. 自动回复小程序卡片。
7. 小程序素材详情页。
8. 一键复制文案。
9. 素材列表。
10. 后台消息日志。

### 暂不做功能

1. 自动下载任意视频号原视频。
2. 复杂团队权限。
3. AI 批量改写。
4. 浏览器插件。
5. PC 客户端。
6. 多平台素材解析。

## 4.2 V1：视频补齐版

目标：从“文案素材库”升级为“视频素材库”。

新增功能：

1. 小程序上传视频。
2. 后台上传视频。
3. 视频文件绑定素材。
4. 视频预览。
5. 视频下载权限控制。
6. 素材状态：待补齐 / 已补齐 / 不需要视频。
7. 标签体系。
8. 收藏夹。
9. 批量导出文案。

## 4.3 V2：团队协作版

目标：变成团队素材资产系统。

新增功能：

1. 团队空间。
2. 成员管理。
3. 素材归属。
4. 标签权限。
5. 素材审核。
6. 重复素材合并。
7. 账号观察库。
8. 选题看板。
9. 使用次数统计。
10. 热门素材排行。

## 4.4 V3：AI 创作版

目标：从素材库走向内容生产工具。

新增功能：

1. AI 提炼爆点。
2. AI 改写文案。
3. AI 生成标题。
4. AI 生成短视频脚本。
5. AI 拆解同行视频。
6. 按行业生成改写模板。
7. 账号风格库。
8. 一键生成发布草稿。

---

# 5. 角色与权限

## 5.1 角色定义

### 5.1.1 普通用户

可以：

1. 转发素材。
2. 查看自己保存的素材。
3. 复制文案。
4. 上传视频补齐。
5. 添加标签。
6. 收藏素材。

### 5.1.2 团队成员

可以：

1. 查看团队共享素材。
2. 保存个人素材到团队库。
3. 使用团队标签。
4. 查看同事公开素材。

### 5.1.3 管理员

可以：

1. 查看全部素材。
2. 管理成员。
3. 管理标签。
4. 管理素材状态。
5. 查看消息日志。
6. 处理失败任务。
7. 设置企业微信客服账号。

### 5.1.4 超级管理员

可以：

1. 配置企业微信 CorpID、Secret、客服账号。
2. 配置小程序 AppID。
3. 配置对象存储。
4. 配置 AI 模型。
5. 配置数据保留周期。
6. 配置合规告知文案。

---

# 6. 核心业务流程

## 6.1 主流程：转发视频号卡片并保存文案

```text
用户看到视频号内容
↓
转发给企业微信素材助手
↓
企业微信产生客服消息事件
↓
后端收到回调 token
↓
后端调用 sync_msg 拉取消息
↓
消息入 raw_message 表
↓
解析服务识别消息类型
↓
提取标题、描述、账号名、缩略图、来源信息
↓
生成 material 记录
↓
生成小程序 pagepath
↓
上传卡片封面图，获取 thumb_media_id
↓
调用 send_msg 回复小程序卡片
↓
用户点击小程序卡片
↓
进入素材详情页
↓
复制文案 / 上传视频 / 添加标签
```

## 6.2 流程二：用户发送视频文件

```text
用户发送视频文件给企业微信客服
↓
后端读取 video 消息
↓
获取 media_id 或 sdkfileid
↓
下载媒体文件
↓
上传到对象存储
↓
生成 material 记录
↓
AI 可选生成文案摘要
↓
回复小程序卡片
```

## 6.3 流程三：用户发送普通链接

```text
用户发送链接
↓
后端读取 link 消息
↓
提取 title、desc、url、pic_url
↓
判断是否疑似视频号链接
↓
生成 material 记录
↓
回复小程序卡片
```

## 6.4 流程四：用户上传视频补齐

```text
用户打开素材详情页
↓
点击上传视频
↓
小程序选择视频文件
↓
上传到后端
↓
后端写入对象存储
↓
绑定 material_id
↓
素材状态改为 video_ready
```

## 6.5 流程五：重复素材处理

```text
新素材入库
↓
计算去重指纹
↓
匹配 source_url / feed_desc_hash / sph_name + desc_hash
↓
若存在重复素材
↓
不新建 material
↓
新增 user_material_relation
↓
回复“已保存过，可点击查看”小程序卡片
```

---

# 7. 信息架构

## 7.1 小程序端

```text
首页
├── 最近保存
├── 我的素材
├── 团队素材
├── 标签筛选
├── 搜索
└── 个人中心

素材详情页
├── 来源信息
├── 文案内容
├── 视频预览
├── 复制文案
├── 上传视频
├── 标签
├── 收藏
├── AI改写
└── 操作记录

上传页
├── 选择视频
├── 上传进度
├── 上传结果
└── 绑定素材

个人中心
├── 我的保存数量
├── 我的上传数量
├── 团队空间
├── 帮助说明
└── 授权状态
```

## 7.2 管理后台

```text
仪表盘
├── 今日保存数
├── 今日成功解析数
├── 今日失败数
├── 素材总数
├── 视频补齐率
└── 活跃用户数

素材管理
├── 全部素材
├── 待补齐素材
├── 已补齐素材
├── 重复素材
├── 标签管理
└── 批量导出

消息管理
├── 原始消息
├── 解析结果
├── 回复日志
├── 失败任务
└── 重试队列

用户管理
├── 用户列表
├── 企业微信用户绑定
├── 小程序用户绑定
├── 团队成员
└── 权限配置

系统设置
├── 企业微信配置
├── 小程序配置
├── 存储配置
├── AI配置
├── 合规文案
└── 数据保留策略
```

---

# 8. 功能需求

## 8.1 企业微信客服接入

### 8.1.1 功能说明

系统需要接入企业微信客服，用于接收用户发送的消息，并在处理完成后回复小程序卡片。

### 8.1.2 输入

1. 客服消息事件回调。
2. 回调 token。
3. open_kfid。
4. external_userid。

### 8.1.3 处理

1. 验证回调签名。
2. 读取 token。
3. 调用消息同步接口拉取消息。
4. 按 msgid 去重。
5. 写入原始消息表。
6. 投递解析队列。

### 8.1.4 输出

1. raw_message 记录。
2. message_parse_task 队列任务。

### 8.1.5 异常

1. 验签失败：记录安全日志。
2. 拉取失败：进入重试队列。
3. 消息为空：记录空回调。
4. 重复消息：跳过解析。

---

## 8.2 消息解析

### 8.2.1 支持消息类型

MVP 支持：

1. text。
2. link。
3. miniprogram。
4. video。
5. file。
6. image。
7. event。

可选支持：

1. sphfeed。
2. channels_shop_product。
3. channels_shop_order。

### 8.2.2 解析优先级

```text
video 文件
↓
sphfeed 视频号消息
↓
miniprogram 小程序卡片
↓
link 链接消息
↓
text 文本链接
↓
image 图片
```

### 8.2.3 sphfeed 解析规则

若消息类型为 sphfeed，则提取：

1. feed_type。
2. sph_name。
3. feed_desc。

生成字段：

```text
source_type = wechat_channels_feed
platform = wechat_channels
source_account_name = sph_name
copy_text = feed_desc
feed_type = feed_type
status = text_ready
video_status = pending_upload
```

### 8.2.4 link 解析规则

若消息类型为 link，则提取：

1. title。
2. desc。
3. url。
4. pic_url。

生成字段：

```text
source_type = link
source_url = url
source_title = title
source_desc = desc
cover_url = pic_url
copy_text = desc 优先，其次 title
```

### 8.2.5 miniprogram 解析规则

若消息类型为 miniprogram，则提取：

1. title。
2. appid。
3. pagepath。
4. thumb_media_id。

生成字段：

```text
source_type = miniprogram
source_appid = appid
source_pagepath = pagepath
source_title = title
copy_text = title
```

### 8.2.6 video 解析规则

若消息类型为 video，则提取：

1. media_id。
2. 文件大小。
3. 时长。

处理动作：

1. 下载视频文件。
2. 上传对象存储。
3. 生成素材记录。
4. 可选调用 ASR 生成文字稿。

### 8.2.7 text 解析规则

若消息类型为 text，则判断：

1. 是否包含 URL。
2. 是否包含视频号相关关键词。
3. 是否为普通文案。

如果是普通文案，则直接保存为文本素材。

---

## 8.3 素材入库

### 8.3.1 素材状态

```text
text_ready：文案已保存
video_pending：等待补齐视频
video_ready：视频已补齐
parse_failed：解析失败
reply_failed：回复失败
duplicate：重复素材
archived：已归档
deleted：已删除
```

### 8.3.2 去重规则

按以下顺序判断重复：

1. source_url 完全一致。
2. source_msg_id 完全一致。
3. sph_name + feed_desc_hash 一致。
4. copy_text_hash 相似度超过阈值。
5. 视频文件 md5 一致。

### 8.3.3 入库字段

必须保存：

1. material_code。
2. owner_id。
3. source_type。
4. source_msg_id。
5. copy_text。
6. parse_status。
7. video_status。
8. created_at。

建议保存：

1. source_account_name。
2. source_title。
3. source_desc。
4. source_url。
5. cover_url。
6. video_url。
7. duration。
8. tags。
9. team_id。
10. visibility。

---

## 8.4 自动回复小程序卡片

### 8.4.1 触发条件

以下情况触发回复：

1. 素材创建成功。
2. 重复素材识别成功。
3. 解析失败但能提供手动录入入口。
4. 视频文件上传成功。

### 8.4.2 卡片标题规则

成功保存：

```text
已保存：点击复制文案
```

重复保存：

```text
这条素材已保存，点击查看
```

解析失败：

```text
未识别素材，点击手动保存
```

视频补齐成功：

```text
视频已补齐，点击查看素材
```

### 8.4.3 pagepath 规则

pagepath 只传短参数，不传长文案，不传真实视频地址。

格式：

```text
pages/material/detail.html?id={material_code}&token={short_token}
```

### 8.4.4 回复失败处理

失败类型：

1. 超过 48 小时。
2. 超过 5 条限制。
3. 客服账号未启用 API 管理。
4. 小程序 appid 配置错误。
5. thumb_media_id 失效。
6. 用户拒收。

处理方式：

1. 记录 reply_log。
2. 标记 material.reply_status。
3. 可重试错误进入队列。
4. 不可重试错误进入后台待处理。

---

## 8.5 小程序素材详情页

### 8.5.1 页面目标

用户点击企业微信返回的小程序卡片后，能立即看到已保存内容，并完成复制文案、上传视频、加标签等动作。

### 8.5.2 页面模块

1. 顶部状态区。
2. 来源信息区。
3. 文案区。
4. 视频区。
5. 操作区。
6. 标签区。
7. AI 改写区。
8. 相关素材区。

### 8.5.3 字段展示

必须展示：

1. 素材标题。
2. 来源账号。
3. 来源类型。
4. 保存时间。
5. 文案内容。
6. 视频状态。

可选展示：

1. 封面图。
2. 原链接。
3. 标签。
4. 收藏状态。
5. 被复制次数。
6. 被使用次数。

### 8.5.4 按钮

1. 复制文案。
2. 上传视频。
3. 添加标签。
4. 收藏。
5. AI 改写。
6. 分享给团队。
7. 删除。

### 8.5.5 复制文案规则

点击“复制文案”后：

1. 调用剪贴板 API。
2. 写入复制日志。
3. copy_count + 1。
4. toast 提示“已复制”。

---

## 8.6 小程序素材列表

### 8.6.1 页面目标

帮助用户找回已保存素材。

### 8.6.2 筛选条件

1. 保存时间。
2. 来源账号。
3. 素材类型。
4. 标签。
5. 视频状态。
6. 收藏状态。
7. 团队 / 个人。

### 8.6.3 搜索范围

1. 文案内容。
2. 标题。
3. 来源账号。
4. 标签。
5. 备注。

### 8.6.4 列表卡片字段

1. 封面图。
2. 标题。
3. 文案摘要。
4. 来源账号。
5. 保存时间。
6. 视频状态。
7. 标签。

---

## 8.7 视频上传补齐

### 8.7.1 功能目标

当系统只保存了视频号文案，用户可以手动上传视频文件，补齐素材。

### 8.7.2 上传限制

MVP 建议：

1. 单文件最大 200MB。
2. 支持 mp4、mov。
3. 单次只上传一个视频。
4. 上传前检查剩余空间。
5. 上传后生成封面图。

### 8.7.3 上传流程

```text
点击上传视频
↓
选择视频文件
↓
前端获取文件信息
↓
请求上传签名
↓
直传对象存储
↓
回调后端绑定 material
↓
素材状态变更为 video_ready
```

---

## 8.8 管理后台

### 8.8.1 仪表盘

展示：

1. 今日保存数。
2. 今日解析成功数。
3. 今日解析失败数。
4. 今日回复失败数。
5. 素材总数。
6. 视频补齐率。
7. 活跃用户数。

### 8.8.2 素材管理

功能：

1. 查看素材。
2. 编辑标题。
3. 编辑文案。
4. 添加标签。
5. 上传视频。
6. 删除素材。
7. 合并重复素材。
8. 批量导出。

### 8.8.3 消息日志

展示：

1. msgid。
2. external_userid。
3. open_kfid。
4. msgtype。
5. 原始 payload。
6. 解析状态。
7. 回复状态。
8. 错误信息。
9. 重试次数。

### 8.8.4 系统配置

配置项：

1. 企业微信 CorpID。
2. 企业微信客服 Secret。
3. open_kfid。
4. 小程序 AppID。
5. 小程序页面路径。
6. 对象存储 bucket。
7. CDN 域名。
8. AI 模型配置。
9. 数据保留周期。

---

# 9. 非功能需求

## 9.1 性能

1. 消息回调响应时间小于 1 秒。
2. 普通素材解析完成时间小于 5 秒。
3. 小程序卡片回复完成时间小于 10 秒。
4. 素材详情页首屏加载时间小于 2 秒。
5. 列表搜索响应时间小于 1 秒。

## 9.2 稳定性

1. 消息处理必须幂等。
2. 所有外部接口调用必须有重试。
3. 队列任务必须可恢复。
4. 原始消息必须持久化。
5. 解析失败不得丢数据。

## 9.3 安全

1. 小程序 AppSecret 只能放服务端。
2. 企业微信 Secret 只能放服务端。
3. pagepath token 必须短期有效。
4. 视频真实地址不得直接长期暴露。
5. 文件上传必须校验格式、大小、权限。
6. 用户只能访问自己或团队授权素材。

## 9.4 合规

1. 用户上传视频时需提示版权责任。
2. 企业微信会话存档需完成必要授权和告知。
3. 系统不承诺绕过平台限制下载视频。
4. AI 改写不得默认保留原作者身份冒充原创。
5. 删除素材后应同步删除对象存储文件或进入回收站周期。

---

# 10. 技术架构

## 10.1 推荐架构

```text
企业微信客服 / 会话存档
↓
消息接入服务
↓
消息解析队列
↓
素材服务
↓
对象存储 / 数据库
↓
小程序 API
↓
微信小程序

后台管理
↓
素材管理 API
↓
消息日志 / 系统配置 / 任务重试
```

## 10.2 后端技术栈

**推荐（已验证有阿里云服务器）**：

1. Python + FastAPI。
2. PostgreSQL。
3. Redis（可选，缓存用）。
4. 阿里云 OSS（对象存储）。
5. PM2 进程管理（Linux 直接运行）。
6. Nginx。

**备选**：

1. Node.js + NestJS。
2. Go + Gin。

**架构说明**：

- 企业微信回调接入：FastAPI 路由 + 官方企业微信 API，不依赖第三方 SDK
- 素材存储：PostgreSQL + 阿里云 OSS
- 定时任务：FastAPI 内部 BackgroundTasks 或 APScheduler
- 不使用 BullMQ 简化部署复杂度

### 10.2.1 技术栈决策理由

| 决策 | 理由 |
|------|------|
| FastAPI 而非 NestJS | 已有阿里云服务器，Python + FastAPI 部署简单，与 V1 视频转写微服务技术栈一致 |
| 阿里云 OSS | 用户已有阿里云，无需额外申请腾讯云 COS |
| 不强依赖 Redis | MVP 消息量有限，PostgreSQL 可满足缓存需求 |
| 不使用 BullMQ | MVP 阶段队列复杂度不必要，先用数据库轮询实现重试队列 |

## 10.3 小程序技术栈

优先方案：微信原生小程序。

理由：

1. 接微信生态最稳。
2. 文件上传和剪贴板能力简单。
3. 首版不需要多端。
4. 审核和调试链路更短。

备选方案：Taro + React。

适合未来扩展 H5、App、支付宝小程序等多端。

## 10.4 后台技术栈

推荐：

1. React + Ant Design。
2. Vite。
3. REST API。
4. RBAC 权限。

---

# 11. 核心接口设计

## 11.1 企业微信回调

```http
POST /api/wecom/kf/callback
```

处理：

1. 验签。
2. 读取 token。
3. 调用 sync_msg。
4. 保存 raw_message。
5. 投递解析任务。

## 11.2 素材详情

```http
GET /api/materials/:materialCode
```

返回：

```json
{
  "materialCode": "mat_xxx",
  "sourceType": "wechat_channels_feed",
  "sourceAccountName": "视频号账号",
  "title": "素材标题",
  "copyText": "视频号文案",
  "coverUrl": "https://cdn.xxx.com/cover.jpg",
  "videoUrl": null,
  "videoStatus": "pending_upload",
  "tags": [],
  "createdAt": "2026-05-17T00:00:00Z"
}
```

## 11.3 创建素材

```http
POST /api/materials
```

用途：后台或小程序手动创建素材。

## 11.4 上传视频签名

```http
POST /api/materials/:materialCode/upload-token
```

返回：

```json
{
  "uploadUrl": "https://cos.xxx.com/upload-url",
  "fileKey": "materials/mat_xxx/video.mp4",
  "expireAt": 1710000000
}
```

## 11.5 绑定视频

```http
POST /api/materials/:materialCode/video
```

入参：

```json
{
  "fileKey": "materials/mat_xxx/video.mp4",
  "size": 1024000,
  "duration": 32
}
```

## 11.6 复制日志

```http
POST /api/materials/:materialCode/copy
```

用途：记录复制行为，用于后续统计素材复用价值。

## 11.7 标签接口

```http
GET /api/tags
POST /api/tags
POST /api/materials/:materialCode/tags
DELETE /api/materials/:materialCode/tags/:tagId
```

---

# 12. 数据库设计

## 12.1 raw_message

```sql
CREATE TABLE raw_message (
  id BIGSERIAL PRIMARY KEY,
  msg_id VARCHAR(128) UNIQUE NOT NULL,
  source VARCHAR(32) NOT NULL,
  open_kfid VARCHAR(128),
  external_userid VARCHAR(128),
  msg_type VARCHAR(64),
  send_time BIGINT,
  raw_payload JSONB NOT NULL,
  parse_status VARCHAR(32) DEFAULT 'pending',
  error_message TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

## 12.2 material

```sql
CREATE TABLE material (
  id BIGSERIAL PRIMARY KEY,
  material_code VARCHAR(64) UNIQUE NOT NULL,
  team_id BIGINT,
  owner_id BIGINT,
  source_msg_id VARCHAR(128),
  source_type VARCHAR(64),
  source_platform VARCHAR(64),
  source_account_name VARCHAR(255),
  source_title VARCHAR(255),
  source_desc TEXT,
  source_url TEXT,
  source_appid VARCHAR(64),
  source_pagepath TEXT,
  feed_type INT,
  copy_text TEXT,
  copy_text_hash VARCHAR(64),
  cover_url TEXT,
  video_url TEXT,
  video_status VARCHAR(32) DEFAULT 'pending_upload',
  parse_status VARCHAR(32) DEFAULT 'ready',
  visibility VARCHAR(32) DEFAULT 'private',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

## 12.3 material_file

```sql
CREATE TABLE material_file (
  id BIGSERIAL PRIMARY KEY,
  material_id BIGINT NOT NULL,
  file_type VARCHAR(32),
  storage_key TEXT,
  url TEXT,
  size BIGINT,
  duration INT,
  md5 VARCHAR(64),
  created_at TIMESTAMP DEFAULT NOW()
);
```

## 12.4 user_material_relation

```sql
CREATE TABLE user_material_relation (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  material_id BIGINT NOT NULL,
  relation_type VARCHAR(32) DEFAULT 'saved',
  is_favorite BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id, material_id)
);
```

## 12.5 tag

```sql
CREATE TABLE tag (
  id BIGSERIAL PRIMARY KEY,
  team_id BIGINT,
  name VARCHAR(64) NOT NULL,
  color VARCHAR(32),
  created_at TIMESTAMP DEFAULT NOW()
);
```

## 12.6 material_tag

```sql
CREATE TABLE material_tag (
  id BIGSERIAL PRIMARY KEY,
  material_id BIGINT NOT NULL,
  tag_id BIGINT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(material_id, tag_id)
);
```

## 12.7 reply_log

```sql
CREATE TABLE reply_log (
  id BIGSERIAL PRIMARY KEY,
  material_id BIGINT,
  material_code VARCHAR(64),
  external_userid VARCHAR(128),
  open_kfid VARCHAR(128),
  reply_msgid VARCHAR(128),
  reply_status VARCHAR(32),
  error_code VARCHAR(64),
  error_message TEXT,
  retry_count INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

## 12.8 operation_log

```sql
CREATE TABLE operation_log (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT,
  material_id BIGINT,
  action VARCHAR(64),
  payload JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);
```

---

# 13. 消息解析策略

## 13.1 解析结果统一结构

```ts
interface ParsedMaterialInput {
  sourceType: string
  sourcePlatform: string
  sourceMsgId: string
  sourceAccountName?: string
  sourceTitle?: string
  sourceDesc?: string
  sourceUrl?: string
  sourceAppid?: string
  sourcePagepath?: string
  feedType?: number
  copyText?: string
  coverUrl?: string
  mediaId?: string
  rawPayload: any
}
```

## 13.2 文案生成规则

优先级：

1. feed_desc。
2. link.desc。
3. miniprogram.title。
4. text.content。
5. AI 从视频 ASR 文本中摘要。
6. 用户手动填写。

## 13.3 标题生成规则

优先级：

1. link.title。
2. miniprogram.title。
3. feed_desc 前 30 字。
4. 视频文件名。
5. “未命名素材”。

## 13.4 封面生成规则

优先级：

1. link.pic_url。
2. 小程序 thumb_media_id 下载后的图片。
3. 视频第一帧截图。
4. 系统默认封面。

---

# 14. AI 能力规划

## 14.1 MVP 暂不强依赖 AI

MVP 的目标是保存素材，不是创作内容。AI 能力可以作为隐藏能力或灰度入口。

## 14.2 V1 可加入

1. 文案摘要。
2. 爆点提炼。
3. 标题改写。
4. 朋友圈文案改写。
5. 小红书文案改写。
6. 视频脚本拆解。

## 14.3 AI 输入

1. 原文案。
2. 视频 ASR 文本。
3. 行业标签。
4. 用户账号定位。
5. 改写目标。

## 14.4 AI 输出

1. 改写文案。
2. 标题列表。
3. 爆点标签。
4. 拍摄脚本。
5. 口播稿。

---

# 15. 合规与风险边界

## 15.1 视频号原视频下载边界

产品不把”自动下载任意视频号原视频”作为主能力。

允许设计：

1. 用户上传自己已合法保存的视频。
2. 企业自有视频号内容同步。
3. 本地工具导入到素材库。
4. 只保存卡片信息和文案。

不建议设计：

1. 云端模拟微信客户端抓取视频真实地址。
2. 批量下载第三方视频号视频。
3. 承诺无水印下载。
4. 绕过平台访问限制。

### 15.1.1 开源下载工具说明（已核验）

| 工具 | 结论 | 对产品影响 |
|------|------|----------|
| wx_channels_download_py | MITM 代理插件，只能本地运行，无 API | 仅作内部工具提示，不进云端主链路 |
| VideoTranscriptAPI | 有 Commons Clause 许可证，禁止 SaaS 商用 | 仅供架构参考，不可直接商用集成 |
| weixin-favor-kb | Whisper/OCR 模块可复用，但为本地批处理 | V1 视频转写微服务可复用其模块代码 |

## 15.2 版权提示

上传页必须提示：

```text
请确认你拥有该视频的使用权或已获得授权。平台仅提供素材管理与团队协作能力，不鼓励未经授权的搬运、分发或商用。
```

## 15.3 数据权限

1. 个人素材默认私有。
2. 团队素材需用户主动共享。
3. 管理员可查看团队素材。
4. 超级管理员可查看系统日志。
5. 删除素材后进入回收站，保留 7 天后彻底删除。

---

# 16. MVP 排期

## 第 1 阶段：技术验证，2 天

目标：确认企业微信客服能接消息、能回小程序卡片。

任务：

1. 配置企业微信客服。
2. 配置回调 URL。
3. 打通 sync_msg。
4. 打通 send_msg。
5. 回传固定小程序卡片。

验收：

1. 用户发消息，服务端能收到。
2. 服务端能回复小程序卡片。
3. 小程序卡片能打开指定页面。

## 第 2 阶段：素材入库，3 天

目标：完成消息解析与素材保存。

任务：

1. raw_message 表。
2. material 表。
3. 消息解析器。
4. 素材去重。
5. 小程序详情接口。

验收：

1. link / miniprogram / text / video 消息能入库。
2. 文案字段能正确展示。
3. 重复消息不重复创建素材。

## 第 3 阶段：小程序，4 天

目标：完成素材详情和列表。

任务：

1. 登录。
2. 素材详情页。
3. 复制文案。
4. 素材列表。
5. 上传视频。
6. 标签展示。

验收：

1. 点击卡片能打开详情页。
2. 文案可复制。
3. 视频可上传。
4. 列表可查看历史素材。

## 第 4 阶段：后台管理，3 天

目标：完成基础运营后台。

任务：

1. 素材列表。
2. 原始消息列表。
3. 回复日志。
4. 失败重试。
5. 系统配置。

验收：

1. 管理员能看到消息处理全过程。
2. 失败消息能重新解析。
3. 配置项可修改。

## 第 5 阶段：联调与上线，3 天

目标：跑完整链路并准备内测。

任务：

1. 异常处理。
2. 权限校验。
3. 日志完善。
4. 小程序提审准备。
5. 内测账号配置。

验收：

1. 连续 100 条消息处理无阻断。
2. 成功率大于 95%。
3. 平均回复时间小于 10 秒。
4. 失败原因可追踪。

---

# 17. 关键指标

## 17.1 产品指标

1. 日保存素材数。
2. 人均保存素材数。
3. 文案复制次数。
4. 视频补齐率。
5. 素材复用率。
6. 7 日留存。
7. 团队共享率。

## 17.2 技术指标

1. 消息解析成功率。
2. 小程序卡片回复成功率。
3. 平均处理耗时。
4. 重复素材识别率。
5. 上传成功率。
6. 接口错误率。

## 17.3 商业指标

1. 免费用户转付费率。
2. 团队空间开通率。
3. 人均素材数。
4. 素材存储空间使用量。
5. AI 改写使用次数。
6. 续费率。

---

# 18. 付费设计建议

## 18.1 免费版

适合个人体验。

权益：

1. 每月保存 100 条素材。
2. 每月上传 1GB 视频。
3. 基础复制文案。
4. 基础标签。

## 18.2 个人专业版

适合个人运营。

权益：

1. 每月保存 1000 条素材。
2. 每月上传 20GB 视频。
3. AI 改写 300 次。
4. 批量导出。
5. 高级搜索。

## 18.3 团队版

适合运营团队。

权益：

1. 团队素材库。
2. 成员管理。
3. 共享标签。
4. 审核流。
5. 数据看板。
6. 每月 200GB 存储。

## 18.4 企业版

适合内容公司、品牌方、MCN。

权益：

1. 私有化部署。
2. 企业微信深度集成。
3. 自有视频号素材同步。
4. 专属 AI 模型配置。
5. 权限审计。
6. 定制数据报表。

---

# 19. 不做什么

第一版明确不做：

1. 不做任意视频号自动无水印下载。
2. 不做抖音、小红书、快手多平台解析。
3. 不做复杂剪辑。
4. 不做发布排期。
5. 不做账号矩阵管理。
6. 不做直播切片。
7. 不做广告投放。
8. 不做私域 SCRM 全套功能。

---

# 20. 下一步开发清单

## 20.1 技术验证清单

1. 注册 / 准备企业微信主体。
2. 开通微信客服。
3. 配置可 API 管理的客服账号。
4. 配置回调 URL。
5. 获取客服 Secret。
6. 创建微信小程序。
7. 准备小程序卡片页面。
8. 测试 send_msg 小程序卡片。
9. 测试 sync_msg 读取用户消息。
10. 测试不同消息类型返回结构。

## 20.2 产品原型清单

1. 小程序首页。
2. 素材详情页。
3. 素材列表页。
4. 上传视频页。
5. 标签筛选页。
6. 后台仪表盘。
7. 后台素材管理。
8. 后台消息日志。
9. 后台系统配置。

## 20.3 开发优先级

P0：

1. 企业微信客服接收消息。
2. 小程序卡片回复。
3. 素材入库。
4. 素材详情页。
5. 复制文案。

P1：

1. 素材列表。
2. 视频上传。
3. 标签。
4. 后台日志。
5. 失败重试。

P2：

1. 团队空间。
2. AI 改写。
3. 批量导出。
4. 数据看板。
5. 权限管理。

---

# 21. 最终版本判断

这个产品第一版的正确定位是“视频号文案与素材沉淀助手”。

它的商业价值不在于下载视频，而在于把微信生态里的临时灵感变成可复用资产。

第一版只要跑通：

```text
转发
↓
入库
↓
回卡片
↓
复制文案
↓
上传补齐
```

就已经具备可验证价值。

后续再逐步叠加：

```text
团队素材库
↓
AI改写
↓
爆款拆解
↓
内容生产工作台
```

产品不要从”下载工具”开始，要从”素材资产系统”开始。

---

# 22. 开源组件深度核验与低开发量方案

> **v0.2 新增**
> 本章基于对 `downloads/` 目录下三个仓库的深度代码分析，将原第 22、23 章合并更新。

## 22.1 核验结论

三个仓库的**深度代码分析**确认：

| 仓库 | 核心发现 | 对 PRD 的影响 |
|------|---------|--------------|
| wx_channels_download_py | MITM 代理插件，只能本地运行，无 API，无法云端接入 | 只能做内部工具提示，不进主链路 |
| weixin-favor-kb | Faster-Whisper/RapidOCR 模块代码质量高，可直接复用 | V1 视频转写微服务可直接复用其 Whisper+OCR 模块 |
| VideoTranscriptAPI | 架构完整（FastAPI+工厂模式+双ASR+LLM），但有 **Commons Clause 许可证，禁止 SaaS 商用** | 仅供架构参考，不可直接商用集成 |

真正能减少开发量的模块：
1. 企业微信回调直接调用官方 API，不需要第三方 SDK
2. V1 视频转写微服务可复用 weixin-favor-kb 的 Whisper+OCR 模块
3. VideoTranscriptAPI 的工厂模式下载器架构可参考，但需自研避免许可证风险

## 22.2 组件可用性表（深度核验后）

| 模块 | 资源 | 是否真实存在 | 是否建议使用 | 作用 | 风险/限制 |
|---|---|---:|---:|---|---|
| 视频号下载 | wx_channels_download_py | ✅ 是 | ❌ 仅本地工具 | MITM 代理插件，本地运行 | 需本地微信 PC 端、证书、代理，不适合云端 |
| 企业微信 Python 库 | wecom-sdk-py | ✅ 是 | ❌ 不做主链路 | 基础接口封装 | 版本旧、描述少、维护不确定 |
| 企业微信 Node 库 | @sunnoy/wecom | ✅ 是 | ❌ 不做主链路 | OpenClaw 机器人插件 | 偏 AI 机器人，不是素材库后端 SDK |
| 后端框架 | FastAPI | ✅ 是 | ✅ 推荐 | Python API 服务 | 用户已有阿里云服务器，推荐使用 |
| 小程序前端 | uni-app | ✅ 是 | ❌ MVP 暂缓 | 多端开发 | 跨端增加复杂度，MVP 只做微信原生 |
| ASR 转写 | weixin-favor-kb 模块 | ✅ 是 | ✅ V1 参考 | Faster-Whisper + RapidOCR | 本地批处理，V1 微服务可复用其模块代码 |
| 视频转写架构 | VideoTranscriptAPI | ✅ 是 | ❌ 仅参考架构 | FastAPI 异步任务工厂模式 | **有 Commons Clause，禁止 SaaS 商用**，仅供架构参考 |
| ASR | 腾讯云 ASR | ✅ 是 | V1/V2 使用 | 视频音频转文字 | 有成本，需文件转码与任务队列 |

## 22.3 推荐技术架构（v0.2 更新）

**已确认有阿里云服务器，采用 FastAPI + 阿里云服务器方案**：

```text
微信原生小程序
+
FastAPI（阿里云服务器）
├── /api/wecom/callback          企业微信回调入口
├── /api/materials/*             素材 CRUD
├── /api/upload/*                 视频上传到阿里云 OSS
└── /api/reply/*                  小程序卡片回复
+
PostgreSQL（阿里云 RDS）
+
阿里云 OSS（对象存储：封面、视频文件）
+
PM2 进程管理（Linux 直接运行）
```

**暂不使用**：

1. 微信云开发 CloudBase（已有阿里云服务器）
2. NestJS（Python FastAPI 更轻量）
3. Redis/BullMQ（MVP 阶段先简化）
4. 第三方企业微信 SDK（直接调官方 API）
5. uni-app（首版只做微信小程序）
6. VideoTranscriptAPI（许可证限制，不可商用）

## 22.4 组件使用策略

### wx_channels_download_py

**用途**：
1. 验证视频号下载技术原理
2. 给内部运营提供本地辅助工具
3. 后期做”本地导入器”参考思路

**不用于**：
1. ❌ 云端自动下载
2. ❌ SaaS 主链路
3. ❌ 对外承诺一键下载

### weixin-favor-kb（高复用价值）

**代码深度核验结果**：
- `modules/transcribe.py`：`Transcriber` 类，使用 faster-whisper，可直接复用
- `modules/audio.py`：`extract_audio()` 独立函数，ffmpeg 调用逻辑完整
- `modules/ocr.py`：`OCRProcessor` 类，使用 RapidOCR，可批量可单张
- `modules/analyzer.py`：`ContentAnalyzer` 类，LLM 分析提示词可迁移（需改造成模型无关接口）

**用途**：
1. V1 视频转写微服务直接复用其 Whisper + OCR 模块
2. 内部运营素材批处理工具参考

### VideoTranscriptAPI（有许可证风险）

**代码深度核验结果**：
- 架构完整：FastAPI + 工厂模式下载器 + 双 ASR + LLM 总结
- 企业微信通知模块已封装完整
- **许可证为 MIT + Commons Clause，禁止 SaaS 商用**

**用途**：
1. ✅ 参考 FastAPI 异步任务结构
2. ✅ 参考多平台下载器工厂模式
3. ✅ 参考 LLM 总结流程
4. ❌ **不可直接商用集成**

## 22.5 MVP 开发周期

### 3 天验证版

目标：确认最核心链路可跑。

1. 企业微信客服接入配置
2. FastAPI 回调接口
3. 固定回复小程序卡片
4. 小程序详情页打开

### 7 天 MVP

目标：可给内部运营真实使用。

1. 消息入库（raw_message + material）
2. 文案保存
3. 自动回复卡片
4. 素材详情 API
5. 复制文案
6. 素材列表
7. 上传视频到阿里云 OSS

### 14 天内测版

目标：可给小团队试用。

1. 标签管理
2. 全文搜索
3. 重复素材识别
4. 失败日志与重试
5. 管理员查看全部素材
6. 基础统计看板

## 22.6 V1/V2 版本规划

### V1：视频转写版（14—21 天）

视频转写暂不进 MVP，先保留技术可能性。

V1 新增（参考 weixin-favor-kb 模块）：
```text
独立视频转写微服务
├── FastAPI + FFmpeg
├── Faster-Whisper（复用 weixin-favor-kb/modules/transcribe.py）
├── RapidOCR（复用 weixin-favor-kb/modules/ocr.py）
└── LLM 总结（自研，参考 VideoTranscriptAPI 架构）
```

### V2：团队素材资产版（3—6 周）

1. 团队素材库
2. 标签体系
3. 权限管理
4. 批量导入
5. 批量转写
6. 素材复用统计

## 22.7 最终判断

这批项目不会把 MVP 开发量继续压低很多，因为 MVP 的核心难点不在视频处理，而在**企业微信接收 + 小程序回卡片 + 素材入库**。

但它们能显著减少 V1/V2 的开发量。

最终采用策略：
```text
MVP 不接视频转写开源项目
V1 接入参考 weixin-favor-kb 模块的独立视频转写微服务
V2 做批量转写、标签、总结、素材知识库
```

其中最值得参考的是：
1. **weixin-favor-kb**：Whisper + OCR 模块代码质量高，可直接复用
2. **VideoTranscriptAPI**：完整异步架构，但许可证禁止 SaaS 商用，仅供架构参考
3. **wx_channels_download_py**：仅作为本地下载辅助工具，不进云端主链路


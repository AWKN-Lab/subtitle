# 数据库文档（Database Document）

> 文档编号：DOC-DB-001
> 对应工程文档：user-management-design.md / homepage-upgrade-design.md / ai-assistant-upgrade-design.md / audio-foreign-upgrade-design.md
> 版本：v1.0
> 更新时间：2026-05-27

---

## 一、现有表结构

### 1.1 user_account（用户账号表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 用户ID |
| username | TEXT | NOT NULL UNIQUE | 用户名 |
| password_hash | TEXT | NOT NULL | SHA256+salt密码哈希 |
| email | TEXT | | 邮箱 |
| phone | TEXT | UNIQUE | 手机号（DOC-3/DOC-USER新增） |
| nickname | TEXT | | 昵称（DOC-3/DOC-USER新增） |
| avatar_url | TEXT | | 头像URL（DOC-3/DOC-USER新增） |
| role | TEXT | NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')) | 角色（DOC-USER新增） |
| vip_level | TEXT | NOT NULL DEFAULT 'free' CHECK(vip_level IN ('free', 'monthly', 'yearly', 'permanent')) | VIP等级（DOC-3新增） |
| vip_expire_at | TIMESTAMP | | VIP过期时间（DOC-3新增） |
| balance | INTEGER | NOT NULL DEFAULT 0 | 余额（DOC-3新增） |
| wechat_openid | TEXT | UNIQUE | 微信OpenID（DOC-USER新增） |
| last_login_at | TIMESTAMP | | 最后登录时间（DOC-USER新增） |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：
- `idx_user_account_phone` (phone) UNIQUE
- `idx_user_account_wechat_openid` (wechat_openid) UNIQUE

### 1.2 media_file（媒体文件表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 文件ID |
| user_id | INTEGER | FOREIGN KEY → user_account(id) ON DELETE SET NULL | 上传用户 |
| filename | TEXT | NOT NULL | 文件名 |
| path | TEXT | NOT NULL | 存储路径 |
| size | INTEGER | | 文件大小 |
| mime_type | TEXT | | MIME类型 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_media_file_user_id` (user_id)

### 1.3 video_project（视频项目表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 项目ID |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 所属用户 |
| name | TEXT | NOT NULL | 项目名称 |
| media_file_id | INTEGER | FOREIGN KEY → media_file(id) ON DELETE SET NULL | 关联媒体文件 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_video_project_user_id` (user_id)

### 1.4 processing_job（处理任务表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 任务ID |
| user_id | INTEGER | FOREIGN KEY → user_account(id) ON DELETE SET NULL | 提交用户 |
| project_id | INTEGER | FOREIGN KEY → video_project(id) ON DELETE SET NULL | 关联项目 |
| steps | TEXT | | 处理步骤JSON |
| status | TEXT | DEFAULT 'pending' | 任务状态 |
| progress | INTEGER | DEFAULT 0 | 进度百分比 |
| options | TEXT | | 选项JSON（迁移新增） |
| error_message | TEXT | | 错误信息（迁移新增） |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

**索引**：
- `idx_processing_job_user_id` (user_id)
- `idx_processing_job_status` (status)

### 1.5 job_artifact（任务产物表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 产物ID |
| job_id | INTEGER | NOT NULL FOREIGN KEY → processing_job(id) ON DELETE CASCADE | 关联任务 |
| type | TEXT | NOT NULL | 产物类型 |
| path | TEXT | NOT NULL | 存储路径 |
| size | INTEGER | | 文件大小 |
| content | TEXT | | 内容文本（迁移新增） |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_job_artifact_job_id` (job_id)

### 1.6 audit_log（审计日志表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 日志ID |
| user_id | INTEGER | FOREIGN KEY → user_account(id) ON DELETE SET NULL | 操作用户 |
| action | TEXT | NOT NULL | 操作类型 |
| resource | TEXT | | 资源标识 |
| details | TEXT | | 详情JSON |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：
- `idx_audit_log_user_id` (user_id)
- `idx_audit_log_created_at` (created_at)

### 1.7 auth_token（认证Token表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | TokenID |
| token | TEXT | NOT NULL UNIQUE | Token字符串 |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 所属用户 |
| expires_at | TIMESTAMP | NOT NULL | 过期时间 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

---

## 二、支付体系表（DOC-3）

### 2.1 vip_product（VIP产品表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 产品ID |
| name | TEXT | NOT NULL | 产品名称 |
| type | TEXT | NOT NULL CHECK(type IN ('monthly', 'yearly', 'permanent')) | 产品类型 |
| price_fen | INTEGER | NOT NULL | 价格（分） |
| duration_days | INTEGER | NOT NULL | 有效天数 |
| is_active | INTEGER | NOT NULL DEFAULT 1 | 是否上架 |
| sort_order | INTEGER | NOT NULL DEFAULT 0 | 排序 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

### 2.2 payment_order（支付订单表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 订单ID |
| out_trade_no | TEXT | NOT NULL UNIQUE | 商户订单号 |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| product_id | INTEGER | NOT NULL FOREIGN KEY → vip_product(id) | 产品ID |
| amount_fen | INTEGER | NOT NULL | 金额（分） |
| pay_channel | TEXT | NOT NULL CHECK(pay_channel IN ('wechat', 'alipay', 'activation_code')) | 支付渠道 |
| status | TEXT | NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'expired', 'refunded')) | 订单状态 |
| wx_transaction_id | TEXT | | 微信交易号 |
| alipay_trade_no | TEXT | | 支付宝交易号 |
| paid_at | TIMESTAMP | | 支付时间 |
| expired_at | TIMESTAMP | | 过期时间 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：
- `idx_payment_order_user_id` (user_id)
- `idx_payment_order_status` (status)

### 2.3 user_vip（用户VIP表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL UNIQUE FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| vip_type | TEXT | NOT NULL DEFAULT 'free' CHECK(vip_type IN ('free', 'monthly', 'yearly', 'permanent')) | VIP类型 |
| expire_at | TIMESTAMP | | 过期时间 |
| activated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 激活时间 |

### 2.4 user_wallet（用户钱包表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL UNIQUE FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| balance_fen | INTEGER | NOT NULL DEFAULT 0 | 余额（分） |
| total_income_fen | INTEGER | NOT NULL DEFAULT 0 | 累计收入 |
| total_withdraw_fen | INTEGER | NOT NULL DEFAULT 0 | 累计提现 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

### 2.5 wallet_transaction（钱包交易记录表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| type | TEXT | NOT NULL CHECK(type IN ('recharge', 'consume', 'withdraw', 'commission', 'activation_code')) | 交易类型 |
| amount_fen | INTEGER | NOT NULL | 金额（分） |
| balance_after_fen | INTEGER | NOT NULL | 交易后余额 |
| related_order_no | TEXT | | 关联订单号 |
| description | TEXT | | 描述 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_wallet_transaction_user_id` (user_id)

### 2.6 activation_code（激活码表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| code | TEXT | NOT NULL UNIQUE | 激活码 |
| amount_fen | INTEGER | NOT NULL DEFAULT 0 | 金额（分） |
| vip_product_id | INTEGER | FOREIGN KEY → vip_product(id) | 关联产品 |
| created_by | INTEGER | FOREIGN KEY → user_account(id) ON DELETE SET NULL | 创建者 |
| used_by | INTEGER | FOREIGN KEY → user_account(id) ON DELETE SET NULL | 使用者 |
| status | TEXT | NOT NULL DEFAULT 'unused' CHECK(status IN ('unused', 'used', 'disabled')) | 状态 |
| expires_at | TIMESTAMP | | 过期时间 |
| used_at | TIMESTAMP | | 使用时间 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_activation_code` (code) UNIQUE

### 2.7 referral_relation（推荐关系表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| referrer_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 推荐人 |
| referee_id | INTEGER | NOT NULL UNIQUE FOREIGN KEY → user_account(id) ON DELETE CASCADE | 被推荐人 |
| commission_rate | REAL | NOT NULL DEFAULT 0.2 | 佣金比例 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_referral_relation_referrer_id` (referrer_id)

### 2.8 withdraw_request（提现申请表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| amount_fen | INTEGER | NOT NULL | 金额（分） |
| alipay_account | TEXT | NOT NULL | 支付宝账号 |
| real_name | TEXT | NOT NULL | 真实姓名 |
| status | TEXT | NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'completed')) | 状态 |
| reviewed_at | TIMESTAMP | | 审核时间 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_withdraw_request_user_id` (user_id)

---

## 三、用户认证临时表（DOC-USER）

### 3.1 sms_verification（短信验证码表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| phone | TEXT | NOT NULL | 手机号 |
| code | TEXT | NOT NULL | 验证码 |
| code_type | INTEGER | NOT NULL DEFAULT 1 | 类型：1=登录, 0=注册 |
| expires_at | TEXT | NOT NULL | 过期时间戳 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_sms_verification_phone` (phone)

### 3.2 wechat_oauth_state（微信OAuth状态表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| state | TEXT | NOT NULL UNIQUE | 防CSRF状态码 |
| expires_at | TEXT | NOT NULL | 过期时间戳 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_wechat_oauth_state` (state)

---

## 四、首页升级新增表（DOC-HOME-001）

### 4.1 user_preference（用户偏好设置表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| preferred_source_lang | TEXT | DEFAULT 'auto' | 首选源语言 |
| preferred_target_lang | TEXT | DEFAULT 'en' | 首选目标语言 |
| preferred_engine | TEXT | DEFAULT 'edge' | 首选引擎 |
| preferred_voice | TEXT | | 首选声音 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

**约束**：UNIQUE(user_id)

### 4.2 task_thumbnail（任务缩略图表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| task_id | TEXT | NOT NULL | 任务ID |
| thumbnail_path | TEXT | | 缩略图路径 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**约束**：UNIQUE(task_id)

### 4.3 engine_health_log（引擎健康度日志表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| engine_id | TEXT | NOT NULL | 引擎ID |
| language | TEXT | | 语言代码 |
| status | TEXT | NOT NULL CHECK(status IN ('available', 'unavailable', 'degraded')) | 状态 |
| latency_ms | INTEGER | | 延迟毫秒 |
| success_rate | REAL | | 成功率 |
| checked_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 检查时间 |

**索引**：`idx_engine_health_engine` (engine_id, checked_at)

---

## 五、AI助手升级新增表（DOC-AI-002）

### 5.1 ai_conversation_context（AI对话上下文表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| session_id | TEXT | NOT NULL | 会话ID |
| context_json | TEXT | NOT NULL | 上下文JSON |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

**约束**：UNIQUE(user_id, session_id)
**索引**：`idx_ai_context_user` (user_id, updated_at)

### 5.2 ai_intent_log（用户意图识别日志表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | | 用户ID（可匿名） |
| input_text | TEXT | NOT NULL | 输入文本 |
| matched_intent | TEXT | | 匹配到的意图 |
| confidence | REAL | | 置信度 |
| handled | BOOLEAN | DEFAULT FALSE | 是否已处理 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**索引**：`idx_ai_intent_user` (user_id, created_at)

---

## 六、音频转外语升级新增表（DOC-AUDIO-003）

### 6.1 voice_preview（声音预览缓存表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| voice_id | TEXT | NOT NULL | 声音ID |
| engine_id | TEXT | NOT NULL | 引擎ID |
| language | TEXT | NOT NULL | 语言代码 |
| preview_path | TEXT | NOT NULL | 预览文件路径 |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

**约束**：UNIQUE(voice_id, engine_id, language)
**索引**：`idx_voice_preview_lookup` (voice_id, engine_id, language)

### 6.2 audio_postprocess_job（音频后处理任务表）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | ID |
| user_id | INTEGER | NOT NULL FOREIGN KEY → user_account(id) ON DELETE CASCADE | 用户ID |
| source_audio_path | TEXT | NOT NULL | 源音频路径 |
| output_audio_path | TEXT | | 输出音频路径 |
| process_type | TEXT | NOT NULL CHECK(process_type IN ('normalize', 'denoise', 'mix')) | 处理类型 |
| status | TEXT | DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'done', 'failed')) | 状态 |
| params_json | TEXT | | 参数JSON |
| created_at | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| completed_at | TIMESTAMP | | 完成时间 |

**索引**：`idx_audio_postprocess_user` (user_id, status)

---

## 七、ER 关系图

```
user_account ||--o{ media_file : uploads
user_account ||--o{ video_project : owns
user_account ||--o{ processing_job : submits
user_account ||--o{ audit_log : generates
user_account ||--o{ auth_token : has
user_account ||--o{ payment_order : places
user_account ||--o{ user_vip : has
user_account ||--o{ user_wallet : has
user_account ||--o{ wallet_transaction : has
user_account ||--o{ activation_code : creates
user_account ||--o{ activation_code : uses
user_account ||--o{ referral_relation : refers
user_account ||--o{ referral_relation : referred_by
user_account ||--o{ withdraw_request : requests
user_account ||--o{ user_preference : has
user_account ||--o{ ai_conversation_context : has
user_account ||--o{ ai_intent_log : generates
user_account ||--o{ audio_postprocess_job : submits

video_project ||--o{ processing_job : has
media_file ||--o{ video_project : belongs_to
processing_job ||--o{ job_artifact : produces

vip_product ||--o{ payment_order : ordered
vip_product ||--o{ activation_code : linked_to
```

---

## 八、迁移策略

### 8.1 已有迁移（已执行）

```sql
-- processing_job 扩展
ALTER TABLE processing_job ADD COLUMN options TEXT;
ALTER TABLE processing_job ADD COLUMN error_message TEXT;

-- job_artifact 扩展
ALTER TABLE job_artifact ADD COLUMN content TEXT;

-- user_account 扩展（DOC-3 + DOC-USER）
ALTER TABLE user_account ADD COLUMN phone TEXT;
ALTER TABLE user_account ADD COLUMN nickname TEXT;
ALTER TABLE user_account ADD COLUMN avatar_url TEXT;
ALTER TABLE user_account ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin'));
ALTER TABLE user_account ADD COLUMN vip_level TEXT NOT NULL DEFAULT 'free' CHECK(vip_level IN ('free', 'monthly', 'yearly', 'permanent'));
ALTER TABLE user_account ADD COLUMN vip_expire_at TIMESTAMP;
ALTER TABLE user_account ADD COLUMN balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_account ADD COLUMN wechat_openid TEXT;
ALTER TABLE user_account ADD COLUMN last_login_at TIMESTAMP;
```

### 8.2 待执行迁移（DOC-HOME-001）

```sql
CREATE TABLE IF NOT EXISTS user_preference (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    preferred_source_lang TEXT DEFAULT 'auto',
    preferred_target_lang TEXT DEFAULT 'en',
    preferred_engine TEXT DEFAULT 'edge',
    preferred_voice TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS task_thumbnail (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    thumbnail_path TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(task_id)
);

CREATE TABLE IF NOT EXISTS engine_health_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    engine_id TEXT NOT NULL,
    language TEXT,
    status TEXT NOT NULL CHECK(status IN ('available', 'unavailable', 'degraded')),
    latency_ms INTEGER,
    success_rate REAL,
    checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_engine_health_engine ON engine_health_log(engine_id, checked_at);
```

### 8.3 待执行迁移（DOC-AI-002）

```sql
CREATE TABLE IF NOT EXISTS ai_conversation_context (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    session_id TEXT NOT NULL,
    context_json TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
    UNIQUE(user_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_context_user ON ai_conversation_context(user_id, updated_at);

CREATE TABLE IF NOT EXISTS ai_intent_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    input_text TEXT NOT NULL,
    matched_intent TEXT,
    confidence REAL,
    handled BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_intent_user ON ai_intent_log(user_id, created_at);
```

### 8.4 待执行迁移（DOC-AUDIO-003）

```sql
CREATE TABLE IF NOT EXISTS voice_preview (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    voice_id TEXT NOT NULL,
    engine_id TEXT NOT NULL,
    language TEXT NOT NULL,
    preview_path TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(voice_id, engine_id, language)
);

CREATE INDEX IF NOT EXISTS idx_voice_preview_lookup ON voice_preview(voice_id, engine_id, language);

CREATE TABLE IF NOT EXISTS audio_postprocess_job (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    source_audio_path TEXT NOT NULL,
    output_audio_path TEXT,
    process_type TEXT NOT NULL CHECK(process_type IN ('normalize', 'denoise', 'mix')),
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'done', 'failed')),
    params_json TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audio_postprocess_user ON audio_postprocess_job(user_id, status);
```

---

*文档版本：v1.0*
*创建时间：2026-05-27*

-- 用户账号表
CREATE TABLE IF NOT EXISTS user_account (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 媒体文件表
CREATE TABLE IF NOT EXISTS media_file (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    filename TEXT NOT NULL,
    path TEXT NOT NULL,
    size INTEGER,
    mime_type TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE SET NULL
);

-- 视频项目表
CREATE TABLE IF NOT EXISTS video_project (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    media_file_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
    FOREIGN KEY (media_file_id) REFERENCES media_file(id) ON DELETE SET NULL
);

-- 处理任务表
CREATE TABLE IF NOT EXISTS processing_job (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    project_id INTEGER,
    steps TEXT,
    status TEXT DEFAULT 'pending',
    progress INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE SET NULL,
    FOREIGN KEY (project_id) REFERENCES video_project(id) ON DELETE SET NULL
);

-- 任务产物表
CREATE TABLE IF NOT EXISTS job_artifact (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    path TEXT NOT NULL,
    size INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (job_id) REFERENCES processing_job(id) ON DELETE CASCADE
);

-- 审计日志表
CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT NOT NULL,
    resource TEXT,
    details TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE SET NULL
);

-- 认证 Token 表
CREATE TABLE IF NOT EXISTS auth_token (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_media_file_user_id ON media_file(user_id);
CREATE INDEX IF NOT EXISTS idx_video_project_user_id ON video_project(user_id);
CREATE INDEX IF NOT EXISTS idx_processing_job_user_id ON processing_job(user_id);
CREATE INDEX IF NOT EXISTS idx_processing_job_status ON processing_job(status);
CREATE INDEX IF NOT EXISTS idx_job_artifact_job_id ON job_artifact(job_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_user_id ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);

-- 短信验证码临时表
CREATE TABLE IF NOT EXISTS sms_verification (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    code TEXT NOT NULL,
    code_type INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sms_verification_phone ON sms_verification(phone);

-- 微信 OAuth state 临时表
CREATE TABLE IF NOT EXISTS wechat_oauth_state (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    state TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_wechat_oauth_state ON wechat_oauth_state(state);

-- 唯一索引：手机号
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_account_phone ON user_account(phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_account_wechat_openid ON user_account(wechat_openid);

CREATE TABLE IF NOT EXISTS vip_product (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('monthly', 'yearly', 'permanent')),
    price_fen INTEGER NOT NULL,
    duration_days INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_order (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    out_trade_no TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    amount_fen INTEGER NOT NULL,
    pay_channel TEXT NOT NULL CHECK(pay_channel IN ('wechat', 'alipay', 'activation_code')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'expired', 'refunded')),
    wx_transaction_id TEXT,
    alipay_trade_no TEXT,
    paid_at TIMESTAMP,
    expired_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES vip_product(id)
);

CREATE INDEX IF NOT EXISTS idx_payment_order_user_id ON payment_order(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_order_status ON payment_order(status);

CREATE TABLE IF NOT EXISTS user_vip (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    vip_type TEXT NOT NULL DEFAULT 'free' CHECK(vip_type IN ('free', 'monthly', 'yearly', 'permanent')),
    expire_at TIMESTAMP,
    activated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_wallet (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    balance_fen INTEGER NOT NULL DEFAULT 0,
    total_income_fen INTEGER NOT NULL DEFAULT 0,
    total_withdraw_fen INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wallet_transaction (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('recharge', 'consume', 'withdraw', 'commission', 'activation_code')),
    amount_fen INTEGER NOT NULL,
    balance_after_fen INTEGER NOT NULL,
    related_order_no TEXT,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_wallet_transaction_user_id ON wallet_transaction(user_id);

CREATE TABLE IF NOT EXISTS activation_code (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    amount_fen INTEGER NOT NULL DEFAULT 0,
    vip_product_id INTEGER,
    created_by INTEGER,
    used_by INTEGER,
    status TEXT NOT NULL DEFAULT 'unused' CHECK(status IN ('unused', 'used', 'disabled')),
    expires_at TIMESTAMP,
    used_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (vip_product_id) REFERENCES vip_product(id),
    FOREIGN KEY (created_by) REFERENCES user_account(id) ON DELETE SET NULL,
    FOREIGN KEY (used_by) REFERENCES user_account(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_activation_code ON activation_code(code);

CREATE TABLE IF NOT EXISTS referral_relation (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER NOT NULL,
    referee_id INTEGER NOT NULL UNIQUE,
    commission_rate REAL NOT NULL DEFAULT 0.2,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (referrer_id) REFERENCES user_account(id) ON DELETE CASCADE,
    FOREIGN KEY (referee_id) REFERENCES user_account(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_referral_relation_referrer_id ON referral_relation(referrer_id);

CREATE TABLE IF NOT EXISTS withdraw_request (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    amount_fen INTEGER NOT NULL,
    alipay_account TEXT NOT NULL,
    real_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'completed')),
    reviewed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_withdraw_request_user_id ON withdraw_request(user_id);

-- 迁移脚本：添加 options 和 error_message 字段
-- 注意：如果表已存在且有数据，请先备份
ALTER TABLE processing_job ADD COLUMN options TEXT;
ALTER TABLE processing_job ADD COLUMN error_message TEXT;
ALTER TABLE job_artifact ADD COLUMN content TEXT;

-- 用户表扩展：与 DOC-3 支付体系兼容
ALTER TABLE user_account ADD COLUMN phone TEXT;
ALTER TABLE user_account ADD COLUMN nickname TEXT;
ALTER TABLE user_account ADD COLUMN avatar_url TEXT;
ALTER TABLE user_account ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin'));
ALTER TABLE user_account ADD COLUMN vip_level TEXT NOT NULL DEFAULT 'free' CHECK(vip_level IN ('free', 'monthly', 'yearly', 'permanent'));
ALTER TABLE user_account ADD COLUMN vip_expire_at TIMESTAMP;
ALTER TABLE user_account ADD COLUMN balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_account ADD COLUMN wechat_openid TEXT;
ALTER TABLE user_account ADD COLUMN last_login_at TIMESTAMP;

-- DOC-HOME-001: 用户偏好设置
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

-- DOC-HOME-001: 任务缩略图
CREATE TABLE IF NOT EXISTS task_thumbnail (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    thumbnail_path TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(task_id)
);

-- DOC-HOME-001: 引擎健康度统计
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

-- DOC-AI-002: AI对话上下文（短期记忆）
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

-- DOC-AI-002: 用户意图识别日志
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

-- DOC-AUDIO-003: 声音预览缓存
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

-- DOC-AUDIO-003: 音频后处理任务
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
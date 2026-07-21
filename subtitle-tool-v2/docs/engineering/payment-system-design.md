# 用户支付体系 技术方案

## 元数据

| 字段 | 值 |
|------|-----|
| 日期 | 2026-05-24 |
| 功能 | 用户支付体系 |
| 版本 | v1.0 |
| 状态 | 草稿 |
| 优先级 | P1 |
| 依赖 | auth 模块（已有）、SQLite（已有） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\api\ApiService.js`（L183-L200 支付API、L289-L291 提现、L323-L329 余额、L360-L362 兑换码、L281-L287 推广） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\pages\computing\recharge.js`（充值页UI+二维码弹窗+1s轮询+5min超时） |
| 源码参考 | `AppData\Local\Temp\jianyin_agent_extract\src\pages\computing\mywallet.js`（钱包页UI+推广链接+下级用户表） |

---

## 1. 问题定义

### 当前状态
智影字幕通(subtitle-tool-v2)是纯本地免费工具，无支付能力：
- 后端 FastAPI (端口19003) 仅有视频处理、转写、翻译等业务API
- 前端 React 18 + TypeScript + Zustand，无支付相关组件
- 数据库 SQLite，仅有 `user_account` / `auth_token` 等基础表
- 认证体系已有 `require_auth` 装饰器，可复用

### 目标状态
从剪映小助手 v5.0.1 吸收支付能力，实现：
1. VIP 商品体系（月卡/年卡/永久）
2. 微信 Native 扫码支付 + 支付宝当面付扫码支付
3. 订单创建→二维码展示→1s轮询→5min超时的完整支付流程
4. 兑换码兑换余额
5. 钱包（余额查询、变动记录、提现申请）
6. 推广体系（推广链接、下级用户、分成比例）

### 约束条件
- 支付密钥必须从环境变量读取，禁止硬编码
- 微信支付需要商户号（MCH_ID），需提前申请
- 支付宝当面付需要 APP_ID + 私钥，需提前申请
- 订单轮询间隔 1 秒，超时 5 分钟（与源项目一致）
- 金额单位统一为分（整数），避免浮点精度问题
- 回调接口必须验签，防止伪造通知
- 本地部署场景下，回调需用内网穿透或公网可达地址

---

## 2. 方案选项

### 方案 A: 自建支付（微信 Native + 支付宝当面付）

| 维度 | 评估 |
|------|------|
| 复杂度 | 高 — 需对接微信/支付宝两套SDK，处理回调、签名、对账 |
| 性能 | 直连支付平台，延迟低（<200ms 创建订单） |
| 可维护性 | 中 — 需维护商户配置、证书更新、SDK升级 |
| 风险 | 需要企业商户号；回调安全需严格验签；费率固定（微信0.6%、支付宝0.6%） |
| 交付周期 | 3-4 周 |

### 方案 B: 先做兑换码，后续接支付

| 维度 | 评估 |
|------|------|
| 复杂度 | 低 — 仅需兑换码生成/验证逻辑，无第三方依赖 |
| 性能 | 无支付网关依赖，纯本地验证 |
| 可维护性 | 高 — 无第三方SDK依赖 |
| 风险 | 商业化能力受限，无法自助购买；需人工发码 |
| 交付周期 | 1 周 |

### 方案 C: 第三方聚合支付（如 Payjs / 虎皮椒）

| 维度 | 评估 |
|------|------|
| 复杂度 | 中 — 一套API覆盖微信+支付宝，回调统一 |
| 性能 | 多一层转发，延迟增加 100-300ms |
| 可维护性 | 中 — 依赖第三方稳定性；费率更高（1%-2%） |
| 风险 | 第三方跑路风险；资金安全依赖第三方；聚合平台可能被风控 |
| 交付周期 | 1.5-2 周 |

### 推荐方案: A（自建支付）

**理由**：
1. 源项目已有完整自建支付的实现模式（微信Native + 支付宝当面付），可直接复用架构设计
2. 长期看费率最低（0.6% vs 聚合1%-2%），资金直接到商户账户
3. 不依赖第三方，可控性最强
4. 兑换码作为方案A的子集，可先实现兑换码做MVP验证，再接支付

**实施策略**：分两期交付
- **P0（第1周）**: 兑换码 + VIP商品表 + 钱包余额（方案B子集，可独立上线）
- **P1（第2-4周）**: 微信支付 + 支付宝支付 + 推广体系

---

## 3. 实现步骤

### Step 1: 数据库表设计

- 动作: 在 `schema.sql` 中新增 6 张支付相关表
- 产出: `src/database/schema.sql`（追加）
- 验证: `python -c "from src.database.connection import init_database; init_database(); print('OK')"`

```sql
-- VIP商品表
CREATE TABLE IF NOT EXISTS vip_product (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('monthly', 'yearly', 'permanent')),
    price_fen INTEGER NOT NULL,
    duration_days INTEGER NOT NULL,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 订单表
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
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES vip_product(id)
);

-- 用户VIP表
CREATE TABLE IF NOT EXISTS user_vip (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    vip_type TEXT NOT NULL DEFAULT 'free' CHECK(vip_type IN ('free', 'monthly', 'yearly', 'permanent')),
    expire_at TIMESTAMP,
    activated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

-- 钱包余额表
CREATE TABLE IF NOT EXISTS user_wallet (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    balance_fen INTEGER NOT NULL DEFAULT 0,
    total_income_fen INTEGER NOT NULL DEFAULT 0,
    total_withdraw_fen INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

-- 钱包流水表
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

-- 兑换码表
CREATE TABLE IF NOT EXISTS activation_code (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    amount_fen INTEGER NOT NULL,
    vip_product_id INTEGER,
    created_by INTEGER,
    used_by INTEGER,
    used_at TIMESTAMP,
    status TEXT NOT NULL DEFAULT 'unused' CHECK(status IN ('unused', 'used', 'disabled')),
    expires_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES user_account(id) ON DELETE SET NULL,
    FOREIGN KEY (used_by) REFERENCES user_account(id) ON DELETE SET NULL,
    FOREIGN KEY (vip_product_id) REFERENCES vip_product(id) ON DELETE SET NULL
);

-- 推广关系表
CREATE TABLE IF NOT EXISTS referral_relation (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER NOT NULL,
    referee_id INTEGER NOT NULL,
    commission_rate INTEGER NOT NULL DEFAULT 20,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (referrer_id) REFERENCES user_account(id) ON DELETE CASCADE,
    FOREIGN KEY (referee_id) REFERENCES user_account(id) ON DELETE CASCADE,
    UNIQUE(referee_id)
);

-- 提现申请表
CREATE TABLE IF NOT EXISTS withdraw_request (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    amount_fen INTEGER NOT NULL,
    alipay_account TEXT NOT NULL,
    real_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'completed')),
    reviewed_at TIMESTAMP,
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES user_account(id) ON DELETE CASCADE
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_payment_order_user_id ON payment_order(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_order_status ON payment_order(status);
CREATE INDEX IF NOT EXISTS idx_payment_order_out_trade_no ON payment_order(out_trade_no);
CREATE INDEX IF NOT EXISTS idx_wallet_transaction_user_id ON wallet_transaction(user_id);
CREATE INDEX IF NOT EXISTS idx_activation_code_code ON activation_code(code);
CREATE INDEX IF NOT EXISTS idx_referral_relation_referrer_id ON referral_relation(referrer_id);
CREATE INDEX IF NOT EXISTS idx_withdraw_request_user_id ON withdraw_request(user_id);
```

### Step 2: 支付配置模块

- 动作: 创建支付配置读取模块，所有密钥从环境变量获取
- 产出: `src/services/payment/config.py`
- 验证: `python -c "from src.services.payment.config import PaymentConfig; c=PaymentConfig(); print(c.wx_mch_id or 'WX_MCH_ID not set')"`

```python
import os
from pathlib import Path
from dataclasses import dataclass


@dataclass
class PaymentConfig:
    wx_app_id: str = os.environ.get("WX_APP_ID", "")
    wx_mch_id: str = os.environ.get("WX_MCH_ID", "")
    wx_api_key: str = os.environ.get("WX_API_KEY", "")
    wx_cert_path: str = os.environ.get("WX_CERT_PATH", "")
    wx_key_path: str = os.environ.get("WX_KEY_PATH", "")
    wx_notify_url: str = os.environ.get("WX_NOTIFY_URL", "")

    alipay_app_id: str = os.environ.get("ALIPAY_APP_ID", "")
    alipay_private_key: str = os.environ.get("ALIPAY_PRIVATE_KEY", "")
    alipay_public_key: str = os.environ.get("ALIPAY_PUBLIC_KEY", "")
    alipay_notify_url: str = os.environ.get("ALIPAY_NOTIFY_URL", "")

    order_timeout_seconds: int = int(os.environ.get("ORDER_TIMEOUT_SECONDS", "300"))
    poll_interval_seconds: int = 1

    def validate_wechat(self) -> bool:
        return all([self.wx_app_id, self.wx_mch_id, self.wx_api_key, self.wx_notify_url])

    def validate_alipay(self) -> bool:
        return all([self.alipay_app_id, self.alipay_private_key, self.alipay_public_key, self.alipay_notify_url])
```

### Step 3: 订单核心服务

- 动作: 实现订单创建、查询、过期清理的核心逻辑
- 产出: `src/services/payment/order_service.py`
- 验证: `python -c "from src.services.payment.order_service import OrderService; print('OK')"`

```python
import uuid
import time
from datetime import datetime, timedelta
from src.database.connection import get_connection
from src.services.payment.config import PaymentConfig


class OrderService:
    def __init__(self, config: PaymentConfig | None = None):
        self.config = config or PaymentConfig()

    def generate_trade_no(self) -> str:
        now = datetime.now()
        date_str = now.strftime("%Y%m%d%H%M%S")
        short_uuid = uuid.uuid4().hex[:8]
        return f"ZY{date_str}{short_uuid}"

    def create_order(self, user_id: int, product_id: int, pay_channel: str) -> dict:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, name, price_fen, type, duration_days FROM vip_product WHERE id = ? AND is_active = 1",
                (product_id,)
            )
            product = cursor.fetchone()
            if not product:
                raise ValueError(f"商品不存在或已下架: product_id={product_id}")

            out_trade_no = self.generate_trade_no()
            expired_at = datetime.now() + timedelta(seconds=self.config.order_timeout_seconds)

            cursor.execute(
                """INSERT INTO payment_order
                   (out_trade_no, user_id, product_id, amount_fen, pay_channel, status, expired_at)
                   VALUES (?, ?, ?, ?, ?, 'pending', ?)""",
                (out_trade_no, user_id, product_id, product["price_fen"], pay_channel, expired_at.isoformat())
            )
            conn.commit()

            return {
                "out_trade_no": out_trade_no,
                "amount_fen": product["price_fen"],
                "product_name": product["name"],
                "product_type": product["type"],
                "expired_at": expired_at.isoformat(),
            }

    def query_order(self, out_trade_no: str) -> dict | None:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM payment_order WHERE out_trade_no = ?",
                (out_trade_no,)
            )
            row = cursor.fetchone()
            if not row:
                return None
            return {
                "out_trade_no": row["out_trade_no"],
                "status": row["status"],
                "amount_fen": row["amount_fen"],
                "pay_channel": row["pay_channel"],
                "paid_at": row["paid_at"],
                "created_at": row["created_at"],
            }

    def mark_order_paid(self, out_trade_no: str, transaction_id: str, channel: str) -> bool:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT status, product_id, user_id FROM payment_order WHERE out_trade_no = ?",
                (out_trade_no,)
            )
            order = cursor.fetchone()
            if not order or order["status"] != "pending":
                return False

            now = datetime.now().isoformat()
            tx_column = "wx_transaction_id" if channel == "wechat" else "alipay_trade_no"
            cursor.execute(
                f"""UPDATE payment_order
                    SET status = 'paid', {tx_column} = ?, paid_at = ?, updated_at = ?
                    WHERE out_trade_no = ? AND status = 'pending'""",
                (transaction_id, now, now, out_trade_no)
            )
            if cursor.rowcount == 0:
                return False

            cursor.execute(
                "SELECT type, duration_days FROM vip_product WHERE id = ?",
                (order["product_id"],)
            )
            product = cursor.fetchone()

            self._activate_vip(cursor, order["user_id"], product["type"], product["duration_days"])
            self._add_wallet_from_purchase(cursor, order["user_id"], order["product_id"])

            conn.commit()
            return True

    def expire_stale_orders(self) -> int:
        with get_connection() as conn:
            cursor = conn.cursor()
            now = datetime.now().isoformat()
            cursor.execute(
                """UPDATE payment_order
                    SET status = 'expired', updated_at = ?
                    WHERE status = 'pending' AND expired_at < ?""",
                (now, now)
            )
            conn.commit()
            return cursor.rowcount

    def _activate_vip(self, cursor, user_id: int, vip_type: str, duration_days: int):
        cursor.execute("SELECT id, vip_type, expire_at FROM user_vip WHERE user_id = ?", (user_id,))
        existing = cursor.fetchone()

        now = datetime.now()
        if existing and existing["vip_type"] != "free" and existing["expire_at"]:
            current_expire = datetime.fromisoformat(existing["expire_at"])
            if current_expire > now:
                base = current_expire
            else:
                base = now
        else:
            base = now

        if vip_type == "permanent":
            expire_at = "2099-12-31T23:59:59"
        else:
            expire_at = (base + timedelta(days=duration_days)).isoformat()

        if existing:
            cursor.execute(
                "UPDATE user_vip SET vip_type = ?, expire_at = ?, updated_at = ? WHERE user_id = ?",
                (vip_type, expire_at, now.isoformat(), user_id)
            )
        else:
            cursor.execute(
                "INSERT INTO user_vip (user_id, vip_type, expire_at, activated_at) VALUES (?, ?, ?, ?)",
                (user_id, vip_type, expire_at, now.isoformat())
            )

    def _add_wallet_from_purchase(self, cursor, user_id: int, product_id: int):
        cursor.execute("SELECT price_fen FROM vip_product WHERE id = ?", (product_id,))
        product = cursor.fetchone()
        if not product:
            return

        cursor.execute("SELECT id, balance_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()
        amount = product["price_fen"]

        if wallet:
            new_balance = wallet["balance_fen"] + amount
            cursor.execute(
                "UPDATE user_wallet SET balance_fen = ?, total_income_fen = total_income_fen + ?, updated_at = ? WHERE user_id = ?",
                (new_balance, amount, datetime.now().isoformat(), user_id)
            )
        else:
            new_balance = amount
            cursor.execute(
                "INSERT INTO user_wallet (user_id, balance_fen, total_income_fen) VALUES (?, ?, ?)",
                (user_id, amount, amount)
            )

        cursor.execute(
            "INSERT INTO wallet_transaction (user_id, type, amount_fen, balance_after_fen, description) VALUES (?, 'recharge', ?, ?, ?)",
            (user_id, amount, new_balance, f"购买VIP商品充值{amount}分")
        )
```

### Step 4: 微信支付服务

- 动作: 实现微信 Native 支付（扫码支付），生成二维码 base64
- 产出: `src/services/payment/wechat_pay.py`
- 验证: `python -c "from src.services.payment.wechat_pay import WechatPayService; print('OK')"`

```python
import hashlib
import time
import uuid
import base64
import qrcode
import io
import requests
from src.services.payment.config import PaymentConfig


class WechatPayService:
    API_BASE = "https://api.mch.weixin.qq.com"

    def __init__(self, config: PaymentConfig | None = None):
        self.config = config or PaymentConfig()

    def _build_sign(self, params: dict) -> str:
        sorted_params = sorted(params.items(), key=lambda x: x[0])
        sign_str = "&".join(f"{k}={v}" for k, v in sorted_params if v) + f"&key={self.config.wx_api_key}"
        return hashlib.md5(sign_str.encode()).hexdigest().upper()

    def create_native_order(self, out_trade_no: str, amount_fen: int, description: str) -> dict:
        if not self.config.validate_wechat():
            raise RuntimeError("微信支付配置不完整，请检查环境变量 WX_APP_ID / WX_MCH_ID / WX_API_KEY / WX_NOTIFY_URL")

        nonce_str = uuid.uuid4().hex
        params = {
            "appid": self.config.wx_app_id,
            "mch_id": self.config.wx_mch_id,
            "nonce_str": nonce_str,
            "body": description[:128],
            "out_trade_no": out_trade_no,
            "total_fee": str(amount_fen),
            "spbill_create_ip": "127.0.0.1",
            "notify_url": self.config.wx_notify_url,
            "trade_type": "NATIVE",
            "product_id": out_trade_no,
        }
        params["sign"] = self._build_sign(params)

        xml_body = self._dict_to_xml(params)
        resp = requests.post(
            f"{self.API_BASE}/pay/unifiedorder",
            data=xml_body.encode("utf-8"),
            headers={"Content-Type": "application/xml"},
            timeout=10,
        )
        resp_data = self._xml_to_dict(resp.content.decode("utf-8"))

        if resp_data.get("return_code") != "SUCCESS" or resp_data.get("result_code") != "SUCCESS":
            err_msg = resp_data.get("return_msg") or resp_data.get("err_code_des") or "未知错误"
            raise RuntimeError(f"微信下单失败: {err_msg}")

        code_url = resp_data["code_url"]
        img_b64 = self._generate_qrcode_base64(code_url)

        return {
            "out_trade_no": out_trade_no,
            "code_url": code_url,
            "img_b64": img_b64,
        }

    def verify_callback(self, xml_body: str) -> dict | None:
        data = self._xml_to_dict(xml_body)
        sign = data.pop("sign", "")
        calculated_sign = self._build_sign(data)
        if calculated_sign != sign:
            return None
        return data

    def _generate_qrcode_base64(self, content: str) -> str:
        qr = qrcode.QRCode(version=1, box_size=10, border=2)
        qr.add_data(content)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode("utf-8")

    def _dict_to_xml(self, d: dict) -> str:
        parts = [f"<{k}><![CDATA[{v}]]></{k}>" for k, v in d.items()]
        return f"<xml>{''.join(parts)}</xml>"

    def _xml_to_dict(self, xml_str: str) -> dict:
        import xml.etree.ElementTree as ET
        root = ET.fromstring(xml_str)
        return {child.tag: child.text or "" for child in root}
```

### Step 5: 支付宝支付服务

- 动作: 实现支付宝当面付（扫码支付），生成二维码 base64
- 产出: `src/services/payment/alipay_pay.py`
- 验证: `python -c "from src.services.payment.alipay_pay import AlipayPayService; print('OK')"`

```python
import base64
import qrcode
import io
import time
import uuid
from src.services.payment.config import PaymentConfig


class AlipayPayService:
    GATEWAY = "https://openapi.alipay.com/gateway.do"

    def __init__(self, config: PaymentConfig | None = None):
        self.config = config or PaymentConfig()

    def _build_sign(self, params: dict) -> str:
        from cryptography.hazmat.primitives import serialization, hashes
        from cryptography.hazmat.primitives.asymmetric import padding

        sorted_params = sorted(params.items(), key=lambda x: x[0])
        sign_str = "&".join(f"{k}={v}" for k, v in sorted_params if v)

        private_key_pem = self.config.alipay_private_key
        if not private_key_pem.startswith("-----BEGIN"):
            private_key_pem = f"-----BEGIN RSA PRIVATE KEY-----\n{private_key_pem}\n-----END RSA PRIVATE KEY-----"

        private_key = serialization.load_pem_private_key(
            private_key_pem.encode(), password=None
        )
        signature = private_key.sign(
            sign_str.encode(),
            padding.PKCS1v15(),
            hashes.SHA256(),
        )
        import base64 as b64
        return b64.b64encode(signature).decode()

    def _verify_sign(self, params: dict, sign: str) -> bool:
        from cryptography.hazmat.primitives import serialization, hashes
        from cryptography.hazmat.primitives.asymmetric import padding

        sorted_params = sorted(params.items(), key=lambda x: x[0])
        sign_str = "&".join(f"{k}={v}" for k, v in sorted_params if k not in ("sign", "sign_type"))

        public_key_pem = self.config.alipay_public_key
        if not public_key_pem.startswith("-----BEGIN"):
            public_key_pem = f"-----BEGIN PUBLIC KEY-----\n{public_key_pem}\n-----END PUBLIC KEY-----"

        public_key = serialization.load_pem_public_key(public_key_pem.encode())
        try:
            public_key.verify(
                base64.b64decode(sign),
                sign_str.encode(),
                padding.PKCS1v15(),
                hashes.SHA256(),
            )
            return True
        except Exception:
            return False

    def create_precreate_order(self, out_trade_no: str, amount_fen: int, subject: str) -> dict:
        if not self.config.validate_alipay():
            raise RuntimeError("支付宝配置不完整，请检查环境变量 ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY / ALIPAY_NOTIFY_URL")

        amount_yuan = f"{amount_fen / 100:.2f}"
        biz_content = (
            f'{{"out_trade_no":"{out_trade_no}",'
            f'"total_amount":"{amount_yuan}",'
            f'"subject":"{subject[:128]}",'
            f'"timeout_express":"5m"}}'
        )

        params = {
            "app_id": self.config.alipay_app_id,
            "method": "alipay.trade.precreate",
            "charset": "utf-8",
            "sign_type": "RSA2",
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "version": "1.0",
            "notify_url": self.config.alipay_notify_url,
            "biz_content": biz_content,
        }
        params["sign"] = self._build_sign(params)

        import requests
        resp = requests.post(
            self.GATEWAY,
            data=params,
            timeout=10,
        )
        import json
        resp_data = resp.json()
        result = resp_data.get("alipay_trade_precreate_response", {})

        if result.get("code") != "10000":
            err_msg = result.get("sub_msg") or result.get("msg") or "未知错误"
            raise RuntimeError(f"支付宝下单失败: {err_msg}")

        qr_code = result["qr_code"]
        img_b64 = self._generate_qrcode_base64(qr_code)

        return {
            "out_trade_no": out_trade_no,
            "qr_code": qr_code,
            "img_b64": img_b64,
        }

    def verify_callback(self, params: dict) -> bool:
        sign = params.get("sign", "")
        return self._verify_sign(params, sign)

    def _generate_qrcode_base64(self, content: str) -> str:
        qr = qrcode.QRCode(version=1, box_size=10, border=2)
        qr.add_data(content)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode("utf-8")
```

### Step 6: 支付 API 路由

- 动作: 实现 FastAPI 路由，包含商品列表、创建订单、轮询订单、回调、兑换码、钱包等端点
- 产出: `src/api/v1/payment.py`
- 验证: `python -c "from src.api.v1.payment import router; print(f'routes: {len(router.routes)}')"`

```python
import os
from datetime import datetime
from fastapi import APIRouter, HTTPException, Header, Request, Response
from pydantic import BaseModel, Field
from typing import Optional

from src.database.connection import get_connection
from src.api.v1.auth import require_auth_async
from src.services.payment.config import PaymentConfig
from src.services.payment.order_service import OrderService
from src.services.payment.wechat_pay import WechatPayService
from src.services.payment.alipay_pay import AlipayPayService

router = APIRouter(prefix="/payment", tags=["payment"])

config = PaymentConfig()
order_service = OrderService(config)
wx_service = WechatPayService(config)
alipay_service = AlipayPayService(config)


class CreateOrderRequest(BaseModel):
    product_id: int = Field(..., gt=0)
    pay_channel: str = Field(..., pattern="^(wechat|alipay)$")


class RedeemCodeRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=64)


class WithdrawRequest(BaseModel):
    amount_fen: int = Field(..., gt=0)
    alipay_account: str = Field(..., min_length=1, max_length=100)
    real_name: str = Field(..., min_length=1, max_length=50)


@router.get("/products")
async def get_products():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, name, type, price_fen, duration_days, description, sort_order FROM vip_product WHERE is_active = 1 ORDER BY sort_order"
        )
        rows = cursor.fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "type": r["type"],
                "price_fen": r["price_fen"],
                "price_yuan": r["price_fen"] / 100,
                "duration_days": r["duration_days"],
                "description": r["description"],
            }
            for r in rows
        ]


@router.post("/create-order")
async def create_order(req: CreateOrderRequest, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    order = order_service.create_order(user_id, req.product_id, req.pay_channel)

    if req.pay_channel == "wechat":
        try:
            wx_result = wx_service.create_native_order(
                out_trade_no=order["out_trade_no"],
                amount_fen=order["amount_fen"],
                description=order["product_name"],
            )
            return {
                "order_info": {"out_trade_no": order["out_trade_no"]},
                "img_b64": wx_result["img_b64"],
                "pay_channel": "wechat",
            }
        except RuntimeError as e:
            raise HTTPException(status_code=503, detail=str(e))

    elif req.pay_channel == "alipay":
        try:
            ali_result = alipay_service.create_precreate_order(
                out_trade_no=order["out_trade_no"],
                amount_fen=order["amount_fen"],
                subject=order["product_name"],
            )
            return {
                "order_info": {"out_trade_no": order["out_trade_no"]},
                "img_b64": ali_result["img_b64"],
                "pay_channel": "alipay",
            }
        except RuntimeError as e:
            raise HTTPException(status_code=503, detail=str(e))


@router.get("/order/{out_trade_no}")
async def query_order(out_trade_no: str, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)
    order = order_service.query_order(out_trade_no)
    if not order:
        raise HTTPException(status_code=404, detail="订单不存在")
    return order


@router.post("/callback/wechat")
async def wechat_callback(request: Request):
    xml_body = await request.body()
    data = wx_service.verify_callback(xml_body.decode("utf-8"))
    if not data:
        return Response(content="<xml><return_code><![CDATA[FAIL]]></return_code></xml>", media_type="application/xml")

    if data.get("result_code") == "SUCCESS":
        out_trade_no = data["out_trade_no"]
        transaction_id = data["transaction_id"]
        order_service.mark_order_paid(out_trade_no, transaction_id, "wechat")

    return Response(content="<xml><return_code><![CDATA[SUCCESS]]></return_code></xml>", media_type="application/xml")


@router.post("/callback/alipay")
async def alipay_callback(request: Request):
    form_data = await request.form()
    params = {k: v for k, v in form_data.items()}

    if not alipay_service.verify_callback(params):
        return Response(content="fail", media_type="text/plain")

    trade_status = params.get("trade_status")
    if trade_status == "TRADE_SUCCESS":
        out_trade_no = params["out_trade_no"]
        trade_no = params["trade_no"]
        order_service.mark_order_paid(out_trade_no, trade_no, "alipay")

    return Response(content="success", media_type="text/plain")


@router.post("/redeem")
async def redeem_code(req: RedeemCodeRequest, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, amount_fen, vip_product_id, status, expires_at FROM activation_code WHERE code = ?",
            (req.code,)
        )
        code_row = cursor.fetchone()

        if not code_row:
            raise HTTPException(status_code=404, detail="兑换码不存在")
        if code_row["status"] != "unused":
            raise HTTPException(status_code=400, detail="兑换码已使用或已失效")
        if code_row["expires_at"] and datetime.fromisoformat(code_row["expires_at"]) < datetime.now():
            raise HTTPException(status_code=400, detail="兑换码已过期")

        now = datetime.now().isoformat()
        cursor.execute(
            "UPDATE activation_code SET status = 'used', used_by = ?, used_at = ? WHERE id = ? AND status = 'unused'",
            (user_id, now, code_row["id"])
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=409, detail="兑换码已被其他用户使用")

        if code_row["vip_product_id"]:
            cursor.execute(
                "SELECT type, duration_days FROM vip_product WHERE id = ?",
                (code_row["vip_product_id"],)
            )
            product = cursor.fetchone()
            if product:
                order_service._activate_vip(cursor, user_id, product["type"], product["duration_days"])

        cursor.execute("SELECT id, balance_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()
        amount = code_row["amount_fen"]

        if wallet:
            new_balance = wallet["balance_fen"] + amount
            cursor.execute(
                "UPDATE user_wallet SET balance_fen = ?, total_income_fen = total_income_fen + ?, updated_at = ? WHERE user_id = ?",
                (new_balance, amount, now, user_id)
            )
        else:
            new_balance = amount
            cursor.execute(
                "INSERT INTO user_wallet (user_id, balance_fen, total_income_fen) VALUES (?, ?, ?)",
                (user_id, amount, amount)
            )

        cursor.execute(
            "INSERT INTO wallet_transaction (user_id, type, amount_fen, balance_after_fen, description) VALUES (?, 'activation_code', ?, ?, ?)",
            (user_id, amount, new_balance, f"兑换码充值{amount}分")
        )

        conn.commit()

    return {"code": 200, "message": "兑换成功", "amount_fen": amount}


@router.get("/wallet")
async def get_wallet(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT balance_fen, total_income_fen, total_withdraw_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()

        if not wallet:
            return {"balance_fen": 0, "balance_yuan": 0, "total_income_fen": 0, "total_withdraw_fen": 0}

        return {
            "balance_fen": wallet["balance_fen"],
            "balance_yuan": wallet["balance_fen"] / 100,
            "total_income_fen": wallet["total_income_fen"],
            "total_withdraw_fen": wallet["total_withdraw_fen"],
        }


@router.get("/wallet/transactions")
async def get_wallet_transactions(
    begin: int = 0,
    count: int = 20,
    authorization: Optional[str] = Header(None),
):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT type, amount_fen, balance_after_fen, description, created_at FROM wallet_transaction WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (user_id, count, begin)
        )
        rows = cursor.fetchall()
        return [
            {
                "type": r["type"],
                "amount_fen": r["amount_fen"],
                "amount_yuan": r["amount_fen"] / 100,
                "balance_after_fen": r["balance_after_fen"],
                "description": r["description"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]


@router.post("/withdraw")
async def apply_withdraw(req: WithdrawRequest, authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT balance_fen FROM user_wallet WHERE user_id = ?", (user_id,))
        wallet = cursor.fetchone()

        if not wallet or wallet["balance_fen"] < req.amount_fen:
            raise HTTPException(status_code=400, detail="余额不足")

        cursor.execute(
            "INSERT INTO withdraw_request (user_id, amount_fen, alipay_account, real_name) VALUES (?, ?, ?, ?)",
            (user_id, req.amount_fen, req.alipay_account, req.real_name)
        )

        new_balance = wallet["balance_fen"] - req.amount_fen
        cursor.execute(
            "UPDATE user_wallet SET balance_fen = ?, total_withdraw_fen = total_withdraw_fen + ?, updated_at = ? WHERE user_id = ?",
            (new_balance, req.amount_fen, datetime.now().isoformat(), user_id)
        )
        cursor.execute(
            "INSERT INTO wallet_transaction (user_id, type, amount_fen, balance_after_fen, description) VALUES (?, 'withdraw', ?, ?, ?)",
            (user_id, req.amount_fen, new_balance, f"提现申请{req.amount_fen}分至{req.alipay_account}")
        )
        conn.commit()

    return {"code": 200, "message": "提现申请已提交"}


@router.get("/vip-status")
async def get_vip_status(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT vip_type, expire_at, activated_at FROM user_vip WHERE user_id = ?", (user_id,))
        vip = cursor.fetchone()

        if not vip:
            return {"vip_type": "free", "expire_at": None, "is_active": False}

        is_active = True
        if vip["vip_type"] != "permanent" and vip["expire_at"]:
            is_active = datetime.fromisoformat(vip["expire_at"]) > datetime.now()

        return {
            "vip_type": vip["vip_type"] if is_active else "free",
            "expire_at": vip["expire_at"],
            "is_active": is_active,
        }


@router.get("/referral/info")
async def get_referral_info(authorization: Optional[str] = Header(None)):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT COUNT(*) as total FROM referral_relation WHERE referrer_id = ?",
            (user_id,)
        )
        total_count = cursor.fetchone()["total"]

        cursor.execute(
            "SELECT commission_rate FROM referral_relation WHERE referrer_id = ? LIMIT 1",
            (user_id,)
        )
        rate_row = cursor.fetchone()
        commission_rate = rate_row["commission_rate"] if rate_row else 20

    return {
        "referral_link": f"?ref={user_id}",
        "total_referees": total_count,
        "commission_rate": commission_rate,
    }


@router.get("/referral/users")
async def get_referral_users(
    begin: int = 0,
    count: int = 20,
    authorization: Optional[str] = Header(None),
):
    user_id = await require_auth_async(authorization)

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """SELECT rr.created_at, ua.username, rr.commission_rate
               FROM referral_relation rr
               JOIN user_account ua ON rr.referee_id = ua.id
               WHERE rr.referrer_id = ?
               ORDER BY rr.created_at DESC
               LIMIT ? OFFSET ?""",
            (user_id, count, begin)
        )
        rows = cursor.fetchall()
        return [
            {
                "username": r["username"],
                "commission_rate": r["commission_rate"],
                "joined_at": r["created_at"],
            }
            for r in rows
        ]
```

### Step 7: 注册路由到主应用

- 动作: 在 `backend_api.py` 中注册 payment 路由
- 产出: `backend_api.py`（修改）
- 验证: `python -c "from backend_api import app; routes=[r.path for r in app.routes]; print(any('/payment' in r for r in routes))"`

在 `backend_api.py` 的 import 区追加：

```python
from src.api.v1 import payment as payment_api
```

在路由注册区追加：

```python
app.include_router(payment_api.router, prefix="/api/v1")
```

### Step 8: 前端支付服务层

- 动作: 创建前端支付 API 服务，封装所有支付相关请求
- 产出: `src/services/paymentService.ts`
- 验证: `npx tsc --noEmit src/services/paymentService.ts`

```typescript
import { servicesConfig } from "../config/services";

const BASE = servicesConfig.backendUrl;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("auth_token") || "";
  const resp = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || `请求失败: ${resp.status}`);
  }
  return resp.json();
}

export interface VipProduct {
  id: number;
  name: string;
  type: "monthly" | "yearly" | "permanent";
  price_fen: number;
  price_yuan: number;
  duration_days: number;
  description: string | null;
}

export interface OrderInfo {
  out_trade_no: string;
}

export interface CreateOrderResult {
  order_info: OrderInfo;
  img_b64: string;
  pay_channel: "wechat" | "alipay";
}

export interface OrderStatus {
  out_trade_no: string;
  status: "pending" | "paid" | "expired" | "refunded";
  amount_fen: number;
  pay_channel: string;
  paid_at: string | null;
  created_at: string;
}

export interface WalletInfo {
  balance_fen: number;
  balance_yuan: number;
  total_income_fen: number;
  total_withdraw_fen: number;
}

export interface WalletTransaction {
  type: string;
  amount_fen: number;
  amount_yuan: number;
  balance_after_fen: number;
  description: string;
  created_at: string;
}

export interface VipStatus {
  vip_type: "free" | "monthly" | "yearly" | "permanent";
  expire_at: string | null;
  is_active: boolean;
}

export interface ReferralInfo {
  referral_link: string;
  total_referees: number;
  commission_rate: number;
}

export const paymentService = {
  getProducts: () => request<VipProduct[]>("/v1/payment/products"),

  createOrder: (productId: number, payChannel: "wechat" | "alipay") =>
    request<CreateOrderResult>("/v1/payment/create-order", {
      method: "POST",
      body: JSON.stringify({ product_id: productId, pay_channel: payChannel }),
    }),

  queryOrder: (outTradeNo: string) =>
    request<OrderStatus>(`/v1/payment/order/${outTradeNo}`),

  redeemCode: (code: string) =>
    request<{ code: number; message: string; amount_fen: number }>("/v1/payment/redeem", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  getWallet: () => request<WalletInfo>("/v1/payment/wallet"),

  getWalletTransactions: (begin = 0, count = 20) =>
    request<WalletTransaction[]>(`/v1/payment/wallet/transactions?begin=${begin}&count=${count}`),

  applyWithdraw: (amountFen: number, alipayAccount: string, realName: string) =>
    request<{ code: number; message: string }>("/v1/payment/withdraw", {
      method: "POST",
      body: JSON.stringify({ amount_fen: amountFen, alipay_account: alipayAccount, real_name: realName }),
    }),

  getVipStatus: () => request<VipStatus>("/v1/payment/vip-status"),

  getReferralInfo: () => request<ReferralInfo>("/v1/payment/referral/info"),

  getReferralUsers: (begin = 0, count = 20) =>
    request<{ username: string; commission_rate: number; joined_at: string }[]>(
      `/v1/payment/referral/users?begin=${begin}&count=${count}`
    ),
};
```

### Step 9: 前端支付轮询 Hook

- 动作: 实现订单状态轮询 Hook（1s间隔 + 5min超时），与源项目 recharge.js 逻辑一致
- 产出: `src/hooks/usePaymentPolling.ts`
- 验证: `npx tsc --noEmit src/hooks/usePaymentPolling.ts`

```typescript
import { useRef, useCallback } from "react";
import { paymentService, OrderStatus } from "../services/paymentService";

interface UsePaymentPollingOptions {
  onPaid?: (orderStatus: OrderStatus) => void;
  onExpired?: () => void;
  onError?: (error: Error) => void;
}

const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

export function usePaymentPolling(options: UsePaymentPollingOptions = {}) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPolling = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const startPolling = useCallback(
    (outTradeNo: string) => {
      stopPolling();

      const startTime = Date.now();

      timerRef.current = setInterval(async () => {
        try {
          const orderStatus = await paymentService.queryOrder(outTradeNo);

          if (orderStatus.status === "paid") {
            stopPolling();
            options.onPaid?.(orderStatus);
            return;
          }

          if (orderStatus.status === "expired" || orderStatus.status === "refunded") {
            stopPolling();
            options.onExpired?.();
            return;
          }

          if (Date.now() - startTime > POLL_TIMEOUT_MS) {
            stopPolling();
            options.onExpired?.();
          }
        } catch (err) {
          options.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      }, POLL_INTERVAL_MS);

      timeoutRef.current = setTimeout(() => {
        stopPolling();
        options.onExpired?.();
      }, POLL_TIMEOUT_MS);
    },
    [options, stopPolling]
  );

  return { startPolling, stopPolling };
}
```

### Step 10: 前端支付状态 Store

- 动作: 创建 Zustand store 管理支付状态
- 产出: `src/hooks/usePaymentStore.ts`
- 验证: `npx tsc --noEmit src/hooks/usePaymentStore.ts`

```typescript
import { create } from "zustand";
import { paymentService, VipProduct, WalletInfo, VipStatus } from "../services/paymentService";

interface PaymentState {
  products: VipProduct[];
  wallet: WalletInfo | null;
  vipStatus: VipStatus | null;
  qrcodeBase64: string;
  currentOutTradeNo: string;
  isPolling: boolean;
  isPaying: boolean;

  fetchProducts: () => Promise<void>;
  fetchWallet: () => Promise<void>;
  fetchVipStatus: () => Promise<void>;
  createOrder: (productId: number, channel: "wechat" | "alipay") => Promise<string>;
  setQrcode: (b64: string, outTradeNo: string) => void;
  clearQrcode: () => void;
  setPolling: (v: boolean) => void;
}

export const usePaymentStore = create<PaymentState>((set, get) => ({
  products: [],
  wallet: null,
  vipStatus: null,
  qrcodeBase64: "",
  currentOutTradeNo: "",
  isPolling: false,
  isPaying: false,

  fetchProducts: async () => {
    const products = await paymentService.getProducts();
    set({ products });
  },

  fetchWallet: async () => {
    const wallet = await paymentService.getWallet();
    set({ wallet });
  },

  fetchVipStatus: async () => {
    const vipStatus = await paymentService.getVipStatus();
    set({ vipStatus });
  },

  createOrder: async (productId, channel) => {
    set({ isPaying: true });
    try {
      const result = await paymentService.createOrder(productId, channel);
      set({
        qrcodeBase64: result.img_b64,
        currentOutTradeNo: result.order_info.out_trade_no,
        isPolling: true,
      });
      return result.order_info.out_trade_no;
    } finally {
      set({ isPaying: false });
    }
  },

  setQrcode: (b64, outTradeNo) => set({ qrcodeBase64: b64, currentOutTradeNo: outTradeNo }),
  clearQrcode: () => set({ qrcodeBase64: "", currentOutTradeNo: "", isPolling: false }),
  setPolling: (v) => set({ isPolling: v }),
}));
```

### Step 11: 前端充值页组件

- 动作: 实现 VIP 商品选择 + 微信/支付宝二维码弹窗，复刻源项目 recharge.js 的交互逻辑
- 产出: `src/components/PaymentPanel.tsx`
- 验证: `npx tsc --noEmit src/components/PaymentPanel.tsx`

```tsx
import React, { useEffect, useState } from "react";
import { usePaymentStore } from "../hooks/usePaymentStore";
import { usePaymentPolling } from "../hooks/usePaymentPolling";
import { paymentService } from "../services/paymentService";

type PayChannel = "wechat" | "alipay";

export const PaymentPanel: React.FC = () => {
  const { products, fetchProducts, fetchWallet, wallet, createOrder, qrcodeBase64, clearQrcode } = usePaymentStore();
  const [selectedProduct, setSelectedProduct] = useState<number>(0);
  const [payChannel, setPayChannel] = useState<PayChannel>("wechat");
  const [showQrcode, setShowQrcode] = useState(false);
  const [redeemInput, setRedeemInput] = useState("");
  const [redeemMsg, setRedeemMsg] = useState("");

  const { startPolling, stopPolling } = usePaymentPolling({
    onPaid: () => {
      setShowQrcode(false);
      clearQrcode();
      fetchWallet();
      setRedeemMsg("支付成功");
    },
    onExpired: () => {
      setShowQrcode(false);
      clearQrcode();
      setRedeemMsg("支付超时，请重新下单");
    },
  });

  useEffect(() => {
    fetchProducts();
    fetchWallet();
  }, []);

  const handlePay = async () => {
    if (!selectedProduct) return;
    const outTradeNo = await createOrder(selectedProduct, payChannel);
    setShowQrcode(true);
    startPolling(outTradeNo);
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemInput.trim()) return;
    try {
      const res = await paymentService.redeemCode(redeemInput.trim());
      setRedeemMsg(`兑换成功，充值 ${(res.amount_fen / 100).toFixed(2)} 元`);
      setRedeemInput("");
      fetchWallet();
    } catch (err) {
      setRedeemMsg(err instanceof Error ? err.message : "兑换失败");
    }
  };

  const handleCloseQrcode = () => {
    setShowQrcode(false);
    stopPolling();
    clearQrcode();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        {products.map((p) => (
          <div
            key={p.id}
            onClick={() => setSelectedProduct(p.id)}
            className={`cursor-pointer rounded-lg border-2 p-4 text-center transition-colors ${
              selectedProduct === p.id ? "border-blue-500 bg-blue-50" : "border-gray-200"
            }`}
          >
            <div className="text-lg font-bold">{p.name}</div>
            <div className="text-2xl font-bold text-red-500">¥{p.price_yuan}</div>
            <div className="text-sm text-gray-500">
              {p.type === "monthly" && "月卡"}
              {p.type === "yearly" && "年卡"}
              {p.type === "permanent" && "永久"}
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-4">
        <button
          onClick={() => setPayChannel("wechat")}
          className={`flex-1 rounded-lg border-2 p-3 text-center ${
            payChannel === "wechat" ? "border-green-500 bg-green-50" : "border-gray-200"
          }`}
        >
          微信支付
        </button>
        <button
          onClick={() => setPayChannel("alipay")}
          className={`flex-1 rounded-lg border-2 p-3 text-center ${
            payChannel === "alipay" ? "border-blue-500 bg-blue-50" : "border-gray-200"
          }`}
        >
          支付宝支付
        </button>
      </div>

      <button
        onClick={handlePay}
        disabled={!selectedProduct}
        className="w-full rounded-lg bg-blue-600 py-3 text-white hover:bg-blue-700 disabled:bg-gray-300"
      >
        立即购买
      </button>

      {wallet && (
        <div className="text-sm text-gray-600">
          账户余额：<span className="text-lg font-bold text-red-500">¥{wallet.balance_yuan}</span>
        </div>
      )}

      <form onSubmit={handleRedeem} className="flex gap-2">
        <input
          value={redeemInput}
          onChange={(e) => setRedeemInput(e.target.value)}
          placeholder="输入兑换码"
          className="flex-1 rounded border px-3 py-2"
        />
        <button type="submit" className="rounded bg-orange-500 px-4 py-2 text-white hover:bg-orange-600">
          兑换
        </button>
      </form>
      {redeemMsg && <div className="text-sm text-gray-600">{redeemMsg}</div>}

      {showQrcode && qrcodeBase64 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={handleCloseQrcode}>
          <div className="rounded-lg bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-center text-lg font-bold">
              {payChannel === "wechat" ? "微信支付" : "支付宝支付"}
            </h3>
            <img src={`data:image/png;base64,${qrcodeBase64}`} alt="支付二维码" className="mx-auto h-52 w-52" />
            <p className="mt-3 text-center text-sm text-gray-500">请扫码支付，5分钟内有效</p>
            <button onClick={handleCloseQrcode} className="mt-4 w-full rounded bg-gray-200 py-2 hover:bg-gray-300">
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
```

### Step 12: 环境变量配置与种子数据

- 动作: 更新 `.env.example`，创建种子数据脚本初始化 VIP 商品
- 产出: `.env.example`（追加）、`scripts/seed_payment_products.py`（新建）
- 验证: `python scripts/seed_payment_products.py && python -c "from src.database.connection import get_connection; c=get_connection(); r=c.cursor().execute('SELECT COUNT(*) FROM vip_product').fetchone(); print(f'products: {r[0]}')"`

`.env.example` 追加：

```env
# 微信支付配置
WX_APP_ID=
WX_MCH_ID=
WX_API_KEY=
WX_CERT_PATH=
WX_KEY_PATH=
WX_NOTIFY_URL=https://your-domain.com/api/v1/payment/callback/wechat

# 支付宝配置
ALIPAY_APP_ID=
ALIPAY_PRIVATE_KEY=
ALIPAY_PUBLIC_KEY=
ALIPAY_NOTIFY_URL=https://your-domain.com/api/v1/payment/callback/alipay

# 订单超时（秒）
ORDER_TIMEOUT_SECONDS=300
```

`scripts/seed_payment_products.py`:

```python
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.database.connection import init_database, get_connection

SEED_PRODUCTS = [
    {"name": "普通月卡 VIP", "type": "monthly", "price_fen": 4800, "duration_days": 30, "description": "月卡会员，30天VIP权益", "sort_order": 1},
    {"name": "优惠年卡 SVIP", "type": "yearly", "price_fen": 19900, "duration_days": 365, "description": "年卡会员，365天VIP权益", "sort_order": 2},
    {"name": "至尊永久卡", "type": "permanent", "price_fen": 49900, "duration_days": 0, "description": "永久会员，一次购买终身享受", "sort_order": 3},
]


def seed():
    init_database()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM vip_product")
        count = cursor.fetchone()[0]
        if count > 0:
            print(f"VIP商品已存在({count}条)，跳过种子数据")
            return

        for p in SEED_PRODUCTS:
            cursor.execute(
                "INSERT INTO vip_product (name, type, price_fen, duration_days, description, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
                (p["name"], p["type"], p["price_fen"], p["duration_days"], p["description"], p["sort_order"])
            )
        conn.commit()
        print(f"已插入 {len(SEED_PRODUCTS)} 条VIP商品种子数据")


if __name__ == "__main__":
    seed()
```

---

## 4. 关键接口

### 4.1 获取VIP商品列表

```
GET /api/v1/payment/products
Authorization: Bearer <token>（可选，未登录也可查看商品）
```

响应 200：

```json
[
  {
    "id": 1,
    "name": "普通月卡 VIP",
    "type": "monthly",
    "price_fen": 4800,
    "price_yuan": 48.0,
    "duration_days": 30,
    "description": "月卡会员，30天VIP权益"
  },
  {
    "id": 2,
    "name": "优惠年卡 SVIP",
    "type": "yearly",
    "price_fen": 19900,
    "price_yuan": 199.0,
    "duration_days": 365,
    "description": "年卡会员，365天VIP权益"
  },
  {
    "id": 3,
    "name": "至尊永久卡",
    "type": "permanent",
    "price_fen": 49900,
    "price_yuan": 499.0,
    "duration_days": 0,
    "description": "永久会员，一次购买终身享受"
  }
]
```

### 4.2 创建支付订单

```
POST /api/v1/payment/create-order
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：

```json
{
  "product_id": 1,
  "pay_channel": "wechat"
}
```

响应 200：

```json
{
  "order_info": {
    "out_trade_no": "ZY20260524175500a1b2c3d4"
  },
  "img_b64": "iVBORw0KGgoAAAANSUhEUgAA...",
  "pay_channel": "wechat"
}
```

错误 503（支付渠道未配置）：

```json
{
  "detail": "微信支付配置不完整，请检查环境变量 WX_APP_ID / WX_MCH_ID / WX_API_KEY / WX_NOTIFY_URL"
}
```

### 4.3 查询订单状态（轮询用）

```
GET /api/v1/payment/order/{out_trade_no}
Authorization: Bearer <token>
```

响应 200：

```json
{
  "out_trade_no": "ZY20260524175500a1b2c3d4",
  "status": "pending",
  "amount_fen": 4800,
  "pay_channel": "wechat",
  "paid_at": null,
  "created_at": "2026-05-24T17:55:00"
}
```

status 枚举值：`pending`（待支付）、`paid`（已支付）、`expired`（已过期）、`refunded`（已退款）

### 4.4 微信支付回调

```
POST /api/v1/payment/callback/wechat
Content-Type: application/xml
```

请求体（XML）：

```xml
<xml>
  <appid>wx1234567890</appid>
  <mch_id>1234567890</mch_id>
  <out_trade_no>ZY20260524175500a1b2c3d4</out_trade_no>
  <transaction_id>4200001234202605241234567890</transaction_id>
  <result_code>SUCCESS</result_code>
  <sign>ABC123DEF456</sign>
</xml>
```

成功响应：

```xml
<xml><return_code><![CDATA[SUCCESS]]></return_code></xml>
```

### 4.5 支付宝回调

```
POST /api/v1/payment/callback/alipay
Content-Type: application/x-www-form-urlencoded
```

请求体（表单）：

```
out_trade_no=ZY20260524175500a1b2c3d4&trade_no=2026052422001234567890&trade_status=TRADE_SUCCESS&sign=xxx&sign_type=RSA2
```

成功响应：`success`（纯文本）

### 4.6 兑换码兑换

```
POST /api/v1/payment/redeem
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：

```json
{
  "code": "VIP2026ABC123"
}
```

响应 200：

```json
{
  "code": 200,
  "message": "兑换成功",
  "amount_fen": 4800
}
```

### 4.7 查询钱包余额

```
GET /api/v1/payment/wallet
Authorization: Bearer <token>
```

响应 200：

```json
{
  "balance_fen": 4800,
  "balance_yuan": 48.0,
  "total_income_fen": 9600,
  "total_withdraw_fen": 4800
}
```

### 4.8 钱包流水

```
GET /api/v1/payment/wallet/transactions?begin=0&count=20
Authorization: Bearer <token>
```

响应 200：

```json
[
  {
    "type": "recharge",
    "amount_fen": 4800,
    "amount_yuan": 48.0,
    "balance_after_fen": 9600,
    "description": "购买VIP商品充值4800分",
    "created_at": "2026-05-24T17:55:00"
  },
  {
    "type": "activation_code",
    "amount_fen": 4800,
    "amount_yuan": 48.0,
    "balance_after_fen": 4800,
    "description": "兑换码充值4800分",
    "created_at": "2026-05-24T16:30:00"
  }
]
```

### 4.9 申请提现

```
POST /api/v1/payment/withdraw
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：

```json
{
  "amount_fen": 4800,
  "alipay_account": "user@example.com",
  "real_name": "张三"
}
```

响应 200：

```json
{
  "code": 200,
  "message": "提现申请已提交"
}
```

### 4.10 查询VIP状态

```
GET /api/v1/payment/vip-status
Authorization: Bearer <token>
```

响应 200：

```json
{
  "vip_type": "yearly",
  "expire_at": "2027-05-24T17:55:00",
  "is_active": true
}
```

### 4.11 推广信息

```
GET /api/v1/payment/referral/info
Authorization: Bearer <token>
```

响应 200：

```json
{
  "referral_link": "?ref=1",
  "total_referees": 5,
  "commission_rate": 20
}
```

### 4.12 推广下级用户列表

```
GET /api/v1/payment/referral/users?begin=0&count=20
Authorization: Bearer <token>
```

响应 200：

```json
[
  {
    "username": "user_b",
    "commission_rate": 20,
    "joined_at": "2026-05-20T10:00:00"
  }
]
```

---

## 5. 风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| 微信/支付宝商户号未审批 | 高 | 阻塞P1交付 | P0先上线兑换码，商户号审批后接支付 |
| 支付回调被伪造 | 中 | 资金损失 | 严格验签（微信MD5签名+支付宝RSA2签名）；回调IP白名单 |
| 订单轮询导致数据库压力 | 低 | 性能下降 | 轮询间隔1s；5min后自动停止；可升级为WebSocket推送 |
| 金额浮点精度问题 | 低 | 账务错误 | 全链路使用分（整数），仅展示层转为元 |
| 回调地址不可达（本地部署） | 中 | 支付成功但订单状态不更新 | 定时任务主动查询未完成订单（每30s调用微信/支付宝订单查询API） |
| 兑换码暴力破解 | 低 | 资金损失 | 兑换码长度≥16位；单IP限流10次/分钟；错误5次锁定15分钟 |
| SQLite并发写入锁 | 低 | 订单创建失败 | 改用WAL模式；支付场景并发量低，SQLite足够 |
| 支付SDK版本升级导致接口变更 | 低 | 支付功能不可用 | 锁定SDK版本；微信V2 API稳定，短期不会废弃 |

---

## 6. 验证计划

### 单元测试

覆盖 `order_service.py` 核心逻辑：

```python
# tests/test_payment.py
import pytest
from src.services.payment.order_service import OrderService
from src.services.payment.config import PaymentConfig
from src.database.connection import init_database, get_connection


@pytest.fixture(autouse=True)
def setup_db():
    init_database()
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("INSERT INTO vip_product (name, type, price_fen, duration_days) VALUES (?, ?, ?, ?)",
                       ("月卡", "monthly", 4800, 30))
        cursor.execute("INSERT INTO user_account (username, password_hash) VALUES (?, ?)",
                       ("testuser", "fakehash"))
        conn.commit()


def test_generate_trade_no():
    svc = OrderService()
    no = svc.generate_trade_no()
    assert no.startswith("ZY")
    assert len(no) == 26


def test_create_order():
    svc = OrderService()
    order = svc.create_order(user_id=1, product_id=1, pay_channel="wechat")
    assert order["out_trade_no"].startswith("ZY")
    assert order["amount_fen"] == 4800


def test_query_order_not_found():
    svc = OrderService()
    result = svc.query_order("NOTEXIST")
    assert result is None


def test_expire_stale_orders():
    svc = OrderService()
    order = svc.create_order(user_id=1, product_id=1, pay_channel="wechat")
    count = svc.expire_stale_orders()
    assert count == 0
```

运行：`python -m pytest tests/test_payment.py -v`

### 集成测试

1. **兑换码全流程**：生成兑换码 → 兑换 → 余额增加 → 流水记录
2. **订单过期**：创建订单 → 等待超时 → 状态变为 expired
3. **VIP激活**：支付成功 → VIP状态更新 → 过期时间正确

### 端到端验证

完整支付流程验证（需配置真实商户号）：

1. 前端选择商品 → 点击购买
2. 后端创建订单 → 返回二维码 base64
3. 前端展示二维码 → 启动1s轮询
4. 手机扫码支付
5. 支付平台回调 → 后端验签 → 更新订单状态 → 激活VIP → 增加余额
6. 前端轮询检测到 `status=paid` → 关闭弹窗 → 刷新余额

无商户号时的降级验证：

1. 兑换码兑换 → 余额增加
2. VIP状态查询 → 正确返回
3. 钱包流水查询 → 记录完整

---

## 7. 回退方案

如果微信/支付宝商户号审批受阻，仅支持兑换码模式：

1. 管理员通过脚本批量生成兑换码
2. 用户输入兑换码充值余额
3. VIP激活通过兑换码关联 `vip_product_id` 实现
4. 支付相关API返回 503 + 明确提示"支付渠道暂未开放，请使用兑换码"

回退方案代码改动：仅需在 `create-order` 端点中检查 `PaymentConfig.validate_wechat()` / `validate_alipay()`，不通过则返回 503。

---

## 8. 执行检查清单 (RLPVV)

- [x] **Read**: 源码已分析（ApiService.js L183-L200 支付API、recharge.js 充值页UI+轮询逻辑、mywallet.js 钱包页UI+推广）
- [x] **Read**: 目标项目已分析（backend_api.py FastAPI架构、auth.py 认证体系、schema.sql 数据库结构、services.ts 前端配置、pollJobStatus.ts 轮询模式）
- [x] **Locate**: 必改文件清单
  - 必改: `src/database/schema.sql`、`backend_api.py`、`.env.example`
  - 新增: `src/services/payment/config.py`、`src/services/payment/order_service.py`、`src/services/payment/wechat_pay.py`、`src/services/payment/alipay_pay.py`、`src/api/v1/payment.py`、`src/services/paymentService.ts`、`src/hooks/usePaymentPolling.ts`、`src/hooks/usePaymentStore.ts`、`src/components/PaymentPanel.tsx`、`scripts/seed_payment_products.py`
  - 不动: 现有5个Python服务(whisper/translate/tts/speaker)、现有前端业务组件
- [x] **Plan**: 本文档即为 Plan 产出
- [ ] **Patch**: 按 Step 1-12 原子提交
- [ ] **Verify**: 按验证计划执行（单元测试 + 集成测试 + 端到端验证）

---

## 9. 依赖清单

### Python 新增依赖

```
qrcode>=7.4
cryptography>=42.0
```

安装：`pip install qrcode cryptography`

### 前端新增依赖

无（React 18 + Zustand + TypeScript 已在 package.json 中）

### 环境变量

| 变量名 | 必需 | 说明 |
|--------|------|------|
| WX_APP_ID | P1 | 微信公众号/小程序 APP_ID |
| WX_MCH_ID | P1 | 微信支付商户号 |
| WX_API_KEY | P1 | 微信支付 API 密钥 |
| WX_CERT_PATH | P1 | 微信支付证书路径 |
| WX_KEY_PATH | P1 | 微信支付私钥路径 |
| WX_NOTIFY_URL | P1 | 微信支付回调地址（公网可达） |
| ALIPAY_APP_ID | P1 | 支付宝应用 APP_ID |
| ALIPAY_PRIVATE_KEY | P1 | 支付宝应用私钥 |
| ALIPAY_PUBLIC_KEY | P1 | 支付宝公钥（验签用） |
| ALIPAY_NOTIFY_URL | P1 | 支付宝回调地址（公网可达） |
| ORDER_TIMEOUT_SECONDS | P0 | 订单超时秒数，默认 300 |

---

## 10. 数据流图

```
用户选择商品 → 前端 createOrder()
    ↓
后端 /payment/create-order
    ↓
OrderService.create_order() → 写入 payment_order 表
    ↓
WechatPayService / AlipayPayService → 调用支付平台API
    ↓
返回二维码 base64 → 前端展示弹窗
    ↓
前端 setInterval(1s) → /payment/order/{no} 轮询
    ↓
用户扫码支付 → 支付平台异步回调
    ↓
/payment/callback/wechat 或 /payment/callback/alipay
    ↓
验签 → mark_order_paid()
    ↓
激活VIP(user_vip) + 充值余额(user_wallet) + 记录流水(wallet_transaction)
    ↓
下次轮询 → status=paid → 前端关闭弹窗 → 刷新余额
    ↓
5分钟无支付 → expire_stale_orders() → status=expired
```

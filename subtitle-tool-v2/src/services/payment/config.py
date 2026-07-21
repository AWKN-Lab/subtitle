import os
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

import os
import random
import time
from src.database.connection import get_connection


class SmsService:
    SMS_PROVIDER = os.environ.get("SMS_PROVIDER", "aliyun")
    ALIYUN_ACCESS_KEY_ID = os.environ.get("ALIYUN_ACCESS_KEY_ID", "")
    ALIYUN_ACCESS_KEY_SECRET = os.environ.get("ALIYUN_ACCESS_KEY_SECRET", "")
    ALIYUN_SIGN_NAME = os.environ.get("ALIYUN_SIGN_NAME", "")
    ALIYUN_TEMPLATE_CODE = os.environ.get("ALIYUN_TEMPLATE_CODE", "")
    CODE_EXPIRE_SECONDS = 300
    CODE_RATE_LIMIT_SECONDS = 60

    def send_code(self, phone: str, code_type: int = 1) -> dict:
        if not self._check_rate_limit(phone):
            return {"code": 429, "message": "发送过于频繁，请稍后再试"}

        code = f"{random.randint(100000, 999999)}"
        self._store_code(phone, code, code_type)

        if self.SMS_PROVIDER == "aliyun" and self.ALIYUN_ACCESS_KEY_ID:
            success = self._send_aliyun(phone, code)
        else:
            success = True
            print(f"[SMS] 开发模式：验证码 {code} 已发送至 {phone}")

        if success:
            return {"code": 200, "message": "验证码已发送"}
        return {"code": 500, "message": "验证码发送失败"}

    def verify_code(self, phone: str, code: str, code_type: int = 1) -> bool:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT code, expires_at FROM sms_verification WHERE phone = ? AND code_type = ? ORDER BY created_at DESC LIMIT 1",
                (phone, code_type),
            )
            row = cursor.fetchone()
            if not row:
                return False
            if row["code"] != code:
                return False
            if row["expires_at"] and time.time() > float(row["expires_at"]):
                return False
            return True

    def _store_code(self, phone: str, code: str, code_type: int):
        with get_connection() as conn:
            cursor = conn.cursor()
            expires_at = str(time.time() + self.CODE_EXPIRE_SECONDS)
            cursor.execute(
                "INSERT INTO sms_verification (phone, code, code_type, expires_at) VALUES (?, ?, ?, ?)",
                (phone, code, code_type, expires_at),
            )
            conn.commit()

    def _check_rate_limit(self, phone: str) -> bool:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT expires_at FROM sms_verification WHERE phone = ? ORDER BY created_at DESC LIMIT 1",
                (phone,),
            )
            row = cursor.fetchone()
            if row and row["expires_at"]:
                created_at = float(row["expires_at"]) - self.CODE_EXPIRE_SECONDS
                elapsed = time.time() - created_at
                return elapsed >= self.CODE_RATE_LIMIT_SECONDS
            return True

    def _send_aliyun(self, phone: str, code: str) -> bool:
        try:
            from alibabacloud_dysmsapi20170525.client import Client
            from alibabacloud_dysmsapi20170525 import models as sms_models
            from alibabacloud_tea_openapi import models as open_api_models

            config = open_api_models.Config(
                access_key_id=self.ALIYUN_ACCESS_KEY_ID,
                access_key_secret=self.ALIYUN_ACCESS_KEY_SECRET,
            )
            config.endpoint = "dysmsapi.aliyuncs.com"
            client = Client(config)

            request = sms_models.SendSmsRequest(
                phone_numbers=phone,
                sign_name=self.ALIYUN_SIGN_NAME,
                template_code=self.ALIYUN_TEMPLATE_CODE,
                template_param=f'{{"code":"{code}"}}',
            )
            response = client.send_sms(request)
            return response.body.code == "OK"
        except Exception as e:
            print(f"[SMS] 阿里云短信发送失败: {e}")
            return False


sms_service = SmsService()

import base64
import qrcode
import io
import time
import requests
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
        return base64.b64encode(signature).decode()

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

        resp = requests.post(
            self.GATEWAY,
            data=params,
            timeout=10,
        )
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

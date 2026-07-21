import hashlib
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

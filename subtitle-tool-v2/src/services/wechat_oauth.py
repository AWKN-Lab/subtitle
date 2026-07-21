import os
import uuid
import time
import requests


class WechatOAuthService:
    WX_OPEN_APP_ID = os.environ.get("WX_OPEN_APP_ID", "")
    WX_OPEN_APP_SECRET = os.environ.get("WX_OPEN_APP_SECRET", "")
    WX_REDIRECT_URI = os.environ.get("WX_OPEN_REDIRECT_URI", "")

    def get_qrcode_url(self) -> dict:
        state = uuid.uuid4().hex
        url = (
            f"https://open.weixin.qq.com/connect/qrconnect"
            f"?appid={self.WX_OPEN_APP_ID}"
            f"&redirect_uri={self.WX_REDIRECT_URI}"
            f"&response_type=code"
            f"&scope=snsapi_login"
            f"&state={state}"
            f"#wechat_redirect"
        )
        self._store_state(state)
        return {"url": url, "state": state}

    def handle_callback(self, code: str, state: str) -> dict:
        if not self._verify_state(state):
            return {"code": 400, "message": "state 验证失败"}

        token_data = self._get_access_token(code)
        if not token_data:
            return {"code": 400, "message": "获取 access_token 失败"}

        openid = token_data.get("openid")
        access_token = token_data.get("access_token")

        user_info = self._get_user_info(access_token, openid)
        return {
            "code": 200,
            "openid": openid,
            "nickname": user_info.get("nickname", ""),
            "avatar_url": user_info.get("headimgurl", ""),
        }

    def _get_access_token(self, code: str) -> dict | None:
        url = (
            f"https://api.weixin.qq.com/sns/oauth2/access_token"
            f"?appid={self.WX_OPEN_APP_ID}"
            f"&secret={self.WX_OPEN_APP_SECRET}"
            f"&code={code}"
            f"&grant_type=authorization_code"
        )
        resp = requests.get(url, timeout=10)
        data = resp.json()
        if "openid" not in data:
            return None
        return data

    def _get_user_info(self, access_token: str, openid: str) -> dict:
        url = (
            f"https://api.weixin.qq.com/sns/userinfo"
            f"?access_token={access_token}"
            f"&openid={openid}"
            f"&lang=zh_CN"
        )
        resp = requests.get(url, timeout=10)
        return resp.json()

    def _store_state(self, state: str):
        from src.database.connection import get_connection
        with get_connection() as conn:
            cursor = conn.cursor()
            expires_at = str(time.time() + 300)
            cursor.execute(
                "INSERT INTO wechat_oauth_state (state, expires_at) VALUES (?, ?)",
                (state, expires_at),
            )
            conn.commit()

    def _verify_state(self, state: str) -> bool:
        from src.database.connection import get_connection
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT expires_at FROM wechat_oauth_state WHERE state = ?",
                (state,),
            )
            row = cursor.fetchone()
            if not row:
                return False
            try:
                if time.time() > float(row["expires_at"]):
                    return False
            except (ValueError, TypeError):
                return False
            return True


wechat_oauth_service = WechatOAuthService()

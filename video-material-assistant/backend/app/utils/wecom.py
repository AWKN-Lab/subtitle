import time
import httpx
from typing import Optional


WECOM_API_BASE = "https://qyapi.weixin.qq.com"

_token_cache: dict = {}


async def get_access_token(corp_id: str, secret: str) -> str:
    cache_key = f"{corp_id}:{secret}"
    cached = _token_cache.get(cache_key)
    if cached and cached["expires_at"] > time.time():
        return cached["token"]
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{WECOM_API_BASE}/cgi-bin/gettoken",
            params={"corpid": corp_id, "corpsecret": secret},
        )
        data = resp.json()
        if data.get("errcode", 0) != 0:
            raise RuntimeError(f"get_access_token failed: {data}")
        token = data["access_token"]
        expires_in = data.get("expires_in", 7200)
        _token_cache[cache_key] = {
            "token": token,
            "expires_at": time.time() + expires_in - 300,
        }
        return token


async def sync_msg(
    access_token: str,
    cursor: Optional[str] = None,
    token: Optional[str] = None,
    limit: int = 1000,
    open_kfid: Optional[str] = None,
) -> dict:
    payload: dict = {"limit": limit}
    if cursor:
        payload["cursor"] = cursor
    if token:
        payload["token"] = token
    if open_kfid:
        payload["open_kfid"] = open_kfid
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{WECOM_API_BASE}/cgi-bin/kf/sync_msg",
            params={"access_token": access_token},
            json=payload,
        )
        return resp.json()


async def send_msg(
    access_token: str,
    touser: str,
    open_kfid: str,
    msgtype: str,
    content: dict,
) -> dict:
    payload = {
        "touser": touser,
        "open_kfid": open_kfid,
        "msgtype": msgtype,
        msgtype: content,
    }
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{WECOM_API_BASE}/cgi-bin/kf/send_msg",
            params={"access_token": access_token},
            json=payload,
        )
        return resp.json()


async def send_msg_on_event(
    access_token: str,
    code: str,
    msgtype: str,
    content: dict,
) -> dict:
    payload = {
        "code": code,
        "msgtype": msgtype,
        msgtype: content,
    }
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{WECOM_API_BASE}/cgi-bin/kf/send_msg_on_event",
            params={"access_token": access_token},
            json=payload,
        )
        return resp.json()


async def upload_temp_media(
    access_token: str,
    media_type: str,
    file_path: str,
) -> str:
    async with httpx.AsyncClient() as client:
        with open(file_path, "rb") as f:
            resp = await client.post(
                f"{WECOM_API_BASE}/cgi-bin/media/upload",
                params={"access_token": access_token, "type": media_type},
                files={"media": f},
            )
        data = resp.json()
        if data.get("errcode", 0) != 0:
            raise RuntimeError(f"upload_temp_media failed: {data}")
        return data["media_id"]

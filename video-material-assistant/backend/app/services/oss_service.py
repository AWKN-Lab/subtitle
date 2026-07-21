from uuid import uuid4
from datetime import datetime, timezone, timedelta

import json
import base64
import hmac
import hashlib
import oss2

from ..config import Settings

_allowed_content_types = {
    "mp4": "video/mp4",
    "mov": "video/quicktime",
    "avi": "video/x-msvideo",
}

_bucket = None


def _get_bucket():
    global _bucket
    if _bucket is not None:
        return _bucket
    settings = Settings()
    auth = oss2.Auth(settings.OSS_ACCESS_KEY_ID, settings.OSS_ACCESS_KEY_SECRET)
    _bucket = oss2.Bucket(auth, settings.OSS_ENDPOINT, settings.OSS_BUCKET)
    return _bucket


def _get_settings():
    return Settings()


def generate_upload_signature(material_code: str, file_ext: str) -> dict:
    bucket = _get_bucket()
    file_key = f"videos/{material_code}/{uuid4()}.{file_ext}"
    expire_seconds = 3600
    expire_at = datetime.now(timezone.utc) + timedelta(seconds=expire_seconds)

    content_type = _allowed_content_types.get(file_ext.lower(), "application/octet-stream")

    signed_url = bucket.generate_presigned_url(
        "PUT",
        file_key,
        expires=expire_seconds,
        headers={"Content-Type": content_type},
    )

    return {
        "upload_url": signed_url,
        "file_key": file_key,
        "expire_at": expire_at.isoformat(),
    }


def generate_upload_policy(material_code: str, file_ext: str) -> dict:
    settings = _get_settings()
    file_key = f"videos/{material_code}/{uuid4()}.{file_ext}"
    expire_seconds = 3600
    expire_at = datetime.now(timezone.utc) + timedelta(seconds=expire_seconds)

    content_type = _allowed_content_types.get(file_ext.lower(), "application/octet-stream")

    policy_dict = {
        "expiration": expire_at.isoformat(),
        "conditions": [
            {"key": file_key},
            {"Content-Type": content_type},
            ["content-length-range", 0, 536870912],
        ],
    }
    policy_b64 = base64.b64encode(json.dumps(policy_dict).encode()).decode()

    signature = base64.b64encode(
        hmac.new(
            settings.OSS_ACCESS_KEY_SECRET.encode(),
            policy_b64.encode(),
            hashlib.sha256,
        ).digest()
    ).decode()

    host = f"https://{settings.OSS_BUCKET}.{settings.OSS_ENDPOINT.replace('https://', '').replace('http://', '')}"

    return {
        "host": host,
        "key": file_key,
        "policy": policy_b64,
        "OSSAccessKeyId": settings.OSS_ACCESS_KEY_ID,
        "signature": signature,
        "Content-Type": content_type,
        "expire_at": expire_at.isoformat(),
    }


def generate_play_url(file_key: str, expires: int = 3600) -> str:
    bucket = _get_bucket()
    return bucket.generate_presigned_url("GET", file_key, expires=expires)

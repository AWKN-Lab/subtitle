import hashlib
import base64
import struct
import socket
from Crypto.Cipher import AES


_settings_cache = None


def _get_settings():
    global _settings_cache
    if _settings_cache is None:
        from ..config import Settings
        _settings_cache = Settings()
    return _settings_cache


def verify_signature(token: str, timestamp: str, nonce: str, msg_signature: str) -> bool:
    items = sorted([token, timestamp, nonce])
    sha1 = hashlib.sha1("".join(items).encode("utf-8")).hexdigest()
    return sha1 == msg_signature


def verify_wecom_signature(timestamp: str, nonce: str, msg_signature: str) -> bool:
    settings = _get_settings()
    return verify_signature(settings.WECOM_TOKEN, timestamp, nonce, msg_signature)


def decrypt_message(aes_key_b64: str, encrypted_text: str) -> str:
    aes_key = base64.b64decode(aes_key_b64 + "=")
    iv = aes_key[:16]
    cipher = AES.new(aes_key, AES.MODE_CBC, iv)
    decrypted = cipher.decrypt(base64.b64decode(encrypted_text))
    pad_len = decrypted[-1]
    decrypted = decrypted[:-pad_len]
    content = decrypted[16:]
    xml_len = socket.ntohl(struct.unpack("I", content[:4])[0])
    xml_content = content[4:4 + xml_len]
    return xml_content.decode("utf-8")


def encrypt_message(aes_key_b64: str, reply_msg: str, nonce: str) -> str:
    import os
    settings = _get_settings()
    aes_key = base64.b64decode(aes_key_b64 + "=")
    iv = aes_key[:16]
    random_str = os.urandom(16)
    msg_bytes = reply_msg.encode("utf-8")
    msg_len = struct.pack("I", socket.htonl(len(msg_bytes)))
    corp_id = settings.WECOM_CORP_ID.encode("utf-8")
    plaintext = random_str + msg_len + msg_bytes + corp_id
    pad_len = 32 - (len(plaintext) % 32)
    plaintext += bytes([pad_len] * pad_len)
    cipher = AES.new(aes_key, AES.MODE_CBC, iv)
    encrypted = cipher.encrypt(plaintext)
    encrypted_b64 = base64.b64encode(encrypted).decode("utf-8")
    token = settings.WECOM_TOKEN
    items = sorted([token, nonce, encrypted_b64])
    signature = hashlib.sha1("".join(items).encode("utf-8")).hexdigest()
    return (
        f"<xml>"
        f"<Encrypt><![CDATA[{encrypted_b64}]]></Encrypt>"
        f"<MsgSignature><![CDATA[{signature}]]></MsgSignature>"
        f"<TimeStamp>{nonce}</TimeStamp>"
        f"<Nonce><![CDATA[{nonce}]]></Nonce>"
        f"</xml>"
    )

class MessageParseError(Exception):
    def __init__(self, error_message: str):
        self.error_message = error_message
        super().__init__(error_message)


from ..schemas.material import ParsedMaterialInput
from ..models.raw_message import RawMessage


def parse_message(raw_msg: RawMessage) -> ParsedMaterialInput:
    msg_type = raw_msg.msg_type
    payload = raw_msg.raw_payload or {}

    parsers = {
        "text": parse_text,
        "link": parse_link,
        "miniprogram": parse_miniprogram,
        "video": parse_video,
    }

    parser = parsers.get(msg_type)
    if not parser:
        raise MessageParseError(f"unsupported msg_type: {msg_type}")

    result = parser(payload)
    result.sourceMsgId = raw_msg.msg_id
    result.sourceType = "wecom_kf"
    result.sourcePlatform = "channels"
    result.rawPayload = payload
    return result


def parse_text(payload: dict) -> ParsedMaterialInput:
    copy_text = payload.get("Content") or payload.get("Text") or ""
    if not copy_text.strip():
        raise MessageParseError("empty text message")
    return ParsedMaterialInput(
        sourceType="wecom_kf",
        sourcePlatform="channels",
        copyText=copy_text,
    )


def parse_link(payload: dict) -> ParsedMaterialInput:
    title = payload.get("Title", "")
    description = payload.get("Description", "")
    url = payload.get("Url", "")

    if not url:
        raise MessageParseError("link message missing Url")

    feed_type = None
    if "channels.weixin.qq.com" in url:
        feed_type = "sphlink"

    return ParsedMaterialInput(
        sourceType="wecom_kf",
        sourcePlatform="channels",
        sourceTitle=title,
        sourceDesc=description,
        sourceUrl=url,
        feedType=feed_type,
        copyText=description or title,
    )


def parse_miniprogram(payload: dict) -> ParsedMaterialInput:
    appid = payload.get("AppId", "")
    pagepath = payload.get("PagePath", "")
    title = payload.get("Title", "")
    description = payload.get("Description", "")
    thumb_media_id = payload.get("ThumbMediaId", "")

    if not appid:
        raise MessageParseError("miniprogram message missing AppId")

    return ParsedMaterialInput(
        sourceType="wecom_kf",
        sourcePlatform="channels",
        sourceAppid=appid,
        sourcePagepath=pagepath,
        sourceTitle=title,
        sourceDesc=description,
        feedType="sphfeed",
        copyText=description,
        coverUrl=thumb_media_id,
    )


def parse_video(payload: dict) -> ParsedMaterialInput:
    media_id = payload.get("MediaId", "")
    if not media_id:
        raise MessageParseError("video message missing MediaId")

    return ParsedMaterialInput(
        sourceType="wecom_kf",
        sourcePlatform="channels",
        mediaId=media_id,
    )

import asyncio
import logging

from ..database import get_session_local
from ..models.raw_message import RawMessage
from ..services.parse_service import parse_message, MessageParseError
from ..services import material_service

logger = logging.getLogger(__name__)


async def parse_and_store(raw_msg_id: int):
    db = get_session_local()()
    try:
        raw_msg = db.query(RawMessage).filter(RawMessage.id == raw_msg_id).first()
        if not raw_msg:
            logger.error(f"raw_message not found: {raw_msg_id}")
            return

        raw_msg.parse_status = "parsing"
        db.commit()

        try:
            parsed = parse_message(raw_msg)
            material = material_service.create_material(
                parsed, db, external_userid=raw_msg.external_userid
            )

            raw_msg.parse_status = "parsed"
            db.commit()

            try:
                from .send_card import send_mini_program_card
                asyncio.create_task(send_mini_program_card(material.material_code, raw_msg.external_userid, raw_msg.open_kfid))
            except ImportError:
                logger.warning("send_card task not available yet")

        except MessageParseError as e:
            raw_msg.parse_status = "failed"
            raw_msg.parse_error = e.error_message
            raw_msg.retry_count += 1
            db.commit()
            logger.error(f"parse failed for raw_msg {raw_msg_id}: {e.error_message}")

        except Exception as e:
            raw_msg.parse_status = "failed"
            raw_msg.parse_error = str(e)
            raw_msg.retry_count += 1
            db.commit()
            logger.error(f"unexpected error for raw_msg {raw_msg_id}: {e}")

    finally:
        db.close()

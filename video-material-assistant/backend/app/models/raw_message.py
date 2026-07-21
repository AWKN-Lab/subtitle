from sqlalchemy import Column, String, Integer, DateTime, Text
from sqlalchemy.dialects.postgresql import JSONB
from datetime import datetime, timezone
from ..database import Base


class RawMessage(Base):
    __tablename__ = "raw_messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    msg_id = Column(String(128), unique=True, nullable=False, index=True)
    source = Column(String(32), nullable=False, default="wecom_kf")
    open_kfid = Column(String(128), nullable=False)
    external_userid = Column(String(128), nullable=False, index=True)
    msg_type = Column(String(32), nullable=False)
    send_time = Column(DateTime, nullable=False)
    raw_payload = Column(JSONB, nullable=True)
    parse_status = Column(String(32), nullable=False, default="pending", index=True)
    parse_error = Column(Text, nullable=True)
    retry_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

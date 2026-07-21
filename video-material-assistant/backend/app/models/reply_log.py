from sqlalchemy import Column, String, Integer, DateTime, Text
from datetime import datetime, timezone
from ..database import Base


class ReplyLog(Base):
    __tablename__ = "reply_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    material_code = Column(String(64), nullable=False, index=True)
    msg_id = Column(String(128), nullable=True, index=True)
    reply_msg_id = Column(String(128), nullable=True)
    open_kfid = Column(String(128), nullable=False)
    external_userid = Column(String(128), nullable=False, index=True)
    msg_type = Column(String(32), nullable=False, default="interactive_card")
    pagepath = Column(String(512), nullable=True)
    status = Column(String(32), nullable=False, default="pending", index=True)
    error_code = Column(Integer, nullable=True)
    error_message = Column(Text, nullable=True)
    retry_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

from sqlalchemy import Column, String, Integer, Float, DateTime, Text, Boolean
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from datetime import datetime, timezone
from ..database import Base


class Material(Base):
    __tablename__ = "materials"

    id = Column(Integer, primary_key=True, autoincrement=True)
    material_code = Column(String(64), unique=True, nullable=False, index=True)
    team_id = Column(String(64), nullable=False, index=True, default="default")
    owner_openid = Column(String(128), nullable=False, index=True)
    external_userid = Column(String(128), nullable=False, index=True)
    source_msg_id = Column(String(128), nullable=True, index=True)
    source_type = Column(String(32), nullable=False, default="wecom_kf")
    source_platform = Column(String(32), nullable=False, default="channels")
    source_account_name = Column(String(256), nullable=True)
    source_title = Column(String(512), nullable=True)
    source_desc = Column(Text, nullable=True)
    source_url = Column(String(1024), nullable=True)
    source_appid = Column(String(128), nullable=True)
    source_pagepath = Column(String(512), nullable=True)
    feed_type = Column(String(32), nullable=True)
    copy_text = Column(Text, nullable=True)
    copy_text_hash = Column(String(64), nullable=True, index=True)
    raw_payload = Column(JSONB, nullable=True)
    parsed_payload = Column(JSONB, nullable=True)
    cover_url = Column(String(1024), nullable=True)
    cover_file_id = Column(String(256), nullable=True)
    video_url = Column(String(1024), nullable=True)
    video_file_id = Column(String(256), nullable=True)
    video_object_key = Column(String(512), nullable=True)
    video_status = Column(String(32), nullable=False, default="pending")
    video_duration = Column(Float, nullable=True)
    transcript = Column(Text, nullable=True)
    summary = Column(Text, nullable=True)
    ai_payload = Column(JSONB, nullable=True)
    parse_status = Column(String(32), nullable=False, default="pending", index=True)
    reply_status = Column(String(32), nullable=False, default="pending", index=True)
    visibility = Column(String(32), nullable=False, default="team")
    tags = Column(ARRAY(String), nullable=True, default=list)
    is_favorite = Column(Boolean, nullable=False, default=False)
    copy_count = Column(Integer, nullable=False, default=0)
    view_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    deleted_at = Column(DateTime, nullable=True, index=True)

from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime


class MaterialCreate(BaseModel):
    source_type: str
    source_platform: str
    source_account_name: Optional[str] = None
    source_title: Optional[str] = None
    source_desc: Optional[str] = None
    source_url: Optional[str] = None
    copy_text: Optional[str] = None
    cover_url: Optional[str] = None


class MaterialResponse(BaseModel):
    id: int
    material_code: str
    team_id: str
    owner_openid: str
    external_userid: str
    source_msg_id: Optional[str] = None
    source_type: str
    source_platform: str
    source_account_name: Optional[str] = None
    source_title: Optional[str] = None
    source_desc: Optional[str] = None
    source_url: Optional[str] = None
    source_appid: Optional[str] = None
    source_pagepath: Optional[str] = None
    feed_type: Optional[str] = None
    copy_text: Optional[str] = None
    copy_text_hash: Optional[str] = None
    raw_payload: Optional[dict] = None
    parsed_payload: Optional[dict] = None
    cover_url: Optional[str] = None
    cover_file_id: Optional[str] = None
    video_url: Optional[str] = None
    video_file_id: Optional[str] = None
    video_object_key: Optional[str] = None
    video_status: str
    video_duration: Optional[float] = None
    transcript: Optional[str] = None
    summary: Optional[str] = None
    ai_payload: Optional[dict] = None
    parse_status: str
    reply_status: str
    visibility: str
    tags: Optional[List[str]] = None
    is_favorite: bool
    copy_count: int
    view_count: int
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class MaterialListResponse(BaseModel):
    items: List[MaterialResponse]
    total: int
    page: int
    page_size: int


class ParsedMaterialInput(BaseModel):
    sourceType: str
    sourcePlatform: str
    sourceMsgId: Optional[str] = None
    sourceAccountName: Optional[str] = None
    sourceTitle: Optional[str] = None
    sourceDesc: Optional[str] = None
    sourceUrl: Optional[str] = None
    sourceAppid: Optional[str] = None
    sourcePagepath: Optional[str] = None
    feedType: Optional[str] = None
    copyText: Optional[str] = None
    coverUrl: Optional[str] = None
    mediaId: Optional[str] = None
    rawPayload: Optional[dict] = None

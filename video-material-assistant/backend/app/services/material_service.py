import hashlib
import random
import string
import time
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import Settings
from ..models.material import Material
from ..models.operation_log import OperationLog
from ..schemas.material import ParsedMaterialInput, MaterialListResponse, MaterialResponse


def _generate_material_code() -> str:
    ts = int(time.time() * 1000)
    rand_chars = "".join(random.choices(string.ascii_lowercase, k=4))
    return f"BC{ts}{rand_chars}"


def _compute_copy_text_hash(copy_text: Optional[str]) -> Optional[str]:
    if not copy_text:
        return None
    return hashlib.sha256(copy_text.encode()).hexdigest()[:32]


def create_material(parsed: ParsedMaterialInput, db: Session, external_userid: str = "") -> Material:
    source_url = parsed.sourceUrl
    copy_text_hash = _compute_copy_text_hash(parsed.copyText)

    if source_url:
        existing = db.query(Material).filter(
            Material.source_url == source_url,
            Material.deleted_at.is_(None),
        ).first()
        if existing:
            return existing

    if copy_text_hash:
        existing = db.query(Material).filter(
            Material.copy_text_hash == copy_text_hash,
            Material.deleted_at.is_(None),
        ).first()
        if existing:
            return existing

    material_code = _generate_material_code()

    material = Material(
        material_code=material_code,
        team_id=Settings().DEFAULT_TEAM_ID,
        owner_openid=external_userid,
        external_userid=external_userid,
        source_msg_id=parsed.sourceMsgId,
        source_type=parsed.sourceType,
        source_platform=parsed.sourcePlatform,
        source_title=parsed.sourceTitle,
        source_desc=parsed.sourceDesc,
        source_url=parsed.sourceUrl,
        source_appid=parsed.sourceAppid,
        source_pagepath=parsed.sourcePagepath,
        feed_type=parsed.feedType,
        copy_text=parsed.copyText,
        copy_text_hash=copy_text_hash,
        cover_url=parsed.coverUrl,
        video_status="pending",
        parse_status="parsed",
        reply_status="pending",
    )

    db.add(material)

    op_log = OperationLog(
        openid=external_userid,
        material_code=material_code,
        action="create",
        payload={"source_type": parsed.sourceType, "feed_type": parsed.feedType},
    )
    db.add(op_log)

    db.commit()
    db.refresh(material)
    return material


def get_material(material_code: str, db: Session) -> Optional[Material]:
    return db.query(Material).filter(
        Material.material_code == material_code,
        Material.deleted_at.is_(None),
    ).first()


def list_materials(
    page: int = 1,
    page_size: int = 20,
    source_type: Optional[str] = None,
    feed_type: Optional[str] = None,
    video_status: Optional[str] = None,
    tag_id: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = None,
) -> MaterialListResponse:
    query = db.query(Material).filter(Material.deleted_at.is_(None))

    if source_type:
        query = query.filter(Material.source_type == source_type)
    if feed_type:
        query = query.filter(Material.feed_type == feed_type)
    if video_status:
        query = query.filter(Material.video_status == video_status)
    if tag_id:
        query = query.filter(Material.tags.contains([tag_id]))
    if search:
        query = query.filter(
            (Material.source_title.ilike(f"%{search}%"))
            | (Material.copy_text.ilike(f"%{search}%"))
            | (Material.source_desc.ilike(f"%{search}%"))
        )

    total = query.count()
    items = query.order_by(Material.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    return MaterialListResponse(
        items=[MaterialResponse.model_validate(m) for m in items],
        total=total,
        page=page,
        page_size=page_size,
    )


def update_material(material_code: str, data: dict, db: Session) -> Optional[Material]:
    material = get_material(material_code, db)
    if not material:
        return None

    allowed_fields = {"source_title", "copy_text", "tags", "is_favorite"}
    for field, value in data.items():
        if field in allowed_fields:
            setattr(material, field, value)

    if "copy_text" in data and data["copy_text"]:
        material.copy_text_hash = _compute_copy_text_hash(data["copy_text"])

    db.commit()
    db.refresh(material)
    return material


def delete_material(material_code: str, db: Session) -> bool:
    from datetime import datetime, timezone
    material = get_material(material_code, db)
    if not material:
        return False
    material.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return True


def increment_copy_count(material_code: str, db: Session) -> int:
    material = get_material(material_code, db)
    if not material:
        return 0
    material.copy_count += 1
    db.commit()
    db.refresh(material)
    return material.copy_count

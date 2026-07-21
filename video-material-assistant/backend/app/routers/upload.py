from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.material import Material
from ..models.operation_log import OperationLog
from ..schemas.material import MaterialResponse
from ..services import oss_service
from ..services.material_service import get_material
from ..utils.exceptions import NotFoundError

router = APIRouter()


class SignatureRequest(BaseModel):
    material_code: str
    file_ext: str


class OssPolicyRequest(BaseModel):
    material_code: str
    file_ext: str


class VideoConfirmRequest(BaseModel):
    file_key: str
    duration: Optional[float] = None


@router.post("/upload/signature")
async def generate_upload_signature(body: SignatureRequest):
    result = oss_service.generate_upload_signature(body.material_code, body.file_ext)
    return result


@router.post("/upload/oss-policy")
async def generate_oss_policy(body: OssPolicyRequest):
    result = oss_service.generate_upload_policy(body.material_code, body.file_ext)
    return result


@router.post("/materials/{material_code}/video", response_model=MaterialResponse)
async def confirm_video_upload(
    material_code: str,
    body: VideoConfirmRequest,
    db: Session = Depends(get_db),
):
    material = get_material(material_code, db)
    if not material:
        raise NotFoundError(message="素材不存在")

    material.video_file_id = body.file_key
    material.video_status = "uploaded"
    if body.duration is not None:
        material.video_duration = body.duration

    op_log = OperationLog(
        openid=material.owner_openid,
        material_code=material_code,
        action="video_upload",
        payload={"file_key": body.file_key, "duration": body.duration},
    )
    db.add(op_log)
    db.commit()
    db.refresh(material)
    return material


@router.get("/materials/{material_code}/video-url")
async def get_video_play_url(
    material_code: str,
    db: Session = Depends(get_db),
):
    material = get_material(material_code, db)
    if not material:
        raise NotFoundError(message="素材不存在")
    if not material.video_file_id:
        raise NotFoundError(message="视频尚未上传")

    expires = 3600
    play_url = oss_service.generate_play_url(material.video_file_id, expires=expires)
    expire_at = (datetime.now(timezone.utc) + timedelta(seconds=expires)).isoformat()

    return {"play_url": play_url, "expire_at": expire_at}

from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..models.user import User
from ..schemas.material import MaterialCreate, MaterialResponse, MaterialListResponse, ParsedMaterialInput
from ..services import material_service
from ..utils.exceptions import NotFoundError, AuthError

router = APIRouter()


@router.get("/materials", response_model=MaterialListResponse)
async def list_materials(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    source_type: Optional[str] = None,
    feed_type: Optional[str] = None,
    video_status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
):
    return material_service.list_materials(
        page=page,
        page_size=page_size,
        source_type=source_type,
        feed_type=feed_type,
        video_status=video_status,
        search=search,
        db=db,
    )


@router.get("/materials/{material_code}", response_model=MaterialResponse)
async def get_material(
    material_code: str,
    token: Optional[str] = None,
    db: Session = Depends(get_db),
):
    if token:
        import hmac, hashlib, base64, json
        from ..config import Settings
        settings = Settings()
        try:
            parts = token.split(".")
            if len(parts) != 3:
                raise AuthError(message="无效的访问令牌")
            signing_input = f"{parts[0]}.{parts[1]}"
            expected_sig = base64.urlsafe_b64encode(
                hmac.new(settings.JWT_SECRET.encode(), signing_input.encode(), hashlib.sha256).digest()
            ).rstrip(b"=").decode()
            if expected_sig != parts[2]:
                raise AuthError(message="访问令牌验证失败")
            payload_bytes = base64.urlsafe_b64decode(parts[1] + "==")
            payload_data = json.loads(payload_bytes)
            if payload_data.get("code") != material_code:
                raise AuthError(message="令牌与素材不匹配")
            import time
            if payload_data.get("exp", 0) < time.time():
                raise AuthError(message="访问令牌已过期")
        except (AuthError,):
            raise
        except Exception:
            raise AuthError(message="访问令牌验证失败")
    material = material_service.get_material(material_code, db)
    if not material:
        raise NotFoundError(message="素材不存在")
    return material


@router.post("/materials", response_model=MaterialResponse, status_code=201)
async def create_material(
    body: MaterialCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    parsed = ParsedMaterialInput(
        sourceType=body.source_type,
        sourcePlatform=body.source_platform,
        sourceAccountName=body.source_account_name,
        sourceTitle=body.source_title,
        sourceDesc=body.source_desc,
        sourceUrl=body.source_url,
        copyText=body.copy_text,
        coverUrl=body.cover_url,
    )
    material = material_service.create_material(
        parsed, db, external_userid=current_user.external_userid or current_user.openid
    )
    return material


@router.patch("/materials/{material_code}", response_model=MaterialResponse)
async def update_material(
    material_code: str,
    body: dict,
    db: Session = Depends(get_db),
):
    material = material_service.update_material(material_code, body, db)
    if not material:
        raise NotFoundError(message="素材不存在")
    return material


@router.delete("/materials/{material_code}")
async def delete_material(
    material_code: str,
    db: Session = Depends(get_db),
):
    ok = material_service.delete_material(material_code, db)
    if not ok:
        raise NotFoundError(message="素材不存在")
    return {"ok": True}


@router.post("/materials/{material_code}/copy")
async def increment_copy_count(
    material_code: str,
    db: Session = Depends(get_db),
):
    count = material_service.increment_copy_count(material_code, db)
    if count == 0:
        raise NotFoundError(message="素材不存在")
    return {"copy_count": count}

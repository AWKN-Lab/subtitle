import os
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from src.jianyin_draft.draft_import import import_draft_from_url, import_draft_from_json
from src.jianyin_draft.jianyin_export import (
    DraftDetailItem,
    jianyin_export_task,
)

router = APIRouter(prefix="/api/v1/jianyin", tags=["jianyin"])


class DetailInput(BaseModel):
    mp3_url: str
    duration: float
    subtitle_start: float
    subtitle_content: str
    subtitle_duration: float = 0.0
    key_words: str = ""
    img_url: str = ""
    img_width: int = 1920
    img_height: int = 1080
    tx_in_ani_res_id: str = ""
    tx_out_ani_res_id: str = ""
    tx_loop_ani_res_id: str = ""
    im_in_ani_res_id: str = ""
    im_out_ani_res_id: str = ""
    im_loop_ani_res_id: str = ""
    effects_resource_id: str = ""


class JianyinExportRequest(BaseModel):
    draft_name: str
    details: list[DetailInput]
    draft_path: Optional[str] = None
    canvas_width: int = 1920
    canvas_height: int = 1080


class JianyinExportResponse(BaseModel):
    success: bool
    draft_dir: str
    message: str


@router.post("/draft", response_model=JianyinExportResponse)
async def export_jianyin_draft(req: JianyinExportRequest):
    if not req.details:
        raise HTTPException(status_code=400, detail="details 不能为空")

    draft_path = req.draft_path or os.path.join(
        os.environ.get("USERPROFILE", os.path.expanduser("~")),
        "AppData", "Local", "JianyingPro",
        "User Data", "Projects", "com.lveditor.draft",
    )

    if not os.path.isdir(draft_path):
        raise HTTPException(status_code=400, detail=f"剪映草稿目录不存在: {draft_path}")

    detail_items = [
        DraftDetailItem(
            mp3_url=d.mp3_url,
            duration=d.duration,
            subtitle_start=d.subtitle_start,
            subtitle_content=d.subtitle_content,
            subtitle_duration=d.subtitle_duration,
            key_words=d.key_words,
            img_url=d.img_url,
            img_width=d.img_width,
            img_height=d.img_height,
            tx_in_ani_res_id=d.tx_in_ani_res_id,
            tx_out_ani_res_id=d.tx_out_ani_res_id,
            tx_loop_ani_res_id=d.tx_loop_ani_res_id,
            im_in_ani_res_id=d.im_in_ani_res_id,
            im_out_ani_res_id=d.im_out_ani_res_id,
            im_loop_ani_res_id=d.im_loop_ani_res_id,
            effects_resource_id=d.effects_resource_id,
        )
        for d in req.details
    ]

    try:
        draft_dir = jianyin_export_task(
            draft_path=draft_path,
            draft_name=req.draft_name,
            details=detail_items,
            canvas_width=req.canvas_width,
            canvas_height=req.canvas_height,
        )
        return JianyinExportResponse(
            success=True,
            draft_dir=draft_dir,
            message="草稿导出成功",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"导出失败: {str(e)}")


class JianyinImportUrlRequest(BaseModel):
    draft_url: str
    draft_name: str = ""
    draft_path: Optional[str] = None


class JianyinImportJsonRequest(BaseModel):
    draft_content: dict
    draft_name: str = ""
    draft_path: Optional[str] = None


class JianyinImportResponse(BaseModel):
    success: bool
    draft_dir: str
    message: str


@router.post("/import-url", response_model=JianyinImportResponse)
async def import_jianyin_draft_from_url(req: JianyinImportUrlRequest):
    draft_path = req.draft_path or os.path.join(
        os.environ.get("USERPROFILE", os.path.expanduser("~")),
        "AppData", "Local", "JianyingPro",
        "User Data", "Projects", "com.lveditor.draft",
    )

    if not os.path.isdir(draft_path):
        raise HTTPException(status_code=400, detail=f"剪映草稿目录不存在: {draft_path}")

    try:
        draft_dir = await import_draft_from_url(
            draft_url=req.draft_url,
            draft_path=draft_path,
            draft_name=req.draft_name,
        )
        return JianyinImportResponse(
            success=True,
            draft_dir=draft_dir,
            message="草稿导入成功",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"导入失败: {str(e)}")


@router.post("/import-json", response_model=JianyinImportResponse)
async def import_jianyin_draft_from_json(req: JianyinImportJsonRequest):
    draft_path = req.draft_path or os.path.join(
        os.environ.get("USERPROFILE", os.path.expanduser("~")),
        "AppData", "Local", "JianyingPro",
        "User Data", "Projects", "com.lveditor.draft",
    )

    if not os.path.isdir(draft_path):
        raise HTTPException(status_code=400, detail=f"剪映草稿目录不存在: {draft_path}")

    try:
        draft_dir = await import_draft_from_json(
            draft_content=req.draft_content,
            draft_path=draft_path,
            draft_name=req.draft_name,
        )
        return JianyinImportResponse(
            success=True,
            draft_dir=draft_dir,
            message="草稿导入成功",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"导入失败: {str(e)}")

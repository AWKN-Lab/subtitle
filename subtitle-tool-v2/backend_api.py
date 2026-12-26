"""
视频字幕工具 - 本地后端服务
提供 FFmpeg 视频处理和 Whisper 转写服务
"""

import os
import sys
import subprocess
import tempfile
import re
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
import uvicorn
import json
import requests

BACKEND_PROFILE = os.getenv("SUBTITLE_TOOL_BACKEND_PROFILE", "recovery").strip().lower()
if BACKEND_PROFILE not in {"recovery", "legacy"}:
    raise RuntimeError(
        "SUBTITLE_TOOL_BACKEND_PROFILE must be 'recovery' or 'legacy'"
    )
LEGACY_BACKEND_ENABLED = BACKEND_PROFILE == "legacy"


def sanitize_filename(filename: str) -> str:
    """
    安全文件名处理：移除路径遍历风险，只允许安全的字符
    """
    if not filename:
        return "unnamed"
    # 获取基础文件名（去掉路径）
    base_name = Path(filename).name
    # 移除路径遍历字符
    base_name = base_name.replace('..', '_')
    # 只允许字母、数字、中文、空格、点、下划线、连字符
    base_name = re.sub(r'[^\w\-. \u4e00-\u9fff]', '_', base_name)
    # 限制长度
    if len(base_name) > 200:
        base_name = base_name[:200]
    return base_name if base_name else "unnamed"


def validate_path_within_base(path_str: str, base_dir: Path, *other_dirs: Path) -> Path:
    """
    验证路径是否在允许的基目录内，防止路径遍历攻击
    """
    if not path_str:
        raise HTTPException(status_code=400, detail="路径不能为空")
    
    try:
        # 解析路径
        target_path = Path(path_str).resolve()
        within_base = any(
            target_path.is_relative_to(directory.resolve()) for directory in (base_dir, *other_dirs)
        )
    except (OSError, RuntimeError, ValueError) as e:
        raise HTTPException(status_code=400, detail=f"路径验证失败: {str(e)}")
    if not within_base:
        raise HTTPException(status_code=400, detail="非法路径：路径超出允许范围")
    return target_path

# 配置
PORT = 19003
UPLOAD_DIR = Path(__file__).parent / "uploads"
OUTPUT_DIR = Path(__file__).parent / "output"

# 创建必要的目录
UPLOAD_DIR.mkdir(exist_ok=True)
OUTPUT_DIR.mkdir(exist_ok=True)

app = FastAPI(title="视频字幕工具后端服务")


@app.on_event("startup")
async def _startup():
    if not LEGACY_BACKEND_ENABLED:
        return
    from src.api.v1.media_search import init_media_services

    await init_media_services()


@app.on_event("shutdown")
async def _shutdown():
    if not LEGACY_BACKEND_ENABLED:
        return
    from src.api.v1.media_search import shutdown_media_services

    await shutdown_media_services()


# 配置 CORS
def _get_cors_origins() -> list[str]:
    """从环境变量读取 CORS 白名单，默认只允许本地"""
    env_origins = os.environ.get("CORS_ORIGINS", "")
    if env_origins:
        return [o.strip() for o in env_origins.split(",") if o.strip()]
    return [
        "http://localhost:18080",
        "http://127.0.0.1:18080",
        "tauri://localhost",
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def _register_legacy_routes() -> None:
    from src.api.v1 import admin as admin_api
    from src.api.v1 import ai_context as ai_context_api
    from src.api.v1 import audio_postprocess as audio_postprocess_api
    from src.api.v1 import auth as auth_api
    from src.api.v1 import banner as banner_api
    from src.api.v1 import batch_import as batch_import_api
    from src.api.v1 import engines as engines_api
    from src.api.v1 import files as files_api
    from src.api.v1 import jianyin_export as jianyin_export_api
    from src.api.v1 import jobs as jobs_api
    from src.api.v1 import media_search as media_search_api
    from src.api.v1 import payment as payment_api
    from src.api.v1 import preferences as preferences_api
    from src.api.v1 import task_log as task_log_api
    from src.api.v1 import version as version_api
    from src.api.v1 import video_url as video_url_api
    from src.api.v1 import voices as voices_api
    from src.agent.a2a_server import router as a2a_router
    from src.agent.mcp_server import router as mcp_router
    from src.sse.sse_server import router as sse_router

    for router in (
        jobs_api.router,
        auth_api.router,
        files_api.router,
        video_url_api.router,
        admin_api.router,
        media_search_api.router,
        batch_import_api.router,
        banner_api.router,
        version_api.router,
        task_log_api.router,
        preferences_api.router,
        engines_api.router,
        ai_context_api.router,
        voices_api.router,
        audio_postprocess_api.router,
        payment_api.router,
    ):
        app.include_router(router, prefix="/api/v1")
    app.include_router(jianyin_export_api.router)
    app.include_router(mcp_router)
    app.include_router(a2a_router)
    app.include_router(sse_router)


if LEGACY_BACKEND_ENABLED:
    _register_legacy_routes()

# 挂载静态文件目录（用于访问处理后的文件）
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
app.mount("/output", StaticFiles(directory=str(OUTPUT_DIR)), name="output")


@app.get("/")
async def root():
    return {
        "service": "智影字幕通后端兼容服务",
        "version": "1.3.0",
        "status": "running",
        "profile": BACKEND_PROFILE,
        "legacy_routes_enabled": LEGACY_BACKEND_ENABLED
    }


@app.post("/api/extract-audio")
async def extract_audio(video: UploadFile = File(...)):
    """
    从视频中抽取音频
    
    请求：
    - video: 视频文件
    
    响应：
    - audio_path: 音频文件路径
    - duration: 视频时长（秒）
    """
    try:
        print(f"[提取音频] 开始处理文件：{video.filename}")
        
        # 保存上传的视频文件（使用安全文件名）
        safe_filename = sanitize_filename(video.filename)
        video_path = UPLOAD_DIR / f"temp_{safe_filename}"
        with open(video_path, "wb") as f:
            content = await video.read()
            f.write(content)
        
        print(f"[提取音频] 视频已保存：{video_path}")
        
        # 生成输出音频路径
        audio_filename = Path(video.filename).stem + ".wav"
        audio_path = OUTPUT_DIR / audio_filename
        
        # 调用 FFmpeg 提取音频
        ffmpeg_cmd = [
            "ffmpeg",
            "-i", str(video_path),
            "-vn",  # 不要视频
            "-acodec", "pcm_s16le",  # 16 位 PCM
            "-ar", "16000",  # 16kHz 采样率（Whisper 要求）
            "-ac", "1",  # 单声道
            "-y",  # 覆盖输出文件
            str(audio_path)
        ]
        
        print(f"[提取音频] 执行 FFmpeg 命令")
        result = subprocess.run(
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=300  # 5 分钟超时
        )
        
        if result.returncode != 0:
            print(f"[提取音频] FFmpeg 错误：{result.stderr}")
            raise HTTPException(status_code=500, detail=f"FFmpeg 处理失败：{result.stderr}")
        
        print(f"[提取音频] 音频已提取：{audio_path}")
        
        # 获取视频时长
        duration_cmd = [
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(video_path)
        ]
        
        duration_result = subprocess.run(
            duration_cmd,
            capture_output=True,
            text=True
        )
        
        duration = float(duration_result.stdout.strip()) if duration_result.returncode == 0 else 0
        
        # 清理临时视频文件
        try:
            video_path.unlink()
        except Exception as e:
            print(f"[警告] 清理临时文件失败：{e}")
        
        print(f"[提取音频] 完成，时长：{duration:.2f}秒")
        
        return JSONResponse(content={
            "success": True,
            "audio_path": f"/output/{audio_filename}",
            "audio_filename": audio_filename,
            "duration": duration,
            "message": "音频提取成功"
        })
        
    except subprocess.TimeoutExpired:
        print("[提取音频] 超时错误")
        raise HTTPException(status_code=500, detail="视频处理超时，请检查视频文件")
    except Exception as e:
        print(f"[提取音频] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    """
    转写音频为字幕
    
    请求：
    - audio: 音频文件
    
    响应：
    - segments: 字幕片段数组
    """
    try:
        print(f"[转写] 开始处理音频：{audio.filename}")
        
        # 保存上传的音频文件（使用安全文件名）
        safe_filename = sanitize_filename(audio.filename)
        audio_path = UPLOAD_DIR / f"transcribe_{safe_filename}"
        with open(audio_path, "wb") as f:
            content = await audio.read()
            f.write(content)
        
        print(f"[转写] 音频已保存：{audio_path}")
        
        # 调用 Whisper API（本地服务）
        # 注意：这里假设 Whisper 服务在 9001 端口
        
        with open(audio_path, "rb") as f:
            files = {"audio": f}
            response = requests.post(
                "http://localhost:19002/transcribe",
                files=files,
                timeout=600  # 10 分钟超时
            )
        
        if response.status_code != 200:
            raise HTTPException(status_code=500, detail="Whisper 转写失败")
        
        result = response.json()
        
        # 清理临时文件
        try:
            audio_path.unlink()
        except Exception as e:
            print(f"[警告] 清理临时文件失败：{e}")
        
        print(f"[转写] 完成，生成 {len(result.get('segments', []))} 条字幕")
        
        return JSONResponse(content=result)
        
    except requests.exceptions.Timeout:
        print("[转写] 超时错误")
        raise HTTPException(status_code=500, detail="转写超时，视频可能较长")
    except Exception as e:
        print(f"[转写] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


from pydantic import BaseModel, Field

class TranslateRequest(BaseModel):
    """翻译请求模型"""
    segments: list[dict] = Field(..., min_length=1, description="字幕片段数组")
    target_lang: str = Field(..., min_length=2, max_length=10, description="目标语言代码")

@app.post("/api/translate")
async def translate_subtitles(request: TranslateRequest):
    """
    翻译字幕
    
    请求：
    - segments: 字幕片段数组
    - target_lang: 目标语言
    
    响应：
    - segments: 翻译后的字幕片段
    """
    try:
        print(f"[翻译] 开始翻译，目标语言：{request.target_lang}")
        
        # 调用翻译 API
        
        response = requests.post(
            "http://localhost:19004/translate-subtitles",
            json={
                "segments": request.segments,
                "target_lang": request.target_lang
            },
            timeout=120
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=500, detail="翻译失败")
        
        result = response.json()
        
        print(f"[翻译] 完成")
        
        return JSONResponse(content=result)
        
    except Exception as e:
        print(f"[翻译] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/embed-subtitles")
async def embed_subtitles(
    video: UploadFile = File(...),
    subtitles: str = "",
    format: str = "mkv"
):
    """
    将字幕封装进视频容器（不烧录画面）

    请求：
    - video: 视频文件
    - subtitles: 字幕文件内容 (SRT 格式)
    - format: 输出格式 (mkv 或 mp4)

    响应：
    - output_path: 输出视频路径
    """
    try:
        import uuid

        print(f"[封装字幕] 开始处理文件：{video.filename}，格式：{format}")

        # 保存上传的视频文件（使用安全文件名）
        file_id = str(uuid.uuid4())
        safe_filename = sanitize_filename(video.filename)
        video_path = UPLOAD_DIR / f"embed_{file_id}_{safe_filename}"
        with open(video_path, "wb") as f:
            content = await video.read()
            f.write(content)

        print(f"[封装字幕] 视频已保存：{video_path}")

        # 保存字幕文件（SRT 格式）
        subtitle_path = UPLOAD_DIR / f"subtitle_{file_id}.srt"
        with open(subtitle_path, "w", encoding="utf-8") as f:
            f.write(subtitles)

        print(f"[封装字幕] 字幕已保存：{subtitle_path}")

        # 生成输出文件路径
        stem = Path(video.filename).stem
        output_filename = f"{stem}_embedded.{format}"
        output_path = OUTPUT_DIR / output_filename

        # 调用 FFmpeg 封装字幕
        ffmpeg_cmd = [
            "ffmpeg",
            "-i", str(video_path),
            "-i", str(subtitle_path),
            "-c", "copy",  # 复制视频和音频流，不重新编码
            "-c:s", "srt" if format == "mkv" else "mov_text",  # 字幕编码格式
            "-y",
            str(output_path)
        ]

        print(f"[封装字幕] 执行 FFmpeg 命令")
        result = subprocess.run(
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=300  # 5 分钟超时
        )

        if result.returncode != 0:
            print(f"[封装字幕] FFmpeg 错误：{result.stderr}")
            raise HTTPException(status_code=500, detail=f"FFmpeg 处理失败：{result.stderr}")

        print(f"[封装字幕] 视频已生成：{output_path}")

        # 清理临时文件
        try:
            video_path.unlink()
            subtitle_path.unlink()
        except Exception as e:
            print(f"[警告] 清理临时文件失败：{e}")

        print(f"[封装字幕] 完成")

        return JSONResponse(content={
            "success": True,
            "output_path": f"/output/{output_filename}",
            "output_filename": output_filename,
            "message": "字幕封装成功"
        })

    except subprocess.TimeoutExpired:
        print("[封装字幕] 超时错误")
        raise HTTPException(status_code=500, detail="视频处理超时，请检查视频文件")
    except Exception as e:
        print(f"[封装字幕] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/replace-audio")
async def replace_audio(
    video: UploadFile = File(...),
    audio: UploadFile = File(...)
):
    """
    替换视频音轨（配音核心功能）

    请求：
    - video: 原始视频文件
    - audio: 新的音频文件（TTS 生成的配音）

    响应：
    - output_path: 输出视频路径
    """
    try:
        import uuid

        print(f"[替换音轨] 开始处理文件：{video.filename}")

        # 保存上传的视频文件（使用安全文件名）
        file_id = str(uuid.uuid4())
        safe_video_name = sanitize_filename(video.filename)
        video_path = UPLOAD_DIR / f"video_{file_id}_{safe_video_name}"
        with open(video_path, "wb") as f:
            content = await video.read()
            f.write(content)

        # 保存上传的音频文件（使用安全文件名）
        audio_ext = Path(audio.filename).suffix if audio.filename else ".wav"
        safe_audio_name = f"audio_{file_id}{audio_ext}"
        audio_path = UPLOAD_DIR / safe_audio_name
        with open(audio_path, "wb") as f:
            content = await audio.read()
            f.write(content)

        print(f"[替换音轨] 视频已保存：{video_path}")
        print(f"[替换音轨] 音频已保存：{audio_path}")

        # 生成输出文件路径
        stem = Path(video.filename).stem
        output_filename = f"{stem}_dubbed.mp4"
        output_path = OUTPUT_DIR / output_filename

        # 调用 FFmpeg 替换音轨
        # -c:v copy 保持视频流不变
        # -c:a aac 音频重新编码为 AAC
        # -b:a 192k 音频码率
        ffmpeg_cmd = [
            "ffmpeg",
            "-i", str(video_path),
            "-i", str(audio_path),
            "-c:v", "copy",  # 复制视频流，不重新编码
            "-c:a", "aac",  # 音频编码为 AAC
            "-b:a", "192k",  # 音频码率 192k
            "-y",
            str(output_path)
        ]

        print(f"[替换音轨] 执行 FFmpeg 命令")
        result = subprocess.run(
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=600  # 10 分钟超时
        )

        if result.returncode != 0:
            print(f"[替换音轨] FFmpeg 错误：{result.stderr}")
            raise HTTPException(status_code=500, detail=f"FFmpeg 处理失败：{result.stderr}")

        print(f"[替换音轨] 视频已生成：{output_path}")

        # 清理临时文件
        try:
            video_path.unlink()
            audio_path.unlink()
        except Exception as e:
            print(f"[警告] 清理临时文件失败：{e}")

        print(f"[替换音轨] 完成")

        return JSONResponse(content={
            "success": True,
            "output_path": f"/output/{output_filename}",
            "output_filename": output_filename,
            "message": "音轨替换成功"
        })

    except subprocess.TimeoutExpired:
        print("[替换音轨] 超时错误")
        raise HTTPException(status_code=500, detail="视频处理超时")
    except Exception as e:
        print(f"[替换音轨] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/trim-audio")
async def trim_audio(
    audio: UploadFile = File(...),
    start_time: float = 0,
    end_time: float = 0
):
    """
    裁剪音频片段（用于精确配音时间对齐）

    请求：
    - audio: 音频文件
    - start_time: 开始时间（秒）
    - end_time: 结束时间（秒），0 表示不限制

    响应：
    - output_path: 输出音频路径
    """
    try:
        import uuid

        print(f"[裁剪音频] 开始处理：{audio.filename}")

        # 保存上传的音频文件（使用安全文件名）
        file_id = str(uuid.uuid4())
        audio_ext = Path(audio.filename).suffix if audio.filename else ".wav"
        safe_audio_name = f"audio_{file_id}{sanitize_filename(audio_ext)}"
        audio_path = UPLOAD_DIR / safe_audio_name
        with open(audio_path, "wb") as f:
            content = await audio.read()
            f.write(content)

        print(f"[裁剪音频] 音频已保存：{audio_path}")

        # 生成输出文件路径
        output_filename = f"trimmed_{file_id}{audio_ext}"
        output_path = OUTPUT_DIR / output_filename

        # 构建 FFmpeg 命令
        ffmpeg_cmd = [
            "ffmpeg",
            "-i", str(audio_path),
            "-ss", str(start_time)
        ]

        if end_time > 0:
            ffmpeg_cmd.extend(["-to", str(end_time)])

        ffmpeg_cmd.extend([
            "-c", "copy",
            "-y",
            str(output_path)
        ])

        print(f"[裁剪音频] 执行 FFmpeg 命令")
        result = subprocess.run(
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=120
        )

        if result.returncode != 0:
            print(f"[裁剪音频] FFmpeg 错误：{result.stderr}")
            raise HTTPException(status_code=500, detail=f"FFmpeg 处理失败：{result.stderr}")

        print(f"[裁剪音频] 音频已生成：{output_path}")

        # 清理临时文件
        try:
            audio_path.unlink()
        except Exception as e:
            print(f"[警告] 清理临时文件失败：{e}")

        return JSONResponse(content={
            "success": True,
            "output_path": f"/output/{output_filename}",
            "output_filename": output_filename,
            "message": "音频裁剪成功"
        })

    except Exception as e:
        print(f"[裁剪音频] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


class BurnSubtitlesRequest(BaseModel):
    """烧录字幕请求模型"""
    video_path: str = Field(..., min_length=1, max_length=500, description="视频文件路径")
    subtitle_content: str = Field(..., min_length=1, max_length=500000, description="SRT字幕内容")
    output_path: str = Field("", max_length=500, description="输出视频路径")

@app.post("/api/burn-subtitles")
async def burn_subtitles(request: BurnSubtitlesRequest):
    """
    烧录字幕到视频画面（硬字幕）

    请求：
    - video_path: 视频文件路径（本地路径）
    - subtitle_content: 字幕内容（SRT 格式）
    - output_path: 输出视频路径

    响应：
    - success: 是否成功
    - output_path: 输出视频路径
    - message: 消息
    """
    try:
        import uuid

        if not request.video_path or not request.subtitle_content:
            raise HTTPException(status_code=400, detail="缺少必要参数")

        # 验证视频路径安全
        video_file = validate_path_within_base(request.video_path, UPLOAD_DIR, OUTPUT_DIR)
        if not video_file.is_file():
            raise HTTPException(status_code=404, detail="视频文件不存在")
        
        print(f"[烧录字幕] 开始处理视频：{video_file}")

        # 生成输出文件路径（如果未指定）
        if not request.output_path:
            stem = sanitize_filename(video_file.stem)
            output_filename = f"{stem}_burned.mp4"
            output_path = str(OUTPUT_DIR / output_filename)
        else:
            # 验证输出路径安全
            output_file = validate_path_within_base(request.output_path, OUTPUT_DIR)
            output_path = str(output_file)

        # 保存字幕文件（SRT 格式）
        file_id = str(uuid.uuid4())
        subtitle_path = UPLOAD_DIR / f"burn_{file_id}.srt"
        with open(subtitle_path, "w", encoding="utf-8") as f:
            f.write(request.subtitle_content)

        print(f"[烧录字幕] 字幕已保存：{subtitle_path}")

        # 调用 FFmpeg 烧录字幕
        # -vf subtitles 烧录 ASS/SRT 字幕到视频
        # FFmpeg filtergraph 路径转义规则：
        # 1. 反斜杠 → 正斜杠
        # 2. 冒号必须双重转义 C: → C\\: （FFmpeg filtergraph 两层解析）
        subtitle_path_ffmpeg = str(subtitle_path).replace('\\', '/').replace(':', '\\\\:')
        video_path_ffmpeg = str(video_file)
        output_path_ffmpeg = str(output_path)

        ffmpeg_cmd = [
            "ffmpeg",
            "-i", video_path_ffmpeg,
            "-vf", f"subtitles={subtitle_path_ffmpeg}",
            "-c:a", "copy",  # 保留音频
            "-y",
            output_path_ffmpeg
        ]

        print(f"[烧录字幕] 执行 FFmpeg 命令")
        result = subprocess.run(
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=600  # 10 分钟超时
        )

        if result.returncode != 0:
            print(f"[烧录字幕] FFmpeg 错误：{result.stderr}")
            raise HTTPException(status_code=500, detail=f"FFmpeg 处理失败：{result.stderr}")

        print(f"[烧录字幕] 视频已生成：{output_path}")

        # 清理字幕临时文件
        try:
            subtitle_path.unlink()
        except Exception as e:
            print(f"[警告] 清理字幕文件失败：{e}")

        print(f"[烧录字幕] 完成")

        return JSONResponse(content={
            "success": True,
            "output_path": output_path,
            "message": "字幕烧录成功"
        })

    except subprocess.TimeoutExpired:
        print("[烧录字幕] 超时错误")
        raise HTTPException(status_code=500, detail="视频处理超时，请检查视频文件")
    except HTTPException:
        raise
    except Exception as e:
        print(f"[烧录字幕] 错误：{e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/health")
async def health_check():
    """恢复性后端健康检查。数据库只属于显式 legacy profile。"""
    ffmpeg_status = check_ffmpeg()
    db_status = None
    db_error = None
    if LEGACY_BACKEND_ENABLED:
        try:
            db_status = check_database()
        except Exception as error:
            db_status = False
            db_error = str(error)
    ready = ffmpeg_status and (db_status is not False)
    return {
        "status": "healthy" if ready else "degraded",
        "ready": ready,
        "profile": BACKEND_PROFILE,
        "legacy_routes_enabled": LEGACY_BACKEND_ENABLED,
        "ffmpeg": ffmpeg_status,
        "database": db_status,
        "database_error": db_error,
        "version": "1.3.0",
    }


def check_ffmpeg():
    """检查 FFmpeg 是否可用"""
    try:
        result = subprocess.run(
            ["ffmpeg", "-version"],
            capture_output=True,
            timeout=5
        )
        return result.returncode == 0
    except:
        return False


def check_whisper():
    """检查 Whisper 服务是否可用"""
    try:
        response = requests.get("http://localhost:19002/health", timeout=5)
        return response.status_code == 200
    except:
        return False


def check_database():
    """检查数据库是否可用"""
    import sys
    sys.path.insert(0, str(Path(__file__).parent / "src"))
    from database.connection import get_connection
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT 1")
        cursor.fetchone()
    return True


if __name__ == "__main__":
    print("=" * 60)
    print("视频字幕工具 - 后端服务")
    print("=" * 60)
    print(f"服务地址：http://localhost:{PORT}")
    print(f"上传目录：{UPLOAD_DIR}")
    print(f"输出目录：{OUTPUT_DIR}")
    print("=" * 60)
    print("API 端点:")
    print("  POST /api/extract-audio  - 提取音频")
    print("  POST /api/transcribe     - 转写字幕")
    print("  POST /api/translate      - 翻译字幕")
    print("  GET  /api/health         - 健康检查")
    print("  MCP /mcp                - MCP协议端点")
    print("  A2A /a2a                - A2A协议端点")
    print("  SSE /sse                - SSE实时推送")
    print("=" * 60)
    
    if LEGACY_BACKEND_ENABLED:
        print("初始化 legacy 数据库...")
        from src.agent.job_executor import get_executor
        from src.database.connection import init_database

        init_database()
        print("legacy 数据库初始化完成")
        print("启动 legacy 任务执行引擎...")
        get_executor()
        print("legacy 任务执行引擎已就绪")
    else:
        print("Recovery profile：跳过账号、支付、素材、Agent 与旧任务引擎")

    print(f"运行配置：{BACKEND_PROFILE}，端口 {PORT}")
    print("=" * 60)
    
    uvicorn.run(app, host="0.0.0.0", port=PORT)

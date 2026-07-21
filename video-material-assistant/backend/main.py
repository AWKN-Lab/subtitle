from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.database import get_engine, Base
from backend.app.models import RawMessage, Material, User, ReplyLog, OperationLog, Tag
from backend.app.routers import materials, wecom, reply, upload, auth
from backend.app.utils.exceptions import AppException
from backend.app.utils.error_handlers import app_exception_handler, generic_exception_handler
from backend.app.utils.logger import TraceIdMiddleware, get_logger

_logger = get_logger(__name__)

app = FastAPI(title="豹存 - 视频号素材收集助手", version="0.1.0")

app.add_exception_handler(AppException, app_exception_handler)
app.add_exception_handler(Exception, generic_exception_handler)

app.add_middleware(TraceIdMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(wecom.router, prefix="/api/wecom", tags=["wecom"])
app.include_router(materials.router, prefix="/api", tags=["materials"])
app.include_router(reply.router, prefix="/api", tags=["reply"])
app.include_router(upload.router, prefix="/api", tags=["upload"])
app.include_router(auth.router, prefix="/api", tags=["auth"])


@app.get("/health")
async def health_check():
    return {"status": "ok", "version": "0.1.0"}


@app.on_event("startup")
async def startup():
    engine = get_engine()
    Base.metadata.create_all(bind=engine)
    _logger.info("Application startup complete")

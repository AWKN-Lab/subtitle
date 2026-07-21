from fastapi import Request
from fastapi.responses import JSONResponse

from .exceptions import AppException
from .logger import get_logger, _trace_id_var

_logger = get_logger(__name__)


async def app_exception_handler(request: Request, exc: AppException) -> JSONResponse:
    trace_id = _trace_id_var.get("")
    _logger.error(f"AppException: {exc.message} | code={exc.error_code} | trace_id={trace_id}")
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": exc.error_code,
                "message": exc.message,
            },
            "trace_id": trace_id,
        },
    )


async def generic_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    trace_id = _trace_id_var.get("")
    _logger.error(f"Unhandled exception: {str(exc)} | trace_id={trace_id}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": 50000,
                "message": "内部错误",
            },
            "trace_id": trace_id,
        },
    )

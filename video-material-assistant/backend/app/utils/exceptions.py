class AppException(Exception):
    def __init__(self, status_code: int = 500, error_code: int = 50000, message: str = "内部错误"):
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        super().__init__(message)


class ValidationError(AppException):
    def __init__(self, message: str = "参数验证失败"):
        super().__init__(status_code=400, error_code=40001, message=message)


class AuthError(AppException):
    def __init__(self, message: str = "未授权"):
        super().__init__(status_code=401, error_code=40101, message=message)


class ForbiddenError(AppException):
    def __init__(self, message: str = "无权限"):
        super().__init__(status_code=403, error_code=40301, message=message)


class NotFoundError(AppException):
    def __init__(self, message: str = "资源不存在"):
        super().__init__(status_code=404, error_code=40401, message=message)


class DuplicateError(AppException):
    def __init__(self, message: str = "资源已存在"):
        super().__init__(status_code=409, error_code=40901, message=message)


class WeComError(AppException):
    def __init__(self, message: str = "企微接口调用失败"):
        super().__init__(status_code=502, error_code=50201, message=message)


class MessageParseAppError(AppException):
    def __init__(self, message: str = "消息解析失败"):
        super().__init__(status_code=422, error_code=42201, message=message)


class OSSUploadError(AppException):
    def __init__(self, message: str = "OSS上传失败"):
        super().__init__(status_code=502, error_code=50202, message=message)

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    WECOM_CORP_ID: str
    WECOM_KF_SECRET: str
    WECOM_TOKEN: str
    WECOM_AES_KEY: str
    WECOM_OPEN_KFID: str
    MINI_APPID: str
    MINI_SECRET: str
    DATABASE_URL: str
    OSS_ENDPOINT: str
    OSS_ACCESS_KEY_ID: str
    OSS_ACCESS_KEY_SECRET: str
    OSS_BUCKET: str
    CARD_THUMB_MEDIA_ID: str
    DEFAULT_TEAM_ID: str = "default"
    MATERIAL_TOKEN_SECRET: str = ""
    LOG_LEVEL: str = "info"
    JWT_SECRET: str
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8000

    class Config:
        env_file = ".env"
        case_sensitive = False

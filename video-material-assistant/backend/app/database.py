from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

_engine = None
SessionLocal = None
Base = declarative_base()


def _init_engine():
    global _engine, SessionLocal
    if _engine is not None:
        return
    from .config import Settings
    settings = Settings()
    _engine = create_engine(settings.DATABASE_URL)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)


def get_engine():
    _init_engine()
    return _engine


def get_session_local():
    _init_engine()
    return SessionLocal


def get_db():
    _init_engine()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

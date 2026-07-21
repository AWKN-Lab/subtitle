from sqlalchemy import Column, String, Integer, DateTime, UniqueConstraint
from datetime import datetime, timezone
from ..database import Base


class Tag(Base):
    __tablename__ = "tags"
    __table_args__ = (
        UniqueConstraint("team_id", "name", name="uq_tag_team_name"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    team_id = Column(String(64), nullable=False, index=True, default="default")
    name = Column(String(64), nullable=False)
    color = Column(String(16), nullable=True)
    created_by = Column(String(128), nullable=True)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

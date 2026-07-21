from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Optional


class ProjectRepositoryError(RuntimeError):
    pass


class ProjectNotFound(ProjectRepositoryError):
    pass


class RevisionNotFound(ProjectRepositoryError):
    pass


class RevisionConflict(ProjectRepositoryError):
    def __init__(
        self,
        project_id: str,
        expected_revision_id: Optional[str],
        actual_revision_id: Optional[str],
    ) -> None:
        self.project_id = project_id
        self.expected_revision_id = expected_revision_id
        self.actual_revision_id = actual_revision_id
        super().__init__(
            "项目修订冲突: "
            f"project={project_id}, expected={expected_revision_id}, actual={actual_revision_id}"
        )


class InvalidProjectData(ProjectRepositoryError):
    pass


@dataclass(frozen=True)
class SegmentInput:
    segment_id: str
    start_time: float
    end_time: float
    source_text: str
    translated_text: str = ""
    status: str = "raw"
    speaker: Optional[str] = None
    metadata: Optional[dict[str, Any]] = None


@dataclass(frozen=True)
class RevisionInput:
    expected_revision_id: Optional[str]
    segments: tuple[SegmentInput, ...]
    reason: str = "manual_save"
    metadata: Optional[dict[str, Any]] = None


def _json_dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def _json_loads(value: Optional[str], default: Any) -> Any:
    if value is None or value == "":
        return default
    return json.loads(value)


def _normalize_id(value: str, label: str) -> str:
    normalized = str(value or "").strip()
    if not normalized:
        raise InvalidProjectData(f"{label} 不能为空")
    if len(normalized) > 200:
        raise InvalidProjectData(f"{label} 长度超过 200")
    return normalized


def _normalize_text(value: Any, maximum: int, label: str) -> str:
    normalized = str(value or "")
    if len(normalized) > maximum:
        raise InvalidProjectData(f"{label} 长度超过 {maximum}")
    return normalized


def _normalize_segments(raw_segments: Iterable[SegmentInput | dict[str, Any]]) -> tuple[SegmentInput, ...]:
    segments: list[SegmentInput] = []
    seen_ids: set[str] = set()
    previous_start = -1.0
    for ordinal, raw in enumerate(raw_segments):
        if isinstance(raw, SegmentInput):
            segment = raw
        elif isinstance(raw, dict):
            segment = SegmentInput(
                segment_id=str(raw.get("segment_id", raw.get("id", ""))),
                start_time=float(raw.get("start_time", raw.get("startTime", 0))),
                end_time=float(raw.get("end_time", raw.get("endTime", 0))),
                source_text=str(raw.get("source_text", raw.get("sourceText", ""))),
                translated_text=str(
                    raw.get("translated_text", raw.get("translatedText", ""))
                ),
                status=str(raw.get("status", "raw")),
                speaker=(
                    str(raw.get("speaker")).strip()
                    if raw.get("speaker") not in (None, "")
                    else None
                ),
                metadata=dict(raw.get("metadata") or {}),
            )
        else:
            raise InvalidProjectData(f"第 {ordinal + 1} 条字幕格式无效")

        segment_id = _normalize_id(segment.segment_id, "segment_id")
        if segment_id in seen_ids:
            raise InvalidProjectData(f"字幕 ID 重复: {segment_id}")
        seen_ids.add(segment_id)

        start = float(segment.start_time)
        end = float(segment.end_time)
        if start < 0 or end < 0:
            raise InvalidProjectData(f"字幕时间不能为负数: {segment_id}")
        if end < start:
            raise InvalidProjectData(f"字幕结束时间早于开始时间: {segment_id}")
        if start < previous_start:
            raise InvalidProjectData(f"字幕顺序未按开始时间排列: {segment_id}")
        previous_start = start

        status = str(segment.status or "raw").strip().lower()
        if status not in {"raw", "edited", "translated", "reviewed", "approved"}:
            raise InvalidProjectData(f"字幕状态无效: {segment_id}={status}")
        metadata = dict(segment.metadata or {})
        segments.append(
            SegmentInput(
                segment_id=segment_id,
                start_time=round(start, 3),
                end_time=round(end, 3),
                source_text=_normalize_text(segment.source_text, 200_000, "source_text"),
                translated_text=_normalize_text(
                    segment.translated_text, 200_000, "translated_text"
                ),
                status=status,
                speaker=(
                    _normalize_text(segment.speaker, 200, "speaker").strip()
                    if segment.speaker
                    else None
                ),
                metadata=metadata,
            )
        )
    return tuple(segments)


def _segment_digest(segments: tuple[SegmentInput, ...]) -> str:
    payload = [
        {
            "id": segment.segment_id,
            "start": segment.start_time,
            "end": segment.end_time,
            "source": segment.source_text,
            "translated": segment.translated_text,
            "status": segment.status,
            "speaker": segment.speaker,
            "metadata": segment.metadata or {},
        }
        for segment in segments
    ]
    return hashlib.sha256(_json_dumps(payload).encode("utf-8")).hexdigest()


class ProjectRepository:
    SCHEMA_VERSION = 1

    def __init__(self, database_path: Path) -> None:
        self.database_path = database_path.expanduser().resolve()
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self._write_lock = threading.RLock()
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.database_path, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=30000")
        return connection

    def _initialize(self) -> None:
        with self._write_lock, self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS project_schema (
                    version INTEGER PRIMARY KEY,
                    applied_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS projects (
                    project_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    media_path TEXT,
                    media_name TEXT,
                    source_sha256 TEXT,
                    current_revision_id TEXT,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    deleted_at REAL,
                    metadata_json TEXT NOT NULL,
                    FOREIGN KEY(current_revision_id) REFERENCES project_revisions(revision_id)
                        DEFERRABLE INITIALLY DEFERRED
                );

                CREATE TABLE IF NOT EXISTS project_revisions (
                    revision_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    parent_revision_id TEXT,
                    revision_number INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    segment_count INTEGER NOT NULL,
                    content_sha256 TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    metadata_json TEXT NOT NULL,
                    FOREIGN KEY(project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
                    FOREIGN KEY(parent_revision_id) REFERENCES project_revisions(revision_id),
                    UNIQUE(project_id, revision_number)
                );

                CREATE TABLE IF NOT EXISTS subtitle_segments (
                    revision_id TEXT NOT NULL,
                    segment_id TEXT NOT NULL,
                    ordinal INTEGER NOT NULL,
                    start_time REAL NOT NULL,
                    end_time REAL NOT NULL,
                    source_text TEXT NOT NULL,
                    translated_text TEXT NOT NULL,
                    status TEXT NOT NULL,
                    speaker TEXT,
                    metadata_json TEXT NOT NULL,
                    PRIMARY KEY(revision_id, segment_id),
                    UNIQUE(revision_id, ordinal),
                    FOREIGN KEY(revision_id) REFERENCES project_revisions(revision_id)
                        ON DELETE CASCADE,
                    CHECK(start_time >= 0),
                    CHECK(end_time >= start_time)
                );

                CREATE TABLE IF NOT EXISTS legacy_project_imports (
                    import_key TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    imported_at REAL NOT NULL,
                    source_updated_at REAL,
                    FOREIGN KEY(project_id) REFERENCES projects(project_id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_projects_updated
                    ON projects(deleted_at, updated_at DESC);
                CREATE INDEX IF NOT EXISTS idx_revisions_project
                    ON project_revisions(project_id, revision_number DESC);
                CREATE INDEX IF NOT EXISTS idx_segments_revision
                    ON subtitle_segments(revision_id, ordinal);
                """
            )
            connection.execute(
                "INSERT OR IGNORE INTO project_schema(version, applied_at) VALUES (?, ?)",
                (self.SCHEMA_VERSION, time.time()),
            )
            connection.commit()

    @staticmethod
    def _decode_project_row(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "project_id": row["project_id"],
            "name": row["name"],
            "media_path": row["media_path"],
            "media_name": row["media_name"],
            "source_sha256": row["source_sha256"],
            "current_revision_id": row["current_revision_id"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "metadata": _json_loads(row["metadata_json"], {}),
        }

    @staticmethod
    def _decode_revision_row(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "revision_id": row["revision_id"],
            "project_id": row["project_id"],
            "parent_revision_id": row["parent_revision_id"],
            "revision_number": row["revision_number"],
            "reason": row["reason"],
            "segment_count": row["segment_count"],
            "content_sha256": row["content_sha256"],
            "created_at": row["created_at"],
            "metadata": _json_loads(row["metadata_json"], {}),
        }

    @staticmethod
    def _decode_segment_row(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["segment_id"],
            "startTime": row["start_time"],
            "endTime": row["end_time"],
            "sourceText": row["source_text"],
            "translatedText": row["translated_text"],
            "status": row["status"],
            "speaker": row["speaker"],
            "metadata": _json_loads(row["metadata_json"], {}),
        }

    def create_project(
        self,
        *,
        project_id: Optional[str] = None,
        name: str,
        media_path: Optional[str] = None,
        media_name: Optional[str] = None,
        source_sha256: Optional[str] = None,
        metadata: Optional[dict[str, Any]] = None,
        initial_segments: Iterable[SegmentInput | dict[str, Any]] = (),
        created_at: Optional[float] = None,
    ) -> dict[str, Any]:
        normalized_project_id = _normalize_id(project_id or uuid.uuid4().hex, "project_id")
        normalized_name = _normalize_text(name, 500, "name").strip()
        if not normalized_name:
            raise InvalidProjectData("项目名称不能为空")
        segments = _normalize_segments(initial_segments)
        now = float(created_at if created_at is not None else time.time())
        revision_id = uuid.uuid4().hex
        digest = _segment_digest(segments)
        with self._write_lock, self._connect() as connection:
            try:
                connection.execute("BEGIN IMMEDIATE")
                connection.execute(
                    """
                    INSERT INTO projects (
                        project_id,name,media_path,media_name,source_sha256,current_revision_id,
                        created_at,updated_at,deleted_at,metadata_json
                    ) VALUES (?,?,?,?,?,NULL,?,?,NULL,?)
                    """,
                    (
                        normalized_project_id,
                        normalized_name,
                        str(media_path).strip() if media_path else None,
                        str(media_name).strip() if media_name else None,
                        str(source_sha256).strip().lower() if source_sha256 else None,
                        now,
                        now,
                        _json_dumps(metadata or {}),
                    ),
                )
                connection.execute(
                    """
                    INSERT INTO project_revisions (
                        revision_id,project_id,parent_revision_id,revision_number,reason,
                        segment_count,content_sha256,created_at,metadata_json
                    ) VALUES (?,?,NULL,1,?,?,?,?,?)
                    """,
                    (
                        revision_id,
                        normalized_project_id,
                        "project_created",
                        len(segments),
                        digest,
                        now,
                        _json_dumps({"initial": True}),
                    ),
                )
                self._insert_segments(connection, revision_id, segments)
                connection.execute(
                    "UPDATE projects SET current_revision_id=? WHERE project_id=?",
                    (revision_id, normalized_project_id),
                )
                connection.commit()
            except sqlite3.IntegrityError as error:
                connection.rollback()
                raise InvalidProjectData(
                    f"项目创建失败，ID 可能已存在: {normalized_project_id}"
                ) from error
        return self.get_project(normalized_project_id, include_segments=True)

    @staticmethod
    def _insert_segments(
        connection: sqlite3.Connection,
        revision_id: str,
        segments: tuple[SegmentInput, ...],
    ) -> None:
        connection.executemany(
            """
            INSERT INTO subtitle_segments (
                revision_id,segment_id,ordinal,start_time,end_time,source_text,
                translated_text,status,speaker,metadata_json
            ) VALUES (?,?,?,?,?,?,?,?,?,?)
            """,
            [
                (
                    revision_id,
                    segment.segment_id,
                    ordinal,
                    segment.start_time,
                    segment.end_time,
                    segment.source_text,
                    segment.translated_text,
                    segment.status,
                    segment.speaker,
                    _json_dumps(segment.metadata or {}),
                )
                for ordinal, segment in enumerate(segments)
            ],
        )

    def list_projects(self, limit: int = 100) -> list[dict[str, Any]]:
        bounded = max(1, min(int(limit), 500))
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM projects
                WHERE deleted_at IS NULL
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (bounded,),
            ).fetchall()
        return [self._decode_project_row(row) for row in rows]

    def get_project(self, project_id: str, *, include_segments: bool = False) -> dict[str, Any]:
        normalized = _normalize_id(project_id, "project_id")
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM projects WHERE project_id=? AND deleted_at IS NULL",
                (normalized,),
            ).fetchone()
            if row is None:
                raise ProjectNotFound(normalized)
            project = self._decode_project_row(row)
            current_revision_id = project["current_revision_id"]
            revision_row = connection.execute(
                "SELECT * FROM project_revisions WHERE revision_id=?",
                (current_revision_id,),
            ).fetchone()
            if revision_row is None:
                raise RevisionNotFound(str(current_revision_id))
            project["revision"] = self._decode_revision_row(revision_row)
            if include_segments:
                segment_rows = connection.execute(
                    """
                    SELECT * FROM subtitle_segments
                    WHERE revision_id=? ORDER BY ordinal
                    """,
                    (current_revision_id,),
                ).fetchall()
                project["segments"] = [
                    self._decode_segment_row(segment_row) for segment_row in segment_rows
                ]
        return project

    def get_revision(self, project_id: str, revision_id: str) -> dict[str, Any]:
        normalized_project = _normalize_id(project_id, "project_id")
        normalized_revision = _normalize_id(revision_id, "revision_id")
        with self._connect() as connection:
            revision_row = connection.execute(
                """
                SELECT * FROM project_revisions
                WHERE revision_id=? AND project_id=?
                """,
                (normalized_revision, normalized_project),
            ).fetchone()
            if revision_row is None:
                raise RevisionNotFound(normalized_revision)
            segment_rows = connection.execute(
                """
                SELECT * FROM subtitle_segments
                WHERE revision_id=? ORDER BY ordinal
                """,
                (normalized_revision,),
            ).fetchall()
        revision = self._decode_revision_row(revision_row)
        revision["segments"] = [self._decode_segment_row(row) for row in segment_rows]
        return revision

    def save_revision(
        self,
        project_id: str,
        revision: RevisionInput,
    ) -> dict[str, Any]:
        normalized_project = _normalize_id(project_id, "project_id")
        segments = _normalize_segments(revision.segments)
        reason = _normalize_text(revision.reason, 200, "reason").strip() or "manual_save"
        now = time.time()
        new_revision_id = uuid.uuid4().hex
        digest = _segment_digest(segments)

        with self._write_lock, self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT current_revision_id FROM projects WHERE project_id=? AND deleted_at IS NULL",
                (normalized_project,),
            ).fetchone()
            if row is None:
                connection.rollback()
                raise ProjectNotFound(normalized_project)
            actual_revision_id = row["current_revision_id"]
            if actual_revision_id != revision.expected_revision_id:
                connection.rollback()
                raise RevisionConflict(
                    normalized_project,
                    revision.expected_revision_id,
                    actual_revision_id,
                )
            number_row = connection.execute(
                "SELECT COALESCE(MAX(revision_number),0) AS value FROM project_revisions WHERE project_id=?",
                (normalized_project,),
            ).fetchone()
            revision_number = int(number_row["value"]) + 1
            connection.execute(
                """
                INSERT INTO project_revisions (
                    revision_id,project_id,parent_revision_id,revision_number,reason,
                    segment_count,content_sha256,created_at,metadata_json
                ) VALUES (?,?,?,?,?,?,?,?,?)
                """,
                (
                    new_revision_id,
                    normalized_project,
                    actual_revision_id,
                    revision_number,
                    reason,
                    len(segments),
                    digest,
                    now,
                    _json_dumps(revision.metadata or {}),
                ),
            )
            self._insert_segments(connection, new_revision_id, segments)
            cursor = connection.execute(
                """
                UPDATE projects
                SET current_revision_id=?, updated_at=?
                WHERE project_id=? AND current_revision_id=? AND deleted_at IS NULL
                """,
                (new_revision_id, now, normalized_project, actual_revision_id),
            )
            if cursor.rowcount != 1:
                connection.rollback()
                latest = self._read_current_revision_id(normalized_project)
                raise RevisionConflict(normalized_project, actual_revision_id, latest)
            connection.commit()
        return self.get_project(normalized_project, include_segments=True)

    def _read_current_revision_id(self, project_id: str) -> Optional[str]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT current_revision_id FROM projects WHERE project_id=? AND deleted_at IS NULL",
                (project_id,),
            ).fetchone()
        return row["current_revision_id"] if row else None

    def rename_project(
        self,
        project_id: str,
        name: str,
        *,
        expected_revision_id: Optional[str],
    ) -> dict[str, Any]:
        normalized = _normalize_id(project_id, "project_id")
        normalized_name = _normalize_text(name, 500, "name").strip()
        if not normalized_name:
            raise InvalidProjectData("项目名称不能为空")
        with self._write_lock, self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT current_revision_id FROM projects WHERE project_id=? AND deleted_at IS NULL",
                (normalized,),
            ).fetchone()
            if row is None:
                connection.rollback()
                raise ProjectNotFound(normalized)
            actual = row["current_revision_id"]
            if actual != expected_revision_id:
                connection.rollback()
                raise RevisionConflict(normalized, expected_revision_id, actual)
            connection.execute(
                "UPDATE projects SET name=?, updated_at=? WHERE project_id=?",
                (normalized_name, time.time(), normalized),
            )
            connection.commit()
        return self.get_project(normalized)

    def delete_project(
        self,
        project_id: str,
        *,
        expected_revision_id: Optional[str],
    ) -> None:
        normalized = _normalize_id(project_id, "project_id")
        with self._write_lock, self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT current_revision_id FROM projects WHERE project_id=? AND deleted_at IS NULL",
                (normalized,),
            ).fetchone()
            if row is None:
                connection.rollback()
                raise ProjectNotFound(normalized)
            actual = row["current_revision_id"]
            if actual != expected_revision_id:
                connection.rollback()
                raise RevisionConflict(normalized, expected_revision_id, actual)
            connection.execute(
                "UPDATE projects SET deleted_at=?, updated_at=? WHERE project_id=?",
                (time.time(), time.time(), normalized),
            )
            connection.commit()

    def import_legacy_project(
        self,
        *,
        import_key: str,
        project_id: str,
        name: str,
        media_path: Optional[str],
        media_name: Optional[str],
        segments: Iterable[SegmentInput | dict[str, Any]],
        metadata: Optional[dict[str, Any]] = None,
        source_updated_at: Optional[float] = None,
    ) -> dict[str, Any]:
        normalized_key = _normalize_id(import_key, "import_key")
        normalized_project_id = _normalize_id(project_id, "project_id")
        with self._connect() as connection:
            imported = connection.execute(
                "SELECT project_id FROM legacy_project_imports WHERE import_key=?",
                (normalized_key,),
            ).fetchone()
        if imported is not None:
            return self.get_project(imported["project_id"], include_segments=True)

        try:
            project = self.create_project(
                project_id=normalized_project_id,
                name=name,
                media_path=media_path,
                media_name=media_name,
                metadata={**(metadata or {}), "legacy_import_key": normalized_key},
                initial_segments=segments,
                created_at=source_updated_at,
            )
        except InvalidProjectData:
            try:
                project = self.get_project(normalized_project_id, include_segments=True)
            except ProjectNotFound:
                raise

        with self._write_lock, self._connect() as connection:
            connection.execute(
                """
                INSERT OR IGNORE INTO legacy_project_imports (
                    import_key,project_id,imported_at,source_updated_at
                ) VALUES (?,?,?,?)
                """,
                (normalized_key, project["project_id"], time.time(), source_updated_at),
            )
            connection.commit()
        return self.get_project(project["project_id"], include_segments=True)

    def database_summary(self) -> dict[str, Any]:
        with self._connect() as connection:
            projects = connection.execute(
                "SELECT COUNT(*) AS value FROM projects WHERE deleted_at IS NULL"
            ).fetchone()["value"]
            revisions = connection.execute(
                "SELECT COUNT(*) AS value FROM project_revisions"
            ).fetchone()["value"]
            segments = connection.execute(
                "SELECT COUNT(*) AS value FROM subtitle_segments"
            ).fetchone()["value"]
            imports = connection.execute(
                "SELECT COUNT(*) AS value FROM legacy_project_imports"
            ).fetchone()["value"]
            integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        return {
            "schema_version": self.SCHEMA_VERSION,
            "projects": int(projects),
            "revisions": int(revisions),
            "segments": int(segments),
            "legacy_imports": int(imports),
            "integrity": integrity,
            "database_path": str(self.database_path),
        }

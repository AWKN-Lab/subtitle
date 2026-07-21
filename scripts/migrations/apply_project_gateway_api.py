from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GATEWAY = ROOT / "subtitle-tool-v2" / "gateway_api.py"


def read() -> str:
    return GATEWAY.read_text(encoding="utf-8").replace("\r\n", "\n")


def write(content: str) -> None:
    GATEWAY.write_text(content, encoding="utf-8", newline="\n")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f"expected one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def main() -> None:
    text = read()
    text = replace_once(
        text,
        '''from pydantic import BaseModel, Field
''',
        '''from pydantic import BaseModel, Field

from project_repository import (
    InvalidProjectData,
    ProjectNotFound,
    ProjectRepository,
    RevisionConflict,
    RevisionInput,
    RevisionNotFound,
)
''',
        "Project repository imports",
    )

    model_anchor = '''class ArtifactRegisterRequest(BaseModel):
    path: str
    kind: str = "source"
    project_id: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)
'''
    model_addition = model_anchor + '''

class ProjectCreateRequest(BaseModel):
    project_id: Optional[str] = None
    name: str = Field(min_length=1, max_length=500)
    media_path: Optional[str] = None
    media_name: Optional[str] = None
    source_sha256: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    initial_segments: list[dict[str, Any]] = Field(default_factory=list)


class ProjectRevisionRequest(BaseModel):
    expected_revision_id: Optional[str]
    segments: list[dict[str, Any]] = Field(default_factory=list)
    reason: str = Field(default="manual_save", max_length=200)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ProjectRenameRequest(BaseModel):
    expected_revision_id: Optional[str]
    name: str = Field(min_length=1, max_length=500)


class ProjectDeleteRequest(BaseModel):
    expected_revision_id: Optional[str]


class LegacyProjectImportRequest(BaseModel):
    import_key: str = Field(min_length=1, max_length=200)
    project_id: str = Field(min_length=1, max_length=200)
    name: str = Field(min_length=1, max_length=500)
    media_path: Optional[str] = None
    media_name: Optional[str] = None
    segments: list[dict[str, Any]] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
    source_updated_at: Optional[float] = None
'''
    text = replace_once(text, model_anchor, model_addition, "Project request models")

    text = replace_once(
        text,
        '''STORE = GatewayStore(DATABASE_PATH)
TASKS: dict[str, asyncio.Task[None]] = {}
''',
        '''STORE = GatewayStore(DATABASE_PATH)
PROJECTS = ProjectRepository(DATABASE_PATH)
TASKS: dict[str, asyncio.Task[None]] = {}
''',
        "Project repository instance",
    )

    helper_anchor = '''def require_session(request: Request) -> None:
'''
    helper = '''def project_error(error: Exception) -> HTTPException:
    if isinstance(error, ProjectNotFound):
        return gateway_error(404, "PROJECT_NOT_FOUND", "项目不存在")
    if isinstance(error, RevisionNotFound):
        return gateway_error(404, "REVISION_NOT_FOUND", "项目修订不存在")
    if isinstance(error, RevisionConflict):
        return gateway_error(
            409,
            "REVISION_CONFLICT",
            "项目已在其他位置更新，请先重新加载",
            project_id=error.project_id,
            expected_revision_id=error.expected_revision_id,
            actual_revision_id=error.actual_revision_id,
        )
    if isinstance(error, InvalidProjectData):
        return gateway_error(422, "INVALID_PROJECT_DATA", str(error))
    return gateway_error(500, "PROJECT_STORAGE_FAILED", str(error))


'''
    text = replace_once(text, helper_anchor, helper + helper_anchor, "Project error mapping")

    endpoint_anchor = '''@app.post("/v1/artifacts/register")
async def register_artifact(request: ArtifactRegisterRequest):
'''
    project_endpoints = '''@app.get("/v1/projects")
async def list_projects(limit: int = 100):
    return {
        "projects": await asyncio.to_thread(PROJECTS.list_projects, max(1, min(limit, 500)))
    }


@app.post("/v1/projects")
async def create_project(request: ProjectCreateRequest):
    try:
        return await asyncio.to_thread(
            PROJECTS.create_project,
            project_id=request.project_id,
            name=request.name,
            media_path=request.media_path,
            media_name=request.media_name,
            source_sha256=request.source_sha256,
            metadata=request.metadata,
            initial_segments=request.initial_segments,
        )
    except Exception as error:
        raise project_error(error)


@app.get("/v1/projects/summary")
async def project_database_summary():
    return await asyncio.to_thread(PROJECTS.database_summary)


@app.post("/v1/projects/import-legacy")
async def import_legacy_project(request: LegacyProjectImportRequest):
    try:
        return await asyncio.to_thread(
            PROJECTS.import_legacy_project,
            import_key=request.import_key,
            project_id=request.project_id,
            name=request.name,
            media_path=request.media_path,
            media_name=request.media_name,
            segments=request.segments,
            metadata=request.metadata,
            source_updated_at=request.source_updated_at,
        )
    except Exception as error:
        raise project_error(error)


@app.get("/v1/projects/{project_id}")
async def get_project(project_id: str, include_segments: bool = True):
    try:
        return await asyncio.to_thread(
            PROJECTS.get_project, project_id, include_segments=include_segments
        )
    except Exception as error:
        raise project_error(error)


@app.get("/v1/projects/{project_id}/revisions/{revision_id}")
async def get_project_revision(project_id: str, revision_id: str):
    try:
        return await asyncio.to_thread(PROJECTS.get_revision, project_id, revision_id)
    except Exception as error:
        raise project_error(error)


@app.post("/v1/projects/{project_id}/revisions")
async def save_project_revision(project_id: str, request: ProjectRevisionRequest):
    try:
        return await asyncio.to_thread(
            PROJECTS.save_revision,
            project_id,
            RevisionInput(
                expected_revision_id=request.expected_revision_id,
                segments=tuple(request.segments),
                reason=request.reason,
                metadata=request.metadata,
            ),
        )
    except Exception as error:
        raise project_error(error)


@app.post("/v1/projects/{project_id}/rename")
async def rename_project(project_id: str, request: ProjectRenameRequest):
    try:
        return await asyncio.to_thread(
            PROJECTS.rename_project,
            project_id,
            request.name,
            expected_revision_id=request.expected_revision_id,
        )
    except Exception as error:
        raise project_error(error)


@app.post("/v1/projects/{project_id}/delete")
async def delete_project(project_id: str, request: ProjectDeleteRequest):
    try:
        await asyncio.to_thread(
            PROJECTS.delete_project,
            project_id,
            expected_revision_id=request.expected_revision_id,
        )
        return {"deleted": True, "project_id": project_id}
    except Exception as error:
        raise project_error(error)


'''
    text = replace_once(text, endpoint_anchor, project_endpoints + endpoint_anchor, "Project endpoints")
    write(text)
    print("Project Gateway API applied")


if __name__ == "__main__":
    main()

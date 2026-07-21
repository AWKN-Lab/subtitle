import { gatewayFetch } from "./gatewayService";
import type { SubtitleSegment } from "../types";

export interface ProjectRevisionRecord {
  revision_id: string;
  project_id: string;
  parent_revision_id: string | null;
  revision_number: number;
  reason: string;
  segment_count: number;
  content_sha256: string;
  created_at: number;
  metadata: Record<string, unknown>;
}

export interface ProjectRecord {
  project_id: string;
  name: string;
  media_path: string | null;
  media_name: string | null;
  source_sha256: string | null;
  current_revision_id: string;
  created_at: number;
  updated_at: number;
  metadata: Record<string, unknown>;
  revision?: ProjectRevisionRecord;
  segments?: SubtitleSegment[];
}

export interface ProjectCreatePayload {
  projectId?: string;
  name: string;
  mediaPath?: string;
  mediaName?: string;
  sourceSha256?: string;
  metadata?: Record<string, unknown>;
  initialSegments?: SubtitleSegment[];
}

export interface ProjectRevisionPayload {
  expectedRevisionId: string | null;
  segments: SubtitleSegment[];
  reason?: string;
  metadata?: Record<string, unknown>;
}

export class ProjectApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: Record<string, unknown>;

  constructor(status: number, code: string, message: string, detail: Record<string, unknown>) {
    super(message);
    this.name = "ProjectApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

async function projectJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await gatewayFetch(path, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = (payload?.detail || {}) as Record<string, unknown>;
    throw new ProjectApiError(
      response.status,
      String(detail.error_code || "PROJECT_API_FAILED"),
      String(detail.message || `项目服务请求失败：HTTP ${response.status}`),
      detail,
    );
  }
  return payload as T;
}

function segmentPayload(segment: SubtitleSegment): Record<string, unknown> {
  return {
    id: segment.id,
    startTime: segment.startTime,
    endTime: segment.endTime,
    sourceText: segment.sourceText || "",
    translatedText: segment.translatedText || "",
    status: segment.status || "raw",
    speaker: segment.speaker || null,
    metadata: {
      detectedLanguage: segment.detectedLanguage,
      needsTranslation: segment.needsTranslation,
    },
  };
}

export async function listProjects(limit = 100): Promise<ProjectRecord[]> {
  const payload = await projectJson<{ projects: ProjectRecord[] }>(
    `/v1/projects?limit=${Math.max(1, Math.min(limit, 500))}`,
  );
  return payload.projects;
}

export async function getProject(projectId: string): Promise<ProjectRecord> {
  return projectJson<ProjectRecord>(`/v1/projects/${encodeURIComponent(projectId)}`);
}

export async function createProject(payload: ProjectCreatePayload): Promise<ProjectRecord> {
  return projectJson<ProjectRecord>("/v1/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: payload.projectId,
      name: payload.name,
      media_path: payload.mediaPath || null,
      media_name: payload.mediaName || null,
      source_sha256: payload.sourceSha256 || null,
      metadata: payload.metadata || {},
      initial_segments: (payload.initialSegments || []).map(segmentPayload),
    }),
  });
}

export async function saveProjectRevision(
  projectId: string,
  payload: ProjectRevisionPayload,
): Promise<ProjectRecord> {
  return projectJson<ProjectRecord>(
    `/v1/projects/${encodeURIComponent(projectId)}/revisions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expected_revision_id: payload.expectedRevisionId,
        segments: payload.segments.map(segmentPayload),
        reason: payload.reason || "workspace_save",
        metadata: payload.metadata || {},
      }),
    },
  );
}

export async function renameProject(
  projectId: string,
  expectedRevisionId: string,
  name: string,
): Promise<ProjectRecord> {
  return projectJson<ProjectRecord>(`/v1/projects/${encodeURIComponent(projectId)}/rename`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expected_revision_id: expectedRevisionId, name }),
  });
}

export async function deleteProject(
  projectId: string,
  expectedRevisionId: string,
): Promise<void> {
  await projectJson(`/v1/projects/${encodeURIComponent(projectId)}/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expected_revision_id: expectedRevisionId }),
  });
}

async function sha256Text(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

interface LegacyTask {
  id?: string;
  projectName?: string;
  videoName?: string;
  updatedAt?: number;
}

interface LegacyProjectData {
  videoName?: string;
  sourceVideoPath?: string;
  subtitles?: SubtitleSegment[];
  [key: string]: unknown;
}

const LEGACY_MIGRATION_MARKER = "zhiying_sqlite_project_migration_v1";

export async function migrateLegacyProjects(): Promise<{
  migrated: number;
  skipped: number;
  completed: boolean;
}> {
  if (localStorage.getItem(LEGACY_MIGRATION_MARKER) === "completed") {
    return { migrated: 0, skipped: 0, completed: true };
  }

  const tasks: LegacyTask[] = (() => {
    try {
      return JSON.parse(localStorage.getItem("recentTasks") || "[]");
    } catch {
      return [];
    }
  })();
  const taskById = new Map(tasks.filter((task) => task.id).map((task) => [String(task.id), task]));
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
    .filter((key): key is string => Boolean(key?.startsWith("project_")))
    .sort();

  let migrated = 0;
  let skipped = 0;
  for (const storageKey of keys) {
    const projectId = storageKey.slice("project_".length).trim();
    if (!projectId) {
      skipped += 1;
      continue;
    }
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      skipped += 1;
      continue;
    }
    let data: LegacyProjectData;
    try {
      data = JSON.parse(raw) as LegacyProjectData;
    } catch {
      skipped += 1;
      continue;
    }
    const task = taskById.get(projectId);
    const sourceUpdatedAt = Number(task?.updatedAt || 0);
    const digest = await sha256Text(raw);
    await projectJson<ProjectRecord>("/v1/projects/import-legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        import_key: `${storageKey}:${sourceUpdatedAt}:${digest}`,
        project_id: projectId,
        name: task?.projectName || data.videoName || task?.videoName || `项目 ${projectId}`,
        media_path: data.sourceVideoPath || null,
        media_name: data.videoName || task?.videoName || null,
        segments: (data.subtitles || []).map(segmentPayload),
        metadata: {
          legacy_storage_key: storageKey,
          workspace: data,
        },
        source_updated_at: sourceUpdatedAt > 0 ? sourceUpdatedAt / 1000 : null,
      }),
    });
    migrated += 1;
  }

  localStorage.setItem(LEGACY_MIGRATION_MARKER, "completed");
  return { migrated, skipped, completed: true };
}

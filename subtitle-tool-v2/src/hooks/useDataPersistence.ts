import { useCallback, useMemo, useRef } from "react";
import type {
  LogoOverlayConfig,
  SubtitleSegment,
  TranscriptStatus,
  TranslationStatus,
} from "../types";
import {
  createProject,
  getProject,
  migrateLegacyProjects,
  ProjectApiError,
  saveProjectRevision,
  type ProjectRecord,
} from "../services/projectService";

interface SubtitleStyle {
  fontSize: number;
  color: string;
  backgroundColor: string;
  position: "bottom" | "top";
  maxLines: number;
  positionOffsetY: number;
  positionOffsetX: number;
  lineMode: "single" | "multiple";
  width: number;
}

interface PersistenceConfig {
  projectId: string;
}

export interface PersistenceData {
  videoUrl: string;
  videoName: string;
  sourceVideoPath?: string;
  subtitles: SubtitleSegment[];
  transcriptStatus: TranscriptStatus;
  translationStatus: TranslationStatus;
  targetLanguage: string;
  subtitleStyle: SubtitleStyle;
  audioPath: string;
  logoOverlay: LogoOverlayConfig;
}

const DEFAULT_STYLE: SubtitleStyle = {
  fontSize: 20,
  color: "#FFFFFF",
  backgroundColor: "rgba(0, 0, 0, 0.7)",
  position: "bottom",
  maxLines: 2,
  positionOffsetY: 0,
  positionOffsetX: 0,
  lineMode: "single",
  width: 85,
};

const DEFAULT_LOGO: LogoOverlayConfig = {
  enabled: false,
  x: 5,
  y: 5,
  width: 15,
  height: 10,
  opacity: 1,
};

const DEFAULT_DATA: PersistenceData = {
  videoUrl: "",
  videoName: "",
  sourceVideoPath: "",
  subtitles: [],
  transcriptStatus: "idle",
  translationStatus: "idle",
  targetLanguage: "zh",
  subtitleStyle: DEFAULT_STYLE,
  audioPath: "",
  logoOverlay: DEFAULT_LOGO,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeWorkspace(value: unknown): Partial<PersistenceData> {
  if (!isRecord(value)) return {};
  return value as Partial<PersistenceData>;
}

function projectToPersistence(project: ProjectRecord): PersistenceData {
  const projectWorkspace = normalizeWorkspace(project.metadata?.workspace);
  const revisionWorkspace = normalizeWorkspace(project.revision?.metadata?.workspace);
  const workspace = { ...projectWorkspace, ...revisionWorkspace };
  return {
    ...DEFAULT_DATA,
    ...workspace,
    videoName: String(workspace.videoName || project.media_name || project.name || ""),
    sourceVideoPath: String(workspace.sourceVideoPath || project.media_path || ""),
    subtitles: project.segments || [],
    subtitleStyle: {
      ...DEFAULT_STYLE,
      ...(workspace.subtitleStyle || {}),
    },
    logoOverlay: {
      ...DEFAULT_LOGO,
      ...(workspace.logoOverlay || {}),
    },
  };
}

async function stableDigest(value: unknown): Promise<string> {
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function workspaceMetadata(data: PersistenceData): Record<string, unknown> {
  return {
    workspace: {
      videoUrl: data.videoUrl,
      videoName: data.videoName,
      sourceVideoPath: data.sourceVideoPath || "",
      transcriptStatus: data.transcriptStatus,
      translationStatus: data.translationStatus,
      targetLanguage: data.targetLanguage,
      subtitleStyle: data.subtitleStyle,
      audioPath: data.audioPath,
      logoOverlay: data.logoOverlay,
    },
  };
}

export function useDataPersistence(config: PersistenceConfig) {
  const { projectId } = config;
  const revisionByProject = useRef(new Map<string, string>());
  const digestByProject = useRef(new Map<string, string>());
  const migrationPromise = useRef<Promise<unknown> | null>(null);

  const storageKey = useCallback(
    (key: string, targetProjectId = projectId) => `${targetProjectId}_${key}`,
    [projectId],
  );

  const ensureLegacyMigration = useCallback(async () => {
    if (!migrationPromise.current) {
      migrationPromise.current = migrateLegacyProjects().catch((error) => {
        migrationPromise.current = null;
        throw error;
      });
    }
    await migrationPromise.current;
  }, []);

  const restoreFromSession = useCallback(
    (targetProjectId = projectId): Partial<PersistenceData> => {
      const read = (key: string) => sessionStorage.getItem(storageKey(key, targetProjectId));
      const parse = <T,>(key: string): T | undefined => {
        const raw = read(key);
        if (!raw) return undefined;
        try {
          return JSON.parse(raw) as T;
        } catch {
          return undefined;
        }
      };
      return {
        videoUrl: read("currentVideoUrl") || undefined,
        videoName: read("currentVideoName") || undefined,
        subtitles: parse<SubtitleSegment[]>("currentSubtitles"),
        transcriptStatus: (read("currentTranscriptStatus") as TranscriptStatus | null) || undefined,
        translationStatus:
          (read("currentTranslationStatus") as TranslationStatus | null) || undefined,
        targetLanguage: read("currentTargetLanguage") || undefined,
        subtitleStyle: parse<SubtitleStyle>("currentSubtitleStyle"),
        audioPath: read("currentAudioPath") || undefined,
        logoOverlay: parse<LogoOverlayConfig>("currentLogoOverlay"),
      };
    },
    [projectId, storageKey],
  );

  const restoreProject = useCallback(
    async (targetProjectId = projectId): Promise<PersistenceData | null> => {
      await ensureLegacyMigration();
      try {
        const project = await getProject(targetProjectId);
        revisionByProject.current.set(targetProjectId, project.current_revision_id);
        const data = projectToPersistence(project);
        digestByProject.current.set(targetProjectId, await stableDigest(data));
        return data;
      } catch (error) {
        if (error instanceof ProjectApiError && error.status === 404) {
          revisionByProject.current.delete(targetProjectId);
          digestByProject.current.delete(targetProjectId);
          return null;
        }
        throw error;
      }
    },
    [ensureLegacyMigration, projectId],
  );

  const saveProject = useCallback(
    async (data: PersistenceData, targetProjectId = projectId): Promise<ProjectRecord> => {
      const digest = await stableDigest(data);
      if (digestByProject.current.get(targetProjectId) === digest) {
        return getProject(targetProjectId);
      }

      let expectedRevisionId = revisionByProject.current.get(targetProjectId) || null;
      if (!expectedRevisionId) {
        try {
          const existing = await getProject(targetProjectId);
          expectedRevisionId = existing.current_revision_id;
          revisionByProject.current.set(targetProjectId, existing.current_revision_id);
        } catch (error) {
          if (!(error instanceof ProjectApiError) || error.status !== 404) throw error;
        }
      }

      let saved: ProjectRecord;
      if (!expectedRevisionId) {
        saved = await createProject({
          projectId: targetProjectId,
          name: data.videoName || `项目 ${targetProjectId}`,
          mediaPath: data.sourceVideoPath,
          mediaName: data.videoName,
          metadata: workspaceMetadata(data),
          initialSegments: data.subtitles,
        });
      } else {
        saved = await saveProjectRevision(targetProjectId, {
          expectedRevisionId,
          segments: data.subtitles,
          reason: "workspace_save",
          metadata: workspaceMetadata(data),
        });
      }
      revisionByProject.current.set(targetProjectId, saved.current_revision_id);
      digestByProject.current.set(targetProjectId, digest);
      return saved;
    },
    [projectId],
  );

  const restoreProjectFromFile = useCallback(
    async (targetProjectId: string, _videoPath: string): Promise<PersistenceData | null> =>
      restoreProject(targetProjectId),
    [restoreProject],
  );

  const saveToSession = useCallback(
    (key: string, value: unknown, targetProjectId = projectId) => {
      try {
        const stringValue = typeof value === "string" ? value : JSON.stringify(value);
        sessionStorage.setItem(storageKey(key, targetProjectId), stringValue);
      } catch (error) {
        console.error("[Persistence] 保存临时会话失败:", error);
      }
    },
    [projectId, storageKey],
  );

  const clearCurrentProject = useCallback(
    (targetProjectId = projectId) => {
      for (const key of [
        "currentVideoUrl",
        "currentVideoName",
        "currentProjectId",
        "currentSubtitles",
        "currentTranscriptStatus",
        "currentTranslationStatus",
        "currentTargetLanguage",
        "currentSubtitleStyle",
        "currentAudioPath",
        "currentLogoOverlay",
      ]) {
        sessionStorage.removeItem(storageKey(key, targetProjectId));
      }
    },
    [projectId, storageKey],
  );

  return useMemo(
    () => ({
      restoreFromSession,
      restoreProject,
      restoreProjectFromFile,
      saveProject,
      saveToSession,
      clearCurrentProject,
    }),
    [
      clearCurrentProject,
      restoreFromSession,
      restoreProject,
      restoreProjectFromFile,
      saveProject,
      saveToSession,
    ],
  );
}

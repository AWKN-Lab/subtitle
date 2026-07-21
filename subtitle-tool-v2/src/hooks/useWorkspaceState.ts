import { useCallback, useEffect, useRef, useState } from "react";
import { useDataPersistence } from "./useDataPersistence";
import type { PersistenceData } from "./useDataPersistence";
import type {
  LogoOverlayConfig,
  SubtitleSegment,
  TranscriptStatus,
  TranslationStatus,
} from "../types";

interface WorkspaceStateProps {
  projectId: string;
}

export function useWorkspaceState({ projectId }: WorkspaceStateProps) {
  const [videoUrl, setVideoUrl] = useState("");
  const [videoName, setVideoName] = useState("");
  const [sourceVideoPath, setSourceVideoPath] = useState("");
  const [audioPath, setAudioPath] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [subtitles, setSubtitles] = useState<SubtitleSegment[]>([]);
  const [transcriptStatus, setTranscriptStatus] = useState<TranscriptStatus>("idle");
  const [translationStatus, setTranslationStatus] = useState<TranslationStatus>("idle");
  const [transcriptRemainingTime, setTranscriptRemainingTime] = useState(0);
  const [translationRemainingTime, setTranslationRemainingTime] = useState(0);
  const [targetLanguage, setTargetLanguage] = useState("zh");
  const [subtitleStyle, setSubtitleStyle] = useState({
    fontSize: 20,
    color: "#FFFFFF",
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    position: "bottom" as "bottom" | "top",
    maxLines: 2,
    positionOffsetY: 0,
    positionOffsetX: 0,
    lineMode: "single" as "single" | "multiple",
    width: 85,
  });
  const [logoOverlay, setLogoOverlay] = useState<LogoOverlayConfig>({
    enabled: false,
    x: 5,
    y: 5,
    width: 15,
    height: 10,
    opacity: 1,
  });
  const [videoRef, setVideoRef] = useState<HTMLVideoElement | null>(null);

  const activeProjectId = projectId || "default";
  const persistence = useDataPersistence({ projectId: activeProjectId });
  const loadedProjectIdRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  const stateRef = useRef({
    videoUrl,
    videoName,
    sourceVideoPath,
    subtitles,
    transcriptStatus,
    translationStatus,
    targetLanguage,
    subtitleStyle,
    audioPath,
    logoOverlay,
  });
  stateRef.current = {
    videoUrl,
    videoName,
    sourceVideoPath,
    subtitles,
    transcriptStatus,
    translationStatus,
    targetLanguage,
    subtitleStyle,
    audioPath,
    logoOverlay,
  };

  const snapshot = useCallback((): PersistenceData => {
    const current = stateRef.current;
    return {
      videoUrl: current.videoUrl,
      videoName: current.videoName,
      sourceVideoPath: current.sourceVideoPath,
      subtitles: current.subtitles,
      transcriptStatus: current.transcriptStatus,
      translationStatus: current.translationStatus,
      targetLanguage: current.targetLanguage,
      subtitleStyle: current.subtitleStyle,
      audioPath: current.audioPath,
      logoOverlay: current.logoOverlay,
    };
  }, []);

  const queueSave = useCallback(
    async (targetProjectId: string, data: PersistenceData) => {
      const next = saveChainRef.current
        .catch(() => undefined)
        .then(async () => {
          await persistence.saveProject(data, targetProjectId);
          console.log(
            "[SQLite Save] 项目修订已保存:",
            targetProjectId,
            `${data.subtitles.length} 条字幕`,
          );
        });
      saveChainRef.current = next;
      await next;
    },
    [persistence],
  );

  const saveCurrentProject = useCallback(async () => {
    const targetProjectId = loadedProjectIdRef.current;
    if (!hydratedRef.current || !targetProjectId) return;
    await queueSave(targetProjectId, snapshot());
  }, [queueSave, snapshot]);

  const setSubtitleStyleFromData = useCallback((savedStyle?: PersistenceData["subtitleStyle"]) => {
    if (!savedStyle) return;
    setSubtitleStyle({
      fontSize: savedStyle.fontSize || 20,
      color: savedStyle.color || "#FFFFFF",
      backgroundColor: savedStyle.backgroundColor || "rgba(0, 0, 0, 0.7)",
      position: savedStyle.position || "bottom",
      maxLines: savedStyle.maxLines || 2,
      positionOffsetY: savedStyle.positionOffsetY || 0,
      positionOffsetX: savedStyle.positionOffsetX || 0,
      lineMode: savedStyle.lineMode || "single",
      width: savedStyle.width ?? 85,
    });
  }, []);

  const applyProjectData = useCallback(
    (projectData: PersistenceData | null) => {
      if (!projectData) {
        setSubtitles([]);
        setTranscriptStatus("idle");
        setTranslationStatus("idle");
        setTargetLanguage("zh");
        setSourceVideoPath("");
        setAudioPath("");
        setVideoUrl("");
        setVideoName("");
        setSubtitleStyleFromData({
          fontSize: 20,
          color: "#FFFFFF",
          backgroundColor: "rgba(0, 0, 0, 0.7)",
          position: "bottom",
          maxLines: 2,
          positionOffsetY: 0,
          positionOffsetX: 0,
          lineMode: "single",
          width: 85,
        });
        setLogoOverlay({ enabled: false, x: 5, y: 5, width: 15, height: 10, opacity: 1 });
        sessionStorage.removeItem("sourceVideoPath");
        return;
      }

      setSubtitles(projectData.subtitles || []);
      setTranscriptStatus(projectData.transcriptStatus || "idle");
      setTranslationStatus(projectData.translationStatus || "idle");
      setTargetLanguage(projectData.targetLanguage || "zh");
      setSubtitleStyleFromData(projectData.subtitleStyle);
      setLogoOverlay(projectData.logoOverlay || {
        enabled: false,
        x: 5,
        y: 5,
        width: 15,
        height: 10,
        opacity: 1,
      });
      setSourceVideoPath(projectData.sourceVideoPath || "");
      setVideoUrl(projectData.videoUrl || "");
      setVideoName(projectData.videoName || "");
      setAudioPath(projectData.audioPath || "");
      if (projectData.sourceVideoPath) {
        sessionStorage.setItem("sourceVideoPath", projectData.sourceVideoPath);
      } else {
        sessionStorage.removeItem("sourceVideoPath");
      }
    },
    [setSubtitleStyleFromData],
  );

  useEffect(() => {
    let cancelled = false;
    const targetProjectId = activeProjectId;

    const hydrate = async () => {
      setIsHydrated(false);
      const previousProjectId = loadedProjectIdRef.current;
      if (
        hydratedRef.current &&
        previousProjectId &&
        previousProjectId !== targetProjectId
      ) {
        await queueSave(previousProjectId, snapshot()).catch((error) => {
          console.error("[Switch] 保存旧项目修订失败:", error);
        });
      }

      persistence.clearCurrentProject(targetProjectId);
      try {
        const projectData = await persistence.restoreProject(targetProjectId);
        if (cancelled) return;
        applyProjectData(projectData);
        loadedProjectIdRef.current = targetProjectId;
        hydratedRef.current = true;
        setIsHydrated(true);
        console.log(
          projectData ? "[SQLite Restore] 项目已恢复:" : "[SQLite Restore] 新项目:",
          targetProjectId,
          `${projectData?.subtitles?.length || 0} 条字幕`,
        );
      } catch (error) {
        if (cancelled) return;
        hydratedRef.current = false;
        loadedProjectIdRef.current = null;
        setIsHydrated(false);
        console.error("[SQLite Restore] 项目恢复失败:", error);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [activeProjectId, applyProjectData, persistence, queueSave, snapshot]);

  useEffect(() => {
    return () => {
      const targetProjectId = loadedProjectIdRef.current;
      if (hydratedRef.current && targetProjectId) {
        void queueSave(targetProjectId, snapshot()).catch((error) => {
          console.error("[Unmount] 保存项目修订失败:", error);
        });
      }
    };
  }, [queueSave, snapshot]);

  useEffect(() => {
    if (!hydratedRef.current || loadedProjectIdRef.current !== activeProjectId) return;
    persistence.saveToSession("currentSubtitles", subtitles, activeProjectId);
    const timer = window.setTimeout(() => {
      void saveCurrentProject().catch((error) => {
        console.error("[Subtitle Save] 保存字幕修订失败:", error);
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, persistence, saveCurrentProject, subtitles]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void saveCurrentProject().catch((error) => {
        console.error("[AutoSave] 保存项目修订失败:", error);
      });
    }, 30000);
    return () => window.clearInterval(timer);
  }, [activeProjectId, saveCurrentProject]);

  useEffect(() => {
    if (!isHydrated) return;
    persistence.saveToSession("currentTranslationStatus", translationStatus, activeProjectId);
  }, [activeProjectId, isHydrated, persistence, translationStatus]);

  useEffect(() => {
    if (!isHydrated) return;
    persistence.saveToSession("currentTargetLanguage", targetLanguage, activeProjectId);
  }, [activeProjectId, isHydrated, persistence, targetLanguage]);

  useEffect(() => {
    if (!isHydrated) return;
    persistence.saveToSession("currentSubtitleStyle", subtitleStyle, activeProjectId);
  }, [activeProjectId, isHydrated, persistence, subtitleStyle]);

  useEffect(() => {
    if (!isHydrated || !audioPath) return;
    persistence.saveToSession("currentAudioPath", audioPath, activeProjectId);
  }, [activeProjectId, audioPath, isHydrated, persistence]);

  useEffect(() => {
    if (!isHydrated) return;
    persistence.saveToSession("currentLogoOverlay", logoOverlay, activeProjectId);
  }, [activeProjectId, isHydrated, logoOverlay, persistence]);

  return {
    videoUrl,
    setVideoUrl,
    videoName,
    setVideoName,
    sourceVideoPath,
    setSourceVideoPath,
    audioPath,
    setAudioPath,
    currentTime,
    setCurrentTime,
    isProcessing,
    setIsProcessing,
    isExporting,
    setIsExporting,
    isHydrated,
    subtitles,
    setSubtitles,
    transcriptStatus,
    setTranscriptStatus,
    translationStatus,
    setTranslationStatus,
    transcriptRemainingTime,
    setTranscriptRemainingTime,
    translationRemainingTime,
    setTranslationRemainingTime,
    targetLanguage,
    setTargetLanguage,
    subtitleStyle,
    setSubtitleStyle,
    logoOverlay,
    setLogoOverlay,
    videoRef,
    setVideoRef,
    saveCurrentProject,
  };
}

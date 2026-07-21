import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { isTauri, invokeCommand, getAudioUrl } from "../bridge";
import { VideoPlayer } from "../components/VideoPlayer";
import { SubtitleEditor } from "../components/SubtitleEditor";
import { CollapsibleModule } from "../components/CollapsibleModule";
import { StylePanel } from "../components/StylePanel";
import { LogoOverlay } from "../components/LogoOverlay";
import { DubbingPanel } from "../components/DubbingPanel";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { AIAutomationPanel } from "../components/AIAutomationPanel";
import { LogStream } from "../components/LogStream";
import { useBusinessProcess } from "../hooks/useBusinessProcess";
import { useWorkspaceState } from "../hooks/useWorkspaceState";
import { useHotkeys } from "../hooks/useHotkeys";
import { ffmpegService } from "../services/ffmpegService";
import templateService from "../services/templateService";
import qualityCheckService, { QualityIssue, QualityReport } from "../services/qualityCheckService";
import { DubbingStatus } from "../types";
import type { TranscriptStatus, TranslationStatus, Template } from "../types";
import { LANG_OPTIONS, SOURCE_LANG_OPTIONS } from "../constants/languages";

export default function WorkspacePage() {
  const { projectId: paramsProjectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  // 支持三种 projectId 来源：路由参数（/workspace/:projectId）、query 参数（/workspace?project=xxx）、state中的taskId
  const searchParams = new URLSearchParams(location.search);
  const queryProjectId = searchParams.get("project");
  const stateProjectId = location.state?.taskId;
  const effectiveProjectId = paramsProjectId || queryProjectId || stateProjectId || "default";

  const {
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
  } = useWorkspaceState({ projectId: effectiveProjectId });

  const [, setDubbingStatus] = useState<DubbingStatus>("idle");
  const [dubbedVideoPath, setDubbedVideoPath] = useState<string | null>(null);
  const [sourceLanguage, setSourceLanguage] = useState<string>("auto");
  const [transcribeProgress, setTranscribeProgress] = useState(0);
  const [transcribeProgressText, setTranscribeProgressText] = useState("");
  const [, setVideoDuration] = useState<number>(0);

  const [showFindBar, setShowFindBar] = useState(false);
  const [templateList, setTemplateList] = useState<Template[]>([]);
  const [qualityIssues, setQualityIssues] = useState<QualityIssue[]>([]);
  const [qualityReport, setQualityReport] = useState<QualityReport | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [showRecoveryDialog, setShowRecoveryDialog] = useState(false);
  const [currentTaskId, setCurrentTaskId] = useState<number | null>(null);

  const [proxyVideoPath, setProxyVideoPath] = useState<string | null>(null);
  const [isGeneratingProxy, setIsGeneratingProxy] = useState(false);
  const [proxyCodecInfo, setProxyCodecInfo] = useState<string | null>(null);
  const [proxyError, setProxyError] = useState<string | null>(null);

  const intervalsRef = useRef<ReturnType<typeof setInterval>[]>([]);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const burnStopRef = useRef<(() => void) | null>(null);

  // ====== 导航状态恢复 ======
  useEffect(() => {
    const state = location.state as Record<string, unknown> | null;
    const isNewImport = !!state?.isNewImport;

    if (state?.previewUrl && !videoUrl) setVideoUrl(state.previewUrl as string);
    if (state?.videoName && !videoName) setVideoName(state.videoName as string);
    if (state?.sourceVideoPath && !sourceVideoPath) {
      const path = state.sourceVideoPath as string;
      setSourceVideoPath(path);
      sessionStorage.setItem("sourceVideoPath", path);
    }

    if (isNewImport) {
      console.log("[Workspace] 新视频导入，重置所有状态");
      setAudioPath("");
      setSubtitles([]);
      setTranscriptStatus("idle");
      setTranslationStatus("idle");
      setIsProcessing(false);
      setIsExporting(false);
      setTranscriptRemainingTime(0);
      setTranslationRemainingTime(0);
      setProxyVideoPath(null);
      setIsGeneratingProxy(false);
      setProxyCodecInfo(null);
      setProxyError(null);
      setCurrentTaskId(null);
    }

    if (state?.projectData && !isNewImport) {
      const pd = state.projectData as Record<string, unknown>;
      if (Array.isArray(pd.subtitles) && pd.subtitles.length > 0 && subtitles.length === 0) {
        setSubtitles(pd.subtitles as typeof subtitles);
      }
      if (pd.audioPath && !audioPath) setAudioPath(pd.audioPath as string);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ====== sessionStorage 恢复 ======
  useEffect(() => {
    if (!sourceVideoPath) {
      const stored = sessionStorage.getItem("sourceVideoPath");
      if (stored) {
        setSourceVideoPath(stored);
        if (isTauri) {
          setVideoUrl(getAudioUrl(stored));
        } else if (window.electronAPI) {
          setVideoUrl(`file:///${stored.replace(/\\/g, "/")}`);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ====== sourceVideoPath 变化时更新 videoUrl ======
  useEffect(() => {
    if (!sourceVideoPath) return;
    if (isTauri) {
      if (proxyVideoPath) {
        setVideoUrl(getAudioUrl(proxyVideoPath));
      } else {
        setVideoUrl(getAudioUrl(sourceVideoPath));
      }
    } else if (window.electronAPI) {
      if (proxyVideoPath) {
        setVideoUrl(`file:///${proxyVideoPath.replace(/\\/g, "/")}`);
      } else {
        setVideoUrl(`file:///${sourceVideoPath.replace(/\\/g, "/")}`);
      }
    }
  }, [sourceVideoPath, proxyVideoPath, setVideoUrl]);

  // ====== 代理片自动生成 ======
  useEffect(() => {
    if (!sourceVideoPath || isGeneratingProxy || proxyError) return;
    let cancelled = false;
    const generate = async () => {
      try {
        setIsGeneratingProxy(true);
        const result = await ffmpegService.generateProxyVideo(sourceVideoPath);
        if (cancelled) return;
        if (result.success) {
          setProxyCodecInfo(
            `${result.videoCodec.toUpperCase()}${result.wasTranscoded ? "→H.264代理片" : "（原生）"}`,
          );
          const previewUrl = isTauri
            ? getAudioUrl(result.proxyPath)
            : window.electronAPI
              ? `file:///${result.proxyPath.replace(/\\/g, "/")}`
              : result.proxyPath;
          setVideoUrl(previewUrl);
          setProxyVideoPath(result.proxyPath);
        } else {
          setProxyError(result.message || "代理片生成失败");
        }
      } catch (error) {
        if (!cancelled) console.error("[Workspace] 代理片异常:", error);
      } finally {
        if (!cancelled) setIsGeneratingProxy(false);
      }
    };
    generate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceVideoPath]);

  // ====== 兜底代理片 ======
  useEffect(() => {
    if (!sourceVideoPath || isGeneratingProxy || proxyVideoPath) return;
    const handle = () => {
      let cancelled = false;
      setIsGeneratingProxy(true);
      ffmpegService
        .generateProxyVideo(sourceVideoPath)
        .then((result) => {
          if (cancelled || !result.success) return;
          setVideoUrl(
            isTauri
              ? getAudioUrl(result.proxyPath)
              : window.electronAPI
                ? `file:///${result.proxyPath.replace(/\\/g, "/")}`
                : result.proxyPath,
          );
          setProxyVideoPath(result.proxyPath);
          setProxyCodecInfo(`${result.videoCodec.toUpperCase()}→H.264(兜底)`);
        })
        .catch(() => {
          if (!cancelled) setProxyError("视频编码不兼容");
        })
        .finally(() => {
          if (!cancelled) setIsGeneratingProxy(false);
        });
    };
    window.addEventListener("video:decode-error", handle);
    return () => window.removeEventListener("video:decode-error", handle);
  }, [sourceVideoPath, isGeneratingProxy, proxyVideoPath, setVideoUrl]);

  useEffect(
    () => () => {
      intervalsRef.current.forEach((id) => clearInterval(id));
    },
    [],
  );

  const business = useBusinessProcess();

  // ====== 操作处理函数 ======
  const handleExtractAudio = async () => {
    if (!sourceVideoPath) {
      alert("缺少视频路径，请重新导入");
      return;
    }
    setIsProcessing(true);
    setTranscriptStatus("processing");
    setCurrentTaskId(Date.now());
    try {
      const result = await business.extractAudioFromPath(sourceVideoPath);
      setAudioPath(result.audioPath);
      setTranscriptStatus("idle");
      setCurrentTaskId(null);
      alert(`音频提取成功 (${result.duration.toFixed(1)}s)`);
    } catch (error) {
      setTranscriptStatus("failed");
      setCurrentTaskId(null);
      alert("音频提取失败：" + (error instanceof Error ? error.message : String(error)));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStopTranscribe = () => {
    transcribeAbortRef.current?.abort();
    transcribeAbortRef.current = null;
    setIsProcessing(false);
    setTranscriptStatus("idle" as TranscriptStatus);
    setTranscriptRemainingTime(0);
    intervalsRef.current.forEach((id) => clearInterval(id));
    intervalsRef.current = [];
  };

  const handleStopBurn = () => {
    burnStopRef.current?.();
    burnStopRef.current = null;
    setIsExporting(false);
  };

  const handleTranscribe = async () => {
    if (!audioPath) {
      alert("请先提取音频");
      return;
    }
    setIsProcessing(true);
    setTranscriptStatus("processing");
    setTranscribeProgress(5);
    setTranscribeProgressText("正在提取音频...");
    setTranscriptRemainingTime(30);
    const interval = setInterval(() => {
      setTranscriptRemainingTime((prev) => (prev <= 1 ? (clearInterval(interval), 0) : prev - 1));
    }, 1000);
    intervalsRef.current.push(interval);
    transcribeAbortRef.current = new AbortController();
    try {
      setTranscribeProgress(20);
      setTranscribeProgressText("正在转写...");
      const orientation = isPortrait ? "portrait" : "landscape";
      const result = await business.transcribe(
        audioPath,
        sourceLanguage === "auto" ? undefined : sourceLanguage,
        orientation,
        transcribeAbortRef.current.signal,
      );
      setTranscribeProgress(90);
      setTranscribeProgressText("正在断句处理...");
      if (!result.length) {
        clearInterval(interval);
        setIsProcessing(false);
        transcribeAbortRef.current = null;
        return;
      }
      setSubtitles(result);
      setTranscribeProgress(100);
      setTranscribeProgressText("转写完成");
      setTranscriptStatus("done" as TranscriptStatus);
      setTranscriptRemainingTime(0);
      alert("转写完成");
    } catch (error: unknown) {
      clearInterval(interval);
      const errName = error instanceof Error ? error.name : "";
      const errMsg = error instanceof Error ? error.message : "";
      if (errName === "AbortError" || errMsg === "__ABORTED__" || errMsg === "__BURN_STOPPED__") {
        setTranscriptStatus("idle" as TranscriptStatus);
        setTranscriptRemainingTime(0);
        return;
      }
      setTranscriptStatus("failed" as TranscriptStatus);
      setTranscriptRemainingTime(0);
      alert("转写失败：" + (error instanceof Error ? error.message : String(error)));
    } finally {
      setIsProcessing(false);
      transcribeAbortRef.current = null;
      setTranscribeProgress(0);
      setTranscribeProgressText("");
    }
  };

  const handleTranslate = async () => {
    if (!subtitles.length) {
      alert("请先转写字幕");
      return;
    }
    setIsProcessing(true);
    setTranslationStatus("processing");
    const estimated = Math.max(10, Math.min(60, subtitles.length * 2));
    setTranslationRemainingTime(estimated);
    const interval = setInterval(() => {
      setTranslationRemainingTime((prev) => (prev <= 1 ? (clearInterval(interval), 0) : prev - 1));
    }, 1000);
    intervalsRef.current.push(interval);
    try {
      const translated = await business.translate(
        subtitles,
        targetLanguage,
        sourceLanguage === "auto" ? "zh" : sourceLanguage,
      );
      setSubtitles(translated);
      setTranslationStatus("done" as TranslationStatus);
      setTranslationRemainingTime(0);
      alert("翻译完成");
    } catch (error) {
      clearInterval(interval);
      setTranslationStatus("failed" as TranslationStatus);
      setTranslationRemainingTime(0);
      alert("翻译失败：" + (error instanceof Error ? error.message : String(error)));
    } finally {
      clearInterval(interval);
      setIsProcessing(false);
    }
  };

  const handleExportSRT = () => {
    if (!subtitles.length) {
      alert("没有可导出的字幕");
      return;
    }
    business.exportSRT(subtitles, videoName, targetLanguage);
  };

  const handleExportVideo = async (format: "mkv" | "mp4", mode: "softsub" | "burn" = "softsub") => {
    if (!subtitles.length) {
      alert("没有可导出的字幕");
      return;
    }
    if (!sourceVideoPath) {
      alert("缺少视频路径");
      return;
    }
    const effectiveVideoPath = dubbedVideoPath || sourceVideoPath;
    setIsExporting(true);
    try {
      // 竖屏模式：SRT 按逗号分条，每条单独一行字幕
      const srtContent = (() => {
        if (mode === "burn" && isPortrait) {
          const lines: string[] = [];
          let idx = 1;
          const fmt = (s: number) => {
            const h = Math.floor(s / 3600);
            const m = Math.floor((s % 3600) / 60);
            const sec = Math.floor(s % 60);
            const ms = Math.floor((s % 1) * 1000);
            return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")},${ms.toString().padStart(3, "0")}`;
          };
          for (const sub of subtitles) {
            const parts = (sub.translatedText || sub.sourceText)
              .split(/[,，]/)
              .filter((t) => t.trim());
            for (const part of parts) {
              lines.push(`${idx}\n${fmt(sub.startTime)} --> ${fmt(sub.endTime)}\n${part.trim()}\n`);
              idx++;
            }
          }
          return lines.join("\n");
        }
        return business.generateSRT(subtitles);
      })();
      const outputFilename = videoName.replace(/\.[^.]+$/, `_${mode}.${format}`);
      let outputPath = "",
        outputFilenameFinal = outputFilename;
      if (isTauri) {
        try {
          const { save } = await import("@tauri-apps/plugin-dialog");
          const selectedPath = await save({
            title: `${mode === "burn" ? "烧录" : "封装"}字幕视频`,
            defaultPath: outputFilename,
            filters: [{ name: format === "mp4" ? "MP4" : "MKV", extensions: [format] }],
          });
          if (!selectedPath) {
            alert("导出已取消");
            return;
          }
          const parts = selectedPath.split(/[\\/]/);
          outputPath = parts.slice(0, -1).join("\\");
          outputFilenameFinal = parts[parts.length - 1];
        } catch (err) {
          if (err instanceof Error) console.error("[Workspace] 保存对话框异常:", err);
        }
      } else if (window.electronAPI?.dialog?.saveFile) {
        try {
          const result = await window.electronAPI.dialog.saveFile({
            title: `${mode === "burn" ? "烧录" : "封装"}字幕视频`,
            defaultPath: outputFilename,
            filters: [{ name: format === "mp4" ? "MP4" : "MKV", extensions: [format] }],
          });
          if (result.canceled || !result.filePath) {
            alert("导出已取消");
            return;
          }
          const parts = result.filePath.split(/[\\/]/);
          outputPath = parts.slice(0, -1).join("\\");
          outputFilenameFinal = parts[parts.length - 1];
        } catch (err) {
          if (err instanceof Error) console.error("[Workspace] 保存对话框异常:", err);
        }
      }
      if (mode === "burn") {
        const { promise, stop } = ffmpegService.burnSubtitles(
          effectiveVideoPath,
          srtContent,
          outputPath,
          { onProgress: undefined },
        );
        burnStopRef.current = stop;
        try {
          const result = await promise;
          alert(`烧录完成！\n${result}`);
        } catch (error: unknown) {
          if (error instanceof Error && error.message !== "__BURN_STOPPED__")
            alert("烧录失败：" + error.message);
        } finally {
          setIsExporting(false);
          burnStopRef.current = null;
        }
        return;
      }
      const result = await invokeCommand<Record<string, string>>("export_video", {
        payload: {
          videoPath: effectiveVideoPath,
          subtitleContent: srtContent,
          outputPath,
          outputFilename: outputFilenameFinal,
          format,
          mode,
        },
      });
      alert(result.message || `${format.toUpperCase()} 导出成功！`);
    } catch (error) {
      alert("导出失败：" + (error instanceof Error ? error.message : String(error)));
    } finally {
      setIsExporting(false);
    }
  };

  // ====== 辅助 ======
  const formatBtn = (isActive: boolean, _label: string) => ({
    backgroundColor: isActive ? "#06b6d4" : "#25252b",
    border: isActive ? "1px solid #06b6d4" : "1px solid #3a3a42",
    color: isActive ? "#000" : "#d4d4d8",
    padding: "8px 14px",
    borderRadius: "6px",
    fontSize: "13px",
    cursor: "pointer" as const,
    transition: "all 0.15s",
    flex: 1,
  });

  const btnRow = { display: "flex", gap: "8px", marginTop: "10px" };

  // ====== 字幕跟随点击 ======
  const [seekToTime, setSeekToTime] = useState<number | undefined>(undefined);

  // ====== 竖屏检测 ======
  const [isPortrait, setIsPortrait] = useState(false);
  useEffect(() => {
    // videoRef 是 useState，初始 null，DOM 加载后才被 VideoPlayer 注入
    // videoRef 本身已经是 HTMLVideoElement，不需要 .current
    const videoEl = videoRef;
    if (!videoEl) return;
    const detect = () => {
      const { videoWidth, videoHeight } = videoEl;
      if (videoWidth && videoHeight) setIsPortrait(videoHeight > videoWidth);
    };
    detect();
    // 视频元数据加载完成后再次检测（更准确）
    videoEl.addEventListener("loadedmetadata", detect);
    return () => videoEl.removeEventListener("loadedmetadata", detect);
  }, [videoUrl, videoRef]);
  const handleSubtitleSeek = (time: number) => {
    setCurrentTime(time);
    setSeekToTime(time);
  };

  // ====== 全局快捷键 ======
  const hotkeyMap = useCallback(
    () => ({
      space: () => {
        if (!videoRef) return;
        if (videoRef.paused) videoRef.play();
        else videoRef.pause();
      },
      "ctrl+s": () => {
        saveCurrentProject().catch((err) => console.error("[Hotkey] 保存失败:", err));
      },
      "ctrl+f": () => {
        setShowFindBar((prev) => !prev);
      },
    }),
    [videoRef, saveCurrentProject],
  );
  useHotkeys(hotkeyMap());

  // ====== 崩溃恢复检测 ======
  useEffect(() => {
    const unsavedFlag = localStorage.getItem("unsaved_project_flag");
    if (unsavedFlag) {
      setShowRecoveryDialog(true);
    }
  }, []);

  // ====== 标记未保存 ======
  useEffect(() => {
    if (subtitles.length > 0) {
      localStorage.setItem("unsaved_project_flag", effectiveProjectId);
    }
  }, [subtitles, effectiveProjectId]);

  // ====== 模板列表加载 ======
  useEffect(() => {
    setTemplateList(templateService.getAllTemplates());
  }, []);

  /** 应用模板到当前项目 */
  const applyTemplate = (tmpl: Template) => {
    if (tmpl.subtitleStyle) {
      const lineMode =
        tmpl.subtitleStyle.lineMode === "double"
          ? ("multiple" as const)
          : tmpl.subtitleStyle.lineMode || ("single" as const);
      setSubtitleStyle({
        fontSize: tmpl.subtitleStyle.fontSize || 20,
        color: tmpl.subtitleStyle.color || "#FFFFFF",
        backgroundColor: tmpl.subtitleStyle.backgroundColor || "rgba(0, 0, 0, 0.7)",
        position: (tmpl.subtitleStyle.position as "top" | "bottom") || "bottom",
        maxLines: tmpl.subtitleStyle.maxLines || 2,
        positionOffsetY: tmpl.subtitleStyle.positionOffsetY || 0,
        positionOffsetX: tmpl.subtitleStyle.positionOffsetX || 0,
        lineMode,
        width: tmpl.subtitleStyle.width ?? 85,
      });
    }
    if (tmpl.maskStyle) {
      setLogoOverlay((prev) => ({
        ...prev,
        enabled: true,
        opacity: tmpl.maskStyle.opacity ?? prev.opacity,
      }));
    }
    if (tmpl.subtitleRegion) {
      setLogoOverlay((prev) => ({
        ...prev,
        enabled: true,
        x: tmpl.subtitleRegion.x ?? prev.x,
        y: tmpl.subtitleRegion.y ?? prev.y,
        width: tmpl.subtitleRegion.width ?? prev.width,
        height: tmpl.subtitleRegion.height ?? prev.height,
      }));
    }
  };

  /** 执行字幕质检 */
  const handleQualityCheck = async () => {
    if (subtitles.length === 0) return;
    setIsChecking(true);
    try {
      const report = await qualityCheckService.checkAll(subtitles);
      setQualityReport(report);
      setQualityIssues(report.issues);
    } catch (err) {
      console.error("[QualityCheck] 检测失败:", err);
    } finally {
      setIsChecking(false);
    }
  };

  /** 一键修复可自动修复的质检问题 */
  const handleAutoFix = () => {
    const fixable = qualityCheckService.getAutoFixableIssues(qualityIssues);
    if (fixable.length === 0) return;

    const fixedSubtitles = subtitles.map((sub) => {
      const issuesForSub = fixable.filter((i) => i.segmentId === sub.id);
      if (issuesForSub.length === 0) return sub;

      let newSub = { ...sub };
      for (const issue of issuesForSub) {
        if (issue.code === "duration_too_short" && newSub.endTime - newSub.startTime < 0.5) {
          newSub = { ...newSub, endTime: newSub.startTime + 0.5 };
        } else if (issue.code === "duration_too_long" && newSub.endTime - newSub.startTime > 8) {
          newSub = { ...newSub, endTime: newSub.startTime + 8 };
        } else if (issue.code === "missing_translation" && !newSub.translatedText) {
          newSub = { ...newSub, translatedText: newSub.sourceText };
        }
      }
      return newSub;
    });

    setSubtitles(fixedSubtitles);
    handleQualityCheck();
  };

  // ====== 渲染 ======
  return (
    <div
      style={{
        height: "100vh",
        backgroundColor: "#0a0a0c",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* 顶部标题栏 */}
      <header
        style={{
          height: "56px",
          backgroundColor: "#141416",
          borderBottom: "1px solid #2a2a2e",
          display: "flex",
          alignItems: "center",
          padding: "0 24px",
          gap: "16px",
          flexShrink: 0,
        }}
      >
        <h1 style={{ fontSize: "18px", fontWeight: 600, color: "#fff" }}>
          {videoName || "工作区"}
        </h1>
        {proxyCodecInfo && (
          <span
            style={{
              fontSize: "12px",
              color: "#6ee7b7",
              backgroundColor: "rgba(6,182,212,0.1)",
              padding: "3px 10px",
              borderRadius: "10px",
            }}
          >
            🎬 {proxyCodecInfo}
          </span>
        )}
        <div style={{ flex: 1 }} />
        <button
          onClick={() => navigate("/")}
          style={{ ...formatBtn(false, ""), backgroundColor: "#25252b" }}
        >
          🏠 返回首页
        </button>
      </header>

      {/* 主内容：左侧视频+字幕，右侧4个模块 */}
      <main style={{ flex: 1, display: "flex", gap: "16px", padding: "16px", overflow: "hidden" }}>
        {/* 左侧：视频 + 字幕时间轴 */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            overflow: "hidden",
            minWidth: 0,
            height: "100%",
          }}
        >
          {/* 代理片状态 */}
          {(isGeneratingProxy || proxyError) && (
            <div
              style={{
                padding: "12px 16px",
                background: isGeneratingProxy
                  ? "linear-gradient(135deg, #1e3a5f, #1a2744)"
                  : "linear-gradient(135deg, #7f1d1d, #450a0a)",
                borderRadius: "8px",
                display: "flex",
                gap: "12px",
                alignItems: "center",
              }}
            >
              {isGeneratingProxy ? (
                <div
                  style={{
                    width: "14px",
                    height: "14px",
                    border: "2px solid #38bdf8",
                    borderTopColor: "transparent",
                    borderRadius: "50%",
                    animation: "spin 1s linear infinite",
                  }}
                />
              ) : (
                <span style={{ fontSize: "16px" }}>⚠️</span>
              )}
              <span style={{ fontSize: "13px", color: isGeneratingProxy ? "#38bdf8" : "#fca5a5" }}>
                {isGeneratingProxy ? "正在生成预览..." : proxyError}
              </span>
            </div>
          )}

          {/* 视频播放器 */}
          {videoUrl && (
            <VideoPlayer
              videoUrl={videoUrl}
              onTimeUpdate={setCurrentTime}
              onDurationChange={setVideoDuration}
              subtitles={subtitles}
              subtitleStyle={subtitleStyle}
              onSubtitleStyleChange={setSubtitleStyle}
              onSubtitleClick={() => {}}
              onSubtitleEdit={(sub, newText, field) =>
                setSubtitles((prev) =>
                  prev.map((s) =>
                    s.id === sub.id
                      ? {
                          ...s,
                          [field === "source" ? "sourceText" : "translatedText"]: newText,
                          status: "edited" as const,
                        }
                      : s,
                  ),
                )
              }
              logoOverlay={logoOverlay}
              onLogoOverlayChange={setLogoOverlay}
              onVideoRef={setVideoRef}
              seekToTime={seekToTime}
            />
          )}

          {/* 字幕时间轴（可点击跳转视频） */}
          <SubtitleEditor
            subtitles={subtitles}
            currentTime={currentTime}
            onSubtitlesChange={setSubtitles}
            onSeek={handleSubtitleSeek}
            showFindBar={showFindBar}
            onFindBarClose={() => setShowFindBar(false)}
          />
        </div>

        {/* 右侧：4个可折叠模块（内部滚动） */}
        <div
          style={{
            width: "380px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            overflowY: "auto",
            height: "100%",
            flex: "none",
          }}
        >
          {/* ====== 模块1：提取音频 + 转写 ====== */}
          <CollapsibleModule
            title="提取音频 + 转写"
            icon="🎙"
            badge={
              transcriptStatus === "done"
                ? "✓"
                : transcriptStatus === "processing"
                  ? "..."
                  : undefined
            }
            defaultOpen={!audioPath}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* 源语言 */}
              <div>
                <label
                  style={{
                    fontSize: "12px",
                    color: "#a1a1aa",
                    display: "block",
                    marginBottom: "6px",
                  }}
                >
                  源语言
                </label>
                <select
                  value={sourceLanguage}
                  onChange={(e) => setSourceLanguage(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    backgroundColor: "#25252b",
                    border: "1px solid #3a3a42",
                    borderRadius: "6px",
                    color: "#d4d4d8",
                    fontSize: "13px",
                    outline: "none",
                  }}
                >
                  {Object.entries(SOURCE_LANG_OPTIONS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {/* 操作按钮 */}
              <div style={btnRow}>
                <button
                  onClick={handleExtractAudio}
                  disabled={isProcessing || !sourceVideoPath}
                  style={{
                    ...formatBtn(false, ""),
                    opacity: !sourceVideoPath ? 0.5 : 1,
                    cursor: !sourceVideoPath ? "not-allowed" : "pointer",
                  }}
                >
                  {business.isExtracting ? "⏳ 提取中..." : "📁 提取音频"}
                </button>
                <button
                  onClick={
                    transcriptStatus === "processing" ? handleStopTranscribe : handleTranscribe
                  }
                  disabled={isProcessing && transcriptStatus !== "processing"}
                  style={{
                    ...formatBtn(transcriptStatus === "processing", ""),
                    opacity: !audioPath && transcriptStatus !== "processing" ? 0.5 : 1,
                  }}
                >
                  {transcriptStatus === "processing"
                    ? `⏹ 停止 ${transcriptRemainingTime > 0 ? `(${transcriptRemainingTime}s)` : ""}`
                    : business.isTranscribing
                      ? "⏳ 转写中..."
                      : "✍️ 转写字幕"}
                </button>
              </div>

              {transcribeProgress > 0 && transcribeProgress < 100 && (
                <div style={{ marginTop: 8 }}>
                  <div
                    style={{
                      width: "100%",
                      height: "6px",
                      backgroundColor: "#2a2a2e",
                      borderRadius: "3px",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${transcribeProgress}%`,
                        height: "100%",
                        backgroundColor: "#06b6d4",
                        transition: "width 0.3s",
                        borderRadius: "3px",
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 12, color: "#909399", marginTop: 4 }}>
                    {transcribeProgressText}
                  </div>
                </div>
              )}

              {transcriptStatus === "done" && (
                <div style={{ fontSize: "12px", color: "#6ee7b7", textAlign: "center" }}>
                  ✓ 转写完成，共 {subtitles.length} 条字幕
                </div>
              )}
              {transcriptStatus === "failed" && (
                <div style={{ fontSize: "12px", color: "#fca5a5", textAlign: "center" }}>
                  ✗ 转写失败，请重试
                </div>
              )}

              {currentTaskId && (transcriptStatus === "processing" || isProcessing) && (
                <LogStream
                  taskId={currentTaskId}
                  maxLogs={200}
                  autoScroll={true}
                />
              )}
            </div>
          </CollapsibleModule>

          {/* ====== 模块2：翻译 + 字幕样式 ====== */}
          <CollapsibleModule
            title="翻译 + 字幕样式"
            icon="🌐"
            badge={
              translationStatus === "done"
                ? "✓"
                : translationStatus === "processing"
                  ? "..."
                  : undefined
            }
            defaultOpen={false}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* 目标语言 */}
              <div>
                <label
                  style={{
                    fontSize: "12px",
                    color: "#a1a1aa",
                    display: "block",
                    marginBottom: "6px",
                  }}
                >
                  目标语言
                </label>
                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    backgroundColor: "#25252b",
                    border: "1px solid #3a3a42",
                    borderRadius: "6px",
                    color: "#d4d4d8",
                    fontSize: "13px",
                    outline: "none",
                  }}
                >
                  {Object.entries(LANG_OPTIONS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div style={btnRow}>
                <button
                  onClick={translationStatus === "processing" ? () => {} : handleTranslate}
                  disabled={translationStatus === "processing"}
                  style={{
                    ...formatBtn(translationStatus === "processing", ""),
                    opacity: !subtitles.length || translationStatus === "processing" ? 0.5 : 1,
                    cursor: !subtitles.length ? "not-allowed" : "pointer",
                  }}
                >
                  {translationStatus === "processing"
                    ? `翻译中... ${translationRemainingTime > 0 ? `(${translationRemainingTime}s)` : ""}`
                    : business.isTranslating
                      ? "⏳ 翻译中..."
                      : "🌐 翻译字幕"}
                </button>
              </div>

              {/* 字幕样式 */}
              <StylePanel
                subtitleStyle={subtitleStyle}
                onStyleChange={setSubtitleStyle}
                videoRef={{ current: videoRef }}
              />
            </div>
          </CollapsibleModule>

          {/* ====== 模块3：配音 + 声音分配 ====== */}
          <CollapsibleModule title="配音 + 声音分配" icon="🎧" defaultOpen={false}>
            <ErrorBoundary>
              <DubbingPanel
                subtitles={subtitles}
                videoName={videoName}
                targetLanguage={targetLanguage}
                sourceVideoPath={sourceVideoPath || undefined}
                onSubtitlesChange={setSubtitles}
                onStatusChange={setDubbingStatus}
                onDubbingComplete={(result) => setDubbedVideoPath(result.videoPath)}
              />
            </ErrorBoundary>
          </CollapsibleModule>

          {/* ====== 模块4：导出 ====== */}
          <CollapsibleModule
            title="导出"
            icon="💾"
            badge={isExporting ? "..." : undefined}
            defaultOpen={true}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Logo遮挡 */}
              <div style={{ marginBottom: "4px" }}>
                <div
                  style={{
                    fontSize: "12px",
                    color: "#a1a1aa",
                    marginBottom: "8px",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  🛡️ LOGO 遮挡
                  <label
                    style={{
                      marginLeft: "auto",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      cursor: "pointer",
                      fontSize: "12px",
                      color: "#71717a",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={logoOverlay.enabled}
                      onChange={(e) =>
                        setLogoOverlay({ ...logoOverlay, enabled: e.target.checked })
                      }
                    />
                    启用
                  </label>
                </div>
                {logoOverlay.enabled && (
                  <LogoOverlay config={logoOverlay} onChange={setLogoOverlay} />
                )}
              </div>

              {/* 导出按钮 */}
              <div style={btnRow}>
                <button
                  onClick={handleExportSRT}
                  style={formatBtn(false, "")}
                  disabled={!subtitles.length}
                >
                  📄 SRT字幕
                </button>
                <button
                  onClick={() => handleExportVideo("mp4", "softsub")}
                  style={formatBtn(false, "")}
                  disabled={!subtitles.length || isExporting}
                >
                  🎬 封装视频
                </button>
              </div>
              <div style={btnRow}>
                <button
                  onClick={isExporting ? handleStopBurn : () => handleExportVideo("mp4", "burn")}
                  style={{ ...formatBtn(isExporting, ""), ...formatBtn(false, "") }}
                >
                  {isExporting ? "⏹ 停止烧录" : "🔥 烧录字幕（原视频）"}
                </button>
              </div>
              {!subtitles.length && (
                <div style={{ fontSize: "12px", color: "#71717a", textAlign: "center" }}>
                  请先完成字幕转写/翻译
                </div>
              )}
            </div>
          </CollapsibleModule>

          {/* ====== 模块5：应用模板 ====== */}
          <CollapsibleModule title="应用模板" icon="📋" defaultOpen={false}>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {templateList.length === 0 ? (
                <div style={{ fontSize: "12px", color: "#71717a", textAlign: "center" }}>
                  暂无模板，请先在模板校准页面创建
                </div>
              ) : (
                templateList.map((tmpl) => (
                  <div
                    key={tmpl.templateId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px",
                      backgroundColor: "#1a1a1e",
                      borderRadius: "6px",
                      border: "1px solid #3a3a3e",
                    }}
                  >
                    <span style={{ fontSize: "12px", color: "#d4d4d8" }}>{tmpl.templateName}</span>
                    <button
                      onClick={() => applyTemplate(tmpl)}
                      style={{
                        fontSize: "11px",
                        padding: "4px 10px",
                        backgroundColor: "#4a90d9",
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      应用
                    </button>
                  </div>
                ))
              )}
            </div>
          </CollapsibleModule>

          {/* ====== 模块6：AI 助手 ====== */}
          <CollapsibleModule title="AI 助手" icon="🤖" defaultOpen={false}>
            <AIAutomationPanel videoPath={sourceVideoPath || undefined} />
          </CollapsibleModule>

          {/* ====== 模块7：字幕质检 ====== */}
          <CollapsibleModule title="字幕质检" icon="🔍" defaultOpen={false}>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <button
                onClick={handleQualityCheck}
                disabled={subtitles.length === 0 || isChecking}
                style={{
                  width: "100%",
                  padding: "8px",
                  backgroundColor: "#4a90d9",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: subtitles.length === 0 || isChecking ? "not-allowed" : "pointer",
                  opacity: subtitles.length === 0 || isChecking ? 0.5 : 1,
                }}
              >
                {isChecking ? "检测中..." : "开始检测"}
              </button>
              {qualityReport && (
                <>
                  <div style={{ fontSize: "12px", color: "#a1a1aa", padding: "6px 0" }}>
                    {qualityReport.summary}
                  </div>
                  {qualityIssues.length > 0 && (
                    <div
                      style={{
                        maxHeight: "200px",
                        overflowY: "auto",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      {qualityIssues.map((issue, idx) => (
                        <div
                          key={idx}
                          style={{
                            fontSize: "11px",
                            padding: "6px 8px",
                            backgroundColor:
                              issue.type === "error"
                                ? "#3b1111"
                                : issue.type === "warning"
                                  ? "#3b2e11"
                                  : "#1a2a3b",
                            borderRadius: "4px",
                            borderLeft: `3px solid ${issue.type === "error" ? "#ef4444" : issue.type === "warning" ? "#f59e0b" : "#3b82f6"}`,
                          }}
                        >
                          <span
                            style={{
                              color:
                                issue.type === "error"
                                  ? "#fca5a5"
                                  : issue.type === "warning"
                                    ? "#fcd34d"
                                    : "#93c5fd",
                            }}
                          >
                            {issue.message}
                          </span>
                          {issue.autoFixable && (
                            <span style={{ marginLeft: "6px", color: "#4ade80", fontSize: "10px" }}>
                              可修复
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {qualityCheckService.getAutoFixableIssues(qualityIssues).length > 0 && (
                    <button
                      onClick={handleAutoFix}
                      style={{
                        width: "100%",
                        padding: "8px",
                        backgroundColor: "#059669",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontSize: "12px",
                      }}
                    >
                      🔧 一键修复 ({qualityCheckService.getAutoFixableIssues(qualityIssues).length}{" "}
                      项)
                    </button>
                  )}
                </>
              )}
            </div>
          </CollapsibleModule>
        </div>
      </main>

      {/* ====== 崩溃恢复对话框 ====== */}
      {showRecoveryDialog && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
        >
          <div
            style={{
              backgroundColor: "#1a1a1e",
              borderRadius: "12px",
              padding: "24px",
              maxWidth: "400px",
              width: "90%",
              border: "1px solid #3a3a3e",
            }}
          >
            <h3 style={{ color: "#d4d4d8", fontSize: "16px", marginBottom: "12px" }}>
              🔄 恢复未保存的项目
            </h3>
            <p style={{ color: "#a1a1aa", fontSize: "13px", marginBottom: "20px" }}>
              检测到未保存的项目数据，是否恢复？
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button
                onClick={() => {
                  localStorage.removeItem("unsaved_project_flag");
                  setShowRecoveryDialog(false);
                }}
                style={{
                  padding: "8px 16px",
                  backgroundColor: "#3a3a3e",
                  color: "#d4d4d8",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                放弃
              </button>
              <button
                onClick={() => {
                  localStorage.removeItem("unsaved_project_flag");
                  setShowRecoveryDialog(false);
                }}
                style={{
                  padding: "8px 16px",
                  backgroundColor: "#4a90d9",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                恢复
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

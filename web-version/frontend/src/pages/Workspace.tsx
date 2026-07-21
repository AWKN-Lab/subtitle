import { useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { SubtitleSegment, SubtitleStyle, LogoOverlayConfig } from "../types";
import { fileApi } from "../services/api";
import { ffmpegService } from "../services/ffmpegService";
import aiService from "../services/aiService";
import { generateSrtContent } from "../utils/srt";
import { saveFile } from "../bridge";
import VideoPlayer from "../components/VideoPlayer";
import SubtitleEditor from "../components/SubtitleEditor";
import ControlPanel from "../components/ControlPanel";
import SubtitleTimeline from "../components/SubtitleTimeline";
import JobStatusPanel from "../components/JobStatusPanel";
import DubbingPanel from "../components/DubbingPanel";

export default function Workspace() {
  const { fileId } = useParams<{ fileId: string }>();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const initialized = useRef<string | null>(null);

  const store = useWorkspaceStore();
  const {
    videoUrl,
    fileName,
    subtitles,
    subtitleStyle,
    logoOverlay,
    currentTime,
    duration,
    sourceLanguage,
    targetLanguage,
    isExtracting,
    isTranscribing,
    isTranslating,
    isExporting,
    jobId,
    setFileId,
    setVideoUrl,
    setFileName,
    setCurrentTime,
    setDuration,
    setSourceLanguage,
    setTargetLanguage,
    setSubtitles,
    setAudioFileId,
    setJobId: _setJobId,
    setIsExtracting,
    setIsTranscribing,
    setIsTranslating,
    setIsExporting,
    setIsDubbing,
    updateSubtitleText,
    updateSubtitleTime,
    setSubtitleStyle,
    setLogoOverlay,
    reset,
  } = store;

  useEffect(() => {
    if (fileId && fileId !== initialized.current) {
      initialized.current = fileId;
      reset();
      setFileId(fileId);
      loadFileInfo(fileId);
    }
    return () => {
      initialized.current = null;
    };
  }, [fileId]);

  async function loadFileInfo(id: string) {
    try {
      const resp = await fileApi.getInfo(id);
      const data = resp.data;
      setFileName(data.filename || data.original_name || "video");
      if (data.video_url) {
        setVideoUrl(data.video_url);
      } else {
        const baseUrl = "/subtitle/api";
        setVideoUrl(`${baseUrl}/v1/files/${id}/download`);
      }
    } catch (err) {
      console.error("[Workspace] 加载文件信息失败:", err);
    }
  }

  const handleSubtitleEdit = useCallback(
    (subtitle: SubtitleSegment, newText: string, field: "source" | "translated") => {
      updateSubtitleText(subtitle.id, field, newText);
    },
    [updateSubtitleText]
  );

  const handleSubtitleTimeChange = useCallback(
    (id: string, field: "startTime" | "endTime", time: number) => {
      updateSubtitleTime(id, field, time);
    },
    [updateSubtitleTime]
  );

  const handleSubtitleStyleChange = useCallback(
    (style: SubtitleStyle) => {
      setSubtitleStyle(style);
    },
    [setSubtitleStyle]
  );

  const handleLogoOverlayChange = useCallback(
    (config: LogoOverlayConfig) => {
      setLogoOverlay(config);
    },
    [setLogoOverlay]
  );

  const handleSeek = useCallback((time: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  }, []);

  const handleSubtitleClick = useCallback(
    (sub: any) => {
      handleSeek(sub.startTime);
    },
    [handleSeek]
  );

  const handleExtractAudio = useCallback(async () => {
    if (!fileId) return;
    setIsExtracting(true);
    try {
      const result = await ffmpegService.extractAudioFromPath(fileId);
      setAudioFileId(result.audioPath);
      console.log("[Workspace] 音频提取完成:", result.audioFilename);
    } catch (err) {
      console.error("[Workspace] 音频提取失败:", err);
      alert("音频提取失败，请重试");
    } finally {
      setIsExtracting(false);
    }
  }, [fileId, setIsExtracting, setAudioFileId]);

  const handleTranscribe = useCallback(async () => {
    const audioFileId = useWorkspaceStore.getState().audioFileId;
    if (!audioFileId && !fileId) return;
    const path = audioFileId || fileId!;
    setIsTranscribing(true);
    try {
      const lang = sourceLanguage === "auto" ? undefined : sourceLanguage;
      const segments = await aiService.transcribe(path, lang);
      setSubtitles(segments);
      console.log("[Workspace] 转写完成:", segments.length, "条字幕");
    } catch (err: any) {
      if (err?.message !== "__ABORTED__") {
        console.error("[Workspace] 转写失败:", err);
        alert("转写失败，请重试");
      }
    } finally {
      setIsTranscribing(false);
    }
  }, [fileId, sourceLanguage, setIsTranscribing, setSubtitles]);

  const handleTranslate = useCallback(async () => {
    if (subtitles.length === 0) return;
    setIsTranslating(true);
    try {
      const srcLang = sourceLanguage === "auto" ? "zh" : sourceLanguage;
      const translated = await aiService.translate(subtitles, targetLanguage, srcLang);
      setSubtitles(translated);
      console.log("[Workspace] 翻译完成");
    } catch (err) {
      console.error("[Workspace] 翻译失败:", err);
      alert("翻译失败，请重试");
    } finally {
      setIsTranslating(false);
    }
  }, [subtitles, sourceLanguage, targetLanguage, setIsTranslating, setSubtitles]);

  const handleExportSRT = useCallback(() => {
    if (subtitles.length === 0) return;
    setIsExporting(true);
    try {
      const srtContent = generateSrtContent(subtitles);
      const srtName = `${fileName.replace(/\.[^/.]+$/, "")}_${targetLanguage}.srt`;
      saveFile(srtContent, srtName);
    } catch (err) {
      console.error("[Workspace] SRT导出失败:", err);
      alert("导出失败");
    } finally {
      setIsExporting(false);
    }
  }, [subtitles, fileName, targetLanguage, setIsExporting]);

  const handleExportVideo = useCallback(() => {
    console.log("[Workspace] 导出视频 - 将在模块2.6后端完成后实现");
  }, []);

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-white">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/")}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 className="text-lg font-semibold text-gray-800 truncate max-w-md">
            {fileName || "工作区"}
          </h1>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="w-64 border-r border-gray-200 bg-white overflow-y-auto flex-shrink-0">
          <ControlPanel
            isExtracting={isExtracting}
            isTranscribing={isTranscribing}
            isTranslating={isTranslating}
            isExporting={isExporting}
            sourceLanguage={sourceLanguage}
            targetLanguage={targetLanguage}
            hasVideo={!!videoUrl}
            hasSubtitles={subtitles.length > 0}
            hasTranslation={subtitles.some((s) => s.translatedText)}
            onSourceLanguageChange={setSourceLanguage}
            onTargetLanguageChange={setTargetLanguage}
            onExtractAudio={handleExtractAudio}
            onTranscribe={handleTranscribe}
            onTranslate={handleTranslate}
            onExportSRT={handleExportSRT}
            onExportVideo={handleExportVideo}
          />
        </div>

        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4">
            {videoUrl ? (
              <VideoPlayer
                videoUrl={videoUrl}
                subtitles={subtitles}
                subtitleStyle={subtitleStyle}
                logoOverlay={logoOverlay}
                onTimeUpdate={setCurrentTime}
                onDurationChange={setDuration}
                onSubtitleClick={handleSubtitleClick}
                onSubtitleEdit={handleSubtitleEdit}
                onSubtitleStyleChange={handleSubtitleStyleChange}
                onLogoOverlayChange={handleLogoOverlayChange}
                onPlayingChange={(isPlaying) => {
                  if (!isPlaying) setIsDubbing(false);
                }}
                onVideoRef={(ref) => {
                  videoRef.current = ref;
                }}
              />
            ) : (
              <div className="aspect-video bg-gray-100 rounded-lg flex items-center justify-center text-gray-400">
                加载视频中...
              </div>
            )}
          </div>

          <div className="px-4 pb-2">
            <SubtitleTimeline
              subtitles={subtitles}
              duration={duration}
              currentTime={currentTime}
              onSeek={handleSeek}
              onSubtitleTimeChange={handleSubtitleTimeChange}
            />
          </div>

          <div className="flex-1 border-t border-gray-200 overflow-hidden">
            <SubtitleEditor
              subtitles={subtitles}
              currentTime={currentTime}
              onSeek={handleSeek}
              onUpdate={(id, patch) =>
                useWorkspaceStore.getState().updateSubtitle(id, patch)
              }
            />
          </div>
        </div>

        <div className="w-72 border-l border-gray-200 bg-white overflow-y-auto flex-shrink-0">
          <DubbingPanel
            subtitles={subtitles}
            videoName={fileName || ""}
            targetLanguage={targetLanguage}
            fileId={fileId}
            onSubtitlesChange={setSubtitles}
            onStatusChange={(status) => {
              if (status === "synthesizing" || status === "merging" || status === "replacing" || status === "burning") {
                setIsDubbing(true);
              } else {
                setIsDubbing(false);
              }
            }}
            onDubbingComplete={(result) => {
              console.log("[Workspace] 配音完成:", result);
              setIsDubbing(false);
            }}
          />
        </div>
      </div>

      <JobStatusPanel
        jobId={jobId}
        onComplete={() => console.log("[Workspace] Job completed")}
        onFailed={(err) => console.error("[Workspace] Job failed:", err)}
      />
    </div>
  );
}

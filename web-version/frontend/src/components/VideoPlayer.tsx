import { useRef, useState, useEffect, useCallback } from "react";
import { useVideoPlayback } from "../hooks/useVideoPlayback";
import { SubtitleSegment, SubtitleStyle, LogoOverlayConfig } from "../types";

interface VideoPlayerProps {
  videoUrl: string;
  subtitles?: SubtitleSegment[];
  subtitleStyle?: SubtitleStyle;
  logoOverlay?: LogoOverlayConfig | null;
  onTimeUpdate?: (time: number) => void;
  onSubtitleClick?: (subtitle: SubtitleSegment) => void;
  onSubtitleEdit?: (
    subtitle: SubtitleSegment,
    newText: string,
    field: "source" | "translated",
  ) => void;
  onSubtitleStyleChange?: (style: SubtitleStyle) => void;
  onLogoOverlayChange?: (config: LogoOverlayConfig) => void;
  onVideoRef?: (ref: HTMLVideoElement | null) => void;
  onDurationChange?: (duration: number) => void;
  seekToTime?: number;
  onPlayingChange?: (isPlaying: boolean) => void;
}

type ResizeCorner = "none" | "se" | "sw" | "ne" | "nw";

export default function VideoPlayer({
  videoUrl,
  subtitles = [],
  subtitleStyle,
  logoOverlay,
  onTimeUpdate,
  onSubtitleClick,
  onSubtitleEdit,
  onSubtitleStyleChange,
  onLogoOverlayChange,
  onVideoRef,
  onDurationChange,
  seekToTime,
  onPlayingChange,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const { playback, handlePlayPause } = useVideoPlayback(videoRef);

  const [editingSubtitle, setEditingSubtitle] = useState<SubtitleSegment | null>(null);
  const [editingField, setEditingField] = useState<"source" | "translated">("source");
  const [editingText, setEditingText] = useState("");
  const [isPortrait, setIsPortrait] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [isSubtitleDragging, setIsSubtitleDragging] = useState(false);
  const [isSubtitleResizing, setIsSubtitleResizing] = useState<ResizeCorner>("none");
  const [isLogoDragging, setIsLogoDragging] = useState(false);
  const [isLogoResizing, setIsLogoResizing] = useState<ResizeCorner>("none");
  const [localSubtitleWidth, setLocalSubtitleWidth] = useState(80);

  const subtitleDragStart = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const subtitleResizeStart = useRef({ x: 0, y: 0, width: 80 });
  const logoDragStart = useRef({ x: 0, y: 0, configX: 0, configY: 0, configW: 0, configH: 0 });

  const subtitleWidth = subtitleStyle?.width ?? localSubtitleWidth;

  const style: SubtitleStyle = subtitleStyle ?? {
    fontSize: 24,
    color: "#ffffff",
    backgroundColor: "rgba(0,0,0,0.7)",
    position: "bottom",
    positionOffsetY: 30,
    positionOffsetX: 0,
    width: 80,
    lineMode: "single",
  };

  useEffect(() => {
    onPlayingChange?.(playback.isPlaying);
  }, [playback.isPlaying, onPlayingChange]);

  useEffect(() => {
    onTimeUpdate?.(playback.currentTime);
  }, [playback.currentTime, onTimeUpdate]);

  useEffect(() => {
    if (onDurationChange && playback.duration > 0) {
      onDurationChange(playback.duration);
    }
  }, [playback.duration, onDurationChange]);

  useEffect(() => {
    onVideoRef?.(videoRef.current);
    return () => onVideoRef?.(null);
  }, [onVideoRef]);

  useEffect(() => {
    if (seekToTime !== undefined && seekToTime !== null && videoRef.current) {
      videoRef.current.currentTime = seekToTime;
    }
  }, [seekToTime]);

  useEffect(() => {
    if (videoRef.current?.videoWidth && videoRef.current?.videoHeight) {
      setIsPortrait(videoRef.current.videoHeight > videoRef.current.videoWidth);
    }
  }, [videoUrl]);

  const getVideoRenderRect = useCallback(() => {
    if (!videoRef.current || !videoContainerRef.current) return null;
    const container = videoContainerRef.current.getBoundingClientRect();
    const video = videoRef.current;
    const { videoWidth, videoHeight } = video;
    if (!videoWidth || !videoHeight) return null;
    const containerW = container.width;
    const containerH = container.height;
    const videoRatio = videoWidth / videoHeight;
    const containerRatio = containerW / containerH;
    let renderW: number, renderH: number, offsetX: number, offsetY: number;
    if (videoRatio > containerRatio) {
      renderW = containerW;
      renderH = containerW / videoRatio;
      offsetX = 0;
      offsetY = (containerH - renderH) / 2;
    } else {
      renderH = containerH;
      renderW = containerH * videoRatio;
      offsetX = (containerW - renderW) / 2;
      offsetY = 0;
    }
    return { renderW, renderH, offsetX, offsetY, containerW, containerH };
  }, []);

  const getSubtitleOverlayStyle = useCallback((): React.CSSProperties => {
    const base: React.CSSProperties = {
      position: "absolute",
      left: `calc(50% + ${style.positionOffsetX || 0}px)`,
      transform: "translateX(-50%)",
      textAlign: "center",
      zIndex: 10,
      cursor: isSubtitleDragging ? "grabbing" : "grab",
      userSelect: "none",
      border:
        isSubtitleDragging || isSubtitleResizing !== "none"
          ? "1px dashed rgba(6,182,212,0.6)"
          : "1px dashed transparent",
      borderRadius: "4px",
      transition:
        isSubtitleDragging || isSubtitleResizing !== "none" ? "none" : "border-color 0.2s",
      pointerEvents: "auto",
      boxSizing: "border-box",
    };

    const rect = getVideoRenderRect();
    if (rect) {
      const videoLeftPct = (rect.offsetX / rect.containerW) * 100;
      const videoWidthPct = (rect.renderW / rect.containerW) * 100;
      base.left = `calc(${videoLeftPct + videoWidthPct / 2}% + ${style.positionOffsetX || 0}px)`;
      base.width = isPortrait ? `${videoWidthPct * 0.92}%` : `${subtitleWidth}%`;
      base.maxWidth = `${videoWidthPct * 0.95}%`;
    } else {
      base.width = isPortrait ? "95%" : `${subtitleWidth}%`;
      base.maxWidth = isPortrait ? "95%" : "85%";
    }

    if (style.position === "top") {
      base.top = `${60 + (style.positionOffsetY || 0)}px`;
    } else {
      base.bottom = `${60 + (style.positionOffsetY || 0)}px`;
    }

    return base;
  }, [style, isSubtitleDragging, isSubtitleResizing, isPortrait, subtitleWidth, getVideoRenderRect]);

  const handleSubtitleDoubleClick = useCallback(
    (subtitle: SubtitleSegment) => {
      if (!onSubtitleEdit) return;
      const field = subtitle.translatedText ? "translated" : "source";
      setEditingSubtitle(subtitle);
      setEditingField(field);
      setEditingText(field === "source" ? subtitle.sourceText : subtitle.translatedText || "");
    },
    [onSubtitleEdit],
  );

  const handleSaveSubtitleEdit = useCallback(() => {
    if (editingSubtitle && onSubtitleEdit && editingText.trim()) {
      onSubtitleEdit(editingSubtitle, editingText.trim(), editingField);
    }
    setEditingSubtitle(null);
    setEditingText("");
  }, [editingSubtitle, editingText, editingField, onSubtitleEdit]);

  const handleCancelSubtitleEdit = useCallback(() => {
    setEditingSubtitle(null);
    setEditingText("");
  }, []);

  const handleSubtitleDragStart = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setIsSubtitleDragging(true);
      subtitleDragStart.current = {
        x: e.clientX,
        y: e.clientY,
        offsetX: style.positionOffsetX || 0,
        offsetY: style.positionOffsetY || 0,
      };
    },
    [style.positionOffsetX, style.positionOffsetY],
  );

  const handleSubtitleResizeStart = useCallback(
    (corner: ResizeCorner) => (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setIsSubtitleResizing(corner);
      subtitleResizeStart.current = {
        x: e.clientX,
        y: e.clientY,
        width: subtitleWidth,
      };
    },
    [subtitleWidth],
  );

  const handleLogoDragStart = useCallback(
    (e: React.MouseEvent) => {
      if (!logoOverlay || !onLogoOverlayChange) return;
      e.stopPropagation();
      setIsLogoDragging(true);
      logoDragStart.current = {
        x: e.clientX,
        y: e.clientY,
        configX: logoOverlay.x,
        configY: logoOverlay.y,
        configW: logoOverlay.width,
        configH: logoOverlay.height,
      };
    },
    [logoOverlay, onLogoOverlayChange],
  );

  const handleLogoResizeStart = useCallback(
    (corner: ResizeCorner) => (e: React.MouseEvent) => {
      if (!logoOverlay || !onLogoOverlayChange) return;
      e.stopPropagation();
      e.preventDefault();
      setIsLogoResizing(corner);
      logoDragStart.current = {
        x: e.clientX,
        y: e.clientY,
        configX: logoOverlay.x,
        configY: logoOverlay.y,
        configW: logoOverlay.width,
        configH: logoOverlay.height,
      };
    },
    [logoOverlay, onLogoOverlayChange],
  );

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!videoContainerRef.current) return;
      const rect = videoContainerRef.current.getBoundingClientRect();

      if (isSubtitleDragging && subtitleStyle && onSubtitleStyleChange) {
        const deltaX = e.clientX - subtitleDragStart.current.x;
        const deltaY = e.clientY - subtitleDragStart.current.y;
        const newOffsetX = subtitleDragStart.current.offsetX + deltaX;
        const newOffsetY = subtitleDragStart.current.offsetY - deltaY;
        onSubtitleStyleChange({
          ...subtitleStyle,
          positionOffsetX: newOffsetX,
          positionOffsetY: newOffsetY,
        });
        return;
      }

      if (isSubtitleResizing !== "none" && videoContainerRef.current) {
        const deltaX = e.clientX - subtitleResizeStart.current.x;
        const deltaPercent = (deltaX / rect.width) * 100;
        let newWidth = subtitleResizeStart.current.width;
        if (isSubtitleResizing === "se" || isSubtitleResizing === "ne") {
          newWidth = Math.max(
            20,
            Math.min(100, subtitleResizeStart.current.width + deltaPercent * 2),
          );
        } else {
          newWidth = Math.max(
            20,
            Math.min(100, subtitleResizeStart.current.width - deltaPercent * 2),
          );
        }
        if (subtitleStyle?.width !== undefined && onSubtitleStyleChange) {
          onSubtitleStyleChange({ ...subtitleStyle, width: newWidth });
        } else {
          setLocalSubtitleWidth(newWidth);
        }
        return;
      }

      if (!logoOverlay || !onLogoOverlayChange) return;

      if (isLogoDragging) {
        const deltaX = ((e.clientX - logoDragStart.current.x) / rect.width) * 100;
        const deltaY = ((e.clientY - logoDragStart.current.y) / rect.height) * 100;
        let newX = logoDragStart.current.configX + deltaX;
        let newY = logoDragStart.current.configY + deltaY;
        newX = Math.max(0, Math.min(100 - logoOverlay.width, newX));
        newY = Math.max(0, Math.min(100 - logoOverlay.height, newY));
        onLogoOverlayChange({ ...logoOverlay, x: newX, y: newY });
      }

      if (isLogoResizing !== "none") {
        const deltaX = ((e.clientX - logoDragStart.current.x) / rect.width) * 100;
        const deltaY = ((e.clientY - logoDragStart.current.y) / rect.height) * 100;
        let newWidth = logoOverlay.width;
        let newHeight = logoOverlay.height;
        let newX = logoOverlay.x;
        let newY = logoOverlay.y;

        switch (isLogoResizing) {
          case "se":
            newWidth = Math.max(
              3,
              Math.min(100 - logoOverlay.x, logoDragStart.current.configW + deltaX),
            );
            newHeight = Math.max(
              3,
              Math.min(100 - logoOverlay.y, logoDragStart.current.configH + deltaY),
            );
            break;
          case "sw":
            newWidth = Math.max(3, Math.min(100, logoDragStart.current.configW - deltaX));
            newHeight = Math.max(
              3,
              Math.min(100 - logoOverlay.y, logoDragStart.current.configH + deltaY),
            );
            newX = Math.max(
              0,
              Math.min(
                logoOverlay.x + deltaX,
                logoDragStart.current.configX + logoDragStart.current.configW - 3,
              ),
            );
            break;
          case "ne":
            newWidth = Math.max(
              3,
              Math.min(100 - logoOverlay.x, logoDragStart.current.configW + deltaX),
            );
            newHeight = Math.max(3, Math.min(100, logoDragStart.current.configH - deltaY));
            newY = Math.max(
              0,
              Math.min(
                logoOverlay.y + deltaY,
                logoDragStart.current.configY + logoDragStart.current.configH - 3,
              ),
            );
            break;
          case "nw":
            newWidth = Math.max(3, Math.min(100, logoDragStart.current.configW - deltaX));
            newHeight = Math.max(3, Math.min(100, logoDragStart.current.configH - deltaY));
            newX = Math.max(
              0,
              Math.min(
                logoOverlay.x + deltaX,
                logoDragStart.current.configX + logoDragStart.current.configW - 3,
              ),
            );
            newY = Math.max(
              0,
              Math.min(
                logoOverlay.y + deltaY,
                logoDragStart.current.configY + logoDragStart.current.configH - 3,
              ),
            );
            break;
        }
        onLogoOverlayChange({
          ...logoOverlay,
          x: newX,
          y: newY,
          width: newWidth,
          height: newHeight,
        });
      }
    };

    const handleMouseUp = () => {
      setIsLogoDragging(false);
      setIsLogoResizing("none");
      setIsSubtitleDragging(false);
      setIsSubtitleResizing("none");
    };

    if (
      isLogoDragging ||
      isLogoResizing !== "none" ||
      isSubtitleDragging ||
      isSubtitleResizing !== "none"
    ) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [
    isLogoDragging,
    isLogoResizing,
    isSubtitleDragging,
    isSubtitleResizing,
    logoOverlay,
    onLogoOverlayChange,
    subtitleStyle,
    onSubtitleStyleChange,
  ]);

  const formatTimeDisplay = (seconds: number): string => {
    if (!Number.isFinite(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const activeSubtitle = subtitles.find(
    (s) => playback.currentTime >= s.startTime && playback.currentTime <= s.endTime,
  );

  const isEditing = editingSubtitle && activeSubtitle && editingSubtitle.id === activeSubtitle.id;

  const resizeHandles: Array<{ corner: ResizeCorner; pos: string; cursor: string }> = [
    { corner: "nw", pos: "left-[-5px] top-[-5px]", cursor: "nwse-resize" },
    { corner: "ne", pos: "right-[-5px] top-[-5px]", cursor: "nesw-resize" },
    { corner: "sw", pos: "left-[-5px] bottom-[-5px]", cursor: "nesw-resize" },
    { corner: "se", pos: "right-[-5px] bottom-[-5px]", cursor: "nwse-resize" },
  ];

  const logoResizeHandles: Array<{ corner: ResizeCorner; pos: string; cursor: string }> = [
    { corner: "nw", pos: "left-[-4px] top-[-4px]", cursor: "nwse-resize" },
    { corner: "ne", pos: "right-[-4px] top-[-4px]", cursor: "nesw-resize" },
    { corner: "sw", pos: "left-[-4px] bottom-[-4px]", cursor: "nesw-resize" },
    { corner: "se", pos: "right-[-4px] bottom-[-4px]", cursor: "nwse-resize" },
  ];

  return (
    <div className="relative bg-black rounded-xl overflow-hidden mb-4">
      <button
        onClick={playback.handleFullscreen}
        className="absolute top-2 right-2 z-[100] bg-black/60 border border-white/20 rounded-md px-2.5 py-1.5 text-white text-xs cursor-pointer transition-all hover:bg-cyan-500/80 hover:border-cyan-400 flex items-center gap-1"
        title="全屏播放"
      >
        ⛶ 全屏
      </button>

      <div ref={videoContainerRef} className="relative w-full flex flex-col">
        <video
          ref={videoRef}
          src={videoUrl}
          className="w-full max-h-[400px] block object-contain flex-1"
          onTimeUpdate={playback.handleTimeUpdate}
          onLoadedMetadata={(e) => {
            const target = e.target as HTMLVideoElement;
            if (target.videoWidth && target.videoHeight) {
              setIsPortrait(target.videoHeight > target.videoWidth);
            }
            playback.handleLoaded();
          }}
          onEnded={() => playback.setIsPlaying(false)}
          onError={() => {
            const errorMsg = "视频加载失败，可能是 HEVC/H.265 编码不受浏览器支持";
            setVideoError(errorMsg);
            window.dispatchEvent(
              new CustomEvent("video:decode-error", {
                detail: { error: errorMsg, url: videoUrl },
              }),
            );
          }}
          onLoadedData={() => setVideoError(null)}
        />

        {videoError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 text-zinc-400 gap-3 p-5">
            <div className="text-5xl">🎬</div>
            <div className="text-sm text-center text-amber-400">{videoError}</div>
            <div className="text-xs text-center text-zinc-500">
              音频提取、转写、字幕编辑和导出功能不受影响
              <br />
              导出 MP4 时将自动转码为 H.264
            </div>
          </div>
        )}

        {subtitles.length > 0 && (
          <div
            style={getSubtitleOverlayStyle()}
            onMouseEnter={(e) => {
              e.currentTarget.querySelectorAll("[data-resize-handle]").forEach((h) => {
                (h as HTMLDivElement).style.opacity = "1";
              });
            }}
            onMouseLeave={(e) => {
              if (!isSubtitleDragging && isSubtitleResizing === "none") {
                e.currentTarget.querySelectorAll("[data-resize-handle]").forEach((h) => {
                  (h as HTMLDivElement).style.opacity = "0";
                });
              }
            }}
          >
            {resizeHandles.map(({ corner, pos, cursor }) => (
              <div
                key={corner}
                data-resize-handle
                onMouseDown={handleSubtitleResizeStart(corner)}
                className={`absolute w-3 h-3 bg-cyan-500 border-2 border-white rounded-full z-[15] pointer-events-auto ${pos}`}
                style={{
                  cursor,
                  opacity: isSubtitleDragging || isSubtitleResizing !== "none" ? 1 : 0,
                  transition: "opacity 0.2s",
                }}
              />
            ))}

            {activeSubtitle && (
              <>
                {isEditing ? (
                  <div className="bg-black/90 px-4 py-3 rounded-lg border-2 border-cyan-500 inline-block min-w-[200px] max-w-[400px] pointer-events-auto">
                    <div className="text-[10px] text-zinc-500 mb-1.5">
                      {editingField === "source" ? "✏️ 编辑原文" : "🌐 编辑译文"} - Enter 保存 · Esc
                      取消
                    </div>
                    <textarea
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSaveSubtitleEdit();
                        }
                        if (e.key === "Escape") {
                          handleCancelSubtitleEdit();
                        }
                      }}
                      onBlur={handleSaveSubtitleEdit}
                      autoFocus
                      className="w-full p-2 bg-zinc-900 border border-zinc-700 rounded text-white resize-y min-h-[60px] outline-none leading-relaxed"
                      style={{ fontSize: `${style.fontSize}px` }}
                    />
                  </div>
                ) : (
                  <div
                    onClick={() => onSubtitleClick?.(activeSubtitle)}
                    onDoubleClick={() => handleSubtitleDoubleClick(activeSubtitle)}
                    onMouseDown={handleSubtitleDragStart}
                    className="inline-block max-w-full cursor-pointer transition-colors shadow-lg border border-transparent pointer-events-auto rounded"
                    style={{
                      backgroundColor: style.backgroundColor || "rgba(0,0,0,0.7)",
                      padding: isPortrait ? "4px 6px" : "8px 16px",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "#06b6d4";
                      e.currentTarget.style.backgroundColor = "rgba(30,30,30,0.95)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = "transparent";
                      e.currentTarget.style.backgroundColor = style.backgroundColor || "rgba(0,0,0,0.7)";
                    }}
                    title="单击选中 | 双击编辑"
                  >
                    {isPortrait ? (
                      (activeSubtitle.translatedText || activeSubtitle.sourceText)
                        .split(/[,，]/)
                        .filter((t) => t.trim())
                        .map((line, i) => (
                          <p
                            key={i}
                            className="m-0 px-1 leading-relaxed whitespace-pre-wrap break-words"
                            style={{
                              fontSize: `${Math.round(style.fontSize * 0.65)}px`,
                              color: style.color,
                              textShadow: "2px 2px 4px rgba(0,0,0,0.8)",
                            }}
                          >
                            {line.trim()}
                          </p>
                        ))
                    ) : (
                      <p
                        className="m-0 leading-relaxed whitespace-normal break-words"
                        style={{
                          fontSize: `${style.fontSize}px`,
                          color: style.color,
                          textShadow: "2px 2px 4px rgba(0,0,0,0.8)",
                        }}
                      >
                        {activeSubtitle.translatedText || activeSubtitle.sourceText}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {logoOverlay?.enabled && logoOverlay.imageUrl && (
          <div
            className="absolute z-20 box-border"
            style={{
              left: `${logoOverlay.x}%`,
              top: `${logoOverlay.y}%`,
              width: `${logoOverlay.width}%`,
              height: `${logoOverlay.height}%`,
              opacity: logoOverlay.opacity,
              cursor: isLogoDragging ? "grabbing" : "grab",
              border: isLogoDragging ? "2px solid #06b6d4" : "2px solid transparent",
              transition: isLogoDragging ? "none" : "border-color 0.15s",
            }}
            onMouseDown={handleLogoDragStart}
          >
            <img
              src={logoOverlay.imageUrl}
              alt="Logo overlay"
              className="w-full h-full object-contain pointer-events-none select-none"
              draggable={false}
            />

            {logoResizeHandles.map(({ corner, pos, cursor }) => (
              <div
                key={corner}
                onMouseDown={handleLogoResizeStart(corner)}
                className={`absolute w-2.5 h-2.5 bg-cyan-500 border-2 border-white rounded-sm z-[25] ${pos}`}
                style={{ cursor }}
              />
            ))}
          </div>
        )}
      </div>

      <div className="absolute bottom-0 left-0 right-0 flex items-center gap-3 px-4 py-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent z-[100]">
        <button
          onClick={handlePlayPause}
          className="w-10 h-10 p-0 flex items-center justify-center rounded-lg text-white border-none cursor-pointer transition-all"
          style={{
            background: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)",
          }}
        >
          {playback.isPlaying ? (
            <svg width="16" height="16" fill="white" viewBox="0 0 16 16">
              <rect x="3" y="2" width="4" height="12" rx="1" />
              <rect x="9" y="2" width="4" height="12" rx="1" />
            </svg>
          ) : (
            <svg width="16" height="16" fill="white" viewBox="0 0 16 16">
              <path d="M4 2.5v11l10-5.5L4 2.5z" />
            </svg>
          )}
        </button>

        <button
          onClick={playback.handleFullscreen}
          className="w-10 h-10 p-0 flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300 cursor-pointer transition-all hover:text-cyan-400 hover:border-cyan-500"
          title="全屏播放"
        >
          <svg width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
            <path d="M1.5 1a.5.5 0 0 0-.5.5v4a.5.5 0 0 0 1 0v-4A.5.5 0 0 0 1.5 1zm10 0a.5.5 0 0 0-.5.5v4a.5.5 0 0 0 1 0v-4a.5.5 0 0 0-.5-.5zM1 9.5a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5zm9 0a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5z" />
            <path d="M7.5 3a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 .5.5v4a.5.5 0 0 1-1 0V4h-3a.5.5 0 0 1-.5-.5zM3 7.5a.5.5 0 0 1 .5-.5v3h3a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5v-3a.5.5 0 0 1 0-.5z" />
          </svg>
        </button>

        <span className="text-[13px] text-zinc-400 min-w-[80px] tabular-nums">
          {formatTimeDisplay(playback.currentTime)} / {formatTimeDisplay(playback.duration)}
        </span>

        <input
          type="range"
          min="0"
          max={playback.duration || 100}
          value={playback.currentTime}
          onChange={(e) => playback.handleSeek(parseFloat(e.target.value), onTimeUpdate)}
          className="flex-1 h-1.5 rounded-sm outline-none cursor-pointer appearance-none"
          style={{
            background: `linear-gradient(to right, #06b6d4 ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%, #3a3a42 ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%)`,
          }}
        />

        <select
          value={playback.playbackRate}
          onChange={(e) => playback.handlePlaybackRateChange(parseFloat(e.target.value))}
          className="px-2 py-1.5 bg-zinc-900 border border-zinc-700 rounded-md text-zinc-300 text-xs outline-none min-w-[70px]"
        >
          <option value="0.5">0.5x</option>
          <option value="0.75">0.75x</option>
          <option value="1.0">1.0x</option>
          <option value="1.25">1.25x</option>
          <option value="1.5">1.5x</option>
          <option value="1.75">1.75x</option>
          <option value="2.0">2.0x</option>
        </select>

        <div className="flex items-center gap-1.5">
          <svg width="16" height="16" fill="#d4d4d8" viewBox="0 0 16 16">
            <path d="M11.536 14.01A14.973 14.973 0 0 0 14 8c0-2.313-.631-4.48-1.728-6.348l-.738.436A13.99 13.99 0 0 1 13 8c0 2.168-.54 4.21-1.503 6.01h.04zM8.125 12.961l.668.395A11.972 11.972 0 0 0 10.5 8c0-2.028-.63-3.91-1.707-5.475l-.668.395A10.972 10.972 0 0 1 9.5 8c0 1.875-.492 3.635-1.375 5.161z" />
            <path d="M5.874 2.602A2 2 0 0 0 5 2.001H2a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3a2 2 0 0 0 .874-.201l6.626-3.799a1 1 0 0 0 0-1.742L5.874 2.602z" />
          </svg>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={playback.volume}
            onChange={(e) => playback.handleVolumeChange(parseFloat(e.target.value))}
            className="w-20 h-1 rounded-sm outline-none appearance-none"
          />
        </div>
      </div>
    </div>
  );
}

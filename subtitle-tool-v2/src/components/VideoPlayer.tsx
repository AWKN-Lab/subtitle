import { useRef, useState, useEffect } from "react";
import { useVideoPlayback } from "../hooks/useVideoPlayback";

import { SubtitleSegment, LogoOverlayConfig } from "../types";

interface VideoPlayerProps {
  videoUrl: string;
  onTimeUpdate?: (time: number) => void;
  subtitles?: SubtitleSegment[];
  subtitleStyle?: {
    fontSize: number;
    color: string;
    backgroundColor: string;
    position: "bottom" | "top";
    maxLines: number;
    positionOffsetY: number;
    positionOffsetX: number;
    lineMode: "single" | "multiple";
    width: number;
  };
  onSubtitleClick?: (subtitle: SubtitleSegment) => void;
  onSubtitleEdit?: (
    subtitle: SubtitleSegment,
    newText: string,
    field: "source" | "translated",
  ) => void;
  onSubtitleStyleChange?: (style: NonNullable<VideoPlayerProps["subtitleStyle"]>) => void;
  logoOverlay?: LogoOverlayConfig;
  onLogoOverlayChange?: (config: LogoOverlayConfig) => void;
  onVideoRef?: (ref: HTMLVideoElement | null) => void;
  onDurationChange?: (duration: number) => void;
  seekToTime?: number;
  onPlayingChange?: (isPlaying: boolean) => void;
}

const buttonBaseStyle = {
  padding: "10px 16px",
  borderRadius: "8px",
  fontSize: "13px",
  fontWeight: "500",
  border: "none",
  cursor: "pointer",
  transition: "all 0.2s",
};

const buttonPrimaryStyle = {
  ...buttonBaseStyle,
  background: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)",
  color: "#ffffff",
};

const buttonSecondaryStyle = {
  ...buttonBaseStyle,
  backgroundColor: "#25252b",
  color: "#d4d4d8",
  border: "1px solid #3a3a42",
};

export function VideoPlayer({
  videoUrl,
  onTimeUpdate,
  subtitles,
  subtitleStyle,
  onSubtitleClick,
  onSubtitleEdit,
  onSubtitleStyleChange,
  logoOverlay,
  onLogoOverlayChange,
  onVideoRef,
  onDurationChange,
  seekToTime,
  onPlayingChange,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { playback, handlePlayPause } = useVideoPlayback(videoRef);
  const [editingSubtitle, setEditingSubtitle] = useState<SubtitleSegment | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);

  // 播放状态变化时通知外部
  useEffect(() => {
    onPlayingChange?.(playback.isPlaying);
  }, [playback.isPlaying, onPlayingChange]);

  const [editingField, setEditingField] = useState<"source" | "translated">("source");
  const [editingText, setEditingText] = useState("");
  const [isLogoDragging, setIsLogoDragging] = useState(false);
  const [isLogoResizing, setIsLogoResizing] = useState<"none" | "se" | "sw" | "ne" | "nw">("none");
  const [isSubtitleDragging, setIsSubtitleDragging] = useState(false);
  const [isSubtitleResizing, setIsSubtitleResizing] = useState<"none" | "se" | "sw" | "ne" | "nw">(
    "none",
  );
  const [localSubtitleWidth, setLocalSubtitleWidth] = useState(85);
  const subtitleWidth = subtitleStyle?.width ?? localSubtitleWidth;
  const logoDragStart = useRef({ x: 0, y: 0, configX: 0, configY: 0, configW: 0, configH: 0 });
  const subtitleDragStart = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const subtitleResizeStart = useRef({ x: 0, y: 0, width: 85 });
  const videoContainerRef = useRef<HTMLDivElement>(null);

  // HEVC 不兼容播放检测
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    if (onTimeUpdate) {
      onTimeUpdate(playback.currentTime);
    }
  }, [playback.currentTime, onTimeUpdate]);

  useEffect(() => {
    if (onDurationChange && playback.duration > 0) {
      onDurationChange(playback.duration);
    }
  }, [playback.duration, onDurationChange]);

  useEffect(() => {
    if (onVideoRef) {
      onVideoRef(videoRef.current);
    }
    return () => {
      onVideoRef?.(null);
    };
  }, [onVideoRef]);

  // 竖屏检测：videoUrl 变化时重新检测
  useEffect(() => {
    if (videoRef.current && videoRef.current.videoWidth && videoRef.current.videoHeight) {
      setIsPortrait(videoRef.current.videoHeight > videoRef.current.videoWidth);
    }
  }, [videoUrl]);

  // 计算视频实际渲染区域（objectFit: contain 时视频不一定铺满容器）
  const getVideoRenderRect = () => {
    if (!videoRef.current || !videoContainerRef.current) return null;
    const container = videoContainerRef.current.getBoundingClientRect();
    const video = videoRef.current;
    const { videoWidth, videoHeight } = video;
    if (!videoWidth || !videoHeight) return null;
    const containerW = container.width;
    const containerH = container.height;
    const videoRatio = videoWidth / videoHeight;
    const containerRatio = containerW / containerH;
    let renderW, renderH, offsetX, offsetY;
    if (videoRatio > containerRatio) {
      // 横屏：视频宽度=容器宽度，高度按比例
      renderW = containerW;
      renderH = containerW / videoRatio;
      offsetX = 0;
      offsetY = (containerH - renderH) / 2;
    } else {
      // 竖屏：视频高度=容器高度，宽度按比例
      renderH = containerH;
      renderW = containerH * videoRatio;
      offsetX = (containerW - renderW) / 2;
      offsetY = 0;
    }
    return { renderW, renderH, offsetX, offsetY, containerW, containerH };
  };

  // 字幕层定位样式：根据视频实际渲染区域计算
  const getSubtitleOverlayStyle = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      position: "absolute",
      left: `calc(50% + ${subtitleStyle?.positionOffsetX || 0}px)`,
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
      base.left = `calc(${videoLeftPct + videoWidthPct / 2}% + ${subtitleStyle?.positionOffsetX || 0}px)`;
      base.width = isPortrait ? `${videoWidthPct * 0.92}%` : `${subtitleWidth}%`;
      base.maxWidth = `${videoWidthPct * 0.95}%`;
    } else {
      base.width = isPortrait ? "95%" : `${subtitleWidth}%`;
      base.maxWidth = isPortrait ? "95%" : "85%";
    }

    // 垂直位置
    if (subtitleStyle?.position === "top") {
      base.top = `${60 + (subtitleStyle?.positionOffsetY || 0)}px`;
    } else {
      base.bottom = `${60 + (subtitleStyle?.positionOffsetY || 0)}px`;
    }

    return base;
  };
  useEffect(() => {
    if (seekToTime !== undefined && seekToTime !== null && videoRef.current) {
      videoRef.current.currentTime = seekToTime;
    }
  }, [seekToTime]);

  const handleSubtitleDoubleClick = (subtitle: SubtitleSegment) => {
    if (!onSubtitleEdit) return;
    const field = subtitle.translatedText ? "translated" : "source";
    setEditingSubtitle(subtitle);
    setEditingField(field);
    setEditingText(field === "source" ? subtitle.sourceText : subtitle.translatedText || "");
  };

  const handleSaveSubtitleEdit = () => {
    if (editingSubtitle && onSubtitleEdit && editingText.trim()) {
      onSubtitleEdit(editingSubtitle, editingText.trim(), editingField);
    }
    setEditingSubtitle(null);
    setEditingText("");
  };

  const handleCancelSubtitleEdit = () => {
    setEditingSubtitle(null);
    setEditingText("");
  };

  const handleLogoDragStart = (e: React.MouseEvent) => {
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
  };

  const handleSubtitleDragStart = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsSubtitleDragging(true);
    subtitleDragStart.current = {
      x: e.clientX,
      y: e.clientY,
      offsetX: subtitleStyle?.positionOffsetX || 0,
      offsetY: subtitleStyle?.positionOffsetY || 0,
    };
  };

  const handleSubtitleResizeStart =
    (corner: "se" | "sw" | "ne" | "nw") => (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setIsSubtitleResizing(corner);
      subtitleResizeStart.current = {
        x: e.clientX,
        y: e.clientY,
        width: subtitleWidth,
      };
    };

  const handleLogoResizeStart = (corner: "se" | "sw" | "ne" | "nw") => (e: React.MouseEvent) => {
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
  };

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
        const rect = videoContainerRef.current.getBoundingClientRect();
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
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div
      style={{
        position: "relative",
        backgroundColor: "#000000",
        borderRadius: "12px",
        overflow: "hidden",
        marginBottom: "16px",
      }}
    >
      {/* 全屏按钮 */}
      <button
        onClick={playback.handleFullscreen}
        style={{
          position: "absolute",
          top: "8px",
          right: "8px",
          zIndex: 100,
          backgroundColor: "rgba(0, 0, 0, 0.6)",
          border: "1px solid rgba(255, 255, 255, 0.2)",
          borderRadius: "6px",
          padding: "6px 10px",
          color: "#ffffff",
          fontSize: "12px",
          cursor: "pointer",
          transition: "all 0.2s",
          display: "flex",
          alignItems: "center",
          gap: "4px",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = "rgba(6, 182, 212, 0.8)";
          e.currentTarget.style.borderColor = "#06b6d4";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = "rgba(0, 0, 0, 0.6)";
          e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.2)";
        }}
        title="全屏播放"
      >
        ⛶ 全屏
      </button>

      <div
        style={{ position: "relative", width: "100%", display: "flex", flexDirection: "column" }}
        ref={videoContainerRef}
      >
        <video
          ref={videoRef}
          src={videoUrl}
          style={{
            width: "100%",
            maxHeight: "400px",
            display: "block",
            objectFit: "contain",
            flex: 1,
          }}
          onTimeUpdate={playback.handleTimeUpdate}
          onLoadedMetadata={(e) => {
            // 竖屏检测：元数据加载完成后立即检测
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
            // 抛出自定义事件，让父组件（Workspace）可以触发兜底转码
            window.dispatchEvent(
              new CustomEvent("video:decode-error", {
                detail: { error: errorMsg, url: videoUrl },
              }),
            );
          }}
          onLoadedData={() => setVideoError(null)}
        />

        {/* 视频加载失败提示（HEVC 不兼容等） */}
        {videoError && (
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(0,0,0,0.85)",
              color: "#a1a1aa",
              gap: "12px",
              padding: "20px",
            }}
          >
            <div style={{ fontSize: "48px" }}>🎬</div>
            <div style={{ fontSize: "14px", textAlign: "center", color: "#fbbf24" }}>
              {videoError}
            </div>
            <div style={{ fontSize: "12px", textAlign: "center", color: "#71717a" }}>
              音频提取、转写、字幕编辑和导出功能不受影响
              <br />
              导出 MP4 时将自动转码为 H.264
            </div>
          </div>
        )}

        {/* 字幕叠加层 */}
        {subtitles && subtitles.length > 0 && (
          <div
            style={getSubtitleOverlayStyle()}
            onMouseEnter={(e) => {
              const handles = e.currentTarget.querySelectorAll("[data-resize-handle]");
              handles.forEach((h: Element) => {
                (h as HTMLDivElement).style.opacity = "1";
              });
            }}
            onMouseLeave={(e) => {
              if (!isSubtitleDragging && isSubtitleResizing === "none") {
                const handles = e.currentTarget.querySelectorAll("[data-resize-handle]");
                handles.forEach((h: Element) => {
                  (h as HTMLDivElement).style.opacity = "0";
                });
              }
            }}
          >
            {/* 字幕框 resize 手柄 */}
            {[
              {
                corner: "nw" as const,
                style: { left: "-5px", top: "-5px", cursor: "nwse-resize" },
              },
              {
                corner: "ne" as const,
                style: { right: "-5px", top: "-5px", cursor: "nesw-resize" },
              },
              {
                corner: "sw" as const,
                style: { left: "-5px", bottom: "-5px", cursor: "nesw-resize" },
              },
              {
                corner: "se" as const,
                style: { right: "-5px", bottom: "-5px", cursor: "nwse-resize" },
              },
            ].map(({ corner, style }) => (
              <div
                key={corner}
                data-resize-handle
                onMouseDown={handleSubtitleResizeStart(corner)}
                style={{
                  position: "absolute",
                  width: "12px",
                  height: "12px",
                  backgroundColor: "#06b6d4",
                  border: "2px solid #ffffff",
                  borderRadius: "50%",
                  zIndex: 15,
                  opacity: isSubtitleDragging || isSubtitleResizing !== "none" ? 1 : 0,
                  transition: "opacity 0.2s",
                  pointerEvents: "auto",
                  ...style,
                }}
              />
            ))}
            {(() => {
              const currentSubtitle = subtitles.find(
                (sub) =>
                  playback.currentTime >= sub.startTime && playback.currentTime <= sub.endTime,
              );
              if (currentSubtitle) {
                const displayText = currentSubtitle.translatedText || currentSubtitle.sourceText;
                const isEditing = editingSubtitle?.id === currentSubtitle.id;

                if (isEditing) {
                  return (
                    <div
                      style={{
                        backgroundColor: "rgba(0, 0, 0, 0.9)",
                        padding: "12px 16px",
                        borderRadius: "8px",
                        border: "2px solid #06b6d4",
                        display: "inline-block",
                        minWidth: "200px",
                        maxWidth: "400px",
                        pointerEvents: "auto", // 编辑态可交互
                      }}
                    >
                      <div style={{ fontSize: "10px", color: "#71717a", marginBottom: "6px" }}>
                        {editingField === "source" ? "✏️ 编辑原文" : "🌐 编辑译文"} - 双击保存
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
                        style={{
                          width: "100%",
                          padding: "8px",
                          backgroundColor: "#1a1a1e",
                          border: "1px solid #3a3a42",
                          borderRadius: "4px",
                          color: "#ffffff",
                          fontSize: `${subtitleStyle?.fontSize || 20}px`,
                          resize: "vertical",
                          minHeight: "60px",
                          outline: "none",
                          fontFamily: "inherit",
                          lineHeight: "1.5",
                        }}
                      />
                    </div>
                  );
                }

                return (
                  <div
                    onClick={() => onSubtitleClick?.(currentSubtitle)}
                    onDoubleClick={() => handleSubtitleDoubleClick(currentSubtitle)}
                    onMouseDown={handleSubtitleDragStart}
                    style={{
                      backgroundColor: subtitleStyle?.backgroundColor || "rgba(0, 0, 0, 0.7)",
                      padding: isPortrait ? "4px 6px" : "8px 16px",
                      borderRadius: "4px",
                      display: "inline-block",
                      maxWidth: "100%",
                      boxSizing: "border-box",
                      cursor: "pointer",
                      transition: "background-color 0.2s",
                      boxShadow: "0 2px 8px rgba(0,0,0,0.5)",
                      border: "1px solid transparent",
                      pointerEvents: "auto", // 字幕文字可交互（容器是 none）
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "#06b6d4";
                      e.currentTarget.style.backgroundColor = "rgba(30, 30, 30, 0.95)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = "transparent";
                      e.currentTarget.style.backgroundColor =
                        subtitleStyle?.backgroundColor || "rgba(0, 0, 0, 0.7)";
                    }}
                    title="单击选中 | 双击编辑"
                  >
                    {isPortrait ? (
                      // 竖屏模式：按逗号分条显示，每条一行
                      displayText
                        .split(/[,，]/)
                        .filter((t) => t.trim())
                        .map((line, i) => (
                          <p
                            key={i}
                            style={{
                              fontSize: `${Math.round((subtitleStyle?.fontSize || 20) * 0.65)}px`,
                              color: subtitleStyle?.color || "#FFFFFF",
                              margin: 0,
                              padding: "0 4px",
                              textShadow: "2px 2px 4px rgba(0,0,0,0.8)",
                              lineHeight: "1.5",
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-word",
                            }}
                          >
                            {line.trim()}
                          </p>
                        ))
                    ) : (
                      <p
                        style={{
                          fontSize: `${subtitleStyle?.fontSize || 20}px`,
                          color: subtitleStyle?.color || "#FFFFFF",
                          margin: 0,
                          textShadow: "2px 2px 4px rgba(0,0,0,0.8)",
                          lineHeight: "1.5",
                          whiteSpace: "normal",
                          wordBreak: "break-word",
                        }}
                      >
                        {displayText}
                      </p>
                    )}
                  </div>
                );
              }
              return null;
            })()}
          </div>
        )}

        {/* LOGO 遮挡层 - 直接在视频上 */}
        {logoOverlay?.enabled && logoOverlay.imageUrl && (
          <div
            style={{
              position: "absolute",
              left: `${logoOverlay.x}%`,
              top: `${logoOverlay.y}%`,
              width: `${logoOverlay.width}%`,
              height: `${logoOverlay.height}%`,
              opacity: logoOverlay.opacity,
              zIndex: 20,
              cursor: isLogoDragging ? "grabbing" : "grab",
              border: isLogoDragging ? "2px solid #06b6d4" : "2px solid transparent",
              boxSizing: "border-box",
              transition: isLogoDragging ? "none" : "border-color 0.15s",
            }}
            onMouseDown={handleLogoDragStart}
          >
            <img
              src={logoOverlay.imageUrl}
              alt="Logo overlay"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain" as any,
                pointerEvents: "none",
                userSelect: "none",
              }}
              draggable={false}
            />

            {/* 调整手柄 */}
            {[
              { corner: "nw", style: { left: "-4px", top: "-4px", cursor: "nwse-resize" } },
              { corner: "ne", style: { right: "-4px", top: "-4px", cursor: "nesw-resize" } },
              { corner: "sw", style: { left: "-4px", bottom: "-4px", cursor: "nesw-resize" } },
              { corner: "se", style: { right: "-4px", bottom: "-4px", cursor: "nwse-resize" } },
            ].map(({ corner, style }) => (
              <div
                key={corner}
                style={{
                  position: "absolute",
                  width: "10px",
                  height: "10px",
                  backgroundColor: "#06b6d4",
                  border: "2px solid #ffffff",
                  borderRadius: "2px",
                  zIndex: 25,
                  ...style,
                }}
                onMouseDown={handleLogoResizeStart(corner as "se" | "sw" | "ne" | "nw")}
              />
            ))}
          </div>
        )}
      </div>

      {/* 播放控制条 - 固定在视频底部 */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "12px 16px",
          background:
            "linear-gradient(to top, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.4) 60%, transparent 100%)",
          zIndex: 100,
        }}
      >
        <button
          onClick={handlePlayPause}
          style={{
            ...buttonPrimaryStyle,
            width: "40px",
            height: "40px",
            padding: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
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
          style={{
            ...buttonSecondaryStyle,
            width: "40px",
            height: "40px",
            padding: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          title="全屏播放"
        >
          <svg width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
            <path d="M1.5 1a.5.5 0 0 0-.5.5v4a.5.5 0 0 0 1 0v-4A.5.5 0 0 0 1.5 1zm10 0a.5.5 0 0 0-.5.5v4a.5.5 0 0 0 1 0v-4a.5.5 0 0 0-.5-.5zM1 9.5a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5zm9 0a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5z" />
            <path d="M7.5 3a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 .5.5v4a.5.5 0 0 1-1 0V4h-3a.5.5 0 0 1-.5-.5zM3 7.5a.5.5 0 0 1 .5-.5v3h3a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5v-3a.5.5 0 0 1 0-.5z" />
          </svg>
        </button>

        <span style={{ fontSize: "13px", color: "#a1a1aa", minWidth: "80px" }}>
          {formatTimeDisplay(playback.currentTime)} / {formatTimeDisplay(playback.duration)}
        </span>

        <input
          type="range"
          min="0"
          max={playback.duration || 100}
          value={playback.currentTime}
          onChange={(e) => playback.handleSeek(parseFloat(e.target.value), onTimeUpdate)}
          style={{
            flex: 1,
            height: "6px",
            borderRadius: "3px",
            outline: "none",
            WebkitAppearance: "none",
            cursor: "pointer",
            background: `linear-gradient(to right, #06b6d4 ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%, #3a3a42 ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%)`,
          }}
        />

        <select
          value={playback.playbackRate}
          onChange={(e) => playback.handlePlaybackRateChange(parseFloat(e.target.value))}
          style={{
            padding: "6px 8px",
            backgroundColor: "#25252b",
            border: "1px solid #3a3a42",
            borderRadius: "6px",
            color: "#d4d4d8",
            fontSize: "12px",
            outline: "none",
            minWidth: "70px",
          }}
        >
          <option value="0.5">0.5x</option>
          <option value="0.75">0.75x</option>
          <option value="1.0">1.0x</option>
          <option value="1.25">1.25x</option>
          <option value="1.5">1.5x</option>
          <option value="1.75">1.75x</option>
          <option value="2.0">2.0x</option>
        </select>

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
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
            style={{
              width: "80px",
              height: "4px",
              backgroundColor: "#2a2a2e",
              borderRadius: "2px",
              outline: "none",
              WebkitAppearance: "none",
            }}
          />
        </div>
      </div>
    </div>
  );
}

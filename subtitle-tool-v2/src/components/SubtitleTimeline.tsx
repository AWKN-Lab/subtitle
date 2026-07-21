import { useState } from "react";
import { SubtitleSegment } from "../types";

interface SubtitleTimelineProps {
  subtitles: SubtitleSegment[];
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  onSubtitleTimeChange?: (id: string, field: "startTime" | "endTime", time: number) => void;
}

export function SubtitleTimeline({
  subtitles,
  currentTime,
  duration,
  onSeek,
  onSubtitleTimeChange,
}: SubtitleTimelineProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draggingField, setDraggingField] = useState<"startTime" | "endTime" | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const timelineWidth = 100; // 百分比

  const getSubtitlePosition = (time: number) => {
    if (duration === 0) return 0;
    return (time / duration) * timelineWidth;
  };

  const getTimeFromPosition = (positionPercent: number) => {
    return (positionPercent / 100) * duration;
  };

  const handleDragStart = (
    e: React.MouseEvent,
    subtitle: SubtitleSegment,
    field: "startTime" | "endTime",
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setDraggingId(subtitle.id);
    setDraggingField(field);

    const timeline = e.currentTarget.parentElement;
    if (!timeline) return;

    const handleDrag = (dragEvent: MouseEvent) => {
      const rect = timeline.getBoundingClientRect();
      const x = dragEvent.clientX - rect.left;
      const positionPercent = (x / rect.width) * 100;
      const newTime = getTimeFromPosition(positionPercent);

      if (onSubtitleTimeChange) {
        onSubtitleTimeChange(subtitle.id, field, Math.max(0, Math.min(newTime, duration)));
      }
    };

    const handleDragEnd = () => {
      document.removeEventListener("mousemove", handleDrag);
      document.removeEventListener("mouseup", handleDragEnd);
      setDraggingId(null);
      setDraggingField(null);
    };

    document.addEventListener("mousemove", handleDrag);
    document.addEventListener("mouseup", handleDragEnd);
  };

  return (
    <div style={{ marginBottom: "16px" }}>
      {/* 时间轴主体 */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "4px",
          backgroundColor: "#2a2a2e",
          borderRadius: "2px",
          cursor: "pointer",
        }}
      >
        {/* 进度条 */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            height: "100%",
            width: `${getSubtitlePosition(currentTime)}%`,
            background: "linear-gradient(90deg, #06b6d4 0%, #3b82f6 100%)",
            borderRadius: "2px",
          }}
        />

        {/* 当前时间指示器 */}
        <div
          style={{
            position: "absolute",
            top: "-6px",
            left: `${getSubtitlePosition(currentTime)}%`,
            width: "16px",
            height: "16px",
            backgroundColor: "#3b82f6",
            borderRadius: "50%",
            transform: "translateX(-50%)",
          }}
        />

        {/* 字幕标记 */}
        {subtitles.map((subtitle) => {
          const startPosition = getSubtitlePosition(subtitle.startTime);
          const endPosition = getSubtitlePosition(subtitle.endTime);
          const width = endPosition - startPosition;
          const isActive = currentTime >= subtitle.startTime && currentTime <= subtitle.endTime;
          const isHovered = hoveredId === subtitle.id;
          const isDragging = draggingId === subtitle.id;

          return (
            <div
              key={subtitle.id}
              style={{
                position: "absolute",
                top: isDragging || isHovered ? "-25%" : "0",
                left: `${startPosition}%`,
                width: `${width}%`,
                height: isDragging || isHovered ? "150%" : "100%",
                backgroundColor: isActive
                  ? "rgba(6, 182, 212, 0.6)"
                  : isDragging
                    ? "rgba(168, 85, 247, 0.6)"
                    : isHovered
                      ? "rgba(6, 182, 212, 0.4)"
                      : "rgba(6, 182, 212, 0.25)",
                borderRadius: "2px",
                cursor: "pointer",
                transition: isDragging ? "none" : "background-color 0.15s, height 0.15s, top 0.15s",
              }}
              onClick={() => onSeek(subtitle.startTime)}
              onMouseEnter={() => setHoveredId(subtitle.id)}
              onMouseLeave={() => setHoveredId(null)}
              title={`${Math.floor(subtitle.startTime / 60)}:${(subtitle.startTime % 60).toString().padStart(2, "0")} - ${subtitle.sourceText}`}
            >
              {/* 左侧拖拽手柄 */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: isDragging && draggingField === "startTime" ? "10px" : "8px",
                  height: "100%",
                  backgroundColor:
                    isDragging && draggingField === "startTime"
                      ? "#a855f7"
                      : "rgba(255, 255, 255, 0.5)",
                  cursor: "ew-resize",
                  borderRadius: "2px 0 0 2px",
                  transition: "width 0.1s, background-color 0.15s",
                }}
                onMouseDown={(e) => handleDragStart(e, subtitle, "startTime")}
                title="拖动调整开始时间"
              />
              {/* 右侧拖拽手柄 */}
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: 0,
                  width: isDragging && draggingField === "endTime" ? "10px" : "8px",
                  height: "100%",
                  backgroundColor:
                    isDragging && draggingField === "endTime"
                      ? "#a855f7"
                      : "rgba(255, 255, 255, 0.5)",
                  cursor: "ew-resize",
                  borderRadius: "0 2px 2px 0",
                  transition: "width 0.1s, background-color 0.15s",
                }}
                onMouseDown={(e) => handleDragStart(e, subtitle, "endTime")}
                title="拖动调整结束时间"
              />
            </div>
          );
        })}

        {/* 点击区域 */}
        <div
          style={{
            position: "absolute",
            top: "-10px",
            left: 0,
            width: "100%",
            height: "24px",
            cursor: "pointer",
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const clickPosition = (clickX / rect.width) * 100;
            const seekTime = (clickPosition / 100) * duration;
            onSeek(seekTime);
          }}
        />
      </div>
    </div>
  );
}

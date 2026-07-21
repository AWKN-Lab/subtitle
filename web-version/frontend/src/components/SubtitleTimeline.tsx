import { useState } from "react";
import { SubtitleSegment } from "../types";

interface SubtitleTimelineProps {
  subtitles: SubtitleSegment[];
  duration: number;
  currentTime: number;
  onSeek?: (time: number) => void;
  onSubtitleTimeChange?: (id: string, field: "startTime" | "endTime", time: number) => void;
}

export default function SubtitleTimeline({
  subtitles,
  duration,
  currentTime,
  onSeek,
  onSubtitleTimeChange,
}: SubtitleTimelineProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draggingField, setDraggingField] = useState<"startTime" | "endTime" | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (duration <= 0 || subtitles.length === 0) {
    return (
      <div className="h-12 bg-gray-50 rounded flex items-center justify-center text-xs text-gray-400">
        时间轴（转写后显示）
      </div>
    );
  }

  const toPercent = (time: number) => (duration > 0 ? (time / duration) * 100 : 0);
  const toTime = (pct: number) => (pct / 100) * duration;

  const handleDragStart = (
    e: React.MouseEvent,
    subtitle: SubtitleSegment,
    field: "startTime" | "endTime",
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setDraggingId(subtitle.id);
    setDraggingField(field);

    const timeline = (e.currentTarget as HTMLElement).closest("[data-timeline]");
    if (!timeline) return;

    const handleDrag = (dragEvent: MouseEvent) => {
      const rect = timeline.getBoundingClientRect();
      const x = dragEvent.clientX - rect.left;
      const pct = (x / rect.width) * 100;
      const newTime = toTime(pct);
      onSubtitleTimeChange?.(subtitle.id, field, Math.max(0, Math.min(newTime, duration)));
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

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const ratio = x / rect.width;
    onSeek?.(ratio * duration);
  };

  return (
    <div data-timeline className="relative">
      <div
        className="relative h-10 bg-gray-100 rounded cursor-pointer overflow-hidden"
        onClick={handleTimelineClick}
      >
        {subtitles.map((sub) => {
          const left = toPercent(sub.startTime);
          const width = toPercent(sub.endTime) - left;
          const isActive = currentTime >= sub.startTime && currentTime <= sub.endTime;
          const isHovered = hoveredId === sub.id;
          const isDragging = draggingId === sub.id;

          return (
            <div
              key={sub.id}
              className={`absolute rounded-sm transition-colors ${
                isActive
                  ? "bg-cyan-500"
                  : isDragging
                    ? "bg-purple-400"
                    : isHovered
                      ? "bg-blue-400"
                      : "bg-blue-300 hover:bg-blue-400"
              }`}
              style={{
                left: `${left}%`,
                width: `${Math.max(width, 0.3)}%`,
                top: isDragging || isHovered ? 2 : 4,
                height: isDragging || isHovered ? "calc(100% - 4px)" : "calc(100% - 8px)",
                transition: isDragging ? "none" : undefined,
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSeek?.(sub.startTime);
              }}
              onMouseEnter={() => setHoveredId(sub.id)}
              onMouseLeave={() => setHoveredId(null)}
              title={`${formatSubTime(sub.startTime)} - ${sub.sourceText}`}
            >
              {onSubtitleTimeChange && (
                <>
                  <div
                    className={`absolute left-0 top-0 h-full rounded-l-sm cursor-ew-resize ${
                      isDragging && draggingField === "startTime"
                        ? "w-2.5 bg-purple-600"
                        : "w-1.5 bg-white/50"
                    }`}
                    onMouseDown={(e) => handleDragStart(e, sub, "startTime")}
                  />
                  <div
                    className={`absolute right-0 top-0 h-full rounded-r-sm cursor-ew-resize ${
                      isDragging && draggingField === "endTime"
                        ? "w-2.5 bg-purple-600"
                        : "w-1.5 bg-white/50"
                    }`}
                    onMouseDown={(e) => handleDragStart(e, sub, "endTime")}
                  />
                </>
              )}
            </div>
          );
        })}

        <div
          className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-10 pointer-events-none"
          style={{ left: `${toPercent(currentTime)}%` }}
        />
      </div>

      {draggingId && (
        <div className="text-xs text-purple-600 mt-1 text-center">
          拖拽调整时间轴中...
        </div>
      )}
    </div>
  );
}

function formatSubTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

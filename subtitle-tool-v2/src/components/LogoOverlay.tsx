import { useState, useEffect, useRef } from "react";
import { LogoOverlayConfig } from "../types";

interface LogoOverlayProps {
  config: LogoOverlayConfig;
  onChange: (config: LogoOverlayConfig) => void;
}

export function LogoOverlay({ config, onChange }: LogoOverlayProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState<"none" | "se" | "sw" | "ne" | "nw">("none");
  const dragStartRef = useRef({ x: 0, y: 0, configX: 0, configY: 0, configW: 0, configH: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // 验证图片格式
    const validImageTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    if (!validImageTypes.includes(file.type)) {
      alert("请上传 PNG、JPG 或 WebP 格式的图片");
      return;
    }

    const imageUrl = URL.createObjectURL(file);
    onChange({
      ...config,
      enabled: true,
      imageUrl,
      imageName: file.name,
    });
  };

  const handleDragStart = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      configX: config.x,
      configY: config.y,
      configW: config.width,
      configH: config.height,
    };
  };

  const handleResizeStart = (corner: "se" | "sw" | "ne" | "nw") => (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsResizing(corner);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      configX: config.x,
      configY: config.y,
      configW: config.width,
      configH: config.height,
    };
  };

  // 全局鼠标移动处理
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();

      if (isDragging) {
        const deltaX = ((e.clientX - dragStartRef.current.x) / rect.width) * 100;
        const deltaY = ((e.clientY - dragStartRef.current.y) / rect.height) * 100;

        let newX = dragStartRef.current.configX + deltaX;
        let newY = dragStartRef.current.configY + deltaY;

        // 边界检查
        newX = Math.max(0, Math.min(100 - config.width, newX));
        newY = Math.max(0, Math.min(100 - config.height, newY));

        onChange({ ...config, x: newX, y: newY });
      }

      if (isResizing !== "none") {
        const deltaX = ((e.clientX - dragStartRef.current.x) / rect.width) * 100;
        const deltaY = ((e.clientY - dragStartRef.current.y) / rect.height) * 100;

        let newWidth = config.width;
        let newHeight = config.height;
        let newX = config.x;
        let newY = config.y;

        switch (isResizing) {
          case "se": // 右下角
            newWidth = Math.max(5, Math.min(100 - config.x, dragStartRef.current.configW + deltaX));
            newHeight = Math.max(
              5,
              Math.min(100 - config.y, dragStartRef.current.configH + deltaY),
            );
            break;
          case "sw": // 左下角
            newWidth = Math.max(5, Math.min(100, dragStartRef.current.configW - deltaX));
            newHeight = Math.max(
              5,
              Math.min(100 - config.y, dragStartRef.current.configH + deltaY),
            );
            newX = Math.max(
              0,
              Math.min(
                config.x + deltaX,
                dragStartRef.current.configX + dragStartRef.current.configW - 5,
              ),
            );
            break;
          case "ne": // 右上角
            newWidth = Math.max(5, Math.min(100 - config.x, dragStartRef.current.configW + deltaX));
            newHeight = Math.max(5, Math.min(100, dragStartRef.current.configH - deltaY));
            newY = Math.max(
              0,
              Math.min(
                config.y + deltaY,
                dragStartRef.current.configY + dragStartRef.current.configH - 5,
              ),
            );
            break;
          case "nw": // 左上角
            newWidth = Math.max(5, Math.min(100, dragStartRef.current.configW - deltaX));
            newHeight = Math.max(5, Math.min(100, dragStartRef.current.configH - deltaY));
            newX = Math.max(
              0,
              Math.min(
                config.x + deltaX,
                dragStartRef.current.configX + dragStartRef.current.configW - 5,
              ),
            );
            newY = Math.max(
              0,
              Math.min(
                config.y + deltaY,
                dragStartRef.current.configY + dragStartRef.current.configH - 5,
              ),
            );
            break;
        }

        onChange({ ...config, x: newX, y: newY, width: newWidth, height: newHeight });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing("none");
    };

    if (isDragging || isResizing !== "none") {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, isResizing, config, onChange]);

  if (!config.enabled || !config.imageUrl) {
    return (
      <div style={{ padding: "16px" }}>
        <label
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "24px",
            border: "2px dashed #3a3a42",
            borderRadius: "12px",
            cursor: "pointer",
            transition: "all 0.2s",
            backgroundColor: "#1a1a1e",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = "#06b6d4";
            e.currentTarget.style.backgroundColor = "#2a2a2e";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = "#3a3a42";
            e.currentTarget.style.backgroundColor = "#1a1a1e";
          }}
        >
          <span style={{ fontSize: "32px", marginBottom: "8px" }}>🖼️</span>
          <span style={{ fontSize: "14px", color: "#d4d4d8", marginBottom: "4px" }}>
            导入遮挡图片
          </span>
          <span style={{ fontSize: "12px", color: "#71717a" }}>
            支持 PNG（透明背景）、JPG、WebP
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp"
            onChange={handleImageUpload}
            style={{ display: "none" }}
          />
        </label>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px" }}>
      {/* 图片信息 */}
      <div style={{ marginBottom: "12px" }}>
        <div style={{ fontSize: "13px", color: "#d4d4d8", marginBottom: "4px" }}>
          🖼️ {config.imageName}
        </div>
        <div style={{ fontSize: "11px", color: "#71717a" }}>拖动调整位置，拖动四角调整大小</div>
      </div>

      {/* 视频预览区域（用于编辑） */}
      <div
        ref={containerRef}
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16/9",
          backgroundColor: "#000000",
          borderRadius: "8px",
          overflow: "hidden",
          marginBottom: "16px",
        }}
      >
        {/* 模拟视频背景 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#3a3a42",
            fontSize: "48px",
          }}
        >
          🎬
        </div>

        {/* LOGO 遮挡层 */}
        <div
          style={{
            position: "absolute",
            left: `${config.x}%`,
            top: `${config.y}%`,
            width: `${config.width}%`,
            height: `${config.height}%`,
            cursor: isDragging ? "grabbing" : "grab",
            opacity: config.opacity,
          }}
          onMouseDown={handleDragStart}
        >
          <img
            src={config.imageUrl}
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
          {/* 左上角 */}
          <div
            style={{
              position: "absolute",
              left: "-4px",
              top: "-4px",
              width: "8px",
              height: "8px",
              backgroundColor: "#06b6d4",
              border: "1px solid #ffffff",
              borderRadius: "2px",
              cursor: "nwse-resize",
              zIndex: 10,
            }}
            onMouseDown={handleResizeStart("nw")}
          />
          {/* 右上角 */}
          <div
            style={{
              position: "absolute",
              right: "-4px",
              top: "-4px",
              width: "8px",
              height: "8px",
              backgroundColor: "#06b6d4",
              border: "1px solid #ffffff",
              borderRadius: "2px",
              cursor: "nesw-resize",
              zIndex: 10,
            }}
            onMouseDown={handleResizeStart("ne")}
          />
          {/* 左下角 */}
          <div
            style={{
              position: "absolute",
              left: "-4px",
              bottom: "-4px",
              width: "8px",
              height: "8px",
              backgroundColor: "#06b6d4",
              border: "1px solid #ffffff",
              borderRadius: "2px",
              cursor: "nesw-resize",
              zIndex: 10,
            }}
            onMouseDown={handleResizeStart("sw")}
          />
          {/* 右下角 */}
          <div
            style={{
              position: "absolute",
              right: "-4px",
              bottom: "-4px",
              width: "8px",
              height: "8px",
              backgroundColor: "#06b6d4",
              border: "1px solid #ffffff",
              borderRadius: "2px",
              cursor: "nwse-resize",
              zIndex: 10,
            }}
            onMouseDown={handleResizeStart("se")}
          />
        </div>
      </div>

      {/* 控制面板 */}
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {/* 位置 X */}
        <div>
          <div style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "4px" }}>
            水平位置：{config.x.toFixed(1)}%
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="0.5"
            value={config.x}
            onChange={(e) => onChange({ ...config, x: parseFloat(e.target.value) })}
            style={{
              width: "100%",
              height: "4px",
              backgroundColor: "#2a2a2e",
              borderRadius: "2px",
              outline: "none",
              WebkitAppearance: "none",
            }}
          />
        </div>

        {/* 位置 Y */}
        <div>
          <div style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "4px" }}>
            垂直位置：{config.y.toFixed(1)}%
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="0.5"
            value={config.y}
            onChange={(e) => onChange({ ...config, y: parseFloat(e.target.value) })}
            style={{
              width: "100%",
              height: "4px",
              backgroundColor: "#2a2a2e",
              borderRadius: "2px",
              outline: "none",
              WebkitAppearance: "none",
            }}
          />
        </div>

        {/* 宽度 */}
        <div>
          <div style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "4px" }}>
            宽度：{config.width.toFixed(1)}%
          </div>
          <input
            type="range"
            min="1"
            max="100"
            step="0.5"
            value={config.width}
            onChange={(e) => onChange({ ...config, width: parseFloat(e.target.value) })}
            style={{
              width: "100%",
              height: "4px",
              backgroundColor: "#2a2a2e",
              borderRadius: "2px",
              outline: "none",
              WebkitAppearance: "none",
            }}
          />
        </div>

        {/* 高度 */}
        <div>
          <div style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "4px" }}>
            高度：{config.height.toFixed(1)}%
          </div>
          <input
            type="range"
            min="1"
            max="100"
            step="0.5"
            value={config.height}
            onChange={(e) => onChange({ ...config, height: parseFloat(e.target.value) })}
            style={{
              width: "100%",
              height: "4px",
              backgroundColor: "#2a2a2e",
              borderRadius: "2px",
              outline: "none",
              WebkitAppearance: "none",
            }}
          />
        </div>

        {/* 透明度 */}
        <div>
          <div style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "4px" }}>
            透明度：{(config.opacity * 100).toFixed(0)}%
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={config.opacity}
            onChange={(e) => onChange({ ...config, opacity: parseFloat(e.target.value) })}
            style={{
              width: "100%",
              height: "4px",
              backgroundColor: "#2a2a2e",
              borderRadius: "2px",
              outline: "none",
              WebkitAppearance: "none",
            }}
          />
        </div>
      </div>

      {/* 操作按钮 */}
      <div style={{ display: "flex", gap: "8px", marginTop: "16px" }}>
        <button
          onClick={() => onChange({ ...config, opacity: config.opacity === 0 ? 1 : 0 })}
          style={{
            flex: 1,
            padding: "8px",
            backgroundColor: config.opacity === 0 ? "#06b6d4" : "#25252b",
            color: config.opacity === 0 ? "#ffffff" : "#d4d4d8",
            border: "1px solid #3a3a42",
            borderRadius: "6px",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          {config.opacity === 0 ? "👁️ 显示" : "🙈 隐藏"}
        </button>
        <button
          onClick={() =>
            onChange({
              ...config,
              x: 50 - config.width / 2,
              y: 50 - config.height / 2,
            })
          }
          style={{
            flex: 1,
            padding: "8px",
            backgroundColor: "#25252b",
            color: "#d4d4d8",
            border: "1px solid #3a3a42",
            borderRadius: "6px",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          📍 居中
        </button>
        <button
          onClick={async () => {
            let confirmed = false;
            if (window.__TAURI__) {
              try {
                const { confirm } = await import("@tauri-apps/plugin-dialog");
                confirmed = await confirm("确定要移除遮挡图片吗？", {
                  title: "移除确认",
                  okLabel: "确定",
                  cancelLabel: "取消",
                });
              } catch (error) {
                console.warn("Tauri dialog API 不可用，使用浏览器 confirm:", error);
                confirmed = confirm("确定要移除遮挡图片吗？");
              }
            } else {
              confirmed = confirm("确定要移除遮挡图片吗？");
            }
            if (confirmed) {
              onChange({
                enabled: false,
                imageUrl: undefined,
                imageName: undefined,
                x: 5,
                y: 5,
                width: 15,
                height: 10,
                opacity: 1,
              });
            }
          }}
          style={{
            flex: 1,
            padding: "8px",
            backgroundColor: "#25252b",
            color: "#ef4444",
            border: "1px solid #3a3a42",
            borderRadius: "6px",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          🗑️ 移除
        </button>
      </div>
    </div>
  );
}

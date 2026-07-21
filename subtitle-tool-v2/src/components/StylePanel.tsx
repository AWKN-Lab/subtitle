import { useState, useRef, useEffect } from "react";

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

interface StylePanelProps {
  subtitleStyle: SubtitleStyle;
  onStyleChange: (style: SubtitleStyle) => void;
  videoRef?: React.RefObject<HTMLVideoElement>;
}

export function StylePanel({ subtitleStyle, onStyleChange, videoRef }: StylePanelProps) {
  const [isPickingColor, setIsPickingColor] = useState(false);
  const [pickingTarget, setPickingTarget] = useState<"text" | "background">("text");
  const pickCanvasRef = useRef<HTMLCanvasElement>(null);
  const [customColor, setCustomColor] = useState(subtitleStyle.color);

  const handleStartPick = (target: "text" | "background") => {
    if (!videoRef?.current) {
      alert("视频未加载，无法吸取颜色");
      return;
    }
    setPickingTarget(target);
    setIsPickingColor(true);
  };

  useEffect(() => {
    if (!isPickingColor || !videoRef?.current) return;

    const video = videoRef.current;
    const handleClick = (e: MouseEvent) => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(video, 0, 0);
      const rect = video.getBoundingClientRect();
      const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
      const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      const color = `#${pixel[0].toString(16).padStart(2, "0")}${pixel[1].toString(16).padStart(2, "0")}${pixel[2].toString(16).padStart(2, "0")}`;

      if (pickingTarget === "text") {
        onStyleChange({ ...subtitleStyle, color });
        setCustomColor(color);
      } else {
        const rgbColor = `rgb(${pixel[0]}, ${pixel[1]}, ${pixel[2]})`;
        onStyleChange({
          ...subtitleStyle,
          backgroundColor: rgbColor.replace("rgb", "rgba").replace(")", ", 0.7)"),
        });
      }
      setIsPickingColor(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsPickingColor(false);
    };

    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    document.body.style.cursor = "crosshair";

    return () => {
      document.removeEventListener("click", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.cursor = "";
    };
  }, [isPickingColor, videoRef, pickingTarget, subtitleStyle, onStyleChange]);

  return (
    <div style={panelStyle}>
      <h3 style={{ fontSize: "14px", fontWeight: "600", color: "#ffffff", marginBottom: "16px" }}>
        字幕样式
      </h3>

      {isPickingColor && (
        <div
          style={{
            backgroundColor: "rgba(6, 182, 212, 0.15)",
            border: "1px solid #06b6d4",
            borderRadius: "8px",
            padding: "12px",
            marginBottom: "12px",
            fontSize: "12px",
            color: "#06b6d4",
          }}
        >
          🎯 吸取颜色模式 - 点击视频画面任意位置选取颜色，按 Esc 取消
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <label
            style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "6px" }}
          >
            字号
          </label>
          <select
            value={subtitleStyle.fontSize}
            onChange={(e) =>
              onStyleChange({ ...subtitleStyle, fontSize: parseInt(e.target.value) })
            }
            style={selectStyle}
          >
            <option value="16">16px</option>
            <option value="18">18px</option>
            <option value="20">20px</option>
            <option value="24">24px</option>
            <option value="28">28px</option>
            <option value="32">32px</option>
          </select>
        </div>

        <div>
          <label
            style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "6px" }}
          >
            字幕宽度
          </label>
          <input
            type="range"
            min="20"
            max="100"
            value={subtitleStyle.width ?? 85}
            onChange={(e) => onStyleChange({ ...subtitleStyle, width: parseInt(e.target.value) })}
            style={{ width: "100%", cursor: "pointer" }}
          />
          <div
            style={{ fontSize: "11px", color: "#71717a", marginTop: "4px", textAlign: "center" }}
          >
            {subtitleStyle.width ?? 85}%
          </div>
        </div>

        <div>
          <label
            style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "6px" }}
          >
            文字颜色
          </label>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <div style={{ position: "relative", flex: 1 }}>
              <select
                value={customColor}
                onChange={(e) => {
                  setCustomColor(e.target.value);
                  onStyleChange({ ...subtitleStyle, color: e.target.value });
                }}
                style={{ ...selectStyle, paddingRight: "30px" }}
              >
                <option value="#FFFFFF">白色</option>
                <option value="#000000">黑色</option>
                <option value="#06b6d4">青色</option>
                <option value="#3b82f6">蓝色</option>
                <option value="#10b981">绿色</option>
                <option value="#f59e0b">黄色</option>
                <option value="#ef4444">红色</option>
              </select>
              <input
                type="color"
                value={customColor}
                onChange={(e) => {
                  setCustomColor(e.target.value);
                  onStyleChange({ ...subtitleStyle, color: e.target.value });
                }}
                style={{
                  position: "absolute",
                  right: "6px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: "20px",
                  height: "20px",
                  padding: 0,
                  border: "none",
                  background: "none",
                  cursor: "pointer",
                }}
              />
            </div>
            <button
              onClick={() => handleStartPick("text")}
              disabled={!videoRef?.current}
              style={{
                padding: "8px 10px",
                backgroundColor: "#25252b",
                border: "1px solid #3a3a42",
                borderRadius: "6px",
                color: "#06b6d4",
                fontSize: "12px",
                cursor: videoRef?.current ? "pointer" : "not-allowed",
                opacity: videoRef?.current ? 1 : 0.5,
              }}
              title="从视频画面吸取文字颜色"
            >
              💉 吸管
            </button>
          </div>
        </div>

        <div>
          <label
            style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "6px" }}
          >
            背景颜色
          </label>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {/* 快捷色块按钮 */}
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {[
                { label: "白色", bg: "rgba(255,255,255,1)", textColor: "#000" },
                { label: "黑色", bg: "rgba(0,0,0,1)", textColor: "#fff" },
                { label: "蓝色", bg: "rgba(0,0,255,1)", textColor: "#fff" },
              ].map(({ label, bg, textColor }) => (
                <button
                  key={label}
                  onClick={() => onStyleChange({ ...subtitleStyle, backgroundColor: bg })}
                  style={{
                    flex: 1,
                    minWidth: "60px",
                    padding: "8px 6px",
                    backgroundColor: bg,
                    border:
                      subtitleStyle.backgroundColor === bg
                        ? "2px solid #06b6d4"
                        : "1px solid #3a3a42",
                    borderRadius: "6px",
                    color: textColor,
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.15s",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {/* 原有透明度选择 */}
            <select
              value={subtitleStyle.backgroundColor}
              onChange={(e) => onStyleChange({ ...subtitleStyle, backgroundColor: e.target.value })}
              style={{ ...selectStyle }}
            >
              <option value="rgba(0, 0, 0, 0.7)">黑色 70%</option>
              <option value="rgba(0, 0, 0, 0.5)">黑色 50%</option>
              <option value="rgba(0, 0, 0, 0.3)">黑色 30%</option>
              <option value="rgba(0, 0, 0, 0.9)">黑色 90%</option>
              <option value="rgba(6, 182, 212, 0.7)">青色 70%</option>
              <option value="rgba(59, 130, 246, 0.7)">蓝色 70%</option>
              <option value="transparent">透明</option>
            </select>
          </div>
        </div>

        <div>
          <label
            style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "6px" }}
          >
            字幕位置（上下）
          </label>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              onClick={() =>
                onStyleChange({ ...subtitleStyle, position: "top", positionOffsetY: 0 })
              }
              style={{
                flex: 1,
                padding: "8px",
                backgroundColor: subtitleStyle.position === "top" ? "#06b6d4" : "#25252b",
                border:
                  subtitleStyle.position === "top" ? "1px solid #06b6d4" : "1px solid #3a3a42",
                borderRadius: "6px",
                color: subtitleStyle.position === "top" ? "#000" : "#d4d4d8",
                fontSize: "12px",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              ⬆️ 顶部
            </button>
            <button
              onClick={() =>
                onStyleChange({ ...subtitleStyle, position: "bottom", positionOffsetY: 0 })
              }
              style={{
                flex: 1,
                padding: "8px",
                backgroundColor: subtitleStyle.position === "bottom" ? "#06b6d4" : "#25252b",
                border:
                  subtitleStyle.position === "bottom" ? "1px solid #06b6d4" : "1px solid #3a3a42",
                borderRadius: "6px",
                color: subtitleStyle.position === "bottom" ? "#000" : "#d4d4d8",
                fontSize: "12px",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              ⬇️ 底部
            </button>
          </div>
          {/* 微调滑块 */}
          <div style={{ marginTop: "8px" }}>
            <input
              type="range"
              min="-100"
              max="100"
              value={subtitleStyle.positionOffsetY}
              onChange={(e) =>
                onStyleChange({ ...subtitleStyle, positionOffsetY: parseInt(e.target.value) })
              }
              style={{ width: "100%", cursor: "pointer" }}
            />
            <div
              style={{ fontSize: "11px", color: "#71717a", marginTop: "4px", textAlign: "center" }}
            >
              {subtitleStyle.positionOffsetY > 0
                ? `向${subtitleStyle.position === "top" ? "下" : "下"}调 ${subtitleStyle.positionOffsetY}px`
                : subtitleStyle.positionOffsetY < 0
                  ? `向${subtitleStyle.position === "top" ? "上" : "上"}调 ${Math.abs(subtitleStyle.positionOffsetY)}px`
                  : "微调"}
            </div>
          </div>
        </div>

        <div>
          <label
            style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "6px" }}
          >
            字幕位置（左右）
          </label>
          <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
            {[
              { label: "⬅️ 左偏", value: -50 },
              { label: "➡️ 右偏", value: 50 },
            ].map(({ label, value }) => (
              <button
                key={label}
                onClick={() => onStyleChange({ ...subtitleStyle, positionOffsetX: value })}
                style={{
                  flex: 1,
                  padding: "8px",
                  backgroundColor: subtitleStyle.positionOffsetX === value ? "#06b6d4" : "#25252b",
                  border:
                    subtitleStyle.positionOffsetX === value
                      ? "1px solid #06b6d4"
                      : "1px solid #3a3a42",
                  borderRadius: "6px",
                  color: subtitleStyle.positionOffsetX === value ? "#000" : "#d4d4d8",
                  fontSize: "12px",
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => onStyleChange({ ...subtitleStyle, positionOffsetX: 0 })}
              style={{
                padding: "8px 12px",
                backgroundColor: subtitleStyle.positionOffsetX === 0 ? "#06b6d4" : "#25252b",
                border:
                  subtitleStyle.positionOffsetX === 0 ? "1px solid #06b6d4" : "1px solid #3a3a42",
                borderRadius: "6px",
                color: subtitleStyle.positionOffsetX === 0 ? "#000" : "#d4d4d8",
                fontSize: "12px",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              ⬜ 居中
            </button>
          </div>
          {/* 左右微调滑块 */}
          <input
            type="range"
            min="-200"
            max="200"
            value={subtitleStyle.positionOffsetX}
            onChange={(e) =>
              onStyleChange({ ...subtitleStyle, positionOffsetX: parseInt(e.target.value) })
            }
            style={{ width: "100%", cursor: "pointer" }}
          />
          <div
            style={{ fontSize: "11px", color: "#71717a", marginTop: "4px", textAlign: "center" }}
          >
            {subtitleStyle.positionOffsetX > 0
              ? `右偏 ${subtitleStyle.positionOffsetX}px`
              : subtitleStyle.positionOffsetX < 0
                ? `左偏 ${Math.abs(subtitleStyle.positionOffsetX)}px`
                : "精确微调"}
          </div>
        </div>
      </div>

      <canvas ref={pickCanvasRef} style={{ display: "none" }} />
    </div>
  );
}

const panelStyle = {
  backgroundColor: "#1a1a1e",
  borderRadius: "16px",
  border: "1px solid #2a2a2e",
  padding: "20px",
};

const selectStyle = {
  width: "100%",
  padding: "8px 12px",
  backgroundColor: "#25252b",
  border: "1px solid #3a3a42",
  borderRadius: "6px",
  color: "#d4d4d8",
  fontSize: "13px",
  outline: "none",
};

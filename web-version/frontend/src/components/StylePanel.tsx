import { SubtitleStyle } from "../types";

interface StylePanelProps {
  style: SubtitleStyle;
  onStyleChange: (patch: Partial<SubtitleStyle>) => void;
}

export default function StylePanel({ style, onStyleChange }: StylePanelProps) {
  return (
    <div className="flex flex-col gap-3 p-4">
      <h3 className="text-sm font-semibold text-gray-700">字幕样式</h3>

      <div>
        <label className="block text-xs text-gray-500 mb-1">字号: {style.fontSize}px</label>
        <input
          type="range"
          min="12"
          max="48"
          step="2"
          value={style.fontSize}
          onChange={(e) => onStyleChange({ fontSize: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="block text-xs text-gray-500 mb-1">文字颜色</label>
          <input
            type="color"
            value={style.color}
            onChange={(e) => onStyleChange({ color: e.target.value })}
            className="w-full h-8 rounded border border-gray-200"
          />
        </div>
        <div className="flex-1">
          <label className="block text-xs text-gray-500 mb-1">背景颜色</label>
          <input
            type="color"
            value={rgbaToHex(style.backgroundColor || "rgba(0,0,0,0.7)")}
            onChange={(e) => onStyleChange({ backgroundColor: hexToRgba(e.target.value, 0.7) })}
            className="w-full h-8 rounded border border-gray-200"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">位置</label>
        <div className="flex gap-2">
          {(["bottom", "top", "middle"] as const).map((pos) => (
            <button
              key={pos}
              className={`flex-1 px-2 py-1 text-xs rounded-md ${
                style.position === pos
                  ? "bg-cyan-500 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
              onClick={() => onStyleChange({ position: pos })}
            >
              {pos === "bottom" ? "底部" : pos === "top" ? "顶部" : "居中"}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">行模式</label>
        <div className="flex gap-2">
          {(["single", "double"] as const).map((mode) => (
            <button
              key={mode}
              className={`flex-1 px-2 py-1 text-xs rounded-md ${
                style.lineMode === mode
                  ? "bg-cyan-500 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
              onClick={() => onStyleChange({ lineMode: mode })}
            >
              {mode === "single" ? "单行" : "双行"}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">垂直偏移: {style.positionOffsetY}px</label>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          value={style.positionOffsetY}
          onChange={(e) => onStyleChange({ positionOffsetY: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">宽度: {style.width}%</label>
        <input
          type="range"
          min="40"
          max="100"
          step="5"
          value={style.width}
          onChange={(e) => onStyleChange({ width: Number(e.target.value) })}
          className="w-full"
        />
      </div>
    </div>
  );
}

function rgbaToHex(rgba: string): string {
  const match = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return "#000000";
  const r = parseInt(match[1]).toString(16).padStart(2, "0");
  const g = parseInt(match[2]).toString(16).padStart(2, "0");
  const b = parseInt(match[3]).toString(16).padStart(2, "0");
  return `#${r}${g}${b}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

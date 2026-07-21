import { useState } from "react";

interface AudioPostProcessPanelProps {
  onProcess: (type: "normalize" | "denoise" | "mix", params: Record<string, number>) => void;
}

export function AudioPostProcessPanel({ onProcess }: AudioPostProcessPanelProps) {
  const [normalize, setNormalize] = useState(true);
  const [denoise, setDenoise] = useState(false);
  const [mixBgm, setMixBgm] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.3);
  const [targetLufs, setTargetLufs] = useState(-16.0);

  return (
    <div
      style={{
        backgroundColor: "rgba(255,255,255,0.72)",
        backdropFilter: "blur(16px)",
        borderRadius: "16px",
        border: "1px solid rgba(255,255,255,0.5)",
        padding: "16px",
        boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
      }}
    >
      <h4
        style={{
          fontSize: "13px",
          fontWeight: 600,
          margin: "0 0 12px 0",
          color: "#1e3a5f",
          display: "flex",
          alignItems: "center",
          gap: "6px",
        }}
      >
        🎚️ 音频后处理
      </h4>

      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#374151" }}>
          <input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} />
          音量归一化
          {normalize && (
            <input
              type="range"
              min={-24}
              max={-6}
              step={0.5}
              value={targetLufs}
              onChange={(e) => setTargetLufs(parseFloat(e.target.value))}
              style={{ width: "80px", marginLeft: "8px" }}
            />
          )}
          {normalize && <span style={{ fontSize: "11px", color: "#9ca3af" }}>{targetLufs} LUFS</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#374151" }}>
          <input type="checkbox" checked={denoise} onChange={(e) => setDenoise(e.target.checked)} />
          降噪处理
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#374151" }}>
          <input type="checkbox" checked={mixBgm} onChange={(e) => setMixBgm(e.target.checked)} />
          保留原视频BGM
          {mixBgm && (
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={bgmVolume}
              onChange={(e) => setBgmVolume(parseFloat(e.target.value))}
              style={{ width: "80px", marginLeft: "8px" }}
            />
          )}
          {mixBgm && <span style={{ fontSize: "11px", color: "#9ca3af" }}>{Math.round(bgmVolume * 100)}%</span>}
        </label>
      </div>

      <button
        onClick={() => {
          if (normalize) onProcess("normalize", { target_lufs: targetLufs });
          if (denoise) onProcess("denoise", { strength: 0.5 });
          if (mixBgm) onProcess("mix", { bgm_volume_ratio: bgmVolume });
        }}
        style={{
          marginTop: "12px",
          width: "100%",
          padding: "8px",
          fontSize: "12px",
          fontWeight: 500,
          backgroundColor: "#3b82f6",
          color: "#fff",
          border: "none",
          borderRadius: "8px",
          cursor: "pointer",
        }}
      >
        应用后处理
      </button>
    </div>
  );
}

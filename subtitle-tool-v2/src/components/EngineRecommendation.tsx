import { useState, useEffect } from "react";
import { homeService, EngineInfo } from "../services/homeService";

interface EngineRecommendationProps {
  sourceLang: string;
  targetLang: string;
  taskType: "transcribe" | "translate" | "dubbing";
  onEngineSelect: (engineId: string) => void;
}

const ENGINE_LABELS: Record<string, string> = {
  edge: "Edge TTS",
  piper: "Piper",
  minimax: "MiniMax",
  gptsovits: "GPT-SoVITS",
  mms: "MMS",
};

export function EngineRecommendation({
  sourceLang,
  targetLang,
  taskType,
  onEngineSelect,
}: EngineRecommendationProps) {
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const [_recommended, setRecommended] = useState<EngineInfo | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!sourceLang || !targetLang) return;
    setLoading(true);
    homeService
      .recommendEngine(sourceLang, targetLang, taskType)
      .then((res) => {
        setEngines(res.engines);
        setRecommended(res.recommended);
      })
      .catch(() => {
        setEngines([]);
        setRecommended(null);
      })
      .finally(() => setLoading(false));
  }, [sourceLang, targetLang, taskType]);

  if (loading) {
    return (
      <div
        style={{
          backgroundColor: "rgba(255,255,255,0.72)",
          backdropFilter: "blur(16px)",
          borderRadius: "16px",
          border: "1px solid rgba(255,255,255,0.5)",
          padding: "16px",
          textAlign: "center",
        }}
      >
        <span style={{ fontSize: "12px", color: "#9ca3af" }}>正在推荐引擎...</span>
      </div>
    );
  }

  if (engines.length === 0) return null;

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
        🤖 智能推荐引擎
      </h4>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {engines.slice(0, 3).map((engine) => (
          <div
            key={engine.engine_id}
            onClick={() => onEngineSelect(engine.engine_id)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 12px",
              backgroundColor:
                engine.recommended ? "rgba(59,130,246,0.08)" : "rgba(243,244,246,0.6)",
              borderRadius: "10px",
              border: engine.recommended ? "1px solid rgba(59,130,246,0.3)" : "1px solid transparent",
              cursor: "pointer",
              transition: "all 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(59,130,246,0.12)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor =
                engine.recommended ? "rgba(59,130,246,0.08)" : "rgba(243,244,246,0.6)";
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "13px", fontWeight: 500, color: "#1e3a5f" }}>
                {ENGINE_LABELS[engine.engine_id] || engine.engine_id}
              </span>
              {engine.recommended && (
                <span
                  style={{
                    padding: "2px 8px",
                    backgroundColor: "rgba(59,130,246,0.15)",
                    color: "#2563eb",
                    borderRadius: "4px",
                    fontSize: "10px",
                    fontWeight: 600,
                  }}
                >
                  推荐
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              {engine.success_rate != null && (
                <span style={{ fontSize: "11px", color: "#16a34a" }}>
                  {(engine.success_rate * 100).toFixed(0)}%
                </span>
              )}
              {engine.latency_ms != null && (
                <span style={{ fontSize: "11px", color: "#9ca3af" }}>{engine.latency_ms}ms</span>
              )}
              <span
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  backgroundColor:
                    engine.status === "available"
                      ? "#22c55e"
                      : engine.status === "degraded"
                        ? "#f59e0b"
                        : engine.status === "unknown"
                          ? "#9ca3af"
                          : "#ef4444",
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

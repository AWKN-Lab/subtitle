interface IntentSuggestionProps {
  intent: string;
  confidence: number;
  suggestedAction: string;
  params: Record<string, string>;
  onAccept: () => void;
  onDismiss: () => void;
}

export function IntentSuggestion({
  intent,
  confidence,
  suggestedAction,
  onAccept,
  onDismiss,
}: IntentSuggestionProps) {
  const confidencePercent = Math.round(confidence * 100);

  return (
    <div
      style={{
        padding: "12px 16px",
        backgroundColor: "rgba(34,197,94,0.06)",
        borderRadius: "12px",
        border: "1px solid rgba(34,197,94,0.2)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: "13px", fontWeight: 500, color: "#1e3a5f", marginBottom: "4px" }}>
          {suggestedAction}
        </div>
        <div style={{ fontSize: "11px", color: "#9ca3af" }}>
          识别意图：{intent} · 置信度 {confidencePercent}%
        </div>
      </div>
      <div style={{ display: "flex", gap: "6px" }}>
        <button
          onClick={onAccept}
          style={{
            padding: "6px 14px",
            fontSize: "12px",
            backgroundColor: "#22c55e",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            cursor: "pointer",
            fontWeight: 500,
          }}
        >
          执行
        </button>
        <button
          onClick={onDismiss}
          style={{
            padding: "6px 14px",
            fontSize: "12px",
            backgroundColor: "rgba(243,244,246,0.8)",
            color: "#6b7280",
            border: "1px solid rgba(0,0,0,0.06)",
            borderRadius: "8px",
            cursor: "pointer",
          }}
        >
          取消
        </button>
      </div>
    </div>
  );
}

interface FallbackGuideProps {
  suggestions: string[];
  onSuggestionClick: (suggestion: string) => void;
}

export function FallbackGuide({ suggestions, onSuggestionClick }: FallbackGuideProps) {
  return (
    <div
      style={{
        padding: "14px 16px",
        backgroundColor: "rgba(251,191,36,0.06)",
        borderRadius: "12px",
        border: "1px solid rgba(251,191,36,0.2)",
      }}
    >
      <div style={{ fontSize: "13px", fontWeight: 500, color: "#92400e", marginBottom: "10px" }}>
        🤔 我不太理解你的意思，试试这样说：
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        {suggestions.map((s, i) => (
          <button
            key={i}
            onClick={() => onSuggestionClick(s)}
            style={{
              padding: "8px 12px",
              fontSize: "12px",
              color: "#1e3a5f",
              backgroundColor: "rgba(255,255,255,0.7)",
              border: "1px solid rgba(0,0,0,0.06)",
              borderRadius: "8px",
              cursor: "pointer",
              textAlign: "left",
              transition: "all 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(59,130,246,0.08)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.7)";
            }}
          >
            💡 {s}
          </button>
        ))}
      </div>
    </div>
  );
}

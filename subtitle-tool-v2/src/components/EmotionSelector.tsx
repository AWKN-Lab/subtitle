interface EmotionSelectorProps {
  value: string;
  onChange: (emotion: string) => void;
}

const EMOTIONS = [
  { id: "natural", label: "自然", icon: "😊" },
  { id: "news", label: "新闻播报", icon: "📺" },
  { id: "gentle", label: "温柔", icon: "🌸" },
  { id: "excited", label: "激动", icon: "🎉" },
  { id: "serious", label: "严肃", icon: "📋" },
];

export function EmotionSelector({ value, onChange }: EmotionSelectorProps) {
  return (
    <div
      style={{
        display: "flex",
        gap: "6px",
        flexWrap: "wrap",
      }}
    >
      {EMOTIONS.map((emotion) => (
        <button
          key={emotion.id}
          onClick={() => onChange(emotion.id)}
          style={{
            padding: "6px 12px",
            fontSize: "12px",
            fontWeight: value === emotion.id ? 600 : 400,
            color: value === emotion.id ? "#2563eb" : "#6b7280",
            backgroundColor: value === emotion.id ? "rgba(59,130,246,0.1)" : "rgba(243,244,246,0.6)",
            border: value === emotion.id ? "1px solid rgba(59,130,246,0.3)" : "1px solid transparent",
            borderRadius: "8px",
            cursor: "pointer",
            transition: "all 0.2s",
            display: "flex",
            alignItems: "center",
            gap: "4px",
          }}
        >
          <span>{emotion.icon}</span>
          <span>{emotion.label}</span>
        </button>
      ))}
    </div>
  );
}

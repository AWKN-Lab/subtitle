import { useState, ReactNode } from "react";

interface CollapsibleModuleProps {
  title: string;
  icon: string;
  badge?: string | number;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function CollapsibleModule({
  title,
  icon,
  badge,
  defaultOpen = true,
  children,
}: CollapsibleModuleProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div
      style={{
        backgroundColor: "#1a1a1e",
        borderRadius: "12px",
        border: "1px solid #2a2a2e",
        // 不设置 overflow，交给父容器 sidebar 滚动
      }}
    >
      {/* Header */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "12px 16px",
          cursor: "pointer",
          userSelect: "none",
          backgroundColor: "#1a1a1e",
          borderRadius: "12px",
          transition: "background-color 0.2s",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = "#25252b";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = "#1a1a1e";
        }}
      >
        <span
          style={{
            fontSize: "10px",
            color: "#52525b",
            transition: "transform 0.2s",
            transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
            display: "inline-block",
            width: "12px",
            textAlign: "center",
          }}
        >
          ▶
        </span>
        <span style={{ fontSize: "16px" }}>{icon}</span>
        <span style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff", flex: 1 }}>
          {title}
        </span>
        {badge !== undefined && (
          <span
            style={{
              fontSize: "11px",
              color: "#71717a",
              backgroundColor: "#2a2a2e",
              padding: "2px 8px",
              borderRadius: "10px",
            }}
          >
            {badge}
          </span>
        )}
        <div
          style={{
            width: "6px",
            height: "6px",
            borderRadius: "50%",
            backgroundColor: isOpen ? "#06b6d4" : "#3f3f46",
          }}
        />
      </div>

      {/* Content — maxHeight 动画，父容器不截断 */}
      <div
        style={{
          maxHeight: isOpen ? "2000px" : "0",
          overflow: "hidden",
          transition: isOpen ? "max-height 0.3s ease-out" : "max-height 0.2s ease-in",
        }}
      >
        <div style={{ padding: "0 16px 16px" }}>{children}</div>
      </div>
    </div>
  );
}

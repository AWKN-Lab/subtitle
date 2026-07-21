import { useState, useEffect, useCallback } from "react";
import { ttsService } from "../services/ttsService";
import type { TTSEngineInfo, TTSEngineType } from "../types";

interface TTSEngineSelectorProps {
  selectedEngine: TTSEngineType;
  onEngineChange: (engine: TTSEngineType) => void;
  onEnginesUpdate?: (engines: TTSEngineInfo[]) => void;
}

const ENGINE_ICONS: Record<string, string> = {
  edge: "🌐",
  piper: "💻",
  mms: "🌍",
  gptsovits: "🎤",
  minimax: "⚡",
};

const ENGINE_COLORS: Record<string, string> = {
  edge: "#3b82f6",
  piper: "#10b981",
  mms: "#f59e0b",
  gptsovits: "#8b5cf6",
  minimax: "#ef4444",
};

export function TTSEngineSelector({
  selectedEngine,
  onEngineChange,
  onEnginesUpdate,
}: TTSEngineSelectorProps) {
  const [engines, setEngines] = useState<TTSEngineInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [configEngine, setConfigEngine] = useState<string | null>(null);
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadEngines = useCallback(async () => {
    try {
      setLoading(true);
      const engineList = await ttsService.getEngines();
      setEngines(engineList);
      onEnginesUpdate?.(engineList);
    } catch (e) {
      console.error("[TTSEngineSelector] 加载引擎列表失败:", e);
    } finally {
      setLoading(false);
    }
  }, [onEnginesUpdate]);

  useEffect(() => {
    loadEngines();
  }, [loadEngines]);

  const handleStartEngine = async (engineId: string) => {
    setStarting(engineId);
    setMessage(null);
    try {
      const result = await ttsService.startEngine(engineId);
      if (result.success) {
        setMessage({ type: "success", text: result.message || "启动成功" });
        await new Promise((r) => setTimeout(r, 2000));
        const checkResult = await ttsService.checkEngine(engineId);
        if (checkResult.available) {
          await loadEngines();
        }
      } else {
        setMessage({ type: "error", text: result.message || "启动失败" });
      }
    } catch (e: any) {
      setMessage({ type: "error", text: e.message || "启动失败" });
    } finally {
      setStarting(null);
    }
  };

  const handleCheckEngine = async (engineId: string) => {
    try {
      const result = await ttsService.checkEngine(engineId);
      await loadEngines();
      setMessage({
        type: result.available ? "success" : "error",
        text: result.available ? `${engineId} 引擎可用` : `${engineId} 引擎不可用`,
      });
    } catch (e: any) {
      setMessage({ type: "error", text: e.message });
    }
  };

  const openConfig = (engine: TTSEngineInfo) => {
    const values: Record<string, string> = {};
    for (const [key, field] of Object.entries(engine.config)) {
      values[key] = field.value || field.default || "";
    }
    setConfigValues(values);
    setConfigEngine(engine.id);
  };

  const saveConfig = async () => {
    if (!configEngine) return;
    setSaving(true);
    try {
      await ttsService.configureEngine(configEngine, configValues);
      setMessage({ type: "success", text: "配置已保存" });
      setConfigEngine(null);
      await loadEngines();
    } catch (e: any) {
      setMessage({ type: "error", text: e.message || "保存失败" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: "12px", textAlign: "center", color: "#71717a", fontSize: "12px" }}>
        加载引擎列表...
      </div>
    );
  }

  return (
    <div>
      <label style={{ display: "block", fontSize: "12px", color: "#999", marginBottom: "8px" }}>
        TTS 引擎
      </label>

      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        {engines.map((engine) => {
          const isSelected = selectedEngine === engine.id;
          const color = ENGINE_COLORS[engine.id] || "#6b7280";
          const icon = ENGINE_ICONS[engine.id] || "🔊";
          const hasConfig = Object.keys(engine.config).length > 0;
          const canStart = engine.id === "gptsovits" || engine.id === "minimax";

          return (
            <div
              key={engine.id}
              onClick={() => engine.available && onEngineChange(engine.id as TTSEngineType)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 10px",
                backgroundColor: isSelected ? `${color}20` : "#2a2a2e",
                border: isSelected ? `1px solid ${color}` : "1px solid #3a3a3e",
                borderRadius: "8px",
                cursor: engine.available ? "pointer" : "not-allowed",
                opacity: engine.available ? 1 : 0.6,
                transition: "all 0.2s",
              }}
            >
              <span style={{ fontSize: "16px" }}>{icon}</span>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "#d4d4d8" }}>
                    {engine.name}
                  </span>
                  <span
                    style={{
                      fontSize: "9px",
                      padding: "1px 5px",
                      borderRadius: "3px",
                      backgroundColor: engine.available ? `${color}30` : "#374151",
                      color: engine.available ? color : "#6b7280",
                      fontWeight: 500,
                    }}
                  >
                    {engine.available ? "可用" : "不可用"}
                  </span>
                  <span
                    style={{
                      fontSize: "9px",
                      padding: "1px 5px",
                      borderRadius: "3px",
                      backgroundColor:
                        engine.type === "online"
                          ? "#1e3a5f"
                          : engine.type === "offline"
                            ? "#1a3a2a"
                            : "#2a1a3a",
                      color:
                        engine.type === "online"
                          ? "#60a5fa"
                          : engine.type === "offline"
                            ? "#34d399"
                            : "#a78bfa",
                    }}
                  >
                    {engine.type === "online"
                      ? "在线"
                      : engine.type === "offline"
                        ? "离线"
                        : "本地"}
                  </span>
                </div>
                <div style={{ fontSize: "10px", color: "#71717a", marginTop: "2px" }}>
                  {engine.description}
                </div>
              </div>

              <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                {!engine.available && canStart && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartEngine(engine.id);
                    }}
                    disabled={starting === engine.id}
                    style={{
                      fontSize: "10px",
                      padding: "2px 8px",
                      backgroundColor: color,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: starting === engine.id ? "wait" : "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {starting === engine.id ? "启动中..." : "启动"}
                  </button>
                )}
                {!engine.available && !canStart && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCheckEngine(engine.id);
                    }}
                    style={{
                      fontSize: "10px",
                      padding: "2px 8px",
                      backgroundColor: "#374151",
                      color: "#9ca3af",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    刷新
                  </button>
                )}
                {hasConfig && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openConfig(engine);
                    }}
                    style={{
                      fontSize: "10px",
                      padding: "2px 6px",
                      backgroundColor: "transparent",
                      color: "#71717a",
                      border: "1px solid #4a4a4e",
                      borderRadius: "4px",
                      cursor: "pointer",
                    }}
                    title="配置"
                  >
                    ⚙️
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {message && (
        <div
          style={{
            marginTop: "8px",
            padding: "6px 10px",
            fontSize: "11px",
            borderRadius: "4px",
            backgroundColor:
              message.type === "success" ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
            color: message.type === "success" ? "#34d399" : "#f87171",
          }}
        >
          {message.text}
        </div>
      )}

      {configEngine &&
        (() => {
          const engine = engines.find((e) => e.id === configEngine);
          if (!engine) return null;
          return (
            <div
              style={{
                marginTop: "8px",
                padding: "12px",
                backgroundColor: "#1e1e22",
                border: "1px solid #3a3a3e",
                borderRadius: "8px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "10px",
                }}
              >
                <span style={{ fontSize: "12px", fontWeight: 600, color: "#d4d4d8" }}>
                  {ENGINE_ICONS[engine.id]} {engine.name} - 自定义配置
                </span>
                <button
                  onClick={() => setConfigEngine(null)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#71717a",
                    cursor: "pointer",
                    fontSize: "14px",
                  }}
                >
                  ✕
                </button>
              </div>

              {Object.entries(engine.config).map(([key, field]) => (
                <div key={key} style={{ marginBottom: "8px" }}>
                  <label
                    style={{
                      display: "block",
                      fontSize: "11px",
                      color: "#999",
                      marginBottom: "3px",
                    }}
                  >
                    {field.label}
                  </label>
                  <input
                    type={field.type === "password" ? "password" : "text"}
                    value={configValues[key] || ""}
                    onChange={(e) =>
                      setConfigValues((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    placeholder={field.default || ""}
                    style={{
                      width: "100%",
                      padding: "6px 8px",
                      backgroundColor: "#2a2a2e",
                      color: "#d4d4d8",
                      border: "1px solid #3a3a3e",
                      borderRadius: "4px",
                      fontSize: "12px",
                      outline: "none",
                    }}
                  />
                </div>
              ))}

              <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                <button
                  onClick={() => setConfigEngine(null)}
                  style={{
                    padding: "4px 12px",
                    fontSize: "11px",
                    backgroundColor: "#374151",
                    color: "#9ca3af",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  取消
                </button>
                <button
                  onClick={saveConfig}
                  disabled={saving}
                  style={{
                    padding: "4px 12px",
                    fontSize: "11px",
                    backgroundColor: ENGINE_COLORS[engine.id] || "#3b82f6",
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: saving ? "wait" : "pointer",
                  }}
                >
                  {saving ? "保存中..." : "保存"}
                </button>
              </div>
            </div>
          );
        })()}
    </div>
  );
}

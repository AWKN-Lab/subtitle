import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import RegistryBrowser from "../components/RegistryBrowser";

interface AppSettings {
  defaultSourceLang: string;
  defaultTargetLang: string;
  autoSaveInterval: number;
  theme: "dark" | "light";
}

const SETTINGS_KEY = "subtitle_tool_settings";
const DEFAULT_SETTINGS: AppSettings = {
  defaultSourceLang: "auto",
  defaultTargetLang: "zh",
  autoSaveInterval: 30,
  theme: "dark",
};
const GC = {
  backgroundColor: "rgba(255,255,255,0.6)",
  backdropFilter: "blur(20px)",
  WebkitBackdropFilter: "blur(20px)",
  borderRadius: "16px",
  border: "1px solid rgba(255,255,255,0.5)",
  boxShadow: "0 4px 24px rgba(0,0,0,0.06)",
};
const GB: React.CSSProperties = {
  backgroundColor: "rgba(255,255,255,0.5)",
  backdropFilter: "blur(10px)",
  border: "1px solid rgba(255,255,255,0.6)",
  borderRadius: "8px",
  color: "#1e3a5f",
  cursor: "pointer",
  transition: "all 0.2s",
};

export default function SettingsPage() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<"general" | "registry">("general");

  useEffect(() => {
    try {
      const s = localStorage.getItem(SETTINGS_KEY);
      if (s) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(s) });
    } catch {
      setSettings(DEFAULT_SETTINGS);
    }
  }, []);

  const save = (s: AppSettings) => {
    setSettings(s);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const langOptions = [
    { value: "auto", label: "自动检测" },
    { value: "zh", label: "中文" },
    { value: "en", label: "英语" },
    { value: "ja", label: "日语" },
    { value: "ko", label: "韩语" },
    { value: "fr", label: "法语" },
    { value: "de", label: "德语" },
    { value: "es", label: "西班牙语" },
    { value: "ru", label: "俄语" },
    { value: "ar", label: "阿拉伯语" },
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(135deg, #e8f0fe 0%, #f0f7ff 40%, #e0ecff 70%, #d4e4ff 100%)",
        color: "#1e3a5f",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "fixed",
          top: "-20%",
          left: "-10%",
          width: "60%",
          height: "60%",
          background: "radial-gradient(ellipse, rgba(100,180,255,0.15) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "fixed",
          bottom: "-30%",
          right: "-10%",
          width: "70%",
          height: "70%",
          background: "radial-gradient(ellipse, rgba(150,200,255,0.12) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />

      <header
        style={{
          padding: "16px 32px",
          display: "flex",
          alignItems: "center",
          gap: "16px",
          position: "relative",
          zIndex: 1,
        }}
      >
        <button
          onClick={() => navigate("/")}
          style={{ ...GB, padding: "8px 16px", fontSize: "13px" }}
        >
          ← 返回
        </button>
        <h1 style={{ fontSize: "20px", fontWeight: 700, margin: 0 }}>⚙️ 设置</h1>
        {saved && <span style={{ fontSize: "12px", color: "#059669" }}>✓ 已保存</span>}
      </header>

      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: "4px",
          padding: "0 32px 12px",
          position: "relative",
          zIndex: 1,
        }}
      >
        {([
          ["general", "⚙️ 常规"],
          ["registry", "📦 注册表"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key as "general" | "registry")}
            style={{
              padding: "8px 20px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: activeTab === key ? 600 : 400,
              background: activeTab === key ? "rgba(59,130,246,0.15)" : "transparent",
              color: activeTab === key ? "#3b82f6" : "#6b8db5",
              border: activeTab === key ? "1px solid rgba(59,130,246,0.3)" : "1px solid transparent",
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "general" ? (
        <main
          style={{
            maxWidth: "600px",
            margin: "0 auto",
            padding: "32px 24px",
            position: "relative",
            zIndex: 1,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <section style={{ ...GC, padding: "20px" }}>
              <h2
                style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 16px 0", color: "#1e3a5f" }}
              >
                🌐 语言设置
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
                >
                  <label style={{ fontSize: "13px", color: "#6b8db5" }}>默认源语言</label>
                  <select
                    value={settings.defaultSourceLang}
                    onChange={(e) => save({ ...settings, defaultSourceLang: e.target.value })}
                    style={{
                      padding: "6px 12px",
                      backgroundColor: "rgba(255,255,255,0.5)",
                      color: "#1e3a5f",
                      border: "1px solid rgba(59,130,246,0.2)",
                      borderRadius: "6px",
                      fontSize: "13px",
                    }}
                  >
                    {langOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
                >
                  <label style={{ fontSize: "13px", color: "#6b8db5" }}>默认目标语言</label>
                  <select
                    value={settings.defaultTargetLang}
                    onChange={(e) => save({ ...settings, defaultTargetLang: e.target.value })}
                    style={{
                      padding: "6px 12px",
                      backgroundColor: "rgba(255,255,255,0.5)",
                      color: "#1e3a5f",
                      border: "1px solid rgba(59,130,246,0.2)",
                      borderRadius: "6px",
                      fontSize: "13px",
                    }}
                  >
                    {langOptions
                      .filter((o) => o.value !== "auto")
                      .map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </section>

            <section style={{ ...GC, padding: "20px" }}>
              <h2
                style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 16px 0", color: "#1e3a5f" }}
              >
                ⚡ 性能设置
              </h2>
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "8px",
                  }}
                >
                  <label style={{ fontSize: "13px", color: "#6b8db5" }}>自动保存间隔</label>
                  <span style={{ fontSize: "13px", color: "#3b82f6" }}>
                    {settings.autoSaveInterval}秒
                  </span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="120"
                  step="10"
                  value={settings.autoSaveInterval}
                  onChange={(e) => save({ ...settings, autoSaveInterval: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </div>
            </section>

            <section style={{ ...GC, padding: "20px" }}>
              <h2
                style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 16px 0", color: "#1e3a5f" }}
              >
                ⌨️ 快捷键
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {(
                  [
                    ["空格", "播放/暂停"],
                    ["Ctrl+S", "手动保存"],
                    ["Ctrl+F", "查找字幕"],
                    ["Ctrl+Z", "撤销"],
                    ["Ctrl+Y", "重做"],
                    ["Enter", "保存编辑"],
                    ["Esc", "取消编辑"],
                  ] as const
                ).map(([key, desc]) => (
                  <div
                    key={key}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
                  >
                    <span style={{ fontSize: "13px", color: "#6b8db5" }}>{desc}</span>
                    <kbd
                      style={{
                        padding: "2px 8px",
                        backgroundColor: "rgba(255,255,255,0.5)",
                        border: "1px solid rgba(59,130,246,0.2)",
                        borderRadius: "4px",
                        fontSize: "12px",
                        color: "#1e3a5f",
                      }}
                    >
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>

            <button
              onClick={() => save(DEFAULT_SETTINGS)}
              style={{ ...GB, padding: "10px", fontSize: "13px", textAlign: "center" as const }}
            >
              🔄 恢复默认设置
            </button>
          </div>
        </main>
      ) : (
        <main
          style={{
            maxWidth: "700px",
            margin: "0 auto",
            padding: "32px 24px",
            position: "relative",
            zIndex: 1,
          }}
        >
          <RegistryBrowser
            onApplyTemplate={(style) => {
              console.log('Applied template:', style);
            }}
            onApplyVoicePreset={(config) => {
              console.log('Applied voice preset:', config);
            }}
            onApplyGlossary={(glossary) => {
              console.log('Applied glossary:', glossary);
            }}
          />
        </main>
      )}
    </div>
  );
}

import { useState, useEffect, useRef } from "react";
import { homeService, LangSupportMap } from "../services/homeService";

const LANG_LABELS: Record<string, string> = {
  zh: "中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  tl: "Filipino",
  th: "ไทย",
  vi: "Tiếng Việt",
  id: "Bahasa",
  ms: "Melayu",
  ru: "Русский",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  pt: "Português",
  it: "Italiano",
  hi: "हिन्दी",
  ar: "العربية",
  tr: "Türkçe",
  nl: "Nederlands",
  pl: "Polski",
  uk: "Українська",
};

export function LanguageMarquee() {
  const [languages, setLanguages] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    homeService
      .getLanguageSupport()
      .then((res: { engines: LangSupportMap }) => {
        const allLangs = new Set<string>();
        Object.values(res.engines).forEach((langs: string[]) => {
          langs.forEach((l: string) => allLangs.add(l));
        });
        setLanguages(Array.from(allLangs));
      })
      .catch(() => {
        setLanguages(Object.keys(LANG_LABELS));
      });
  }, []);

  if (languages.length === 0) return null;

  const displayItems = languages.map((code) => LANG_LABELS[code] || code.toUpperCase());

  return (
    <div
      style={{
        backgroundColor: "rgba(255,255,255,0.6)",
        backdropFilter: "blur(12px)",
        borderRadius: "12px",
        border: "1px solid rgba(255,255,255,0.5)",
        padding: "10px 16px",
        overflow: "hidden",
        position: "relative",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          fontSize: "12px",
          color: "#6b7280",
        }}
      >
        <span style={{ fontWeight: 600, color: "#1e3a5f", whiteSpace: "nowrap" }}>
          🌐 支持 {languages.length} 种语言
        </span>
        <div
          ref={scrollRef}
          style={{
            flex: 1,
            overflow: "hidden",
            whiteSpace: "nowrap",
          }}
        >
          <div
            style={{
              display: "inline-block",
              animation: "marquee 30s linear infinite",
            }}
          >
            {[...displayItems, ...displayItems].map((label, i) => (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  padding: "2px 10px",
                  margin: "0 4px",
                  backgroundColor: "rgba(59,130,246,0.06)",
                  borderRadius: "4px",
                  fontSize: "11px",
                  color: "#4b5563",
                }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <style>{`
        @keyframes marquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  );
}

/**
 * 质量检测报告页面
 * 阶段四核心UI - 交付前质检
 */

import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import qualityCheckService, { QualityReport } from "../services/qualityCheckService";
import { SubtitleSegment } from "../types";

export default function QualityReportPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const [report, setReport] = useState<QualityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterCategory, setFilterCategory] = useState<
    "all" | "translation" | "timeline" | "mask" | "style"
  >("all");
  const [filterType, setFilterType] = useState<"all" | "error" | "warning" | "info">("all");

  useEffect(() => {
    loadData();
  }, [projectId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const storedSubtitles = sessionStorage.getItem("currentSubtitles");
      if (storedSubtitles) {
        const parsed = JSON.parse(storedSubtitles) as SubtitleSegment[];
        const qualityReport = await qualityCheckService.checkAll(parsed);
        setReport(qualityReport);
      }
    } catch (error) {
      console.error("[QualityReport] 加载数据失败:", error);
    } finally {
      setLoading(false);
    }
  };

  const filteredIssues =
    report?.issues.filter((issue) => {
      if (filterCategory !== "all" && issue.category !== filterCategory) return false;
      if (filterType !== "all" && issue.type !== filterType) return false;
      return true;
    }) || [];

  const getSeverityBadge = (severity: number) => {
    if (severity >= 4) return { bg: "rgba(239, 68, 68, 0.1)", color: "#ef4444", label: "严重" };
    if (severity >= 3) return { bg: "rgba(249, 115, 22, 0.1)", color: "#f97316", label: "中等" };
    return { bg: "rgba(234, 179, 8, 0.1)", color: "#eab308", label: "轻微" };
  };

  const getCategoryLabel = (category: string) => {
    const labels: Record<string, string> = {
      translation: "翻译",
      timeline: "时间轴",
      mask: "遮挡",
      style: "样式",
    };
    return labels[category] || category;
  };

  const getTypeIcon = (type: string) => {
    if (type === "error") return "❌";
    if (type === "warning") return "⚠️";
    return "ℹ️";
  };

  const handleExportReport = () => {
    if (!report) return;
    const content = qualityCheckService.exportReport(report, "text");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `quality-report-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          backgroundColor: "#f5f7fa",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ fontSize: "14px", color: "#4b5563" }}>检测中...</div>
      </div>
    );
  }

  const cardStyle: React.CSSProperties = {
    backgroundColor: "rgba(255,255,255,0.85)",
    backdropFilter: "blur(12px)",
    borderRadius: "16px",
    border: "1px solid rgba(0,0,0,0.06)",
    padding: "24px",
    marginBottom: "24px",
    boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
  };

  const filterBtnStyle = (active: boolean): React.CSSProperties => ({
    padding: "4px 10px",
    borderRadius: "6px",
    fontSize: "12px",
    border: "none",
    cursor: "pointer",
    backgroundColor: active ? "#3b82f6" : "rgba(243,244,246,0.8)",
    color: active ? "#fff" : "#4b5563",
    transition: "all 0.2s",
  });

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#f5f7fa",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      {/* 顶部导航 */}
      <header
        style={{
          height: "60px",
          backgroundColor: "rgba(255,255,255,0.85)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid rgba(0,0,0,0.06)",
          display: "flex",
          alignItems: "center",
          padding: "0 24px",
          gap: "16px",
        }}
      >
        <button
          onClick={() => navigate(-1)}
          style={{
            padding: "8px 16px",
            backgroundColor: "rgba(243,244,246,0.8)",
            border: "1px solid rgba(0,0,0,0.08)",
            borderRadius: "8px",
            color: "#4b5563",
            fontSize: "13px",
            cursor: "pointer",
          }}
        >
          ← 返回
        </button>
        <h1 style={{ fontSize: "20px", fontWeight: 600, color: "#1e3a5f" }}>质量检测报告</h1>
        <div style={{ flex: 1 }} />
        <button
          onClick={handleExportReport}
          style={{
            padding: "8px 16px",
            background: "linear-gradient(135deg, #06b6d4, #3b82f6)",
            border: "none",
            borderRadius: "8px",
            color: "#fff",
            fontSize: "13px",
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          导出报告
        </button>
      </header>

      <main style={{ padding: "24px", maxWidth: "1400px", margin: "0 auto" }}>
        {report && (
          <>
            {/* 概览卡片 */}
            <div style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "16px",
                }}
              >
                <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#1e3a5f", margin: 0 }}>
                  检测结果概览
                </h2>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: "20px",
                    fontSize: "13px",
                    fontWeight: 500,
                    backgroundColor: report.passed
                      ? "rgba(34,197,94,0.12)"
                      : "rgba(239,68,68,0.12)",
                    color: report.passed ? "#16a34a" : "#dc2626",
                  }}
                >
                  {report.passed ? "✅ 可交付" : "❌ 存在问题"}
                </span>
              </div>

              <p style={{ fontSize: "13px", color: "#4b5563", marginBottom: "16px" }}>
                {report.summary}
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "16px" }}>
                {[
                  {
                    value: report.totalItems,
                    label: "总字幕数",
                    bg: "rgba(243,244,246,0.6)",
                    color: "#1e3a5f",
                  },
                  {
                    value: report.errorCount,
                    label: "错误",
                    bg: "rgba(239,68,68,0.08)",
                    color: "#dc2626",
                  },
                  {
                    value: report.warningCount,
                    label: "警告",
                    bg: "rgba(234,179,8,0.08)",
                    color: "#ca8a04",
                  },
                  {
                    value: report.infoCount,
                    label: "提示",
                    bg: "rgba(59,130,246,0.08)",
                    color: "#2563eb",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    style={{
                      backgroundColor: item.bg,
                      borderRadius: "12px",
                      padding: "16px",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontSize: "28px", fontWeight: 700, color: item.color }}>
                      {item.value}
                    </div>
                    <div style={{ fontSize: "12px", color: item.color }}>{item.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: "12px", fontSize: "11px", color: "#9ca3af" }}>
                检测时间: {new Date(report.checkedAt).toLocaleString()}
              </div>
            </div>

            {/* 异常详情 */}
            <div style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "16px",
                }}
              >
                <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#1e3a5f", margin: 0 }}>
                  异常详情
                </h3>
                <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#4b5563" }}>类型:</span>
                    {(["all", "error", "warning", "info"] as const).map((type) => (
                      <button
                        key={type}
                        onClick={() => setFilterType(type)}
                        style={filterBtnStyle(filterType === type)}
                      >
                        {type === "all"
                          ? "全部"
                          : type === "error"
                            ? "错误"
                            : type === "warning"
                              ? "警告"
                              : "提示"}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#4b5563" }}>分类:</span>
                    {(["all", "translation", "timeline", "mask", "style"] as const).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setFilterCategory(cat)}
                        style={filterBtnStyle(filterCategory === cat)}
                      >
                        {cat === "all" ? "全部" : getCategoryLabel(cat)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredIssues.length === 0 ? (
                <div style={{ textAlign: "center", padding: "32px", color: "#9ca3af" }}>
                  <div style={{ fontSize: "36px", marginBottom: "8px" }}>✅</div>
                  <p style={{ margin: 0 }}>没有发现异常</p>
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    maxHeight: "400px",
                    overflowY: "auto",
                  }}
                >
                  {filteredIssues.map((issue, index) => {
                    const badge = getSeverityBadge(issue.severity);
                    return (
                      <div
                        key={`${issue.segmentId}-${index}`}
                        style={{
                          border: "1px solid rgba(0,0,0,0.06)",
                          borderRadius: "12px",
                          padding: "16px",
                          backgroundColor: "rgba(255,255,255,0.6)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                            <span style={{ fontSize: "20px" }}>{getTypeIcon(issue.type)}</span>
                            <div>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  marginBottom: "4px",
                                }}
                              >
                                <span
                                  style={{ fontWeight: 600, color: "#1e3a5f", fontSize: "13px" }}
                                >
                                  {issue.code}
                                </span>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: "4px",
                                    fontSize: "11px",
                                    backgroundColor: badge.bg,
                                    color: badge.color,
                                  }}
                                >
                                  {badge.label}
                                </span>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: "4px",
                                    fontSize: "11px",
                                    backgroundColor: "rgba(243,244,246,0.8)",
                                    color: "#4b5563",
                                  }}
                                >
                                  {getCategoryLabel(issue.category)}
                                </span>
                              </div>
                              <p style={{ fontSize: "13px", color: "#374151", margin: 0 }}>
                                {issue.message}
                              </p>
                              {issue.suggestedFix && (
                                <p
                                  style={{
                                    fontSize: "12px",
                                    color: "#6b7280",
                                    margin: "4px 0 0 0",
                                  }}
                                >
                                  💡 建议: {issue.suggestedFix}
                                </p>
                              )}
                            </div>
                          </div>
                          {issue.autoFixable && (
                            <span
                              style={{
                                fontSize: "11px",
                                color: "#16a34a",
                                backgroundColor: "rgba(34,197,94,0.1)",
                                padding: "4px 8px",
                                borderRadius: "4px",
                              }}
                            >
                              可自动修复
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

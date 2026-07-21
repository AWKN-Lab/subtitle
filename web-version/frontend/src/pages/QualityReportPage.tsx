import { useState } from "react";
import { useWorkspaceStore } from "../stores/workspaceStore";
import qualityCheckService, { QualityReport, QualityIssue } from "../services/qualityCheckService";
import { AlertTriangle, CheckCircle, Info, XCircle, Download, RefreshCw } from "lucide-react";

const categoryLabels: Record<string, string> = {
  timeline: "时间轴",
  translation: "翻译",
  mask: "遮挡",
  style: "样式",
};

const typeConfig = {
  error: { icon: XCircle, color: "text-red-600", bg: "bg-red-50", border: "border-red-200" },
  warning: { icon: AlertTriangle, color: "text-yellow-600", bg: "bg-yellow-50", border: "border-yellow-200" },
  info: { icon: Info, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-200" },
};

export default function QualityReportPage() {
  const subtitles = useWorkspaceStore((s) => s.subtitles);
  const [report, setReport] = useState<QualityReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [filter, setFilter] = useState<"all" | "error" | "warning" | "info">("all");

  const runCheck = async () => {
    if (subtitles.length === 0) return;
    setChecking(true);
    try {
      const r = await qualityCheckService.checkAll(subtitles);
      setReport(r);
    } finally {
      setChecking(false);
    }
  };

  const handleExport = () => {
    if (!report) return;
    const text = qualityCheckService.exportReport(report, "text");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quality-report-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredIssues = report
    ? filter === "all"
      ? report.issues
      : report.issues.filter((i) => i.type === filter)
    : [];

  return (
    <div>
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">质量报告</h1>
          <p className="text-gray-500 mt-1">检测字幕时间轴、翻译质量和遮挡问题</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={runCheck}
            disabled={checking || subtitles.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
            {checking ? "检测中..." : "开始检测"}
          </button>
          {report && (
            <button
              onClick={handleExport}
              className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              <Download className="w-4 h-4" />
              导出报告
            </button>
          )}
        </div>
      </div>

      {subtitles.length === 0 ? (
        <div className="bg-white rounded-lg shadow p-12 text-center">
          <p className="text-gray-500">暂无字幕数据，请先在 Workspace 中转写视频</p>
        </div>
      ) : report ? (
        <>
          <div className="grid grid-cols-4 gap-4 mb-6">
            <SummaryCard label="字幕总数" value={report.totalItems} color="text-gray-900" />
            <SummaryCard label="错误" value={report.errorCount} color="text-red-600" />
            <SummaryCard label="警告" value={report.warningCount} color="text-yellow-600" />
            <SummaryCard label="提示" value={report.infoCount} color="text-blue-600" />
          </div>

          <div className={`mb-4 p-4 rounded-lg ${report.passed ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"}`}>
            <div className="flex items-center gap-2">
              {report.passed ? (
                <CheckCircle className="w-5 h-5 text-green-600" />
              ) : (
                <XCircle className="w-5 h-5 text-red-600" />
              )}
              <span className={`font-medium ${report.passed ? "text-green-800" : "text-red-800"}`}>
                {report.summary}
              </span>
            </div>
          </div>

          <div className="mb-4 flex gap-2">
            {(["all", "error", "warning", "info"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 rounded-full text-sm font-medium ${
                  filter === f ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {f === "all" ? "全部" : f === "error" ? "错误" : f === "warning" ? "警告" : "提示"}
                {f !== "all" && report && (
                  <span className="ml-1">
                    ({report.issues.filter((i) => i.type === f).length})
                  </span>
                )}
              </button>
            ))}
          </div>

          {filteredIssues.length === 0 ? (
            <div className="bg-white rounded-lg shadow p-8 text-center">
              <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-2" />
              <p className="text-gray-600">当前筛选条件下无问题</p>
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow divide-y divide-gray-100">
              {filteredIssues.map((issue, idx) => (
                <IssueRow key={`${issue.code}-${issue.segmentId}-${idx}`} issue={issue} />
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="bg-white rounded-lg shadow p-12 text-center">
          <p className="text-gray-500">点击"开始检测"运行质量检查</p>
          <p className="text-gray-400 text-sm mt-1">当前 {subtitles.length} 条字幕待检测</p>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-white rounded-lg shadow p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

function IssueRow({ issue }: { issue: QualityIssue }) {
  const config = typeConfig[issue.type];
  const Icon = config.icon;

  return (
    <div className={`p-4 flex items-start gap-3 ${config.bg} border-l-4 ${config.border}`}>
      <Icon className={`w-5 h-5 mt-0.5 ${config.color}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-mono bg-gray-200 px-1.5 py-0.5 rounded">{issue.code}</span>
          <span className="text-xs bg-gray-100 px-1.5 py-0.5 rounded">{categoryLabels[issue.category] || issue.category}</span>
          <span className="text-xs text-gray-400">字幕 #{issue.segmentId}</span>
        </div>
        <p className="text-sm text-gray-800">{issue.message}</p>
        {issue.suggestedFix && (
          <p className="text-xs text-gray-500 mt-1">建议: {issue.suggestedFix}</p>
        )}
      </div>
      {issue.autoFixable && (
        <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">可自动修复</span>
      )}
    </div>
  );
}

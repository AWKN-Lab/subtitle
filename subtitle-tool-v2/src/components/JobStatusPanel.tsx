/**
 * JobStatusPanel - 任务状态实时面板组件
 * 展示 SSE 订阅的任务状态变化
 */

import { useEffect } from "react";
import { useSSEWithAuth } from "../hooks/useSSE";

interface JobStatusPanelProps {
  jobId: number;
  token: string;
  onStatusChange?: (status: string, progress: number) => void;
}

export function JobStatusPanel({ jobId, token, onStatusChange }: JobStatusPanelProps) {
  const { status, lastUpdate, updates, error, reconnect } = useSSEWithAuth({
    jobId,
    token,
    maxReconnects: 3,
  });

  useEffect(() => {
    if (lastUpdate && onStatusChange) {
      onStatusChange(lastUpdate.status, lastUpdate.progress);
    }
  }, [lastUpdate, onStatusChange]);

  const statusColors: Record<string, string> = {
    pending: "text-gray-400",
    processing: "text-blue-500",
    completed: "text-green-500",
    failed: "text-red-500",
    cancelled: "text-yellow-500",
  };

  const statusLabels: Record<string, string> = {
    pending: "等待中",
    processing: "处理中",
    completed: "已完成",
    failed: "失败",
    cancelled: "已取消",
  };

  return (
    <div className="bg-white rounded-lg shadow p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-medium">任务 #{jobId}</h3>
        <span
          className={`px-2 py-1 rounded text-sm ${
            status === "connected"
              ? "bg-green-100 text-green-800"
              : status === "connecting"
              ? "bg-yellow-100 text-yellow-800"
              : "bg-gray-100 text-gray-800"
          }`}
        >
          {status === "connected" ? "🟢 实时" : status === "connecting" ? "🟡 连接中" : "⚫ 断开"}
        </span>
      </div>

      {lastUpdate && (
        <div className="mb-4">
          <div className={`text-2xl font-bold ${statusColors[lastUpdate.status] || "text-gray-500"}`}>
            {statusLabels[lastUpdate.status] || lastUpdate.status}
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
            <div
              className="bg-blue-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${lastUpdate.progress}%` }}
            />
          </div>
          <div className="text-sm text-gray-500 mt-1">{lastUpdate.progress}%</div>
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
          {error}
          <button
            onClick={reconnect}
            className="ml-2 text-blue-500 underline"
          >
            重试
          </button>
        </div>
      )}

      {updates.length > 0 && (
        <div className="border-t pt-4">
          <h4 className="text-sm font-medium text-gray-500 mb-2">更新历史</h4>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {updates.slice().reverse().map((update, index) => (
              <div key={`${update.job_id}-${update.timestamp}-${index}`} className="text-sm">
                <span className={statusColors[update.status] || "text-gray-500"}>
                  [{statusLabels[update.status] || update.status}]
                </span>
                <span className="text-gray-400 ml-2">{update.progress}%</span>
                <span className="text-gray-300 ml-2 text-xs">
                  {new Date(update.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
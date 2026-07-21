import { useEffect, useRef, useState, useCallback } from "react";
import "./LogStream.css";

export interface LogEntry {
  task_id: number;
  level: "info" | "warning" | "error" | "success";
  message: string;
  timestamp: string;
  step?: string;
}

export interface LogStreamProps {
  taskId: number | null;
  baseUrl?: string;
  token?: string;
  maxLogs?: number;
  autoScroll?: boolean;
}

type ConnectionStatus = "connecting" | "connected" | "disconnected" | "error";

const levelIcons: Record<string, string> = {
  info: "⏳",
  warning: "⚠️",
  error: "❌",
  success: "✅",
};

function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    const hours = date.getHours().toString().padStart(2, "0");
    const minutes = date.getMinutes().toString().padStart(2, "0");
    const seconds = date.getSeconds().toString().padStart(2, "0");
    return `${hours}:${minutes}:${seconds}`;
  } catch {
    return "--:--:--";
  }
}

export function LogStream({
  taskId,
  baseUrl = window.location.origin,
  token,
  maxLogs = 500,
  autoScroll = true,
}: LogStreamProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const shouldScrollRef = useRef(true);

  const disconnect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setStatus("disconnected");
  }, []);

  const connect = useCallback(() => {
    if (taskId === null) {
      setStatus("disconnected");
      return;
    }

    disconnect();

    setStatus("connecting");
    setError(null);

    let url = `${baseUrl}/api/v1/task/${taskId}/logs/stream`;
    if (token) {
      const separator = url.includes("?") ? "&" : "?";
      url = `${url}${separator}token=${encodeURIComponent(token)}`;
    }

    const eventSource = new EventSource(url, {
      withCredentials: false,
    });

    eventSource.onopen = () => {
      setStatus("connected");
      setError(null);
    };

    eventSource.onerror = (err) => {
      console.error("[LogStream] SSE Error:", err);
      setStatus("error");
      setError("连接错误");
      eventSource.close();
      eventSourceRef.current = null;
    };

    eventSource.addEventListener("log", (event: MessageEvent) => {
      try {
        const logEntry: LogEntry = JSON.parse(event.data);
        setLogs((prev) => {
          const newLogs = [...prev, logEntry];
          return newLogs.slice(-maxLogs);
        });
      } catch (e) {
        console.error("[LogStream] Parse error:", e);
      }
    });

    eventSource.addEventListener("heartbeat", () => {
    });

    eventSource.addEventListener("error", (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        setError(data.error || "未知错误");
      } catch {
        setError("服务器错误");
      }
    });

    eventSourceRef.current = eventSource;
  }, [taskId, token, baseUrl, maxLogs, disconnect]);

  useEffect(() => {
    connect();
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  useEffect(() => {
    if (!isPaused && autoScroll && shouldScrollRef.current && listContainerRef.current) {
      listContainerRef.current.scrollTop = listContainerRef.current.scrollHeight;
    }
  }, [logs, isPaused, autoScroll]);

  const handleScroll = useCallback(() => {
    if (!listContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = listContainerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
    shouldScrollRef.current = isAtBottom;
  }, []);

  const handleClearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  const handleScrollToBottom = useCallback(() => {
    if (listContainerRef.current) {
      listContainerRef.current.scrollTop = listContainerRef.current.scrollHeight;
      shouldScrollRef.current = true;
    }
  }, []);

  const statusText = {
    connecting: "连接中...",
    connected: "实时接收",
    disconnected: "未连接",
    error: "连接错误",
  };

  const statusColor = {
    connecting: "#f59e0b",
    connected: "#10b981",
    disconnected: "#6b7280",
    error: "#ef4444",
  };

  return (
    <div className="log-stream-container">
      <div className="log-stream-header">
        <div className="log-stream-title">
          <span className="log-stream-icon">📋</span>
          <span>处理日志</span>
        </div>
        <div
          className="log-stream-status"
          style={{ color: statusColor[status] }}
        >
          <span
            className={`status-dot ${status}`}
            style={{ backgroundColor: statusColor[status] }}
          />
          <span>{statusText[status]}</span>
        </div>
      </div>

      <div
        ref={listContainerRef}
        className="log-stream-list"
        onScroll={handleScroll}
      >
        {logs.length === 0 ? (
          <div className="log-stream-empty">
            <span>等待日志输出...</span>
          </div>
        ) : (
          logs.map((log, index) => (
            <div
              key={`${log.timestamp}-${index}`}
              className={`log-entry log-entry-${log.level}`}
            >
              <span className="log-entry-icon">
                {levelIcons[log.level] || "⏳"}
              </span>
              <span className="log-entry-time">
                {formatTimestamp(log.timestamp)}
              </span>
              {log.step && (
                <span className="log-entry-step">[{log.step}]</span>
              )}
              <span className="log-entry-message">{log.message}</span>
            </div>
          ))
        )}
      </div>

      {error && (
        <div className="log-stream-error">
          <span>❌ {error}</span>
        </div>
      )}

      <div className="log-stream-controls">
        <button
          className={`log-control-btn ${isPaused ? "active" : ""}`}
          onClick={handleTogglePause}
          title={isPaused ? "恢复自动滚动" : "暂停自动滚动"}
        >
          {isPaused ? "▶️ 恢复" : "⏸️ 暂停"}
        </button>
        <button
          className="log-control-btn"
          onClick={handleScrollToBottom}
          title="滚动到底部"
        >
          ⬇️ 底部
        </button>
        <button
          className="log-control-btn log-control-btn-danger"
          onClick={handleClearLogs}
          title="清空日志"
        >
          🗑️ 清空
        </button>
      </div>
    </div>
  );
}

export default LogStream;
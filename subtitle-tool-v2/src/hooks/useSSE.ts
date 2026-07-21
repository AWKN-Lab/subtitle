/**
 * useSSE - SSE 实时任务状态订阅 Hook
 * 用于订阅后端任务状态变化，实现实时 UI 更新
 * 
 * 注意: SSE (EventSource) 不支持自定义 headers，
 * 因此 token 通过 query 参数传递（需要在后端配置信任参数）
 */

import { useEffect, useRef, useState, useCallback } from "react";

export interface JobUpdate {
  job_id: number;
  status: string;
  progress: number;
  timestamp: string;
}

export interface SSEOptions {
  /** SSE 端点路径，如 /sse/jobs/1 */
  path: string;
  /** 认证 Token（通过 query 参数传递） */
  token?: string;
  /** 基础 URL，默认使用当前页面的 origin */
  baseUrl?: string;
  /** 自动重连间隔（毫秒），默认 5000 */
  reconnectInterval?: number;
  /** 最大重连次数，默认 5 */
  maxReconnects?: number;
}

export interface SSEState {
  /** 连接状态 */
  status: "connecting" | "connected" | "disconnected" | "error";
  /** 最后一次更新 */
  lastUpdate: JobUpdate | null;
  /** 更新历史（保留最近 10 条） */
  updates: JobUpdate[];
  /** 错误信息 */
  error: string | null;
  /** 手动断开连接 */
  disconnect: () => void;
  /** 手动重连 */
  reconnect: () => void;
}

export function useSSE(options: SSEOptions): SSEState {
  const {
    path,
    token,
    baseUrl = window.location.origin,
    reconnectInterval = 5000,
    maxReconnects = 5,
  } = options;

  const [status, setStatus] = useState<SSEState["status"]>("disconnected");
  const [lastUpdate, setLastUpdate] = useState<JobUpdate | null>(null);
  const [updates, setUpdates] = useState<JobUpdate[]>([]);
  const [error, setError] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectCountRef = useRef(0);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);

  const disconnect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    setStatus("disconnected");
  }, []);

  const connect = useCallback(() => {
    disconnect();

    setStatus("connecting");
    setError(null);

    let url = `${baseUrl}${path}`;
    if (token) {
      const separator = url.includes("?") ? "&" : "?";
      url = `${url}${separator}token=${encodeURIComponent(token)}`;
    }

    const eventSource = new EventSource(url, {
      withCredentials: false,
    });

    eventSource.onopen = () => {
      setStatus("connected");
      reconnectCountRef.current = 0;
      setError(null);
    };

    eventSource.onerror = (err) => {
      console.error("[useSSE] Error:", err);
      setStatus("error");
      setError("连接错误");

      eventSource.close();
      eventSourceRef.current = null;

      if (reconnectCountRef.current < maxReconnects) {
        reconnectCountRef.current++;
        setStatus("connecting");
        reconnectTimerRef.current = setTimeout(connect, reconnectInterval);
      } else {
        setStatus("disconnected");
        setError(`重连失败（已尝试 ${maxReconnects} 次）`);
      }
    };

    eventSource.addEventListener("job_update", (event: MessageEvent) => {
      try {
        const data: JobUpdate = JSON.parse(event.data);
        setLastUpdate(data);
        setUpdates((prev) => [...prev.slice(-9), data]);
      } catch (e) {
        console.error("[useSSE] Parse error:", e);
      }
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
  }, [path, token, baseUrl, disconnect, maxReconnects, reconnectInterval]);

  const reconnect = useCallback(() => {
    reconnectCountRef.current = 0;
    connect();
  }, [connect]);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    status,
    lastUpdate,
    updates,
    error,
    disconnect,
    reconnect,
  };
}

/**
 * 带 Token 注入的 SSE 连接
 * 自动在 URL query 参数中注入 token
 */
export function useSSEWithAuth(options: Omit<SSEOptions, "path"> & { jobId: number | "all" }) {
  const { jobId, token, ...rest } = options;

  const path = jobId === "all" ? "/sse/jobs" : `/sse/jobs/${jobId}`;

  return useSSE({
    path,
    token,
    ...rest,
  });
}
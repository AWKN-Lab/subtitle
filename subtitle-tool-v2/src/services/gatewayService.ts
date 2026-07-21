import { getRuntimeStatus, RuntimeReport } from "./runtimeService";

export type JobStatus =
  | "queued"
  | "preparing"
  | "running"
  | "cancelling"
  | "cancelled"
  | "succeeded"
  | "failed"
  | "interrupted";

export interface GatewayJob {
  job_id: string;
  type: "transcribe" | "translate" | "translate_quality";
  status: JobStatus;
  progress: number;
  stage: string;
  input_refs: string[];
  output_refs: string[];
  payload: Record<string, unknown>;
  error?: {
    error_code?: string;
    message?: string;
    type?: string;
  } | null;
  created_at: number;
  updated_at: number;
  cancel_requested: boolean;
  resumable: boolean;
}

export interface GatewayArtifact {
  artifact_id: string;
  project_id?: string | null;
  kind: string;
  path: string;
  size_bytes: number;
  metadata: Record<string, unknown>;
  created_at: number;
}

export interface GatewayCapabilities {
  gateway: {
    status: string;
    ready: boolean;
    instance_id: string;
    data_leaves_device: boolean;
  };
  services: Record<
    string,
    {
      status: string;
      ready: boolean;
      http_status?: number | null;
      provider?: string | null;
      data_leaves_device?: boolean | null;
      reason?: string | null;
    }
  >;
}

interface GatewaySession {
  baseUrl: string;
  token: string;
  runtime: RuntimeReport;
}

let cachedSession: GatewaySession | null = null;
let pendingSession: Promise<GatewaySession> | null = null;

function normalizedUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

async function resolveGatewaySession(forceRefresh = false): Promise<GatewaySession> {
  if (!window.__TAURI__) {
    const baseUrl = normalizedUrl(
      import.meta.env.VITE_GATEWAY_API_URL || "http://127.0.0.1:19001",
    );
    const token = String(import.meta.env.VITE_GATEWAY_SESSION_TOKEN || "").trim();
    if (!token) {
      throw new Error("浏览器开发模式缺少 VITE_GATEWAY_SESSION_TOKEN");
    }
    return {
      baseUrl,
      token,
      runtime: {
        runtimeRoot: null,
        pythonExecutable: null,
        logDirectory: "",
        requiredReady: true,
        gatewayUrl: baseUrl,
        sessionToken: token,
        services: [],
      },
    };
  }

  if (!forceRefresh && cachedSession) {
    return cachedSession;
  }
  if (!forceRefresh && pendingSession) {
    return pendingSession;
  }

  pendingSession = (async () => {
    let runtime = await getRuntimeStatus();
    if (!runtime.gatewayUrl || !runtime.sessionToken) {
      const { startRuntime } = await import("./runtimeService");
      runtime = await startRuntime();
    }
    if (!runtime.gatewayUrl || !runtime.sessionToken) {
      throw new Error("本地 Gateway 尚未就绪，请查看运行时诊断日志");
    }
    const session = {
      baseUrl: normalizedUrl(runtime.gatewayUrl),
      token: runtime.sessionToken,
      runtime,
    };
    cachedSession = session;
    return session;
  })();

  try {
    return await pendingSession;
  } finally {
    pendingSession = null;
  }
}

async function readGatewayError(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as {
      detail?: string | { message?: string; error_code?: string };
    };
    if (typeof parsed.detail === "string") {
      return parsed.detail;
    }
    if (parsed.detail?.message) {
      const code = parsed.detail.error_code ? `[${parsed.detail.error_code}] ` : "";
      return `${code}${parsed.detail.message}`;
    }
  } catch {
    // 使用下方截断文本。
  }
  return text.trim().slice(0, 500) || `HTTP ${response.status}`;
}

export async function gatewayFetch(
  path: string,
  init: RequestInit = {},
  retryOnSessionFailure = true,
): Promise<Response> {
  const session = await resolveGatewaySession();
  const headers = new Headers(init.headers);
  headers.set("X-Subtitle-Session", session.token);
  const response = await fetch(`${session.baseUrl}${path}`, {
    ...init,
    headers,
  });

  if (response.status === 401 && retryOnSessionFailure && window.__TAURI__) {
    cachedSession = null;
    const refreshed = await resolveGatewaySession(true);
    headers.set("X-Subtitle-Session", refreshed.token);
    return fetch(`${refreshed.baseUrl}${path}`, {
      ...init,
      headers,
    });
  }
  return response;
}

export async function gatewayJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await gatewayFetch(path, init);
  if (!response.ok) {
    throw new Error(await readGatewayError(response));
  }
  return response.json() as Promise<T>;
}

export async function getGatewaySession(): Promise<GatewaySession> {
  return resolveGatewaySession();
}

export async function getCapabilities(): Promise<GatewayCapabilities> {
  return gatewayJson<GatewayCapabilities>("/v1/capabilities");
}

export async function registerArtifact(input: {
  path: string;
  kind?: string;
  projectId?: string;
  metadata?: Record<string, unknown>;
}): Promise<GatewayArtifact> {
  return gatewayJson<GatewayArtifact>("/v1/artifacts/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: input.path,
      kind: input.kind || "source",
      project_id: input.projectId || null,
      metadata: input.metadata || {},
    }),
  });
}

export async function createJob(input: {
  type: GatewayJob["type"];
  inputRefs?: string[];
  payload?: Record<string, unknown>;
  resumable?: boolean;
}): Promise<GatewayJob> {
  return gatewayJson<GatewayJob>("/v1/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: input.type,
      input_refs: input.inputRefs || [],
      payload: input.payload || {},
      resumable: input.resumable || false,
    }),
  });
}

export async function getJob(jobId: string): Promise<GatewayJob> {
  return gatewayJson<GatewayJob>(`/v1/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelJob(jobId: string): Promise<GatewayJob> {
  return gatewayJson<GatewayJob>(`/v1/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
}

export async function getArtifact(artifactId: string): Promise<GatewayArtifact> {
  return gatewayJson<GatewayArtifact>(`/v1/artifacts/${encodeURIComponent(artifactId)}`);
}

export async function waitForJob(
  jobId: string,
  options: {
    signal?: AbortSignal;
    pollIntervalMs?: number;
    onUpdate?: (job: GatewayJob) => void;
  } = {},
): Promise<GatewayJob> {
  const interval = Math.max(250, options.pollIntervalMs || 500);
  while (true) {
    if (options.signal?.aborted) {
      await cancelJob(jobId).catch(() => undefined);
      throw new Error("__ABORTED__");
    }
    const job = await getJob(jobId);
    options.onUpdate?.(job);
    if (["cancelled", "succeeded", "failed", "interrupted"].includes(job.status)) {
      return job;
    }
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(resolve, interval);
      options.signal?.addEventListener(
        "abort",
        () => {
          window.clearTimeout(timeout);
          reject(new Error("__ABORTED__"));
        },
        { once: true },
      );
    });
  }
}

export interface ServiceRuntimeStatus {
  id: string;
  displayName: string;
  script: string;
  port: number;
  healthUrl: string;
  required: boolean;
  processState: "managed" | "starting" | "external" | "stopped" | "unknown" | string;
  pid?: number | null;
  startedAtEpochSeconds?: number | null;
  reachable: boolean;
  httpStatus?: number | null;
  capabilityReady?: boolean | null;
  capabilityStatus?: string | null;
  lastError?: string | null;
}

export interface RuntimeReport {
  runtimeRoot?: string | null;
  pythonExecutable?: string | null;
  logDirectory: string;
  requiredReady: boolean;
  gatewayUrl?: string | null;
  sessionToken?: string | null;
  runtimeId?: string | null;
  services: ServiceRuntimeStatus[];
}

export interface RuntimeStartRequest {
  serviceIds?: string[];
  startupTimeoutSeconds?: number;
}

export interface RuntimeStopRequest {
  serviceIds?: string[];
}

async function invokeRuntime<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!window.__TAURI__) {
    throw new Error("本地运行时控制仅支持桌面应用");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

export async function getRuntimeStatus(): Promise<RuntimeReport> {
  return invokeRuntime<RuntimeReport>("runtime_status");
}

export async function startRuntime(request?: RuntimeStartRequest): Promise<RuntimeReport> {
  return invokeRuntime<RuntimeReport>("start_runtime", {
    request: request ?? null,
  });
}

export async function stopRuntime(request?: RuntimeStopRequest): Promise<RuntimeReport> {
  return invokeRuntime<RuntimeReport>("stop_runtime", {
    request: request ?? null,
  });
}

export async function restartRuntimeService(
  serviceId: string,
  startupTimeoutSeconds?: number,
): Promise<RuntimeReport> {
  const normalized = serviceId.trim();
  if (!normalized) {
    throw new Error("serviceId 不能为空");
  }
  return invokeRuntime<RuntimeReport>("restart_runtime_service", {
    request: {
      serviceId: normalized,
      startupTimeoutSeconds: startupTimeoutSeconds ?? null,
    },
  });
}

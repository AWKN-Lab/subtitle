import { servicesConfig } from "../config/services";

const BASE = servicesConfig.backendUrl;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("auth_token") || "";
  const resp = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || `请求失败: ${resp.status}`);
  }
  return resp.json();
}

export interface UserPreference {
  preferred_source_lang: string;
  preferred_target_lang: string;
  preferred_engine: string;
  preferred_voice: string | null;
}

export interface RecentTask {
  id: number;
  project_id: number | null;
  video_name: string | null;
  status: string;
  progress: number;
  created_at: string;
  thumbnail_path: string | null;
}

export interface EngineInfo {
  engine_id: string;
  status: string;
  success_rate: number | null;
  latency_ms: number | null;
  recommended: boolean;
}

export interface EngineRecommendResult {
  engines: EngineInfo[];
  recommended: EngineInfo | null;
}

export interface EngineHealthInfo {
  engine_id: string;
  language: string | null;
  status: string;
  success_rate: number | null;
  latency_ms: number | null;
  checked_at: string;
}

export interface LangSupportMap {
  [engineId: string]: string[];
}

export const homeService = {
  getPreferences: () =>
    request<{ preference: UserPreference | null }>("/v1/users/me/preferences"),

  updatePreferences: (pref: Partial<UserPreference>) =>
    request<{ success: boolean }>("/v1/users/me/preferences", {
      method: "PUT",
      body: JSON.stringify(pref),
    }),

  getRecentTasks: (limit: number = 10) =>
    request<{ tasks: RecentTask[] }>(`/v1/users/me/history?limit=${limit}`),

  recommendEngine: (sourceLang: string, targetLang: string, taskType: string = "transcribe") =>
    request<EngineRecommendResult>(
      `/v1/engines/recommend?source_lang=${encodeURIComponent(sourceLang)}&target_lang=${encodeURIComponent(targetLang)}&task_type=${taskType}`,
    ),

  getEngineHealth: () =>
    request<{ engines: EngineHealthInfo[] }>("/v1/engines/health"),

  getLanguageSupport: () =>
    request<{ engines: LangSupportMap }>("/v1/engines/lang-support"),

  generateThumbnail: (taskId: string, videoPath: string) =>
    request<{ success: boolean; thumbnail_path: string }>(
      `/v1/engines/tasks/${taskId}/thumbnail?video_path=${encodeURIComponent(videoPath)}`,
      { method: "POST" },
    ),
};

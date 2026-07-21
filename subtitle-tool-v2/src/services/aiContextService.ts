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

export interface AIContext {
  currentTaskId?: string;
  lastAction?: string;
  preferredLang?: string;
  history?: Array<{ role: string; content: string }>;
}

export interface IntentMatch {
  intent: string;
  confidence: number;
  params: Record<string, string>;
  suggested_action: string;
}

export interface ParseIntentResult {
  matches: IntentMatch[];
  top_match: IntentMatch | null;
  fallback_suggestions: string[] | null;
}

export interface LastTaskInfo {
  id: number;
  project_id: number | null;
  status: string;
  progress: number;
  name: string | null;
}

export const aiContextService = {
  getContext: (sessionId: string) =>
    request<{ context: AIContext | null }>(`/v1/ai/context?session_id=${encodeURIComponent(sessionId)}`),

  updateContext: (sessionId: string, context: AIContext) =>
    request<{ success: boolean }>("/v1/ai/context", {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId, context_json: context }),
    }),

  getLastTask: () => request<{ task: LastTaskInfo | null }>("/v1/ai/context/last-task"),

  parseIntent: (text: string) =>
    request<ParseIntentResult>(`/v1/ai/parse-intent?text=${encodeURIComponent(text)}`, {
      method: "POST",
    }),
};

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

export interface PostProcessJob {
  id: number;
  status: string;
  output_audio_path: string | null;
  process_type: string;
  created_at: string;
  completed_at: string | null;
}

export const audioService = {
  normalize: (audioPath: string, targetLufs: number = -16.0) =>
    request<{ success: boolean; job_id: number; output_path: string; status: string }>("/v1/audio/normalize", {
      method: "POST",
      body: JSON.stringify({ audio_path: audioPath, target_lufs: targetLufs }),
    }),

  denoise: (audioPath: string, strength: number = 0.5) =>
    request<{ success: boolean; job_id: number; output_path: string; status: string }>("/v1/audio/denoise", {
      method: "POST",
      body: JSON.stringify({ audio_path: audioPath, strength }),
    }),

  mix: (dubbedAudioPath: string, originalVideoPath: string, bgmVolumeRatio: number = 0.3) =>
    request<{ success: boolean; job_id: number; output_path: string; status: string }>("/v1/audio/mix", {
      method: "POST",
      body: JSON.stringify({
        dubbed_audio_path: dubbedAudioPath,
        original_video_path: originalVideoPath,
        bgm_volume_ratio: bgmVolumeRatio,
      }),
    }),

  getPostProcessStatus: (jobId: number) =>
    request<PostProcessJob>(`/v1/audio/postprocess/${jobId}`),

  generateVoicePreview: (voiceId: string, engineId: string, language: string) =>
    request<{ success: boolean; preview_url: string }>(
      `/v1/voices/preview/${voiceId}/generate?engine_id=${engineId}&language=${language}`,
      { method: "POST" },
    ),
};

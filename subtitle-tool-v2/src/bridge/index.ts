import { servicesConfig } from "../config/services";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const BACKEND_API_URL = servicesConfig.backendUrl;

export interface PickResult {
  path: string;
  name: string;
  isWebUpload?: boolean;
  fileId?: number;
}

export async function pickVideo(): Promise<PickResult | null> {
  if (isTauri) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      multiple: false,
      filters: [{ name: "视频", extensions: ["mp4", "mkv", "avi", "mov", "webm"] }],
    });
    if (selected) {
      const path = selected as string;
      return { path, name: path.split(/[\\/]/).pop() || "" };
    }
    return null;
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "video/*,.mp4,.mkv,.avi,.mov,.webm";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        const formData = new FormData();
        formData.append("file", file);
        const resp = await fetch(`${BACKEND_API_URL}/v1/files/upload`, {
          method: "POST",
          body: formData,
        });
        if (!resp.ok) throw new Error("Upload failed");
        const data = await resp.json();
        resolve({
          path: String(data.id || data.file_id || data.path),
          name: file.name,
          isWebUpload: true,
          fileId: data.id || data.file_id,
        });
      } catch (e) {
        console.error("[bridge] Video upload failed:", e);
        resolve(null);
      }
    };
    input.click();
  });
}

export async function pickFile(
  filters?: { name: string; extensions: string[] }[],
): Promise<PickResult | null> {
  if (isTauri) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({ multiple: false, filters });
    if (selected) {
      const path = selected as string;
      return { path, name: path.split(/[\\/]/).pop() || "" };
    }
    return null;
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    if (filters?.[0]?.extensions) {
      input.accept = filters[0].extensions.map((e) => `.${e}`).join(",");
    }
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        const formData = new FormData();
        formData.append("file", file);
        const resp = await fetch(`${BACKEND_API_URL}/v1/files/upload`, {
          method: "POST",
          body: formData,
        });
        if (!resp.ok) throw new Error("Upload failed");
        const data = await resp.json();
        resolve({
          path: String(data.id || data.file_id || data.path),
          name: file.name,
          isWebUpload: true,
          fileId: data.id || data.file_id,
        });
      } catch (e) {
        console.error("[bridge] File upload failed:", e);
        resolve(null);
      }
    };
    input.click();
  });
}

export async function saveFile(content: string, filename: string, targetDir?: string): Promise<string> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    if (targetDir) {
      return await invoke<string>("save_srt_file", {
        targetDir,
        filename,
        content,
      });
    }
    const { save } = await import("@tauri-apps/plugin-dialog");
    const savePath = await save({ defaultPath: filename });
    if (savePath) {
      await invoke("save_srt_file", { targetDir: "", filename: savePath, content });
      return savePath;
    }
    return "";
  }

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function getAudioUrl(path: string): string {
  if (isTauri) {
    const { convertFileSrc } = require("@tauri-apps/api/core") as { convertFileSrc: (p: string) => string };
    return convertFileSrc(path);
  }

  if (/^\d+$/.test(path)) {
    return `${BACKEND_API_URL}/v1/files/${path}/audio`;
  }

  const baseUrl = BACKEND_API_URL.replace("/api", "");
  if (path.startsWith("/")) return `${baseUrl}${path}`;
  return `${baseUrl}/${path}`;
}

export async function invokeCommand<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<T>(command, args);
  }

  const resp = await fetch(`${BACKEND_API_URL}/v1/bridge/${command}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args || {}),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || `Bridge command failed: ${command}`);
  }
  return resp.json();
}

export async function openFolder(path: string): Promise<void> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_folder", { path });
    return;
  }
}

export async function importDouyinVideo(url: string): Promise<{ file_path: string; title: string; video_id: string }> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke("import_douyin_video", { url });
  }
  const resp = await fetch(`${BACKEND_API_URL}/v1/douyin/download`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || "抖音下载失败");
  }
  return resp.json();
}

export async function searchPexels(
  query: string,
  type: "video" | "photo" = "video",
  page: number = 1,
  perPage: number = 12,
): Promise<{
  success: boolean;
  data: Array<{
    id: number;
    type: string;
    url: string;
    image: string;
    duration: number;
    width: number;
    height: number;
    user: string;
    video_files?: Array<{ id: number; quality: string; file_type: string; width: number; height: number; link: string }>;
    image_small?: string;
    image_medium?: string;
    image_large?: string;
    image_original?: string;
  }>;
  total_results: number;
  page: number;
  per_page: number;
  has_next: boolean;
}> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke("search_pexels", { query, searchType: type, page, perPage });
  }
  const params = new URLSearchParams({ query, type, per_page: String(perPage), page: String(page), orientation: "landscape" });
  const resp = await fetch(`${BACKEND_API_URL}/v1/media/search?${params}`);
  return resp.json();
}

export interface EngineHealthStatus {
  whisper: boolean;
  translate: boolean;
  tts: boolean;
  speaker: boolean;
}

export async function checkEngineHealth(): Promise<EngineHealthStatus> {
  if (isTauri) {
    const ports = { whisper: 19002, translate: 19004, tts: 19005, speaker: 19006 };
    const results: EngineHealthStatus = { whisper: false, translate: false, tts: false, speaker: false };
    await Promise.all(
      (Object.entries(ports) as [keyof EngineHealthStatus, number][]).map(async ([key, port]) => {
        try {
          const resp = await fetch(`http://localhost:${port}/health`, { signal: AbortSignal.timeout(3000) });
          results[key] = resp.ok;
        } catch {
          results[key] = false;
        }
      }),
    );
    return results;
  }
  const resp = await fetch(`${BACKEND_API_URL}/v1/engines/health`);
  return resp.json();
}

export interface AppVersionInfo {
  version: string;
  release_date: string;
  download_url: string;
  changelog: string[];
  is_mandatory: boolean;
}

export async function checkForUpdates(currentVersion?: string): Promise<{
  needs_update: boolean;
  version_info: AppVersionInfo | null;
}> {
  if (isTauri) {
    try {
      const resp = await fetch("https://api.github.com/repos/AWKN-Lab/subtitle-tool/releases/latest", {
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) return { needs_update: false, version_info: null };
      const release = await resp.json();
      const latestVersion = release.tag_name?.replace(/^v/, "") || "";
      const localVersion = currentVersion || "1.0.0";
      const needsUpdate = latestVersion > localVersion;
      return {
        needs_update: needsUpdate,
        version_info: needsUpdate
          ? {
              version: latestVersion,
              release_date: release.published_at || "",
              download_url: release.assets?.[0]?.browser_download_url || release.html_url,
              changelog: release.body?.split("\n").filter((l: string) => l.trim()) || [],
              is_mandatory: false,
            }
          : null,
      };
    } catch {
      return { needs_update: false, version_info: null };
    }
  }
  const resp = await fetch(`${BACKEND_API_URL}/v1/version/latest`);
  if (!resp.ok) return { needs_update: false, version_info: null };
  return resp.json();
}

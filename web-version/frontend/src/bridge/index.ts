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
    return `https://tauri.localhost/${encodeURIComponent(path)}`;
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

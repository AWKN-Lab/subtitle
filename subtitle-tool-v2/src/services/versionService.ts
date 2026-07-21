import { API_BASE_URL } from "../config/services";
import { PRODUCT } from "../config/product";
import { checkForUpdates as bridgeCheckForUpdates, isTauri } from "../bridge";

export interface VersionInfo {
  version: string;
  release_date: string;
  download_url: string;
  changelog: string[];
  is_mandatory: boolean;
}

export interface VersionCheckResponse {
  current_version: string;
  latest_version: string;
  needs_update: boolean;
  version_info: VersionInfo | null;
}

const REMIND_LATER_KEY = "subtitle_tool_update_remind_time";
const REMIND_DELAY_MS = 24 * 60 * 60 * 1000;

export async function checkLatestVersion(): Promise<VersionCheckResponse> {
  try {
    if (isTauri) {
      const result = await bridgeCheckForUpdates(getLocalVersion());
      return {
        current_version: getLocalVersion(),
        latest_version: result.version_info?.version || "",
        needs_update: result.needs_update,
        version_info: result.version_info || null,
      };
    }

    const response = await fetch(`${API_BASE_URL}/v1/version/latest`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      console.error("[版本检查] 请求失败:", response.status);
      return emptyVersionResponse(getLocalVersion());
    }

    return await response.json();
  } catch (error) {
    console.error("[版本检查] 网络错误:", error);
    return emptyVersionResponse(getLocalVersion());
  }
}

export async function checkVersionUpdate(
  currentVersion: string,
): Promise<VersionCheckResponse> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/version/check/${encodeURIComponent(currentVersion)}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      },
    );

    if (!response.ok) {
      console.error("[版本检查] 请求失败:", response.status);
      return emptyVersionResponse(currentVersion);
    }

    return await response.json();
  } catch (error) {
    console.error("[版本检查] 网络错误:", error);
    return emptyVersionResponse(currentVersion);
  }
}

function emptyVersionResponse(currentVersion: string): VersionCheckResponse {
  return {
    current_version: currentVersion,
    latest_version: "",
    needs_update: false,
    version_info: null,
  };
}

export function getRemindLaterTime(): number | null {
  const savedTime = localStorage.getItem(REMIND_LATER_KEY);
  if (!savedTime) return null;
  const parsed = Number.parseInt(savedTime, 10);
  if (!Number.isFinite(parsed)) {
    localStorage.removeItem(REMIND_LATER_KEY);
    return null;
  }
  return parsed;
}

export function setRemindLaterTime(): void {
  const remindTime = Date.now() + REMIND_DELAY_MS;
  localStorage.setItem(REMIND_LATER_KEY, remindTime.toString());
}

export function clearRemindLaterTime(): void {
  localStorage.removeItem(REMIND_LATER_KEY);
}

export function shouldRemindLater(): boolean {
  const remindTime = getRemindLaterTime();
  return remindTime !== null && Date.now() < remindTime;
}

export function getLocalVersion(): string {
  return PRODUCT.version;
}

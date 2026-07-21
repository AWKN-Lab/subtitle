export interface ShowConfirmOptions {
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
}

export async function showConfirm(
  message: string,
  options: ShowConfirmOptions = {},
): Promise<boolean> {
  const { title = "确认", okLabel = "确定", cancelLabel = "取消" } = options;

  if (window.__TAURI__) {
    try {
      const { confirm } = await import("@tauri-apps/plugin-dialog");
      return await confirm(message, { title, okLabel, cancelLabel });
    } catch (error) {
      console.warn("[showConfirm] Tauri dialog API 不可用，降级为浏览器 confirm:", error);
      return confirm(message);
    }
  }

  return confirm(message);
}

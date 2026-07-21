import { isTauri, invokeCommand, saveFile } from "../bridge";
import { SubtitleSegment } from "../types";

export interface ExportOptions {
  video_path: string;
  subtitle_path: string;
  output_path: string;
  mode: string;
}

interface ExportResult {
  success: boolean;
  output_path: string;
  message: string;
}

export async function checkFfmpeg(): Promise<boolean> {
  if (isTauri) {
    try {
      return await invokeCommand<boolean>("check_ffmpeg");
    } catch {
      return false;
    }
  }
  try {
    const { servicesConfig } = await import("../config/services");
    const resp = await fetch(`${servicesConfig.backendUrl}/v1/health`);
    return resp.ok;
  } catch {
    return false;
  }
}

export async function exportVideo(
  videoPath: string,
  subtitleContent: string,
  mode: "burn" | "softsub",
  defaultFilename: string,
): Promise<{ success: boolean; outputPath?: string; message: string }> {
  try {
    if (videoPath.startsWith("blob:")) {
      return { success: false, message: "请使用文件路径导入视频，不支持 blob URL" };
    }

    if (isTauri) {
      const ext = mode === "burn" ? "mp4" : "mkv";
      const filter =
        mode === "burn"
          ? [{ name: "MP4 Video", extensions: ["mp4"] }]
          : [{ name: "MKV Video", extensions: ["mkv"] }];

      const { save } = await import("@tauri-apps/plugin-dialog");
      const outputPath = await save({
        defaultPath: defaultFilename.replace(
          /\.[^.]+$/,
          `_${mode === "burn" ? "burned" : "embedded"}.${ext}`,
        ),
        filters: [...filter, { name: "All Files", extensions: ["*"] }],
      });

      if (!outputPath) {
        return { success: false, message: "用户取消选择" };
      }

      const subtitlePath = await invokeCommand<string | null>("save_subtitle_file", {
        content: subtitleContent,
      }).catch(() => null);

      if (!subtitlePath) {
        return { success: false, message: "无法创建字幕临时文件" };
      }

      const result = await invokeCommand<ExportResult>("export_video", {
        options: {
          video_path: videoPath,
          subtitle_path: subtitlePath,
          output_path: outputPath,
          mode,
        },
      });

      invokeCommand<void>("cleanup_temp_file", { path: subtitlePath }).catch(() => {});

      return {
        success: result.success,
        outputPath: result.output_path,
        message: result.message,
      };
    }

    const srtFilename = defaultFilename.replace(/\.[^.]+$/, ".srt");
    await saveFile(subtitleContent, srtFilename);

    const result = await invokeCommand<ExportResult>("export_video", {
      options: {
        video_path: videoPath,
        subtitle_content: subtitleContent,
        mode,
      },
    });

    return {
      success: result.success,
      outputPath: result.output_path,
      message: result.message || "导出请求已发送",
    };
  } catch (error) {
    console.error("[TauriExport] 导出失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "未知错误",
    };
  }
}

export function generateSRT(subtitles: SubtitleSegment[], targetLanguage: string): string {
  const lines: string[] = [];

  subtitles.forEach((sub, index) => {
    const text = targetLanguage === "en" ? sub.sourceText : sub.translatedText || sub.sourceText;
    const startTime = formatSRTTime(sub.startTime);
    const endTime = formatSRTTime(sub.endTime);

    lines.push(`${index + 1}`);
    lines.push(`${startTime} --> ${endTime}`);
    lines.push(text);
    lines.push("");
  });

  return lines.join("\n");
}

function formatSRTTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const centiseconds = Math.floor((seconds % 1) * 100);

  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")},${centiseconds.toString().padStart(2, "0")}`;
}

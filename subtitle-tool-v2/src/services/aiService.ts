/**
 * AI 服务适配层 - 转写和翻译模块。
 * 桌面端音频字节由 Rust 直接上传，所有服务请求统一经过 Local Gateway。
 */

import { SubtitleSegment } from "../types";
import { gatewayFetch, getGatewaySession } from "./gatewayService";

interface WhisperResult {
  success: boolean;
  detail?: string;
  segments?: SubtitleSegment[];
  text?: string;
  language?: string;
  segmentation?: string;
}

function getMimeType(filePath: string): string {
  const ext = filePath.toLowerCase().split(".").pop() || "";
  const mimeTypes: Record<string, string> = {
    aac: "audio/aac",
    mp3: "audio/mpeg",
    mp4: "audio/mp4",
    wav: "audio/wav",
    flac: "audio/flac",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    wma: "audio/x-ms-wma",
    webm: "audio/webm",
  };
  return mimeTypes[ext] || "application/octet-stream";
}

function validateWhisperResult(result: WhisperResult): SubtitleSegment[] {
  if (!result.success) {
    throw new Error(result.detail || "转写失败");
  }
  if (!Array.isArray(result.segments)) {
    throw new Error("转写服务响应缺少 segments 数组");
  }
  return result.segments;
}

async function readErrorResponse(response: Response): Promise<string> {
  const body = await response.text();
  try {
    const parsed = JSON.parse(body) as {
      detail?: string | { message?: string; error_code?: string };
    };
    if (typeof parsed.detail === "string") {
      return parsed.detail;
    }
    if (parsed.detail && typeof parsed.detail.message === "string") {
      const code = parsed.detail.error_code ? `[${parsed.detail.error_code}] ` : "";
      return `${code}${parsed.detail.message}`;
    }
  } catch {
    // 非 JSON 错误体在下方截断展示。
  }
  return body.trim().slice(0, 500) || `HTTP ${response.status}`;
}

class AIService {
  /**
   * 转写音频为字幕。
   *
   * Tauri 环境将本地路径交给 Rust，Rust 直接向 Local Gateway 上传 multipart。
   * 浏览器开发模式使用标准 Blob/FormData，并从环境变量取得 Gateway 会话令牌。
   */
  async transcribe(
    audioPath: string,
    sourceLanguage?: string,
    orientation?: string,
    signal?: AbortSignal,
  ): Promise<SubtitleSegment[]> {
    if (signal?.aborted) {
      throw new Error("__ABORTED__");
    }

    console.log(
      "[AI Service] 开始转写音频:",
      audioPath,
      "源语言:",
      sourceLanguage || "自动检测",
      "方向:",
      orientation || "未指定",
    );

    try {
      if (window.__TAURI__) {
        const [{ invoke }, session] = await Promise.all([
          import("@tauri-apps/api/core"),
          getGatewaySession(),
        ]);
        const result = await invoke<WhisperResult>("transcribe_local_audio", {
          payload: {
            audioPath,
            whisperUrl: `${session.baseUrl}/v1/asr/transcribe`,
            sessionToken: session.token,
            language: sourceLanguage || null,
            orientation: orientation || null,
            timeoutSeconds: 3600,
            maxAudioBytes: 2 * 1024 * 1024 * 1024,
          },
        });
        const segments = validateWhisperResult(result);
        console.log("[AI Service] Gateway 原始路径转写完成，共", segments.length, "条字幕");
        return segments;
      }

      const audioResponse = await fetch(audioPath, { signal });
      if (!audioResponse.ok) {
        throw new Error(`无法读取音频文件: ${audioResponse.statusText}`);
      }
      const audioBlob = await audioResponse.blob();
      const ext = audioPath.toLowerCase().split(".").pop() || "wav";
      const audioFile = new File([audioBlob], `audio.${ext}`, {
        type: getMimeType(audioPath),
      });
      const formData = new FormData();
      formData.append("audio", audioFile);
      if (sourceLanguage) {
        formData.append("language", sourceLanguage);
      }
      if (orientation) {
        formData.append("orientation", orientation);
      }

      const response = await gatewayFetch("/v1/asr/transcribe", {
        method: "POST",
        body: formData,
        signal,
      });
      if (!response.ok) {
        throw new Error(await readErrorResponse(response));
      }
      const result = (await response.json()) as WhisperResult;
      return validateWhisperResult(result);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("__ABORTED__");
      }
      console.error("[AI Service] 转写失败:", error);
      throw error;
    }
  }

  /**
   * 翻译字幕 - Local Gateway 统一转发至已配置 Provider。
   */
  async translate(
    subtitles: SubtitleSegment[],
    targetLanguage: string,
    sourceLanguage: string = "zh",
  ): Promise<SubtitleSegment[]> {
    console.log("[AI Service] 开始翻译字幕", sourceLanguage, "->", targetLanguage);
    if (subtitles.length === 0) {
      return [];
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 300000);

    try {
      const response = await gatewayFetch("/v1/translate/subtitles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: subtitles.map((sub) => ({
            id: sub.id,
            startTime: sub.startTime,
            endTime: sub.endTime,
            sourceText: sub.sourceText,
          })),
          source_lang: sourceLanguage,
          target_lang: targetLanguage,
          max_chars_per_line: 40,
        }),
        signal: controller.signal,
      });

      const result = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        detail?: string | { message?: string };
        segments?: Array<{ id: string | number; translated_text: string }>;
      };

      if (!response.ok) {
        const detail =
          typeof result.detail === "string" ? result.detail : result.detail?.message;
        throw new Error(detail || `翻译 API 请求失败: HTTP ${response.status}`);
      }
      if (!result.success || !Array.isArray(result.segments)) {
        const detail =
          typeof result.detail === "string" ? result.detail : result.detail?.message;
        throw new Error(detail || "翻译服务返回了无效结果");
      }

      const translatedMap = new Map<string, string>();
      for (const segment of result.segments) {
        if (typeof segment.translated_text !== "string") {
          throw new Error(`翻译结果字段无效: ${String(segment.id)}`);
        }
        translatedMap.set(String(segment.id), segment.translated_text);
      }

      const missingIds = subtitles
        .filter((sub) => !translatedMap.has(String(sub.id)))
        .map((sub) => String(sub.id));
      if (missingIds.length > 0) {
        throw new Error(
          `翻译结果不完整，缺少 ${missingIds.length} 条: ${missingIds.slice(0, 5).join(", ")}`,
        );
      }

      return subtitles.map((sub) => ({
        ...sub,
        translatedText: translatedMap.get(String(sub.id)) as string,
        status: "translated" as const,
      }));
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("翻译服务超时，请检查服务状态或稍后重试");
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`翻译服务不可用：${detail}`);
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  /**
   * 上下文增强翻译 - 严格校验服务端结构化结果。
   */
  async translateQuality(
    subtitles: SubtitleSegment[],
    targetLanguage: string,
    sourceLanguage: string = "zh",
    enableContext: boolean = true,
    enableReflection: boolean = true,
  ): Promise<SubtitleSegment[]> {
    if (subtitles.length === 0) {
      return [];
    }

    const response = await gatewayFetch("/v1/translate/quality", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: subtitles.map((sub) => ({
          id: sub.id,
          start: sub.startTime,
          end: sub.endTime,
          origin: sub.sourceText,
        })),
        target_lang: targetLanguage,
        source_lang: sourceLanguage,
        enable_context: enableContext,
        enable_reflection: enableReflection,
      }),
    });

    const result = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      detail?: string | { message?: string };
      provider?: string;
      segments?: Array<{
        id: string | number;
        origin?: string;
        direct?: string;
        reflect?: string;
        free?: string;
      }>;
    };
    if (!response.ok || !result.success || !Array.isArray(result.segments)) {
      const detail = typeof result.detail === "string" ? result.detail : result.detail?.message;
      throw new Error(detail || `高质量翻译失败: HTTP ${response.status}`);
    }

    const resultMap = new Map(result.segments.map((segment) => [String(segment.id), segment]));
    const missingIds = subtitles
      .filter((sub) => !resultMap.has(String(sub.id)))
      .map((sub) => String(sub.id));
    if (missingIds.length > 0) {
      throw new Error(`高质量翻译结果不完整，缺少 ${missingIds.length} 条`);
    }

    return subtitles.map((sub) => {
      const translated = resultMap.get(String(sub.id));
      const translatedText = translated?.free || translated?.direct;
      if (typeof translatedText !== "string") {
        throw new Error(`高质量翻译结果无有效正文: ${String(sub.id)}`);
      }
      return {
        ...sub,
        translatedText,
        status: "translated" as const,
        _translationSteps: {
          origin: translated?.origin,
          direct: translated?.direct,
          reflect: translated?.reflect,
          free: translated?.free,
        },
      };
    });
  }
}

export default new AIService();

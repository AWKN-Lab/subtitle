/**
 * TTS 配音服务
 * 支持 Edge TTS、Piper TTS、GPT-SoVITS 三种引擎
 */

import {
  SubtitleSegment,
  ClonedVoiceInfo,
  AutoCloneResult,
  TTSEngineInfo,
  TTSEnginesResponse,
} from "../types";
import { servicesConfig } from "../config/services";

export const TTS_API_URL = servicesConfig.ttsUrl;

const PIPER_VOICE_MAP: Record<string, string> = {
  "en-US-AriaNeural": "en_US-lessac-high",
  "en-US-JennyNeural": "en_US-lessac-medium",
  "en-US-GuyNeural": "en_US-joe-medium",
  "en-US-SaraNeural": "en_US-amy-medium",
  "en-GB-SoniaNeural": "en_US-lessac-high",
  "zh-CN-XiaoxiaoNeural": "zh_CN-xiao_ya-medium",
  "zh-CN-YunxiNeural": "zh_CN-chaowen-medium",
  "zh-CN-XiaoyiNeural": "zh_CN-xiao_ya-medium",
  "fil-PH-AngeloNeural": "en_US-joe-medium",
  "fil-PH-BlessicaNeural": "en_US-lessac-high",
  "ja-JP-NanamiNeural": "en_US-lessac-high",
  "ja-JP-KeitaNeural": "en_US-lessac-high",
};

export function mapToPiperVoice(voice: string): string {
  if (PIPER_VOICE_MAP[voice]) return PIPER_VOICE_MAP[voice];
  if (voice.includes("_") && !voice.includes("-")) return voice;
  return "en_US-lessac-high";
}

export function normalizeSegmentsForPiper(
  segments: BatchSegment[],
  defaultVoice: string,
): BatchSegment[] {
  return segments
    .map((seg) => ({
      ...seg,
      text: (seg.text || "").trim(),
      start_time: Number(seg.start_time),
      end_time: Number(seg.end_time),
      voice: mapToPiperVoice(seg.voice || defaultVoice),
    }))
    .filter(
      (seg) =>
        seg.text.length > 0 &&
        Number.isFinite(seg.start_time) &&
        Number.isFinite(seg.end_time) &&
        seg.end_time > seg.start_time,
    );
}

export interface TTSHealth {
  status: "healthy" | "unavailable";
  engine: string;
  voices_available: string[];
  engines?: {
    edge: boolean;
    piper: boolean;
    mms: boolean;
    gptsovits: boolean;
    minimax: boolean;
  };
}

export interface Voice {
  name: string;
  description: string;
}

export interface VoicesResponse {
  voices: {
    [key: string]: [string, string][];
  };
  default: string;
}

export interface SynthesizeResult {
  success: boolean;
  audio_id: string;
  audio_path: string;
  audio_url: string;
  duration: number;
  text: string;
}

export interface SynthesizeBase64Result {
  success: boolean;
  audio_base64: string;
  duration: number;
  text: string;
  format: string;
}

export interface BatchSegment {
  text: string;
  start_time: number;
  end_time: number;
  voice?: string; // 每条字幕可以指定不同声音
}

export interface SpeakerInfo {
  id: number;
  original_label: string;
  start_time: number;
  end_time: number;
  duration: number;
}

export interface SpeakerSegment {
  speaker_id: number;
  start_time: number;
  end_time: number;
  duration: number;
}

export interface SpeakerDiarizationResult {
  success: boolean;
  speakers: SpeakerInfo[];
  segments: SpeakerSegment[];
  total_speakers: number;
}

export interface SpeakerMapping {
  speaker_id: number;
  voice: string;
  voice_name: string;
}

export interface SpeakerMappingResult {
  success: boolean;
  mappings: SpeakerMapping[];
  total_speakers: number;
  total_voices: number;
}

export interface BatchSynthesizeResult {
  success: boolean;
  segments: Array<{
    index: number;
    text: string;
    voice: string;
    audio_url: string;
    start_time: number;
    duration: number;
  }>;
  engine: string;
  total_duration: number;
}

// ==================== GPT-SoVITS 引擎支持 ====================

interface GPTSovitsVoice {
  gpt_weights: string;
  sovits_weights: string;
  ref_audio: string;
  prompt_text: string;
  prompt_lang: string;
  desc: string;
}

interface GPTSovitsBatchSegment {
  text: string;
  voice_id?: string;
  speed_factor?: number;
  start_time?: number;
  end_time?: number;
}

class TTSService {
  private abortControllers: Map<string, AbortController> = new Map();

  /**
   * 创建并注册 AbortController，带可选超时
   */
  private createAbortController(id: string, timeoutMs?: number): AbortController {
    // 如果已有同ID的controller，先取消
    this.cancelRequest(id);
    const controller = new AbortController();
    if (timeoutMs && timeoutMs > 0) {
      const timeoutId = setTimeout(() => {
        controller.abort();
        this.abortControllers.delete(id);
      }, timeoutMs);
      // 在 abort 事件触发时清除定时器，避免内存泄漏
      controller.signal.addEventListener("abort", () => clearTimeout(timeoutId), { once: true });
    }
    this.abortControllers.set(id, controller);
    return controller;
  }

  /**
   * 取消指定ID的请求
   */
  cancelRequest(id: string): void {
    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(id);
    }
  }

  /**
   * 检查 TTS 服务健康状态
   */
  async checkHealth(): Promise<TTSHealth> {
    try {
      const controller = this.createAbortController("health");
      const response = await fetch(`${TTS_API_URL}/health`, {
        signal: controller.signal,
      });
      this.abortControllers.delete("health");
      if (!response.ok) {
        throw new Error("TTS service unavailable");
      }
      return await response.json();
    } catch (error) {
      console.error("[TTS Service] Health check failed:", error);
      return {
        status: "unavailable",
        engine: "unknown",
        voices_available: [],
      };
    }
  }

  async getEngines(): Promise<TTSEngineInfo[]> {
    const response = await fetch(`${TTS_API_URL}/engines`);
    if (!response.ok) throw new Error("获取引擎列表失败");
    const data: TTSEnginesResponse = await response.json();
    return data.engines;
  }

  async configureEngine(engineId: string, config: Record<string, string>): Promise<void> {
    const response = await fetch(`${TTS_API_URL}/engines/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engine_id: engineId, config }),
    });
    if (!response.ok) throw new Error("配置引擎失败");
  }

  async startEngine(engineId: string): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${TTS_API_URL}/engines/${engineId}/start`, {
      method: "POST",
    });
    if (!response.ok) throw new Error("启动引擎失败");
    return response.json();
  }

  async checkEngine(engineId: string): Promise<{ available: boolean }> {
    const response = await fetch(`${TTS_API_URL}/engines/${engineId}/check`, {
      method: "POST",
    });
    if (!response.ok) throw new Error("检查引擎失败");
    return response.json();
  }

  /**
   * 获取可用模型列表
   */
  async getAvailableVoices(): Promise<VoicesResponse> {
    const controller = this.createAbortController("voices");
    const response = await fetch(`${TTS_API_URL}/voices`, {
      signal: controller.signal,
    });
    this.abortControllers.delete("voices");
    if (!response.ok) {
      throw new Error("Failed to get voices");
    }
    return await response.json();
  }

  /**
   * 合成语音（返回文件路径）
   * @param text 要合成的文本
   * @param voiceSpeed 语速 (0.5 - 2.0)
   */
  async synthesize(text: string, voiceSpeed: number = 1.0): Promise<SynthesizeResult> {
    console.log("[TTS Service] Synthesizing:", text.substring(0, 50) + "...");

    const controller = this.createAbortController("synthesize");
    const response = await fetch(`${TTS_API_URL}/synthesize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice_speed: voiceSpeed,
      }),
    });
    this.abortControllers.delete("synthesize");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "TTS synthesis failed");
    }

    const result = await response.json();
    console.log("[TTS Service] Synthesis complete:", result.audio_url);

    return result;
  }

  /**
   * 合成语音（返回 Base64）
   * @param text 要合成的文本
   * @param voice 声音名称
   * @param rate 语速 (0.5 - 2.0)
   * @param engine 引擎 ("edge" | "piper")
   */
  async synthesizeBase64(
    text: string,
    voice: string = "en-US-AriaNeural",
    rate: number = 1.0,
    engine: "edge" | "piper" | "mms" | "gptsovits" | "minimax" = "edge",
  ): Promise<SynthesizeBase64Result> {
    console.log(
      "[TTS Service] Synthesizing (Base64):",
      text.substring(0, 50) + "...",
      "engine:",
      engine,
    );

    let rateParam;
    if (engine === "edge" || engine === "minimax") {
      rateParam = rate === 1.0 ? "+0%" : `${rate > 1 ? "+" : ""}${((rate - 1) * 100).toFixed(0)}%`;
    } else {
      rateParam = rate;
    }

    const controller = this.createAbortController("synthesizeBase64");
    const response = await fetch(`${TTS_API_URL}/synthesize-base64`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice,
        engine,
        rate: rateParam,
      }),
    });
    this.abortControllers.delete("synthesizeBase64");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "TTS synthesis failed");
    }

    return await response.json();
  }

  /**
   * 播放合成的音频（通过 URL）
   * @param audioUrl 音频 URL
   */
  playAudio(audioUrl: string): HTMLAudioElement {
    const fullUrl = audioUrl.startsWith("http") ? audioUrl : `${TTS_API_URL}${audioUrl}`;

    console.log("[TTS Service] Playing audio:", fullUrl);

    const audio = new Audio(fullUrl);
    audio.play();
    return audio;
  }

  /**
   * 播放 Base64 音频
   * @param base64Data Base64 编码的音频数据
   */
  playBase64(base64Data: string): HTMLAudioElement {
    console.log("[TTS Service] Playing Base64 audio");

    const audio = new Audio(`data:audio/wav;base64,${base64Data}`);
    audio.play();
    return audio;
  }

  /**
   * 预览单句配音（合成 + 播放）
   * @param text 要预览的文本
   * @param voiceSpeed 语速
   * @param onProgress 进度回调
   */
  async previewSentence(
    text: string,
    voiceSpeed: number = 1.0,
    engine: "edge" | "piper" | "mms" | "gptsovits" | "minimax" = "piper",
    onProgress?: (status: string) => void,
  ): Promise<HTMLAudioElement> {
    onProgress?.("正在合成语音...");

    const result = await this.synthesizeBase64(text, "en_US-lessac-high", voiceSpeed, engine);

    onProgress?.("正在播放...");

    return this.playBase64(result.audio_base64);
  }

  /**
   * 批量合成多段文本（支持多声音）
   * @param segments 字幕片段数组，每条可指定不同 voice
   * @param defaultVoice 默认声音
   * @param rate 语速
   * @param engine 引擎
   */
  async synthesizeBatch(
    segments: BatchSegment[],
    defaultVoice: string = "en-US-AriaNeural",
    rate: number = 1.0,
    engine: "edge" | "piper" | "mms" | "gptsovits" | "minimax" = "edge",
  ): Promise<BatchSynthesizeResult> {
    console.log(
      "[TTS Service] Batch synthesizing:",
      segments.length,
      "segments",
      "engine:",
      engine,
    );

    const segmentsWithVoice = segments.map((seg) => ({
      ...seg,
      voice: seg.voice || defaultVoice,
    }));

    let rateParam;
    if (engine === "edge" || engine === "minimax") {
      rateParam = rate === 1.0 ? "+0%" : `${rate > 1 ? "+" : ""}${((rate - 1) * 100).toFixed(0)}%`;
    } else {
      rateParam = rate;
    }

    // 批量合成可能耗时较长，设置 10 分钟超时
    const controller = this.createAbortController("synthesizeBatch", 10 * 60 * 1000);
    const requestBody = {
      segments: segmentsWithVoice,
      default_voice: defaultVoice,
      engine,
      rate: rateParam,
    };
    console.log("[TTS Service] Batch request body:", {
      segmentCount: segmentsWithVoice.length,
      firstSegment: segmentsWithVoice[0],
      default_voice: defaultVoice,
      engine,
      rate: rateParam,
    });
    const response = await fetch(`${TTS_API_URL}/synthesize-batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify(requestBody),
    });
    this.abortControllers.delete("synthesizeBatch");

    if (!response.ok) {
      const errorText = await response.text();
      console.error("[TTS Service] Batch request failed:", {
        url: `${TTS_API_URL}/synthesize-batch`,
        status: response.status,
        responseBody: errorText,
        engine,
        segmentCount: segmentsWithVoice.length,
      });
      let errorMsg = `Batch synthesis failed (HTTP ${response.status})`;
      try {
        const errorJson = JSON.parse(errorText);
        errorMsg =
          typeof errorJson.detail === "string"
            ? errorJson.detail
            : Array.isArray(errorJson.detail)
              ? errorJson.detail
                  .map((d: { msg?: string; loc?: string[] }) => d.msg || JSON.stringify(d))
                  .join("; ")
              : JSON.stringify(errorJson.detail);
      } catch {
        /* ignore parse error */
      }
      throw new Error(errorMsg);
    }

    return await response.json();
  }

  /**
   * 流式批量合成（SSE），实时返回进度
   * @param segments 字幕片段数组
   * @param defaultVoice 默认声音
   * @param rate 语速
   * @param engine 引擎
   * @param onProgress 进度回调 (当前索引, 总数, 单条文本)
   * @returns 合成结果
   */
  async synthesizeBatchStream(
    segments: BatchSegment[],
    defaultVoice: string = "en-US-AriaNeural",
    rate: number = 1.0,
    engine: "edge" | "piper" | "mms" | "gptsovits" | "minimax" = "edge",
    onProgress?: (index: number, total: number, text: string) => void,
  ): Promise<BatchSynthesizeResult> {
    console.log(
      "[TTS Service] Stream batch synthesizing:",
      segments.length,
      "segments",
      "engine:",
      engine,
    );

    const segmentsWithVoice = segments.map((seg) => ({
      ...seg,
      voice: seg.voice || defaultVoice,
    }));

    let rateParam;
    if (engine === "edge" || engine === "minimax") {
      rateParam = rate === 1.0 ? "+0%" : `${rate > 1 ? "+" : ""}${((rate - 1) * 100).toFixed(0)}%`;
    } else {
      rateParam = rate;
    }

    // 批量合成可能耗时较长，设置 10 分钟超时
    const controller = this.createAbortController("synthesizeBatchStream", 10 * 60 * 1000);
    const requestBody = {
      segments: segmentsWithVoice,
      default_voice: defaultVoice,
      engine,
      rate: rateParam,
    };
    console.log("[TTS Service] Stream batch request body:", {
      segmentCount: segmentsWithVoice.length,
      firstSegment: segmentsWithVoice[0],
      default_voice: defaultVoice,
      engine,
      rate: rateParam,
    });
    const response = await fetch(`${TTS_API_URL}/synthesize-batch-stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify(requestBody),
    });
    this.abortControllers.delete("synthesizeBatchStream");

    if (!response.ok) {
      const errorText = await response.text();
      console.error("[TTS Service] Stream batch request failed:", {
        url: `${TTS_API_URL}/synthesize-batch-stream`,
        status: response.status,
        responseBody: errorText,
        engine,
        segmentCount: segmentsWithVoice.length,
      });
      let errorMsg = `Stream batch synthesis failed (HTTP ${response.status})`;
      try {
        const errorJson = JSON.parse(errorText);
        errorMsg =
          typeof errorJson.detail === "string"
            ? errorJson.detail
            : Array.isArray(errorJson.detail)
              ? errorJson.detail
                  .map((d: { msg?: string; loc?: string[] }) => d.msg || JSON.stringify(d))
                  .join("; ")
              : JSON.stringify(errorJson.detail);
      } catch {
        /* ignore parse error */
      }
      throw new Error(errorMsg);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: BatchSynthesizeResult | null = null;
    let actualEngine = engine; // 跟踪实际使用的引擎（可能被后端降级）

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // 解析 SSE 事件：按 \n\n 分隔，完整事件才处理
      const events = buffer.split("\n\n");
      // 最后一段可能不完整，保留到下次
      buffer = events.pop() || "";

      for (const eventText of events) {
        if (!eventText.trim()) continue;

        // SSE 事件可能跨多行（多行 data:），提取所有 data: 行的内容拼接
        const dataLines: string[] = [];
        for (const line of eventText.split("\n")) {
          if (line.startsWith("data: ")) {
            dataLines.push(line.slice(6));
          }
        }
        if (dataLines.length === 0) continue;

        const dataStr = dataLines.join("");
        try {
          const event = JSON.parse(dataStr);
          if (event.type === "progress") {
            onProgress?.(event.index, event.total, event.text);
          } else if (event.type === "done") {
            // 后端 done 事件缺少 success 字段，补上
            finalResult = { success: true, ...event, engine: actualEngine };
          } else if (event.type === "fallback") {
            // 后端降级了引擎（Piper → Edge）
            console.warn(
              `[TTS Service] Engine fallback: ${event.from} → ${event.to}, reason: ${event.reason}`,
            );
            actualEngine = event.to;
          } else if (event.type === "error") {
            throw new Error(event.message || "TTS stream error");
          }
        } catch (e) {
          // 区分：主动 throw 的业务错误 vs JSON 解析失败
          // JSON.parse 失败时 e 是 SyntaxError，业务错误是普通 Error
          if (e instanceof SyntaxError) {
            // JSON 解析失败，可能是数据不完整，记录并跳过
            console.warn(
              "[TTS Service] SSE parse warning, skipping incomplete event:",
              dataStr.slice(0, 100),
            );
          } else {
            // 主动抛出的业务错误（TTS stream error 等），直接 re-throw
            throw e;
          }
        }
      }
    }

    // 处理 buffer 中可能残留的最后一个完整事件
    if (buffer.trim()) {
      const dataLines: string[] = [];
      for (const line of buffer.split("\n")) {
        if (line.startsWith("data: ")) {
          dataLines.push(line.slice(6));
        }
      }
      const dataStr = dataLines.join("");
      if (dataStr) {
        try {
          const event = JSON.parse(dataStr);
          if (event.type === "done") {
            finalResult = { success: true, ...event, engine: actualEngine };
          } else if (event.type === "fallback") {
            console.warn(
              `[TTS Service] Engine fallback: ${event.from} → ${event.to}, reason: ${event.reason}`,
            );
            actualEngine = event.to;
          } else if (event.type === "error") {
            throw new Error(event.message || "TTS stream error");
          }
        } catch (e) {
          if (e instanceof SyntaxError) {
            console.warn("[TTS Service] SSE trailing parse warning:", dataStr.slice(0, 100));
          } else {
            throw e;
          }
        }
      }
    }

    if (!finalResult) {
      console.error(
        "[TTS Service] Stream ended without done event. Buffer残留:",
        buffer.slice(0, 200),
      );
      throw new Error("TTS stream ended without result");
    }
    return finalResult;
  }

  /**
   * 停止当前播放和取消所有请求
   */
  stopAll(): void {
    this.abortControllers.forEach((controller) => controller.abort());
    this.abortControllers.clear();
  }

  /**
   * 说话人识别
   * @param audioFile 音频文件
   */
  async speakerDiarization(audioFile: File): Promise<SpeakerDiarizationResult> {
    console.log("[TTS Service] Speaker diarization");

    const formData = new FormData();
    formData.append("audio", audioFile);

    const controller = this.createAbortController("speakerDiarization");
    const response = await fetch(`${TTS_API_URL}/speaker-diarization`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });
    this.abortControllers.delete("speakerDiarization");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Speaker diarization failed");
    }

    return await response.json();
  }

  /**
   * 基于音频 URL 进行说话人识别
   * @param audioUrl 音频 URL
   */
  async speakerDiarizationByUrl(audioUrl: string): Promise<SpeakerDiarizationResult> {
    console.log("[TTS Service] Speaker diarization by URL:", audioUrl);

    const controller = this.createAbortController("speakerDiarizationByUrl");
    const response = await fetch(`${TTS_API_URL}/speaker-diarization-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({ audio_url: audioUrl }),
    });
    this.abortControllers.delete("speakerDiarizationByUrl");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Speaker diarization failed");
    }

    return await response.json();
  }

  /**
   * 说话人到声音的自动映射
   * @param speakers 说话人信息
   * @param language 语言
   * @param engine 引擎
   */
  async mapSpeakersToVoices(
    speakers: SpeakerInfo[],
    language: "en" | "tl" | "ja" = "en",
    engine: "edge" | "piper" | "mms" | "gptsovits" | "minimax" = "edge",
  ): Promise<SpeakerMappingResult> {
    console.log("[TTS Service] Mapping speakers to voices:", speakers.length, "speakers");

    const controller = this.createAbortController("mapSpeakersToVoices");
    const response = await fetch(`${TTS_API_URL}/speaker-to-voice`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        speakers,
        language: language === "tl" ? "fil" : "en",
        engine,
      }),
    });
    this.abortControllers.delete("mapSpeakersToVoices");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Voice mapping failed");
    }

    return await response.json();
  }

  /**
   * 基于说话人识别结果为字幕分配声音
   * @param subtitles 字幕列表
   * @param diarizationResult 说话人识别结果
   * @param mappings 说话人到声音的映射
   */
  assignVoicesBySpeakers(
    subtitles: Array<{ id: string; startTime: number; endTime: number }>,
    diarizationResult: SpeakerDiarizationResult,
    mappings: SpeakerMapping[],
  ): Array<{ id: string; speakerId: number; voice: string }> {
    const speakerMap = new Map(mappings.map((m) => [m.speaker_id, m.voice]));
    const assignments = [];

    for (const subtitle of subtitles) {
      // 找到与字幕时间重叠的说话人片段
      let bestMatch = null;
      let maxOverlap = 0;

      for (const segment of diarizationResult.segments) {
        const overlapStart = Math.max(subtitle.startTime, segment.start_time);
        const overlapEnd = Math.min(subtitle.endTime, segment.end_time);
        const overlap = Math.max(0, overlapEnd - overlapStart);

        if (overlap > maxOverlap) {
          maxOverlap = overlap;
          bestMatch = segment;
        }
      }

      if (bestMatch) {
        assignments.push({
          id: subtitle.id,
          speakerId: bestMatch.speaker_id,
          voice: speakerMap.get(bestMatch.speaker_id) || "",
        });
      }
    }

    return assignments;
  }

  // ==================== GPT-SoVITS 引擎支持 ====================

  /**
   * 检查 GPT-SoVITS 服务状态
   */
  async checkGPTSovitsStatus(): Promise<{
    available: boolean;
    current_gpt: string | null;
    current_sovits: string | null;
  }> {
    try {
      const controller = this.createAbortController("checkGPTSovitsStatus");
      const response = await fetch(`${TTS_API_URL}/gptsovits/status`, {
        signal: controller.signal,
      });
      this.abortControllers.delete("checkGPTSovitsStatus");
      if (!response.ok) throw new Error("GPT-SoVITS status check failed");
      return await response.json();
    } catch (error) {
      console.error("[TTS Service] GPT-SoVITS status check failed:", error);
      return { available: false, current_gpt: null, current_sovits: null };
    }
  }

  /**
   * 获取 GPT-SoVITS 可用角色列表
   */
  async getGPTSovitsVoices(): Promise<Record<string, GPTSovitsVoice>> {
    const controller = this.createAbortController("getGPTSovitsVoices");
    const response = await fetch(`${TTS_API_URL}/gptsovits/voices`, {
      signal: controller.signal,
    });
    this.abortControllers.delete("getGPTSovitsVoices");
    if (!response.ok) throw new Error("Failed to get GPT-SoVITS voices");
    const data = await response.json();
    return data.voices;
  }

  /**
   * GPT-SoVITS 语音合成（返回 Base64）
   * @param text 要合成的文本
   * @param voice_id 角色ID（fulina/hutao/narrator）
   * @param speed_factor 语速 (0.5 - 2.0)
   */
  async synthesizeGPTSovitsBase64(
    text: string,
    voice_id: string = "narrator",
    speed_factor: number = 1.0,
  ): Promise<SynthesizeBase64Result> {
    console.log(
      "[TTS Service] GPT-SoVITS synthesizing:",
      text.substring(0, 50) + "...",
      "voice:",
      voice_id,
    );

    const controller = this.createAbortController("synthesizeGPTSovitsBase64");
    const response = await fetch(`${TTS_API_URL}/gptsovits/synthesize-base64`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice_id,
        speed_factor,
      }),
    });
    this.abortControllers.delete("synthesizeGPTSovitsBase64");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "GPT-SoVITS synthesis failed");
    }

    return await response.json();
  }

  /**
   * GPT-SoVITS 批量合成
   * @param segments 字幕片段数组
   * @param defaultVoice 默认角色ID
   * @param rate 语速 (0.5 - 2.0)
   */
  async synthesizeGPTSovitsBatch(
    segments: GPTSovitsBatchSegment[],
    defaultVoice: string = "narrator",
    rate: number = 1.0,
  ): Promise<{
    success: boolean;
    segments: Array<{
      index: number;
      text: string;
      voice_id: string;
      audio_url: string;
      start_time: number;
      duration: number;
    }>;
    engine: string;
    total_duration: number;
  }> {
    console.log("[TTS Service] GPT-SoVITS batch synthesizing:", segments.length, "segments");

    const segmentsWithVoice = segments.map((seg) => ({
      ...seg,
      voice_id: seg.voice_id || defaultVoice,
      speed_factor: seg.speed_factor || rate,
    }));

    const controller = this.createAbortController("synthesizeGPTSovitsBatch");
    const response = await fetch(`${TTS_API_URL}/gptsovits/synthesize-batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        segments: segmentsWithVoice,
        default_voice: defaultVoice,
      }),
    });
    this.abortControllers.delete("synthesizeGPTSovitsBatch");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "GPT-SoVITS batch synthesis failed");
    }

    return await response.json();
  }

  /**
   * GPT-SoVITS 流式批量合成（SSE），实时返回进度
   */
  async synthesizeGPTSovitsBatchStream(
    segments: GPTSovitsBatchSegment[],
    defaultVoice: string = "narrator",
    rate: number = 1.0,
    onProgress?: (index: number, total: number, text: string) => void,
  ): Promise<{
    success: boolean;
    segments: Array<{
      index: number;
      text: string;
      voice_id: string;
      audio_url: string;
      start_time: number;
      duration: number;
    }>;
    engine: string;
    total_duration: number;
  }> {
    console.log("[TTS Service] GPT-SoVITS stream batch synthesizing:", segments.length, "segments");

    const segmentsWithVoice = segments.map((seg) => ({
      ...seg,
      voice_id: seg.voice_id || defaultVoice,
      speed_factor: seg.speed_factor || rate,
    }));

    const controller = this.createAbortController("synthesizeGPTSovitsBatchStream");
    const response = await fetch(`${TTS_API_URL}/gptsovits/synthesize-batch-stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        segments: segmentsWithVoice,
        default_voice: defaultVoice,
      }),
    });
    this.abortControllers.delete("synthesizeGPTSovitsBatchStream");

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
      throw new Error(error.detail || "GPT-SoVITS stream batch synthesis failed");
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: {
      success: boolean;
      segments: Array<{
        index: number;
        text: string;
        voice_id: string;
        audio_url: string;
        start_time: number;
        duration: number;
      }>;
      engine: string;
      total_duration: number;
    } | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";

      for (const eventText of events) {
        if (!eventText.trim()) continue;

        const dataLines: string[] = [];
        for (const line of eventText.split("\n")) {
          if (line.startsWith("data: ")) {
            dataLines.push(line.slice(6));
          }
        }
        if (dataLines.length === 0) continue;

        const dataStr = dataLines.join("");
        try {
          const event = JSON.parse(dataStr);
          if (event.type === "progress") {
            onProgress?.(event.index, event.total, event.text);
          } else if (event.type === "done") {
            finalResult = { success: true, ...event, engine: "gptsovits" };
          } else if (event.type === "error") {
            throw new Error(event.message || "GPT-SoVITS stream error");
          }
        } catch (e) {
          if (e instanceof SyntaxError) {
            console.warn("[TTS Service] GPT-SoVITS SSE parse warning:", dataStr.slice(0, 100));
          } else {
            throw e;
          }
        }
      }
    }

    if (!finalResult) {
      throw new Error("GPT-SoVITS stream ended without result");
    }
    return finalResult;
  }

  // ==================== 视频声音克隆 ====================

  /**
   * 从视频提取的参考音频克隆声音
   * @param audioBase64 参考音频（Base64 编码）
   * @param promptText 参考音频说的内容
   * @param promptLang 参考音频的语言
   * @param voiceName 克隆声音的名称
   */
  async cloneVoice(
    audioBase64: string,
    promptText: string,
    promptLang: string = "zh",
    voiceName: string = "cloned",
  ): Promise<{
    success: boolean;
    voice_id: string;
    voice_name: string;
    ref_audio: string;
    prompt_text: string;
    prompt_lang: string;
    message: string;
  }> {
    console.log("[TTS Service] Cloning voice:", voiceName);

    const controller = this.createAbortController("cloneVoice");
    const response = await fetch(`${TTS_API_URL}/gptsovits/clone-voice`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        ref_audio_b64: audioBase64,
        prompt_text: promptText,
        prompt_lang: promptLang,
        voice_name: voiceName,
      }),
    });
    this.abortControllers.delete("cloneVoice");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Voice cloning failed");
    }

    return await response.json();
  }

  /**
   * 用克隆的声音合成配音（返回 Base64）
   * @param text 要合成的文本
   * @param voiceId 克隆声音ID
   * @param textLang 合成文本的语言
   * @param speedFactor 语速
   */
  async synthesizeWithClonedBase64(
    text: string,
    voiceId: string,
    textLang: string = "en",
    speedFactor: number = 1.0,
  ): Promise<SynthesizeBase64Result> {
    console.log("[TTS Service] Synthesizing with cloned voice:", voiceId, "lang:", textLang);

    const controller = this.createAbortController("synthesizeWithClonedBase64");
    const response = await fetch(`${TTS_API_URL}/gptsovits/synthesize-with-cloned-base64`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice_id: voiceId,
        text_lang: textLang,
        speed_factor: speedFactor,
      }),
    });
    this.abortControllers.delete("synthesizeWithClonedBase64");

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Cloned voice synthesis failed");
    }

    return await response.json();
  }

  /**
   * 用克隆的声音流式批量合成（SSE）
   * @param segments 字幕片段
   * @param voiceId 克隆声音ID
   * @param textLang 合成文本的语言
   * @param speedFactor 语速
   * @param onProgress 进度回调
   */
  async synthesizeWithClonedBatchStream(
    segments: BatchSegment[],
    voiceId: string,
    textLang: string = "en",
    speedFactor: number = 1.0,
    onProgress?: (index: number, total: number, text: string) => void,
  ): Promise<BatchSynthesizeResult> {
    console.log(
      "[TTS Service] Stream batch with cloned voice:",
      voiceId,
      "segments:",
      segments.length,
    );

    const segmentsWithVoice = segments.map((seg) => ({
      ...seg,
      voice_id: voiceId,
      text_lang: textLang,
      speed_factor: speedFactor,
    }));

    const controller = this.createAbortController("synthesizeWithClonedBatchStream");
    const response = await fetch(`${TTS_API_URL}/gptsovits/synthesize-with-cloned-batch-stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        segments: segmentsWithVoice,
        voice_id: voiceId,
        text_lang: textLang,
      }),
    });
    this.abortControllers.delete("synthesizeWithClonedBatchStream");

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
      throw new Error(error.detail || "Cloned voice batch synthesis failed");
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: BatchSynthesizeResult | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";

      for (const eventText of events) {
        if (!eventText.trim()) continue;

        const dataLines: string[] = [];
        for (const line of eventText.split("\n")) {
          if (line.startsWith("data: ")) {
            dataLines.push(line.slice(6));
          }
        }
        if (dataLines.length === 0) continue;

        const dataStr = dataLines.join("");
        try {
          const event = JSON.parse(dataStr);
          if (event.type === "progress") {
            onProgress?.(event.index, event.total, event.text);
          } else if (event.type === "done") {
            finalResult = { success: true, ...event, engine: "gptsovits-cloned" };
          } else if (event.type === "error") {
            throw new Error(event.message || "Cloned voice synthesis error");
          }
        } catch (e) {
          if (e instanceof SyntaxError) {
            console.warn("[TTS Service] Cloned voice SSE parse warning:", dataStr.slice(0, 100));
          } else {
            throw e;
          }
        }
      }
    }

    if (!finalResult) {
      throw new Error("Cloned voice stream ended without result");
    }
    return finalResult;
  }

  // ==================== 克隆声音管理 API ====================

  /**
   * 获取已克隆的声音列表
   * @returns 克隆声音信息数组
   */
  async getClonedVoices(): Promise<ClonedVoiceInfo[]> {
    const controller = this.createAbortController("getClonedVoices");
    try {
      const response = await fetch(`${TTS_API_URL}/gptsovits/cloned-voices`, {
        signal: controller.signal,
      });
      this.abortControllers.delete("getClonedVoices");
      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
        throw new Error(error.detail || "Failed to get cloned voices");
      }
      return await response.json();
    } catch (error) {
      this.abortControllers.delete("getClonedVoices");
      throw error;
    }
  }

  /**
   * 删除已克隆的声音
   * @param voiceId 克隆声音ID
   * @returns 删除结果
   */
  async deleteClonedVoice(voiceId: string): Promise<{ success: boolean; message: string }> {
    const controller = this.createAbortController("deleteClonedVoice");
    try {
      const response = await fetch(`${TTS_API_URL}/gptsovits/cloned-voices/${voiceId}`, {
        method: "DELETE",
        signal: controller.signal,
      });
      this.abortControllers.delete("deleteClonedVoice");
      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
        throw new Error(error.detail || "Failed to delete cloned voice");
      }
      return await response.json();
    } catch (error) {
      this.abortControllers.delete("deleteClonedVoice");
      throw error;
    }
  }

  /**
   * 重命名已克隆的声音
   * @param voiceId 克隆声音ID
   * @param newName 新名称
   * @returns 更新后的克隆声音信息
   */
  async renameClonedVoice(voiceId: string, newName: string): Promise<ClonedVoiceInfo> {
    const controller = this.createAbortController("renameClonedVoice");
    try {
      const response = await fetch(`${TTS_API_URL}/gptsovits/cloned-voices/${voiceId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({ voice_name: newName }),
      });
      this.abortControllers.delete("renameClonedVoice");
      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
        throw new Error(error.detail || "Failed to rename cloned voice");
      }
      return await response.json();
    } catch (error) {
      this.abortControllers.delete("renameClonedVoice");
      throw error;
    }
  }

  /**
   * 预览克隆声音
   * @param voiceId 克隆声音ID
   * @param text 预览文本（可选，默认使用测试文本）
   * @returns 预览音频的Base64数据和时长
   */
  async previewClonedVoice(
    voiceId: string,
    text?: string,
  ): Promise<{ success: boolean; audio_base64: string; duration: number }> {
    const controller = this.createAbortController("previewClonedVoice");
    try {
      const response = await fetch(`${TTS_API_URL}/gptsovits/cloned-voices/${voiceId}/preview`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          text: text || "这是一段测试音频，用于预览克隆声音的效果。",
        }),
      });
      this.abortControllers.delete("previewClonedVoice");
      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
        throw new Error(error.detail || "Failed to preview cloned voice");
      }
      return await response.json();
    } catch (error) {
      this.abortControllers.delete("previewClonedVoice");
      throw error;
    }
  }

  /**
   * 自动克隆视频中所有说话人的声音
   * @param videoPath 视频文件路径
   * @param speakers 说话人信息数组
   * @param subtitles 字幕片段数组
   * @returns 每个说话人的克隆结果
   */
  async autoCloneSpeakers(
    videoPath: string,
    speakers: SpeakerInfo[],
    subtitles: SubtitleSegment[],
  ): Promise<AutoCloneResult[]> {
    console.log("[TTS Service] Auto cloning speakers:", speakers.length, "speakers");

    const controller = this.createAbortController("autoCloneSpeakers");
    try {
      const response = await fetch(`${TTS_API_URL}/gptsovits/auto-clone-speakers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          video_path: videoPath,
          speakers,
          subtitles,
        }),
      });
      this.abortControllers.delete("autoCloneSpeakers");
      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
        throw new Error(error.detail || "Auto clone speakers failed");
      }
      return await response.json();
    } catch (error) {
      this.abortControllers.delete("autoCloneSpeakers");
      throw error;
    }
  }

  /**
   * 提取说话人参考音频
   * @param speakerId 说话人ID
   * @param videoPath 视频文件路径
   * @returns 提取结果
   */
  async extractSpeakerReference(
    speakerId: number,
    videoPath: string,
  ): Promise<{ success: boolean; audio_path: string; duration: number }> {
    const controller = this.createAbortController("extractSpeakerReference");
    try {
      const response = await fetch(`${TTS_API_URL}/extract-speaker-reference`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          speaker_id: speakerId,
          video_path: videoPath,
        }),
      });
      this.abortControllers.delete("extractSpeakerReference");
      if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: `HTTP ${response.status}` }));
        throw new Error(error.detail || "Extract speaker reference failed");
      }
      return await response.json();
    } catch (error) {
      this.abortControllers.delete("extractSpeakerReference");
      throw error;
    }
  }

  /**
   * 获取音频文件访问 URL
   * @param audioPath 音频文件路径
   * @returns 访问 URL
   */
  async getAudioFileUrl(audioPath: string): Promise<string> {
    // 如果是绝对路径，直接返回
    if (audioPath.startsWith("http://") || audioPath.startsWith("https://")) {
      return audioPath;
    }
    // 否则通过 TTS 服务代理
    return `${TTS_API_URL}/audio/file?path=${encodeURIComponent(audioPath)}`;
  }

  /**
   * 使用 Demucs 分离人声和背景音乐
   * @param audioPath 音频文件路径
   * @returns 分离结果路径
   */
  async separateAudio(audioPath: string): Promise<{
    success: boolean;
    vocals_path: string;
    accompaniment_path: string;
    message?: string;
  }> {
    const response = await fetch(`${TTS_API_URL}/separate-audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio_path: audioPath }),
    });

    if (!response.ok) {
      throw new Error(`分离失败: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * 将背景音乐混回配音音频
   * @param dubbedPath 配音音频路径
   * @param backgroundPath 背景音乐路径
   * @param dubbedVolume 配音音量增益 (默认 1.0)
   * @param backgroundVolume 背景音乐音量 (默认 0.5，即 -6dB)
   * @returns 混合结果路径
   */
  async mixBackgroundAudio(
    dubbedPath: string,
    backgroundPath: string,
    dubbedVolume: number = 1.0,
    backgroundVolume: number = 0.5,
  ): Promise<{
    success: boolean;
    mixed_path: string;
    message?: string;
  }> {
    const response = await fetch(`${TTS_API_URL}/mix-background-audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dubbed_path: dubbedPath,
        background_path: backgroundPath,
        dubbed_volume: dubbedVolume,
        background_volume: backgroundVolume,
      }),
    });

    if (!response.ok) {
      throw new Error(`混回失败: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * 调用 MuseTalk 进行口型同步
   * @param videoPath 人脸视频路径
   * @param audioPath 配音音频路径
   * @returns 口型同步后的视频路径
   */
  async lipSync(
    videoPath: string,
    audioPath: string,
  ): Promise<{
    success: boolean;
    video_path: string;
    message?: string;
  }> {
    const response = await fetch(`${TTS_API_URL}/lip-sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_path: videoPath,
        audio_path: audioPath,
        bbox_shift: [-1, -2, 2, 2],
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ detail: response.statusText }));
      throw new Error(`口型同步失败: ${errorData.detail || response.statusText}`);
    }

    return response.json();
  }

  /**
   * 时间适配 - 多级策略调整翻译文本时长
   * @param segments 字幕段列表
   * @param targetLang 目标语言
   * @param ttsEngine TTS 引擎
   * @returns 适配后的字幕段
   */
  async adaptTiming(
    segments: Array<{
      id: string;
      start: number;
      end: number;
      duration: number;
      text: string;
    }>,
    targetLang: string = "en",
    ttsEngine: string = "edge",
  ): Promise<{
    success: boolean;
    segments: Array<{
      id: string;
      start: number;
      end: number;
      text: string;
      duration: number;
      speed_factor: number;
      method: string;
    }>;
    provider: string;
  }> {
    const response = await fetch(`${servicesConfig.adaptTimingUrl}/adapt-timing`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: segments,
        target_lang: targetLang,
        tts_engine: ttsEngine,
      }),
    });

    if (!response.ok) {
      throw new Error(`时间适配失败: ${response.statusText}`);
    }

    return response.json();
  }
}

export const ttsService = new TTSService();

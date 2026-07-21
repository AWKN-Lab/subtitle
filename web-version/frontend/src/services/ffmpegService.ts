/**
 * FFmpeg 音频抽取服务
 * 负责从视频文件中抽取音频流
 */

import { servicesConfig } from "../config/services";

const BACKEND_API_URL = servicesConfig.backendUrl;

export interface ExtractAudioOptions {
  onProgress?: (progress: number) => void;
}

export interface BurnSubtitlesOptions {
  onProgress?: (progress: number) => void;
}

export interface ExtractAudioResult {
  audioPath: string;
  audioFilename: string;
  duration: number;
}

export interface ExportVideoResult {
  success: boolean;
  outputPath: string;
  outputFilename: string;
  message: string;
}

export interface ReplaceAudioResult {
  success: boolean;
  outputPath: string;
  outputFilename: string;
  message: string;
}

export interface TrimAudioResult {
  success: boolean;
  outputPath: string;
  outputFilename: string;
  message: string;
}

export interface TranscodePreviewResult {
  success: boolean;
  outputPath: string;
  message: string;
}

export interface ProxyVideoResult {
  success: boolean;
  proxyPath: string;
  wasTranscoded: boolean; // 是否实际执行了转码
  videoCodec: string; // 源视频编码
  message: string;
}

class FFmpegService {
  /**
   * 从视频中抽取音频 — 优先本地 Tauri 命令，降级后端 API
   * @deprecated 使用 extractAudioFromPath 替代（原路径模式）
   */
  async extractAudio(
    videoFile: File,
    options: ExtractAudioOptions = {},
  ): Promise<ExtractAudioResult> {
    const { onProgress } = options;

    console.log("[FFmpeg Service] 开始抽取音频");
    console.log("[FFmpeg Service] 视频文件:", videoFile.name);

    // 优先本地 Tauri 路线
    if (window.__TAURI__) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");

        // 1. 写视频到临时目录（使用 Rust 原生命令，绕过 FS 插件权限）
        const tempId = Date.now();
        const tempVideoName = `st_input_extract_${tempId}.${videoFile.name.split(".").pop() || "mp4"}`;
        const videoTempPath = await invoke<string>("get_temp_file_path", {
          filename: tempVideoName,
        });
        const arrayBuffer = await videoFile.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);

        // 分块转换为 base64 传给 Rust
        let binary = "";
        for (let i = 0; i < uint8Array.length; i++) {
          binary += String.fromCharCode(uint8Array[i]);
        }
        const base64 = btoa(binary);
        await invoke("write_temp_file", { filePath: videoTempPath, dataBase64: base64 });

        // 2. 调用本地 FFmpeg 提取音频
        const result = await invoke<{ audioPath: string; audioFilename: string; duration: number }>(
          "extract_audio_local",
          {
            videoPath: videoTempPath,
          },
        );

        // 3. 清理视频临时文件
        try {
          await invoke("cleanup_temp_file", { path: videoTempPath });
        } catch {
          /* 临时文件清理失败可安全忽略 */
        }

        console.log("[FFmpeg Service] 本地音频提取完成:", result.audioFilename);

        if (onProgress) {
          onProgress(100);
        }

        return {
          audioPath: result.audioPath,
          audioFilename: result.audioFilename,
          duration: result.duration,
        };
      } catch (error) {
        console.warn("[FFmpeg Service] 本地音频提取失败，降级到后端 API:", error);
      }
    }

    // 降级：后端 API
    try {
      const formData = new FormData();
      formData.append("video", videoFile);

      const response = await fetch(`${BACKEND_API_URL}/extract-audio`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "提取音频失败");
      }

      const result = await response.json();

      console.log("[FFmpeg Service] 音频抽取完成:", result.audio_filename);

      if (onProgress) {
        onProgress(100);
      }

      return {
        audioPath: `${BACKEND_API_URL.replace("/api", "")}${result.audio_path}`,
        audioFilename: result.audio_filename,
        duration: result.duration,
      };
    } catch (error) {
      console.error("[FFmpeg Service] 提取音频失败:", error);
      throw error;
    }
  }

  /**
   * 原路径模式：直接从本地文件路径提取音频（无需 File → Temp 中转）
   * 核心优势：不经过前端 Blob/Temp，直接让 FFmpeg 读原始路径
   */
  async extractAudioFromPath(
    sourceVideoPath: string,
    options: ExtractAudioOptions = {},
  ): Promise<ExtractAudioResult> {
    const { onProgress } = options;
    console.log("[FFmpeg Service] 原路径模式提取音频:", sourceVideoPath);

    // 必须在 Tauri 环境下使用（原路径模式依赖本地 FFmpeg）
    if (window.__TAURI__) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const result = await invoke<{ audioPath: string; audioFilename: string; duration: number }>(
          "extract_audio_local",
          {
            videoPath: sourceVideoPath,
          },
        );

        console.log(
          "[FFmpeg Service] 原路径模式音频提取完成:",
          result.audioFilename,
          "路径:",
          result.audioPath,
        );
        if (onProgress) {
          onProgress(100);
        }

        if (!result.audioPath) {
          throw new Error("音频提取返回空路径");
        }

        return {
          audioPath: result.audioPath,
          audioFilename: result.audioFilename,
          duration: result.duration,
        };
      } catch (error) {
        console.error("[FFmpeg Service] 本地音频提取失败:", error);
        throw error; // 原路径模式不降级，直接抛错
      }
    }

    // 非 Tauri 环境不支持原路径模式，但 Electron 环境可尝试后端 API
    if (window.electronAPI) {
      try {
        const formData = new FormData();
        const blob = new Blob([], { type: "video/mp4" });
        formData.append("video", blob, sourceVideoPath.split(/[\\/]/).pop() || "video.mp4");
        const resp = await fetch(`${BACKEND_API_URL}/extract-audio`, {
          method: "POST",
          body: formData,
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.audio_path) {
            return {
              audioPath: data.audio_path,
              audioFilename: data.audio_filename || "audio.wav",
              duration: data.duration || 0,
            };
          }
        }
      } catch (error) {
        console.error("[FFmpeg Service] 后端音频提取失败:", error);
      }
      throw new Error("Electron 环境音频提取失败，请确认后端服务已启动");
    }
    // 非 Tauri 环境：通过后端 API 提取音频
    if (!window.__TAURI__ && !window.electronAPI) {
      try {
        const fileId = sourceVideoPath;
        const resp = await fetch(`${BACKEND_API_URL}/v1/files/${encodeURIComponent(fileId)}/extract-audio`, {
          method: "POST",
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ detail: "提取音频失败" }));
          throw new Error(err.detail || "提取音频失败");
        }
        const data = await resp.json();
        if (onProgress) onProgress(100);
        return {
          audioPath: data.audio_path || data.audioPath,
          audioFilename: data.audio_filename || data.audioFilename || "audio.wav",
          duration: data.duration || 0,
        };
      } catch (error) {
        console.error("[FFmpeg Service] Web 模式音频提取失败:", error);
        throw error;
      }
    }

    throw new Error("原路径模式仅在桌面环境下可用");
  }

  /**
   * 获取视频信息 — 优先本地 ffprobe，降级到后端 API
   * 本地执行路线：通过 Tauri invoke 调用 Rust 端 ffprobe
   */
  async getVideoInfo(
    videoPath: string,
  ): Promise<{ duration: number; width?: number; height?: number; codecName?: string }> {
    console.log("[FFmpeg Service] 获取视频信息:", videoPath);

    // 优先本地 Tauri 命令
    if (window.__TAURI__) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const result = await invoke<{
          duration: number;
          width?: number;
          height?: number;
          codecName?: string;
        }>("get_video_info", {
          videoPath,
        });
        console.log("[FFmpeg Service] 本地 ffprobe 获取成功:", result);
        return result;
      } catch (error) {
        console.warn("[FFmpeg Service] 本地 ffprobe 失败，降级到后端 API:", error);
      }
    }

    // 降级：后端 API
    try {
      const formData = new FormData();
      formData.append("videoPath", videoPath);

      const response = await fetch(`${BACKEND_API_URL}/video-info`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "获取视频信息失败");
      }

      const result = await response.json();
      return {
        duration: result.duration,
        width: result.width,
        height: result.height,
        codecName: result.codecName,
      };
    } catch (error) {
      console.error("[FFmpeg Service] 获取视频信息失败:", error);
      return { duration: 0 };
    }
  }

  /**
   * 烧录字幕到视频
   * @param videoPath 视频文件路径
   * @param subtitleContent 字幕内容（SRT 或 ASS 格式）
   * @param outputPath 输出视频文件路径
   * @param options 选项配置
   * @returns Promise<string> 输出视频文件路径
   */
  /**
   * 烧录字幕到视频画面（硬字幕）
   * 返回 { promise, stop } — stop() 可中途取消
   */
  burnSubtitles(
    videoPath: string,
    subtitleContent: string,
    outputPath: string,
    options: BurnSubtitlesOptions = {},
  ): { promise: Promise<string>; stop: () => void } {
    const { onProgress } = options;

    console.log("[FFmpeg Service] 开始烧录字幕");
    console.log("[FFmpeg Service] 视频:", videoPath);
    console.log("[FFmpeg Service] 输出:", outputPath);

    // 用于支持停止功能
    let stopped = false;
    let controller: AbortController | null = null;

    const promise = new Promise<string>((resolve, reject) => {
      // 模拟初始进度
      if (onProgress) {
        onProgress(5);
      }

      // 调用后端 API
      controller = new AbortController();

      fetch(`${BACKEND_API_URL}/burn-subtitles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          video_path: videoPath,
          subtitle_content: subtitleContent,
          output_path: outputPath,
        }),
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            const error = await response.json().catch(() => ({ detail: "烧录失败" }));
            throw new Error(error.detail || "烧录失败");
          }
          return response.json();
        })
        .then((result) => {
          if (stopped) {
            reject(new Error("__BURN_STOPPED__"));
            return;
          }
          if (onProgress) {
            onProgress(100);
          }
          console.log("[FFmpeg Service] 字幕烧录完成:", result.output_path);
          resolve(result.output_path);
        })
        .catch((error) => {
          if (stopped && error.name === "AbortError") {
            reject(new Error("__BURN_STOPPED__"));
            return;
          }
          console.error("[FFmpeg Service] 字幕烧录失败:", error);
          reject(error);
        });
    });

    const stop = () => {
      stopped = true;
      if (controller) {
        controller.abort();
      }
      console.log("[FFmpeg Service] 字幕烧录已停止");
    };

    return { promise, stop };
  }

  /**
   * 生成 ASS 字幕文件内容
   * @param subtitles 字幕片段数组
   * @param style 字幕样式配置
   * @returns string ASS 格式字幕内容
   */
  generateASSContent(
    subtitles: Array<{
      startTime: number;
      endTime: number;
      sourceText: string;
      translatedText?: string;
    }>,
    style: {
      fontSize: number;
      color: string;
      position: "bottom" | "top";
      positionOffsetY?: number;
      lineMode?: string;
    },
  ): string {
    const lines = [
      "[Script Info]",
      "Title: Generated Subtitles",
      "ScriptType: v4.00+",
      "Collisions: Normal",
      "PlayDepth: 0",
      "",
      "[V4+ Styles]",
      "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
      `Style: Default,Arial,${style.fontSize},&H00${style.color.replace("#", "")},&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,2,${style.position === "bottom" ? 2 : 8},10,10,10,1`,
      "",
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ];

    subtitles.forEach((sub) => {
      const text = sub.translatedText || sub.sourceText;
      const startTime = this.formatASSTime(sub.startTime);
      const endTime = this.formatASSTime(sub.endTime);
      lines.push(`Dialogue: 0,${startTime},${endTime},Default,,0,0,0,,${text}`);
    });

    return lines.join("\n");
  }

  /**
   * 格式化 ASS 时间
   * @param seconds 秒数
   * @returns string 格式化后的时间字符串 (H:MM:SS.CC)
   */
  private formatASSTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const centiseconds = Math.floor((seconds % 1) * 100);
    return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${centiseconds.toString().padStart(2, "0")}`;
  }

  async embedSubtitles(
    videoFile: File,
    subtitles: string,
    format: "mkv" | "mp4" = "mkv",
  ): Promise<ExportVideoResult> {
    console.log("[FFmpeg Service] 开始封装字幕到视频");
    console.log("[FFmpeg Service] 视频文件:", videoFile.name, "格式:", format);

    try {
      const formData = new FormData();
      formData.append("video", videoFile);
      formData.append("subtitles", subtitles);
      formData.append("format", format);

      const response = await fetch(`${BACKEND_API_URL}/embed-subtitles`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "封装字幕失败");
      }

      const result = await response.json();
      console.log("[FFmpeg Service] 封装完成:", result);

      return {
        success: true,
        outputPath: result.output_path,
        outputFilename: result.output_filename,
        message: result.message,
      };
    } catch (error) {
      console.error("[FFmpeg Service] 封装字幕失败:", error);
      throw error;
    }
  }

  /**
   * 替换视频音轨（配音核心功能）
   * @param videoFile 原始视频文件
   * @param audioFile 新的音频文件（TTS 配音）
   * @param onProgress 进度回调
   */
  async replaceAudio(
    videoFile: File,
    audioFile: File,
    onProgress?: (progress: number) => void,
  ): Promise<ReplaceAudioResult> {
    console.log("[FFmpeg Service] 开始替换音轨");
    console.log("[FFmpeg Service] 视频:", videoFile.name);
    console.log("[FFmpeg Service] 音频:", audioFile.name);

    try {
      const formData = new FormData();
      formData.append("video", videoFile);
      formData.append("audio", audioFile);

      if (onProgress) {
        onProgress(10);
      }

      const response = await fetch(`${BACKEND_API_URL}/replace-audio`, {
        method: "POST",
        body: formData,
      });

      if (onProgress) {
        onProgress(80);
      }

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "替换音轨失败");
      }

      const result = await response.json();
      console.log("[FFmpeg Service] 音轨替换完成:", result);

      if (onProgress) {
        onProgress(100);
      }

      return {
        success: true,
        outputPath: result.output_path,
        outputFilename: result.output_filename,
        message: result.message,
      };
    } catch (error) {
      console.error("[FFmpeg Service] 替换音轨失败:", error);
      throw error;
    }
  }

  /**
   * 裁剪音频片段
   * @param audioFile 音频文件
   * @param startTime 开始时间（秒）
   * @param endTime 结束时间（秒）
   */
  async trimAudio(
    audioFile: File,
    startTime: number,
    endTime: number = 0,
  ): Promise<TrimAudioResult> {
    console.log("[FFmpeg Service] 开始裁剪音频");
    console.log("[FFmpeg Service] 音频:", audioFile.name);
    console.log("[FFmpeg Service] 范围:", startTime, "-", endTime || "end");

    try {
      const formData = new FormData();
      formData.append("audio", audioFile);
      formData.append("start_time", startTime.toString());
      formData.append("end_time", endTime.toString());

      const response = await fetch(`${BACKEND_API_URL}/trim-audio`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "裁剪音频失败");
      }

      const result = await response.json();
      console.log("[FFmpeg Service] 音频裁剪完成:", result);

      return {
        success: true,
        outputPath: result.output_path,
        outputFilename: result.output_filename,
        message: result.message,
      };
    } catch (error) {
      console.error("[FFmpeg Service] 裁剪音频失败:", error);
      throw error;
    }
  }

  /**
   * HEVC 视频预览转码 — 将 HEVC/H.265 快速转为 H.264（低质量，仅用于浏览器预览）
   * 非 HEVC 视频直接返回原路径，不转码
   */
  async transcodeForPreview(videoPath: string): Promise<TranscodePreviewResult> {
    console.log("[FFmpeg Service] 检测是否需要预览转码:", videoPath);

    if (!window.__TAURI__) {
      // 非 Tauri 环境无法转码，返回原路径
      return { success: true, outputPath: videoPath, message: "非 Tauri 环境，跳过转码" };
    }

    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const result = await invoke<{ success: boolean; outputPath: string; message: string }>(
        "transcode_for_preview",
        {
          videoPath,
        },
      );
      console.log("[FFmpeg Service] 预览转码结果:", result.message);
      return result;
    } catch (error) {
      console.error("[FFmpeg Service] 预览转码失败:", error);
      throw error;
    }
  }

  /**
   * 原路径模式核心：生成编辑用代理片
   *
   * 流程：
   * 1. ffprobe 检测源视频编码
   * 2. H.264 → 直接返回原路径（零成本）
   * 3. HEVC/VP9/其他 → 转为 H.264 代理片（-g 30 密关键帧，适合拖动定位）
   *
   * @returns proxyPath — 前端应始终用此路径做 <video> src
   */
  async generateProxyVideo(sourceVideoPath: string): Promise<ProxyVideoResult> {
    console.log("[FFmpeg Service] 开始生成代理片:", sourceVideoPath);

    if (window.__TAURI__) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const result = await invoke<{
          success: boolean;
          proxyPath: string;
          wasTranscoded: boolean;
          videoCodec: string;
          message: string;
        }>("generate_proxy_video", {
          sourceVideoPath,
        });

        console.log(
          `[FFmpeg Service] 代理片结果: ${result.message} (codec=${result.videoCodec}, transcoded=${result.wasTranscoded})`,
        );
        return result;
      } catch (error) {
        console.error("[FFmpeg Service] 代理片生成失败:", error);
        throw error;
      }
    }

    if (window.electronAPI) {
      try {
        const resp = await fetch(`${BACKEND_API_URL}/generate-proxy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sourceVideoPath }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.success) {
            return {
              success: true,
              proxyPath: data.proxyPath || sourceVideoPath,
              wasTranscoded: data.wasTranscoded || false,
              videoCodec: data.videoCodec || "h264",
              message: data.message || "代理片生成成功",
            };
          }
        }
      } catch (error) {
        console.warn("[FFmpeg Service] 后端代理片生成失败，使用原路径:", error);
      }
      return {
        success: true,
        proxyPath: sourceVideoPath,
        wasTranscoded: false,
        videoCodec: "unknown",
        message: "Electron 环境，使用原视频路径",
      };
    }

    return {
      success: false,
      proxyPath: sourceVideoPath,
      wasTranscoded: false,
      videoCodec: "unknown",
      message: "非桌面环境，无法生成代理片",
    };
  }
}

export const ffmpegService = new FFmpegService();

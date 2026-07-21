/**
 * 多语言流水线服务 - 阶段五核心
 * 支持一键连续处理多语言任务
 */

import dbService from "./dbService";
import aiService from "./aiService";
import { SubtitleSegment } from "../types";

export interface LanguageConfig {
  code: string;
  name: string;
  nativeName: string;
  enabled: boolean;
}

export interface MultiLanguageTask {
  taskId: string;
  projectId: string;
  languages: LanguageConfig[];
  status: "pending" | "running" | "completed" | "failed";
  results: LanguageResult[];
  createdAt: string;
  updatedAt: string;
}

export interface LanguageResult {
  languageCode: string;
  languageName: string;
  status: "pending" | "processing" | "completed" | "failed" | "skipped";
  subtitles?: SubtitleSegment[];
  error?: string;
  completedAt?: string;
}

const SUPPORTED_LANGUAGES: LanguageConfig[] = [
  { code: "en", name: "English", nativeName: "English", enabled: true },
  { code: "ja", name: "Japanese", nativeName: "日本語", enabled: true },
  { code: "ko", name: "Korean", nativeName: "한국어", enabled: true },
  { code: "fr", name: "French", nativeName: "Français", enabled: true },
  { code: "de", name: "German", nativeName: "Deutsch", enabled: true },
  { code: "es", name: "Spanish", nativeName: "Español", enabled: true },
  { code: "pt", name: "Portuguese", nativeName: "Português", enabled: false },
  { code: "it", name: "Italian", nativeName: "Italiano", enabled: false },
  { code: "ru", name: "Russian", nativeName: "Русский", enabled: false },
  { code: "ar", name: "Arabic", nativeName: "العربية", enabled: false },
];

class MultiLanguagePipelineService {
  private currentPipeline: MultiLanguageTask | null = null;
  private pauseFlag: boolean = false;
  private abortFlag: boolean = false;
  private progressCallback?: (progress: {
    current: number;
    total: number;
    currentLanguage: string;
  }) => void;
  private completionCallback?: (result: MultiLanguageTask) => void;

  constructor() {
    console.log("[MultiLangPipeline] 多语言流水线服务初始化");
  }

  getSupportedLanguages(): LanguageConfig[] {
    return SUPPORTED_LANGUAGES;
  }

  getEnabledLanguages(): LanguageConfig[] {
    return SUPPORTED_LANGUAGES.filter((lang) => lang.enabled);
  }

  setLanguageEnabled(code: string, enabled: boolean): void {
    const lang = SUPPORTED_LANGUAGES.find((l) => l.code === code);
    if (lang) {
      lang.enabled = enabled;
      console.log(`[MultiLangPipeline] 语言 ${lang.name} 已${enabled ? "启用" : "禁用"}`);
    }
  }

  async createPipeline(
    projectId: string,
    _sourceSubtitles: SubtitleSegment[],
    targetLanguages: string[],
    options: {
      onProgress?: (progress: { current: number; total: number; currentLanguage: string }) => void;
      onComplete?: (result: MultiLanguageTask) => void;
    } = {},
  ): Promise<MultiLanguageTask> {
    const { onProgress, onComplete } = options;

    this.progressCallback = onProgress;
    this.completionCallback = onComplete;

    const languages = targetLanguages
      .map((code) => SUPPORTED_LANGUAGES.find((l) => l.code === code))
      .filter((l): l is LanguageConfig => l !== undefined && l.enabled);

    const pipeline: MultiLanguageTask = {
      taskId: `pipeline-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      projectId,
      languages,
      status: "pending",
      results: languages.map((lang) => ({
        languageCode: lang.code,
        languageName: lang.name,
        status: "pending" as const,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dbService.setSetting(`pipeline_${pipeline.taskId}`, pipeline);
    console.log("[MultiLangPipeline] 流水线创建成功:", pipeline.taskId);

    return pipeline;
  }

  async startPipeline(pipeline: MultiLanguageTask): Promise<MultiLanguageTask> {
    this.currentPipeline = pipeline;
    this.pauseFlag = false;
    this.abortFlag = false;

    pipeline.status = "running";
    pipeline.updatedAt = new Date().toISOString();

    console.log("[MultiLangPipeline] 流水线开始执行:", pipeline.taskId);

    try {
      for (let i = 0; i < pipeline.languages.length; i++) {
        if (this.abortFlag) {
          console.log("[MultiLangPipeline] 流水线被中止");
          break;
        }

        while (this.pauseFlag) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          if (this.abortFlag) break;
        }

        const lang = pipeline.languages[i];
        pipeline.results[i].status = "processing";

        if (this.progressCallback) {
          this.progressCallback({
            current: i,
            total: pipeline.languages.length,
            currentLanguage: lang.name,
          });
        }

        console.log(`[MultiLangPipeline] 开始翻译: ${lang.name}`);

        try {
          const translatedSubtitles = await aiService.translate(
            pipeline.results[i > 0 ? i - 1 : 0].subtitles || [],
            lang.code,
          );

          pipeline.results[i].subtitles = translatedSubtitles;
          pipeline.results[i].status = "completed";
          pipeline.results[i].completedAt = new Date().toISOString();

          console.log(`[MultiLangPipeline] ${lang.name} 翻译完成`);
        } catch (error: unknown) {
          pipeline.results[i].status = "failed";
          pipeline.results[i].error = error instanceof Error ? error.message : String(error);
          console.error(`[MultiLangPipeline] ${lang.name} 翻译失败:`, error);
        }

        await dbService.setSetting(`pipeline_${pipeline.taskId}`, pipeline);
      }

      const hasFailed = pipeline.results.some((r) => r.status === "failed");
      const allCompleted = pipeline.results.every((r) => r.status === "completed");

      if (this.abortFlag) {
        pipeline.status = "failed";
      } else if (allCompleted) {
        pipeline.status = "completed";
      } else if (hasFailed) {
        pipeline.status = "completed";
      } else {
        pipeline.status = "completed";
      }
    } catch (error: unknown) {
      console.error("[MultiLangPipeline] 流水线执行异常:", error);
      pipeline.status = "failed";
    }

    pipeline.updatedAt = new Date().toISOString();
    await dbService.setSetting(`pipeline_${pipeline.taskId}`, pipeline);

    if (this.completionCallback) {
      this.completionCallback(pipeline);
    }

    this.currentPipeline = null;
    return pipeline;
  }

  pausePipeline(): void {
    if (this.currentPipeline) {
      this.pauseFlag = true;
      console.log("[MultiLangPipeline] 流水线已暂停");
    }
  }

  resumePipeline(): void {
    if (this.currentPipeline) {
      this.pauseFlag = false;
      console.log("[MultiLangPipeline] 流水线已恢复");
    }
  }

  abortPipeline(): void {
    this.abortFlag = true;
    this.pauseFlag = false;
    console.log("[MultiLangPipeline] 流水线已中止");
  }

  async getPipeline(taskId: string): Promise<MultiLanguageTask | undefined> {
    return dbService.getSetting<MultiLanguageTask>(`pipeline_${taskId}`);
  }

  async getAllPipelines(): Promise<MultiLanguageTask[]> {
    const pipelines = await dbService.getSetting<MultiLanguageTask[]>("all_pipelines");
    return pipelines || [];
  }

  async getPipelineResults(taskId: string): Promise<Map<string, SubtitleSegment[]>> {
    const pipeline = await this.getPipeline(taskId);
    if (!pipeline) return new Map();

    const results = new Map<string, SubtitleSegment[]>();

    for (const result of pipeline.results) {
      if (result.subtitles) {
        results.set(result.languageCode, result.subtitles);
      }
    }

    return results;
  }

  formatPipelineSummary(pipeline: MultiLanguageTask): string {
    const completed = pipeline.results.filter((r) => r.status === "completed").length;
    const failed = pipeline.results.filter((r) => r.status === "failed").length;
    const total = pipeline.languages.length;

    return `${completed}/${total} 完成 | ${failed} 失败`;
  }

  exportResults(pipeline: MultiLanguageTask, format: "json" | "srt" = "json"): Map<string, string> {
    const outputs = new Map<string, string>();

    for (const result of pipeline.results) {
      if (result.status === "completed" && result.subtitles) {
        if (format === "json") {
          outputs.set(`${result.languageCode}.json`, JSON.stringify(result.subtitles, null, 2));
        } else {
          const srtContent = this.subtitlesToSRT(result.subtitles);
          outputs.set(`${result.languageCode}.srt`, srtContent);
        }
      }
    }

    return outputs;
  }

  private subtitlesToSRT(subtitles: SubtitleSegment[]): string {
    return subtitles
      .map((sub, index) => {
        const startTime = this.formatSRTTime(sub.startTime);
        const endTime = this.formatSRTTime(sub.endTime);
        const text = sub.translatedText || sub.sourceText;

        return `${index + 1}\n${startTime} --> ${endTime}\n${text}\n`;
      })
      .join("\n");
  }

  private formatSRTTime(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")},${ms.toString().padStart(3, "0")}`;
  }
}

export default new MultiLanguagePipelineService();

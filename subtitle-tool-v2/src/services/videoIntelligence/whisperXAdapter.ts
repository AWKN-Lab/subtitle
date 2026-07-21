/**
 * Layer 1: WhisperX Audio-Text Adapter
 * 音频文本塔 - ASR + 词级时间戳 + 语义角色
 *
 * 功能：
 * - 调用 Python WhisperX 服务获取词级时间戳
 * - 生成 words_aligned.json
 * - 生成 speakers.json (说话人分离)
 * - 生成 semantic_segments.json (语义切片)
 */

import { isTauri, invokeCommand } from "../../bridge";
import type {
  WhisperXResult,
  TranscriptSegment,
  Speaker,
  WordTimestamp,
  SemanticRole,
  ProcessingOptions,
} from "../types/videoIntelligence";

// WhisperX API 配置
const WHISPERX_API_BASE = "http://localhost:19002";

interface WhisperXWord {
  word: string;
  start: number;
  end: number;
  score?: number;
}

interface WhisperXSegment {
  start: number;
  end: number;
  text: string;
  words?: WhisperXWord[];
}

interface WhisperXResponse {
  success: boolean;
  text: string;
  segments: Array<{
    id: string;
    startTime: number;
    endTime: number;
    sourceText: string;
    detectedLanguage?: string;
    needsTranslation?: boolean;
  }>;
  language: string;
}

export class WhisperXAdapter {
  name = "WhisperXAdapter";
  version = "1.0.0";

  private apiBase: string;

  constructor(apiBase: string = WHISPERX_API_BASE) {
    this.apiBase = apiBase;
  }

  /**
   * 初始化适配器
   */
  async initialize(): Promise<void> {
    console.log("[WhisperXAdapter] 初始化音频文本塔适配器");
    // 检查服务可用性
    try {
      const response = await fetch(`${this.apiBase}/health`);
      if (!response.ok) {
        throw new Error(`WhisperX 服务不可用: ${response.status}`);
      }
      console.log("[WhisperXAdapter] WhisperX 服务健康检查通过");
    } catch (error) {
      console.warn("[WhisperXAdapter] WhisperX 服务未运行，将使用降级方案");
    }
  }

  /**
   * 转写音频文件
   * @param audioPath 音频文件路径
   * @param options 处理选项
   */
  async transcribe(audioPath: string, options: ProcessingOptions = {}): Promise<WhisperXResult> {
    console.log("[WhisperXAdapter] 开始转写:", audioPath);

    try {
      // 构建 FormData
      const formData = new FormData();

      // 读取音频文件
      const audioData = await this.loadAudioFile(audioPath);
      const blob = new Blob([audioData], { type: "audio/wav" });
      formData.append("audio", blob, "audio.wav");

      // 可选参数
      if (options.language) {
        formData.append("language", options.language);
      }

      // 调用转写 API
      const response = await fetch(`${this.apiBase}/transcribe`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`转写失败: ${response.status}`);
      }

      const result: WhisperXResponse = await response.json();

      // 转换为本系统的 TranscriptSegment 格式
      const transcriptSegments = this.convertToTranscriptSegments(result);

      // 生成说话人列表（当前版本不支持说话人分离，降级处理）
      const speakers = this.generateDefaultSpeakers(transcriptSegments);

      console.log("[WhisperXAdapter] 转写完成:", {
        segments: transcriptSegments.length,
        speakers: speakers.length,
        language: result.language,
      });

      return {
        transcript_segments: transcriptSegments,
        speakers: speakers,
        language_detected: result.language,
        model_used: "whisper-base",
      };
    } catch (error) {
      console.error("[WhisperXAdapter] 转写失败:", error);
      throw error;
    }
  }

  /**
   * 使用 WhisperX word-level timestamps
   * 需要直接调用 Python 脚本获取更精确的词级时间戳
   */
  async transcribeWithWordTimestamps(
    audioPath: string,
    options: ProcessingOptions = {},
  ): Promise<WhisperXResult> {
    console.log("[WhisperXAdapter] 使用词级时间戳转写:", audioPath);

    try {
      // 调用 Tauri 后端执行 Python WhisperX 脚本
      const result = await invokeCommand<{
        segments: WhisperXSegment[];
        language: string;
        words_aligned_path: string;
      }>("run_whisperx_with_alignment", {
        audioPath: audioPath,
        language: options.language || "zh",
      });

      // 转换结果
      const transcriptSegments: TranscriptSegment[] = result.segments.map((seg, index) =>
        this.segmentToTranscriptSegment(seg, index),
      );

      const speakers = this.generateSpeakersFromSegments(transcriptSegments);

      return {
        transcript_segments: transcriptSegments,
        speakers: speakers,
        language_detected: result.language,
        model_used: "whisperx-large-v2",
      };
    } catch (error) {
      console.error("[WhisperXAdapter] 词级转写失败，降级到普通转写:", error);
      return this.transcribe(audioPath, options);
    }
  }

  /**
   * 执行说话人分离
   */
  async diarize(audioPath: string, numSpeakers?: number): Promise<Speaker[]> {
    console.log("[WhisperXAdapter] 执行说话人分离:", audioPath);

    try {
      const result = await invokeCommand<{
        speakers: Array<{
          id: string;
          name: string;
          start: number;
          end: number;
        }>;
      }>("run_speaker_diarization", {
        audioPath: audioPath,
        numSpeakers: numSpeakers || 2,
      });

      return result.speakers.map((s) => ({
        id: s.id,
        name: s.name,
        gender: "unknown" as const,
      }));
    } catch (error) {
      console.warn("[WhisperXAdapter] 说话人分离失败，使用默认说话人:", error);
      return [{ id: "speaker_1", name: "Speaker 1", gender: "unknown" }];
    }
  }

  /**
   * 生成语义切片
   */
  async generateSemanticSegments(
    transcriptSegments: TranscriptSegment[],
    options: ProcessingOptions = {},
  ): Promise<TranscriptSegment[]> {
    console.log("[WhisperXAdapter] 生成语义切片:", transcriptSegments.length, "段");

    const maxDuration = options.max_segment_duration || 30; // 默认30秒

    // 分析每段的语义角色
    const processedSegments = transcriptSegments.map((segment) => {
      const semanticRole = this.detectSemanticRole(segment.text, segment.start);

      // 检测填充词
      const fillerWords = this.detectFillerWords(segment.text);

      // 移除填充词后的关键词
      const keywords = this.extractKeywords(segment.text, fillerWords);

      return {
        ...segment,
        semantic_role: semanticRole,
        keywords,
        filler_words: fillerWords,
      };
    });

    // 超长段落的进一步处理
    return processedSegments.map((segment) => {
      if (segment.end - segment.start > maxDuration) {
        // 标记需要进一步断句
        return {
          ...segment,
          semantic_role: {
            ...segment.semantic_role,
            type:
              segment.semantic_role.type === "main_point"
                ? "punch_line"
                : segment.semantic_role.type,
          },
        };
      }
      return segment;
    });
  }

  /**
   * 释放资源
   */
  dispose(): void {
    console.log("[WhisperXAdapter] 释放资源");
  }

  // ========== 私有方法 ==========

  private async loadAudioFile(path: string): Promise<Uint8Array> {
    if (isTauri) {
      try {
        const content = await invokeCommand<number[]>("read_file_bytes", { path });
        return new Uint8Array(content);
      } catch {
        // fallback
      }
    }
    const response = await fetch(path);
    return new Uint8Array(await response.arrayBuffer());
  }

  private convertToTranscriptSegments(response: WhisperXResponse): TranscriptSegment[] {
    return response.segments.map((seg, index) => ({
      segment_id: `seg_${String(index + 1).padStart(3, "0")}`,
      start: seg.startTime,
      end: seg.endTime,
      text: seg.sourceText,
      words: this.extractWordsFromText(seg.sourceText, seg.startTime, seg.endTime),
      speaker_id: "speaker_1",
      semantic_role: this.detectSemanticRole(seg.sourceText, seg.startTime),
      detectedLanguage: seg.detectedLanguage,
      needsTranslation: seg.needsTranslation,
    }));
  }

  private segmentToTranscriptSegment(seg: WhisperXSegment, index: number): TranscriptSegment {
    const words: WordTimestamp[] = (seg.words || []).map((w) => ({
      text: w.word,
      start: w.start,
      end: w.end,
      confidence: w.score,
    }));

    return {
      segment_id: `seg_${String(index + 1).padStart(3, "0")}`,
      start: seg.start,
      end: seg.end,
      text: seg.text,
      words,
      speaker_id: "speaker_1",
      semantic_role: this.detectSemanticRole(seg.text, seg.start),
    };
  }

  private extractWordsFromText(text: string, start: number, end: number): WordTimestamp[] {
    // 简单的基于字符的词提取（没有精确时间戳时的降级方案）
    const words = text.split(/[\s,，]+/).filter((w) => w.length > 0);
    if (words.length === 0) return [];

    const duration = end - start;
    const avgWordDuration = duration / words.length;

    return words.map((word, i) => ({
      text: word,
      start: start + i * avgWordDuration,
      end: start + (i + 1) * avgWordDuration,
    }));
  }

  private generateDefaultSpeakers(segments: TranscriptSegment[]): Speaker[] {
    // 检查是否有多个说话人的迹象（当前简化版本返回单一说话人）
    return [{ id: "speaker_1", name: "Speaker 1", gender: "unknown" }];
  }

  private generateSpeakersFromSegments(segments: TranscriptSegment[]): Speaker[] {
    // 基于说话人变化检测
    const speakerMap = new Map<string, Speaker>();

    segments.forEach((seg) => {
      if (seg.speaker_id && !speakerMap.has(seg.speaker_id)) {
        speakerMap.set(seg.speaker_id, {
          id: seg.speaker_id,
          name: `Speaker ${speakerMap.size + 1}`,
          gender: "unknown",
        });
      }
    });

    return Array.from(speakerMap.values());
  }

  private detectSemanticRole(text: string, startTime: number): SemanticRole {
    // 简化的语义角色检测
    const firstSegment = startTime < 10;
    const textLength = text.length;

    let type: SemanticRole["type"] = "main_point";
    const keywords: string[] = [];
    const fillerWords: string[] = [];

    // 基于文本特征判断角色
    const hookPatterns = [
      /^(大家好|大家好|今天|现在|首先|各位|大家好)/,
      /^你知道吗|惊讶|没想到|秘密|揭露/,
    ];

    const closingPatterns = [/谢谢|感谢|总结|总之|最后|结束/, /(以上|这些|这就是|这就是)/];

    if (firstSegment && hookPatterns.some((p) => p.test(text))) {
      type = "opening_hook";
    } else if (closingPatterns.some((p) => p.test(text))) {
      type = "closing";
    } else if (textLength < 20) {
      type = "transition";
    } else if (textLength > 100) {
      type = "main_point";
    }

    // 关键词提取（简化的TF-IDF）
    const importantWords = text
      .split(/[,，。、\s]+/)
      .filter((w) => w.length > 2 && !this.isStopWord(w));
    keywords.push(...importantWords.slice(0, 5));

    // 填充词检测
    const fillerPatterns = [/呃|嗯|啊|这个|那个|就是说|其实|可能|大概/];
    fillerPatterns.forEach((pattern) => {
      const matches = text.match(new RegExp(pattern, "g"));
      if (matches) {
        fillerWords.push(...matches);
      }
    });

    return { type, keywords, filler_words: fillerWords };
  }

  private detectFillerWords(text: string): string[] {
    const fillers: string[] = [];
    const fillerPatterns = [
      "呃",
      "嗯",
      "啊",
      "哦",
      "这个",
      "那个",
      "就是",
      "其实",
      "可能",
      "大概",
      "应该",
      "好像",
      "我觉得",
      "你知道",
    ];

    fillerPatterns.forEach((filler) => {
      if (text.includes(filler)) {
        fillers.push(filler);
      }
    });

    return [...new Set(fillers)]; // 去重
  }

  private extractKeywords(text: string, fillerWords: string[]): string[] {
    // 移除填充词后提取关键词
    let cleanText = text;
    fillerWords.forEach((filler) => {
      cleanText = cleanText.replace(new RegExp(filler, "g"), "");
    });

    // 简单提取连续的有意义词汇
    const words = cleanText
      .split(/[,，。、\s，。！？]+/)
      .filter((w) => w.length > 2 && !this.isStopWord(w));

    // 按频率和位置排序
    return [...new Set(words)].slice(0, 10);
  }

  private isStopWord(word: string): boolean {
    const stopWords = [
      "的",
      "是",
      "在",
      "了",
      "和",
      "与",
      "或",
      "有",
      "个",
      "我",
      "你",
      "他",
      "她",
      "它",
      "这",
      "那",
      "就",
      "都",
      "也",
      "要",
      "会",
      "可以",
      "能够",
      "一个",
      "没有",
      "什么",
      "怎么",
      "为什么",
    ];
    return stopWords.includes(word);
  }
}

// 导出单例
export const whisperXAdapter = new WhisperXAdapter();

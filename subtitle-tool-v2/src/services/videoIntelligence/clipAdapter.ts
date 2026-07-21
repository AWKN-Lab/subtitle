/**
 * Layer 3: CLIP Adjective Vector Adapter
 * 形容词向量层 - 风格向量化、B-roll 匹配
 *
 * 功能：
 * - 使用 CLIP 进行图文向量匹配
 * - 生成 adjective_vector.json
 * - 提供 B-roll 搜索词生成
 */

import { isTauri, invokeCommand } from "../../bridge";
import type {
  CLIPAdjectiveResult,
  AdjectiveVector,
  StyleAdjective,
  TranscriptSegment,
  VisualShot,
  ClipSegment,
} from "../types/videoIntelligence";

// 风格形容词定义
const STYLE_DEFINITIONS: Record<
  StyleAdjective,
  {
    keywords: string[];
    color_temperature: "warm" | "neutral" | "cold";
    pacing: "slow" | "medium" | "fast";
    formality: "formal" | "neutral" | "informal";
    emotional_tone: string[];
  }
> = {
  professional: {
    keywords: ["business", "corporate", "office", "suit", "formal", "clean", "minimal"],
    color_temperature: "cold",
    pacing: "medium",
    formality: "formal",
    emotional_tone: ["serious", "focused", "confident"],
  },
  casual: {
    keywords: ["relaxed", "casual", "informal", "comfortable", "natural", "friendly"],
    color_temperature: "neutral",
    pacing: "medium",
    formality: "informal",
    emotional_tone: ["relaxed", "friendly", "warm"],
  },
  warm: {
    keywords: ["warm", "cozy", "home", "family", "sunlight", "comfort", "soft"],
    color_temperature: "warm",
    pacing: "slow",
    formality: "neutral",
    emotional_tone: ["warm", "comforting", "nostalgic"],
  },
  cold: {
    keywords: ["cold", "blue", "minimal", "sterile", "clinical", "modern", "tech"],
    color_temperature: "cold",
    pacing: "fast",
    formality: "formal",
    emotional_tone: ["detached", "clinical", "professional"],
  },
  premium: {
    keywords: ["luxury", "elegant", "high-end", "exclusive", "sophisticated", "refined"],
    color_temperature: "neutral",
    pacing: "slow",
    formality: "formal",
    emotional_tone: ["sophisticated", "refined", "elegant"],
  },
  energetic: {
    keywords: ["energetic", "dynamic", "vibrant", "active", "sporty", "young"],
    color_temperature: "warm",
    pacing: "fast",
    formality: "informal",
    emotional_tone: ["excited", "motivated", "dynamic"],
  },
  calm: {
    keywords: ["peaceful", "serene", "tranquil", "meditation", "nature", "zen"],
    color_temperature: "neutral",
    pacing: "slow",
    formality: "neutral",
    emotional_tone: ["peaceful", "serene", "relaxed"],
  },
  tense: {
    keywords: ["tense", "dramatic", "suspense", "dark", "intense", "urgent"],
    color_temperature: "cold",
    pacing: "fast",
    formality: "neutral",
    emotional_tone: ["tense", "anxious", "dramatic"],
  },
  dramatic: {
    keywords: ["dramatic", "cinematic", "emotional", "theatrical", "bold", "powerful"],
    color_temperature: "cold",
    pacing: "medium",
    formality: "neutral",
    emotional_tone: ["dramatic", "intense", "powerful"],
  },
  minimalist: {
    keywords: ["minimal", "simple", "clean", "white", "space", "aesthetic"],
    color_temperature: "neutral",
    pacing: "slow",
    formality: "formal",
    emotional_tone: ["calm", "focused", "serene"],
  },
  colorful: {
    keywords: ["colorful", "vibrant", "rainbow", "bright", "playful", "fun"],
    color_temperature: "warm",
    pacing: "medium",
    formality: "informal",
    emotional_tone: ["playful", "happy", "energetic"],
  },
  monochrome: {
    keywords: ["black", "white", "gray", "contrast", "noir", "dramatic"],
    color_temperature: "cold",
    pacing: "medium",
    formality: "neutral",
    emotional_tone: ["serious", "dramatic", "timeless"],
  },
  vintage: {
    keywords: ["vintage", "retro", "nostalgic", "classic", "old", "antique"],
    color_temperature: "warm",
    pacing: "slow",
    formality: "neutral",
    emotional_tone: ["nostalgic", "warm", "classic"],
  },
  modern: {
    keywords: ["modern", "contemporary", "sleek", "tech", "digital", "future"],
    color_temperature: "cold",
    pacing: "fast",
    formality: "formal",
    emotional_tone: ["innovative", "futuristic", "cutting-edge"],
  },
  futuristic: {
    keywords: ["futuristic", "sci-fi", "technology", "advanced", "cyber", "AI"],
    color_temperature: "cold",
    pacing: "fast",
    formality: "formal",
    emotional_tone: ["futuristic", "innovative", "advanced"],
  },
};

export class CLIPAdapter {
  name = "CLIPAdapter";
  version = "1.0.0";

  private modelLoaded = false;

  constructor() {}

  /**
   * 初始化适配器
   */
  async initialize(): Promise<void> {
    console.log("[CLIPAdapter] 初始化形容词向量适配器");

    try {
      const available = await invokeCommand<boolean>("check_clip_available");
      this.modelLoaded = available;
      console.log("[CLIPAdapter] CLIP 模型状态:", available ? "已加载" : "未加载");
    } catch {
      console.warn("[CLIPAdapter] 无法检查 CLIP 状态");
      this.modelLoaded = false;
    }
  }

  /**
   * 为单个片段生成形容词向量
   */
  async vectorizeSegment(
    segment: TranscriptSegment,
    visualContext?: VisualShot,
  ): Promise<AdjectiveVector> {
    console.log("[CLIPAdapter] 向量化片段:", segment.segment_id);

    try {
      // 构建查询文本
      const textQuery = segment.text;
      const visualQuery = visualContext
        ? `${visualContext.scene} ${visualContext.action} ${visualContext.objects.join(" ")}`
        : textQuery;

      // 调用 CLIP 进行匹配
      const scores = await this.computeStyleScores(textQuery, visualQuery);

      // 选择得分最高的风格
      const topStyle = this.selectTopStyle(scores);

      return this.buildAdjectiveVector(
        segment.segment_id,
        topStyle,
        scores[topStyle],
        segment,
        visualContext,
      );
    } catch (error) {
      console.error("[CLIPAdapter] 向量化失败:", error);
      return this.fallbackVectorize(segment);
    }
  }

  /**
   * 批量向量化
   */
  async vectorizeBatch(
    segments: TranscriptSegment[],
    visualContexts?: VisualShot[],
  ): Promise<AdjectiveVector[]> {
    console.log("[CLIPAdapter] 批量向量化:", segments.length, "段");

    const results: AdjectiveVector[] = [];

    for (let i = 0; i < segments.length; i++) {
      const context = visualContexts?.[i];
      const vector = await this.vectorizeSegment(segments[i], context);
      results.push(vector);
    }

    return results;
  }

  /**
   * 计算片段与各风格的匹配分数
   */
  async computeStyleScores(
    text: string,
    visualContext: string,
  ): Promise<Record<StyleAdjective, number>> {
    const scores: Record<StyleAdjective, number> = {} as any;

    try {
      // 调用 CLIP 模型计算相似度
      const result = await invokeCommand<Record<string, number>>("compute_clip_similarity", {
        text: text,
        visualContext: visualContext,
        styles: Object.keys(STYLE_DEFINITIONS),
      });

      for (const [style, score] of Object.entries(result)) {
        scores[style as StyleAdjective] = score;
      }
    } catch {
      // 降级：基于规则计算
      for (const style of Object.keys(STYLE_DEFINITIONS)) {
        scores[style as StyleAdjective] = this.ruleBasedScore(text, style as StyleAdjective);
      }
    }

    return scores;
  }

  /**
   * 基于 CLIP 的 B-roll 搜索词生成
   */
  async generateBrollKeywords(
    segment: TranscriptSegment,
    visualContext?: VisualShot,
    count: number = 5,
  ): Promise<string[]> {
    console.log("[CLIPAdapter] 生成 B-roll 搜索词:", segment.segment_id);

    try {
      const result = await invokeCommand<string[]>("generate_broll_keywords", {
        text: segment.text,
        visualContext: visualContext ? `${visualContext.scene} ${visualContext.action}` : "",
        count: count,
      });

      return result;
    } catch {
      // 降级方案：基于文本关键词生成
      return this.fallbackBrollKeywords(segment, count);
    }
  }

  /**
   * 为片段选择合适的字幕样式
   */
  async suggestCaptionStyle(segment: TranscriptSegment, style: StyleAdjective): Promise<string> {
    const styleConfig = STYLE_DEFINITIONS[style];

    if (styleConfig.formality === "formal") {
      return "professional_bold";
    } else if (styleConfig.formality === "informal") {
      return "casual_shadow";
    } else {
      return "neutral_standard";
    }
  }

  /**
   * 释放资源
   */
  dispose(): void {
    console.log("[CLIPAdapter] 释放资源");
  }

  // ========== 私有方法 ==========

  private selectTopStyle(scores: Record<StyleAdjective, number>): StyleAdjective {
    let topStyle: StyleAdjective = "professional";
    let topScore = 0;

    for (const [style, score] of Object.entries(scores)) {
      if (score > topScore) {
        topScore = score;
        topStyle = style as StyleAdjective;
      }
    }

    return topStyle;
  }

  private buildAdjectiveVector(
    segmentId: string,
    style: StyleAdjective,
    intensity: number,
    segment?: TranscriptSegment,
    visualContext?: VisualShot,
  ): AdjectiveVector {
    const styleConfig = STYLE_DEFINITIONS[style];

    // 生成 B-roll 搜索词
    const brollKeywords = this.generateBrollKeywordsFromStyle(style, segment, visualContext);

    // 确定字幕样式
    let captionStyle = "neutral_standard";
    if (styleConfig.formality === "formal") {
      captionStyle = styleConfig.pacing === "slow" ? "professional_classic" : "professional_bold";
    } else if (styleConfig.formality === "informal") {
      captionStyle = styleConfig.pacing === "fast" ? "casual_dynamic" : "casual_shadow";
    }

    return {
      segment_id: segmentId,
      style,
      intensity: Math.min(intensity, 1), // 确保在 0-1 范围
      color_temperature: styleConfig.color_temperature,
      pacing: styleConfig.pacing,
      formality: styleConfig.formality,
      emotional_tone: styleConfig.emotional_tone,
      broll_keywords: brollKeywords,
      caption_style: captionStyle,
    };
  }

  private generateBrollKeywordsFromStyle(
    style: StyleAdjective,
    segment?: TranscriptSegment,
    visualContext?: VisualShot,
  ): string[] {
    const keywords: string[] = [];

    // 基于风格添加基础关键词
    const styleConfig = STYLE_DEFINITIONS[style];
    keywords.push(...styleConfig.keywords.slice(0, 2));

    // 基于文本内容添加关键词
    if (segment) {
      const segmentKeywords = segment.semantic_role.keywords;
      if (segmentKeywords.length > 0) {
        keywords.push(segmentKeywords[0]);
      }
    }

    // 基于视觉场景添加关键词
    if (visualContext) {
      if (visualContext.scene !== "unknown") {
        keywords.push(visualContext.scene.replace("_", " "));
      }
      if (visualContext.action !== "unknown") {
        keywords.push(visualContext.action.replace("_", " "));
      }
    }

    // 去重并限制数量
    return [...new Set(keywords)].slice(0, 5);
  }

  private ruleBasedScore(text: string, style: StyleAdjective): number {
    const styleConfig = STYLE_DEFINITIONS[style];
    let score = 0;

    // 检查文本中是否包含风格关键词
    for (const keyword of styleConfig.keywords) {
      if (text.toLowerCase().includes(keyword.toLowerCase())) {
        score += 0.2;
      }
    }

    // 文本长度影响（长文本更正式）
    if (styleConfig.formality === "formal" && text.length > 50) {
      score += 0.1;
    }

    // 中文词汇检测
    const zhMatch = /[一-龥]/.test(text);
    if (zhMatch && style === "warm") {
      score += 0.15;
    }

    return Math.min(score, 1);
  }

  private fallbackVectorize(segment: TranscriptSegment): AdjectiveVector {
    // 基于文本长度和位置猜测风格
    const isShort = segment.text.length < 30;
    const isEarly = segment.start < 10;

    let style: StyleAdjective = "professional";

    if (isEarly && isShort) {
      style = "warm";
    } else if (segment.text.includes("！") || segment.text.includes("!")) {
      style = "energetic";
    }

    return this.buildAdjectiveVector(segment.segment_id, style, 0.5, segment);
  }

  private fallbackBrollKeywords(segment: TranscriptSegment, count: number): string[] {
    const keywords: string[] = [];

    // 从语义关键词中选择
    if (segment.semantic_role?.keywords) {
      keywords.push(...segment.semantic_role.keywords.slice(0, count));
    }

    // 从文本中提取名词
    const nouns = segment.text.match(/[一-龥]{2,4}/g);
    if (nouns) {
      keywords.push(...nouns.slice(0, count - keywords.length));
    }

    return [...new Set(keywords)].slice(0, count);
  }
}

// 导出单例
export const clipAdapter = new CLIPAdapter();

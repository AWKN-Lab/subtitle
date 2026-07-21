/**
 * AI 辅助工具集
 * 优先使用代码实现，API 作为可选扩展
 */

import { SubtitleSegment } from "../types";

export interface TranslationQualityScore {
  overall: number;
  grammar: number;
  fluency: number;
  accuracy: number;
  issues: string[];
}

export interface TerminologyRule {
  source: string;
  target: string;
  context?: string;
}

export interface AISettings {
  useLocalModel: boolean;
  useAPITranslation: boolean;
  apiEndpoint?: string;
  terminology: TerminologyRule[];
}

const DEFAULT_TERMINOLOGY: TerminologyRule[] = [
  { source: "机器学习", target: "machine learning" },
  { source: "深度学习", target: "deep learning" },
  { source: "人工智能", target: "artificial intelligence" },
  { source: "神经网络", target: "neural network" },
  { source: "自然语言处理", target: "natural language processing" },
];

class AIAssistantService {
  private terminology: TerminologyRule[] = DEFAULT_TERMINOLOGY;
  private settings: AISettings = {
    useLocalModel: true,
    useAPITranslation: false,
    terminology: DEFAULT_TERMINOLOGY,
  };

  setTerminology(rules: TerminologyRule[]): void {
    this.terminology = rules;
    this.settings.terminology = rules;
    console.log("[AI Assistant] 术语表已更新，共", rules.length, "条规则");
  }

  getTerminology(): TerminologyRule[] {
    return this.terminology;
  }

  smartSplit(text: string, _maxDuration: number = 6): string[] {
    if (!text || text.length === 0) return [];

    const sentences: string[] = [];
    const rawSentences = text.split(/[,.!?;:，、。！？；：]/);

    let current = "";
    for (const sentence of rawSentences) {
      const trimmed = sentence.trim();
      if (!trimmed) continue;

      if (current.length + trimmed.length <= 50) {
        current += (current ? "，" : "") + trimmed;
      } else {
        if (current) sentences.push(current);
        current = trimmed.length > 50 ? trimmed.substring(0, 50) : trimmed;
      }
    }

    if (current) sentences.push(current);

    return sentences;
  }

  applyTerminology(text: string): string {
    let result = text;
    for (const rule of this.terminology) {
      const regex = new RegExp(rule.source, "gi");
      result = result.replace(regex, rule.target);
    }
    return result;
  }

  checkTerminologyConsistency(subtitles: SubtitleSegment[]): {
    inconsistent: Array<{
      segmentId: string;
      original: string;
      expected: string;
      found: string;
    }>;
  } {
    const inconsistent: Array<{
      segmentId: string;
      original: string;
      expected: string;
      found: string;
    }> = [];

    const terminologyMap = new Map(this.terminology.map((t) => [t.source.toLowerCase(), t.target]));

    for (const subtitle of subtitles) {
      if (!subtitle.translatedText) continue;

      for (const [source, target] of terminologyMap) {
        if (subtitle.sourceText.toLowerCase().includes(source)) {
          if (!subtitle.translatedText.toLowerCase().includes(target.toLowerCase())) {
            inconsistent.push({
              segmentId: subtitle.id,
              original: subtitle.sourceText,
              expected: target,
              found: subtitle.translatedText,
            });
          }
        }
      }
    }

    console.log("[AI Assistant] 术语一致性检查完成，发现", inconsistent.length, "处不一致");
    return { inconsistent };
  }

  scoreTranslationQuality(subtitle: SubtitleSegment): TranslationQualityScore {
    const issues: string[] = [];
    let grammar = 100;
    let fluency = 100;
    let accuracy = 100;

    if (!subtitle.translatedText) {
      return { overall: 0, grammar: 0, fluency: 0, accuracy: 0, issues: ["无翻译文本"] };
    }

    if (subtitle.translatedText.length > subtitle.sourceText.length * 3) {
      issues.push("翻译过长");
      fluency -= 20;
    }

    if (subtitle.translatedText.length < subtitle.sourceText.length * 0.3) {
      issues.push("翻译过短");
      accuracy -= 30;
    }

    if (!subtitle.translatedText.match(/^[a-zA-Z\u4e00-\u9fa5]/)) {
      issues.push("翻译未以字母或汉字开头");
      grammar -= 10;
    }

    if (subtitle.translatedText.endsWith(".") && !subtitle.translatedText.match(/\.\s*$/)) {
      issues.push("标点使用不当");
      grammar -= 5;
    }

    const hasCapsLock = subtitle.translatedText.match(/[A-Z]{5,}/);
    if (hasCapsLock) {
      issues.push("连续大写字母过多");
      fluency -= 10;
    }

    const hasRepeatedChars = subtitle.translatedText.match(/(.)\1{3,}/);
    if (hasRepeatedChars) {
      issues.push("存在重复字符");
      fluency -= 15;
    }

    grammar = Math.max(0, grammar);
    fluency = Math.max(0, fluency);
    accuracy = Math.max(0, accuracy);
    const overall = Math.round((grammar + fluency + accuracy) / 3);

    return { overall, grammar, fluency, accuracy, issues };
  }

  batchScoreTranslationQuality(subtitles: SubtitleSegment[]): {
    averageScore: number;
    lowScoreItems: Array<{ segment: SubtitleSegment; score: TranslationQualityScore }>;
  } {
    const scored = subtitles
      .map((sub) => ({ segment: sub, score: this.scoreTranslationQuality(sub) }))
      .filter((item) => item.score.overall < 70);

    const totalScore = subtitles.reduce((sum, sub) => {
      return sum + this.scoreTranslationQuality(sub).overall;
    }, 0);

    const averageScore = subtitles.length > 0 ? Math.round(totalScore / subtitles.length) : 0;

    console.log("[AI Assistant] 批量翻译质量评分完成，平均分:", averageScore);

    return {
      averageScore,
      lowScoreItems: scored,
    };
  }

  findSimilarSegments(
    subtitles: SubtitleSegment[],
    threshold: number = 0.8,
  ): {
    similar: Array<{
      segment1: SubtitleSegment;
      segment2: SubtitleSegment;
      similarity: number;
    }>;
  } {
    const similar: Array<{
      segment1: SubtitleSegment;
      segment2: SubtitleSegment;
      similarity: number;
    }> = [];

    for (let i = 0; i < subtitles.length; i++) {
      for (let j = i + 1; j < subtitles.length; j++) {
        const similarity = this.calculateSimilarity(
          subtitles[i].sourceText,
          subtitles[j].sourceText,
        );

        if (similarity >= threshold) {
          similar.push({
            segment1: subtitles[i],
            segment2: subtitles[j],
            similarity,
          });
        }
      }
    }

    console.log("[AI Assistant] 相似字幕检测完成，发现", similar.length, "组相似字幕");
    return { similar };
  }

  private calculateSimilarity(text1: string, text2: string): number {
    const str1 = text1.toLowerCase().replace(/\s+/g, "");
    const str2 = text2.toLowerCase().replace(/\s+/g, "");

    if (str1 === str2) return 1;
    if (str1.length === 0 || str2.length === 0) return 0;

    const matrix: number[][] = [];

    for (let i = 0; i <= str1.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str2.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str1.length; i++) {
      for (let j = 1; j <= str2.length; j++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j - 1] + cost,
        );
      }
    }

    const distance = matrix[str1.length][str2.length];
    const maxLength = Math.max(str1.length, str2.length);

    return 1 - distance / maxLength;
  }

  async translateWithAPI(text: string, targetLang: string): Promise<string> {
    if (!this.settings.useAPITranslation || !this.settings.apiEndpoint) {
      throw new Error("API 翻译未启用");
    }

    try {
      const response = await fetch(this.settings.apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, targetLang }),
      });

      if (!response.ok) {
        throw new Error(`API 翻译失败: ${response.statusText}`);
      }

      const result = await response.json();
      return result.translatedText;
    } catch (error: unknown) {
      console.error("[AI Assistant] API 翻译失败:", error);
      throw error;
    }
  }

  getSettings(): AISettings {
    return { ...this.settings };
  }

  updateSettings(newSettings: Partial<AISettings>): void {
    this.settings = { ...this.settings, ...newSettings };
    console.log("[AI Assistant] 设置已更新");
  }
}

export default new AIAssistantService();

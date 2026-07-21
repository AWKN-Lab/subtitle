/**
 * 质量检测服务 - 阶段四核心
 * 提供翻译质量、时间轴、遮挡规则检测
 */

import { SubtitleSegment } from "../types";

export interface QualityIssue {
  segmentId: string;
  type: "error" | "warning" | "info";
  category: "translation" | "timeline" | "mask" | "style";
  code: string;
  message: string;
  severity: number;
  autoFixable: boolean;
  suggestedFix?: string;
}

export interface QualityReport {
  totalItems: number;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  issues: QualityIssue[];
  passed: boolean;
  summary: string;
  checkedAt: string;
}

export interface TimelineCheckRules {
  minDuration: number;
  maxDuration: number;
  maxGapBetweenSubtitles: number;
  minGapBetweenSubtitles: number;
}

export interface TranslationCheckRules {
  maxCharsPerLine: number;
  maxLines: number;
  maxCharsPerSecond: number;
  minCharsPerSecond: number;
}

export interface MaskCheckRules {
  safeAreaTop: number;
  safeAreaBottom: number;
  safeAreaLeft: number;
  safeAreaRight: number;
}

const DEFAULT_TIMELINE_RULES: TimelineCheckRules = {
  minDuration: 0.5,
  maxDuration: 8.0,
  maxGapBetweenSubtitles: 0.5,
  minGapBetweenSubtitles: 0.0,
};

const DEFAULT_TRANSLATION_RULES: TranslationCheckRules = {
  maxCharsPerLine: 42,
  maxLines: 2,
  maxCharsPerSecond: 15,
  minCharsPerSecond: 2,
};

const DEFAULT_MASK_RULES: MaskCheckRules = {
  safeAreaTop: 0,
  safeAreaBottom: 0,
  safeAreaLeft: 0,
  safeAreaRight: 0,
};

class QualityCheckService {
  private timelineRules: TimelineCheckRules = DEFAULT_TIMELINE_RULES;
  private translationRules: TranslationCheckRules = DEFAULT_TRANSLATION_RULES;
  private maskRules: MaskCheckRules = DEFAULT_MASK_RULES;

  constructor() {
    console.log("[QualityCheck] 质量检测服务初始化");
  }

  updateRules(
    timeline?: Partial<TimelineCheckRules>,
    translation?: Partial<TranslationCheckRules>,
    mask?: Partial<MaskCheckRules>,
  ): void {
    if (timeline) this.timelineRules = { ...this.timelineRules, ...timeline };
    if (translation) this.translationRules = { ...this.translationRules, ...translation };
    if (mask) this.maskRules = { ...this.maskRules, ...mask };
    console.log("[QualityCheck] 规则已更新");
  }

  async checkAll(
    subtitles: SubtitleSegment[],
    options: {
      checkTimeline?: boolean;
      checkTranslation?: boolean;
      checkMask?: boolean;
    } = {},
  ): Promise<QualityReport> {
    const { checkTimeline = true, checkTranslation = true, checkMask = true } = options;

    const issues: QualityIssue[] = [];

    console.log("[QualityCheck] 开始全面检测，字幕数量:", subtitles.length);

    if (checkTimeline) {
      issues.push(...this.checkTimeline(subtitles));
    }

    if (checkTranslation) {
      issues.push(...this.checkTranslationQuality(subtitles));
    }

    if (checkMask) {
      issues.push(...this.checkMaskCoverage(subtitles));
    }

    const errorCount = issues.filter((i) => i.type === "error").length;
    const warningCount = issues.filter((i) => i.type === "warning").length;
    const infoCount = issues.filter((i) => i.type === "info").length;

    const report: QualityReport = {
      totalItems: subtitles.length,
      errorCount,
      warningCount,
      infoCount,
      issues,
      passed: errorCount === 0,
      summary: this.generateSummary(errorCount, warningCount, infoCount),
      checkedAt: new Date().toISOString(),
    };

    console.log("[QualityCheck] 检测完成:", report.summary);
    return report;
  }

  checkTimeline(subtitles: SubtitleSegment[]): QualityIssue[] {
    const issues: QualityIssue[] = [];

    for (let i = 0; i < subtitles.length; i++) {
      const current = subtitles[i];
      const duration = current.endTime - current.startTime;

      if (duration < this.timelineRules.minDuration) {
        issues.push({
          segmentId: current.id,
          type: "warning",
          category: "timeline",
          code: "TL_001",
          message: `字幕持续时间过短（${duration.toFixed(2)}秒），建议至少${this.timelineRules.minDuration}秒`,
          severity: 2,
          autoFixable: false,
          suggestedFix: "合并到前一条或延长持续时间",
        });
      }

      if (duration > this.timelineRules.maxDuration) {
        issues.push({
          segmentId: current.id,
          type: "error",
          category: "timeline",
          code: "TL_002",
          message: `字幕持续时间过长（${duration.toFixed(2)}秒），建议不超过${this.timelineRules.maxDuration}秒`,
          severity: 4,
          autoFixable: true,
          suggestedFix: "考虑拆分成多条字幕",
        });
      }

      if (i > 0) {
        const previous = subtitles[i - 1];
        const gap = current.startTime - previous.endTime;

        if (gap > this.timelineRules.maxGapBetweenSubtitles) {
          issues.push({
            segmentId: current.id,
            type: "warning",
            category: "timeline",
            code: "TL_003",
            message: `与前一条字幕间隔过大（${gap.toFixed(2)}秒），可能遗漏内容`,
            severity: 2,
            autoFixable: false,
            suggestedFix: "检查是否遗漏字幕或时间轴偏移",
          });
        }

        if (gap < this.timelineRules.minGapBetweenSubtitles && gap > 0) {
          issues.push({
            segmentId: current.id,
            type: "error",
            category: "timeline",
            code: "TL_004",
            message: `与前一条字幕重叠（间隔${gap.toFixed(2)}秒）`,
            severity: 5,
            autoFixable: true,
            suggestedFix: "调整当前字幕的起始时间",
          });
        }
      }

      if (current.startTime >= current.endTime) {
        issues.push({
          segmentId: current.id,
          type: "error",
          category: "timeline",
          code: "TL_005",
          message: "起始时间大于等于结束时间，时间轴错误",
          severity: 5,
          autoFixable: false,
          suggestedFix: "修正时间轴",
        });
      }
    }

    console.log("[QualityCheck] 时间轴检测完成，发现", issues.length, "个问题");
    return issues;
  }

  checkTranslationQuality(subtitles: SubtitleSegment[]): QualityIssue[] {
    const issues: QualityIssue[] = [];

    for (const subtitle of subtitles) {
      if (!subtitle.translatedText) {
        issues.push({
          segmentId: subtitle.id,
          type: "error",
          category: "translation",
          code: "TR_001",
          message: "缺少翻译文本",
          severity: 5,
          autoFixable: false,
          suggestedFix: "补充翻译内容",
        });
        continue;
      }

      const lines = subtitle.translatedText.split("\n");
      const charsPerLine = lines.map((line) => line.length);

      for (let i = 0; i < charsPerLine.length; i++) {
        if (charsPerLine[i] > this.translationRules.maxCharsPerLine) {
          issues.push({
            segmentId: subtitle.id,
            type: "error",
            category: "translation",
            code: "TR_002",
            message: `第${i + 1}行字符数超限（${charsPerLine[i]} > ${this.translationRules.maxCharsPerLine}）`,
            severity: 4,
            autoFixable: true,
            suggestedFix: "拆分长句",
          });
        }
      }

      if (lines.length > this.translationRules.maxLines) {
        issues.push({
          segmentId: subtitle.id,
          type: "error",
          category: "translation",
          code: "TR_003",
          message: `字幕行数超限（${lines.length} > ${this.translationRules.maxLines}）`,
          severity: 3,
          autoFixable: true,
          suggestedFix: "拆分为多条字幕",
        });
      }

      const duration = subtitle.endTime - subtitle.startTime;
      const charsPerSecond = subtitle.translatedText.length / duration;

      if (charsPerSecond > this.translationRules.maxCharsPerSecond) {
        issues.push({
          segmentId: subtitle.id,
          type: "warning",
          category: "translation",
          code: "TR_004",
          message: `语速过快（${charsPerSecond.toFixed(1)}字符/秒），阅读困难`,
          severity: 3,
          autoFixable: false,
          suggestedFix: "简化翻译或延长字幕时间",
        });
      }

      if (charsPerSecond < this.translationRules.minCharsPerSecond && duration > 2) {
        issues.push({
          segmentId: subtitle.id,
          type: "warning",
          category: "translation",
          code: "TR_005",
          message: `语速过慢（${charsPerSecond.toFixed(1)}字符/秒），可能遗漏内容`,
          severity: 2,
          autoFixable: false,
          suggestedFix: "检查是否遗漏翻译",
        });
      }

      if (subtitle.translatedText.endsWith(".") && !subtitle.translatedText.match(/\.\s*$/)) {
        issues.push({
          segmentId: subtitle.id,
          type: "info",
          category: "translation",
          code: "TR_006",
          message: "句尾有句点但后跟其他字符",
          severity: 1,
          autoFixable: true,
          suggestedFix: "清理多余字符",
        });
      }
    }

    console.log("[QualityCheck] 翻译质量检测完成，发现", issues.length, "个问题");
    return issues;
  }

  checkMaskCoverage(
    subtitles: SubtitleSegment[],
    region?: { x: number; y: number; width: number; height: number },
  ): QualityIssue[] {
    const issues: QualityIssue[] = [];

    if (!region) {
      console.log("[QualityCheck] 缺少字幕区域信息，跳过遮挡检测");
      return issues;
    }

    for (const subtitle of subtitles) {
      if (!subtitle.translatedText) continue;

      const lines = subtitle.translatedText.split("\n");
      const lineHeight = 30;
      const totalTextHeight = lines.length * lineHeight;
      const regionBottom = region.y + region.height;

      if (region.y < this.maskRules.safeAreaTop) {
        issues.push({
          segmentId: subtitle.id,
          type: "warning",
          category: "mask",
          code: "MK_001",
          message: "字幕区过于靠上，可能被 UI 遮挡",
          severity: 3,
          autoFixable: false,
          suggestedFix: "向下调整字幕区位置",
        });
      }

      if (regionBottom > 100 - this.maskRules.safeAreaBottom) {
        issues.push({
          segmentId: subtitle.id,
          type: "warning",
          category: "mask",
          code: "MK_002",
          message: "字幕区过于靠下，可能被系统 UI 遮挡",
          severity: 3,
          autoFixable: false,
          suggestedFix: "向上调整字幕区位置",
        });
      }

      if (totalTextHeight > region.height * 0.8) {
        issues.push({
          segmentId: subtitle.id,
          type: "warning",
          category: "mask",
          code: "MK_003",
          message: "字幕文字高度占字幕区80%以上，视觉拥挤",
          severity: 2,
          autoFixable: false,
          suggestedFix: "增大字幕区或减小字号",
        });
      }
    }

    console.log("[QualityCheck] 遮挡检测完成，发现", issues.length, "个问题");
    return issues;
  }

  async generateReport(subtitles: SubtitleSegment[]): Promise<QualityReport> {
    return this.checkAll(subtitles);
  }

  private generateSummary(errors: number, warnings: number, infos: number): string {
    if (errors === 0 && warnings === 0) {
      return "✅ 所有检测通过，无异常";
    }

    const parts: string[] = [];
    if (errors > 0) parts.push(`❌ ${errors} 个错误`);
    if (warnings > 0) parts.push(`⚠️ ${warnings} 个警告`);
    if (infos > 0) parts.push(`ℹ️ ${infos} 个提示`);

    return parts.join(" | ") + ` | ${errors === 0 ? "✅" : "❌"} 可交付`;
  }

  getIssuesBySeverity(issues: QualityIssue[]): {
    critical: QualityIssue[];
    major: QualityIssue[];
    minor: QualityIssue[];
  } {
    return {
      critical: issues.filter((i) => i.severity >= 4),
      major: issues.filter((i) => i.severity >= 3 && i.severity < 4),
      minor: issues.filter((i) => i.severity < 3),
    };
  }

  getAutoFixableIssues(issues: QualityIssue[]): QualityIssue[] {
    return issues.filter((i) => i.autoFixable);
  }

  exportReport(report: QualityReport, format: "json" | "text" = "json"): string {
    if (format === "text") {
      let text = "=== 质量检测报告 ===\n";
      text += `检测时间: ${report.checkedAt}\n`;
      text += `字幕总数: ${report.totalItems}\n`;
      text += `错误数: ${report.errorCount}\n`;
      text += `警告数: ${report.warningCount}\n`;
      text += `提示数: ${report.infoCount}\n`;
      text += `结论: ${report.summary}\n\n`;

      if (report.issues.length > 0) {
        text += "--- 异常详情 ---\n";
        for (const issue of report.issues) {
          text += `[${issue.type.toUpperCase()}] ${issue.code}: ${issue.message}\n`;
          if (issue.suggestedFix) {
            text += `  建议: ${issue.suggestedFix}\n`;
          }
        }
      }

      return text;
    }

    return JSON.stringify(report, null, 2);
  }
}

export default new QualityCheckService();

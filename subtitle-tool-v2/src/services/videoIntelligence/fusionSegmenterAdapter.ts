/**
 * Layer 4: Fusion Segmenter Adapter
 * 声画融合层 - 语义边界 + 视觉边界 + 节奏边界融合
 *
 * 功能：
 * - 融合音频文本塔和视觉理解塔的结果
 * - 生成 clip_segments.json
 * - 提供剪辑决策
 */

import type {
  FusionResult,
  ClipSegment,
  TranscriptSegment,
  VisualShot,
  AdjectiveVector,
  CutReason,
  ContentRole,
  VisualRole,
  RecommendedAction,
  ProcessingOptions,
} from "../types/videoIntelligence";

export interface FusionConfig {
  maxClipDuration: number; // 最大切片时长（秒）
  minClipDuration: number; // 最小切片时长（秒）
  enableSpeakerChange: boolean; // 是否启用说话人变化检测
  enableSemanticBoundary: boolean; // 是否启用语义边界
  enableVisualBoundary: boolean; // 是否启用视觉边界
}

const DEFAULT_CONFIG: FusionConfig = {
  maxClipDuration: 30,
  minClipDuration: 3,
  enableSpeakerChange: true,
  enableSemanticBoundary: true,
  enableVisualBoundary: true,
};

export class FusionSegmenterAdapter {
  name = "FusionSegmenterAdapter";
  version = "1.0.0";

  private config: FusionConfig;

  constructor(config: Partial<FusionConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * 初始化适配器
   */
  async initialize(): Promise<void> {
    console.log("[FusionSegmenterAdapter] 初始化声画融合层适配器");
    console.log("[FusionSegmenterAdapter] 配置:", this.config);
  }

  /**
   * 融合音频和视觉切片
   */
  async fuse(
    transcriptSegments: TranscriptSegment[],
    visualShots: VisualShot[],
    adjectiveVectors: AdjectiveVector[],
  ): Promise<FusionResult> {
    console.log("[FusionSegmenterAdapter] 开始融合:", {
      transcripts: transcriptSegments.length,
      visuals: visualShots.length,
      vectors: adjectiveVectors.length,
    });

    const clipSegments: ClipSegment[] = [];

    // 策略1: 基于语义边界融合
    const semanticBoundaries = this.detectSemanticBoundaries(transcriptSegments);

    // 策略2: 基于视觉边界融合
    const visualBoundaries = this.detectVisualBoundaries(visualShots);

    // 策略3: 基于说话人变化融合
    const speakerBoundaries = this.detectSpeakerBoundaries(transcriptSegments);

    // 综合所有边界，生成切片
    const allBoundaries = this.mergeBoundaries(
      semanticBoundaries,
      visualBoundaries,
      speakerBoundaries,
    );

    // 根据边界切分内容
    let clipId = 1;
    for (let i = 0; i < transcriptSegments.length; i++) {
      const segment = transcriptSegments[i];

      // 找到对应的视觉切片
      const relevantVisuals = visualShots.filter((vs) => this.timeRangesOverlap(vs, segment));

      // 找到对应的形容词向量
      const vector = adjectiveVectors.find((v) => v.segment_id === segment.segment_id);

      // 确定剪辑决策
      const clipSegment = this.createClipSegment(
        `clip_${String(clipId).padStart(3, "0")}`,
        segment,
        relevantVisuals,
        vector,
      );

      clipSegments.push(clipSegment);
      clipId++;
    }

    console.log("[FusionSegmenterAdapter] 融合完成:", {
      clips: clipSegments.length,
      method: "multi-boundary-fusion",
    });

    return {
      clip_segments: clipSegments,
      fusion_method: "multi-boundary-fusion",
      cut_count: clipSegments.length,
    };
  }

  /**
   * 优化切片（合并过短的切片）
   */
  async optimizeClips(clips: ClipSegment[]): Promise<ClipSegment[]> {
    const optimized: ClipSegment[] = [];
    let buffer: ClipSegment[] = [];

    for (const clip of clips) {
      buffer.push(clip);

      const bufferDuration = this.getBufferDuration(buffer);
      const avgScore = buffer.reduce((sum, c) => sum + c.score, 0) / buffer.length;

      // 如果缓冲时长足够或累积分数够高，则合并输出
      if (bufferDuration >= this.config.minClipDuration || buffer.length >= 5) {
        const merged = this.mergeClips(buffer, avgScore);
        optimized.push(merged);
        buffer = [];
      }
    }

    // 处理剩余缓冲
    if (buffer.length > 0) {
      const merged = this.mergeClips(buffer, 0.5);
      optimized.push(merged);
    }

    return optimized;
  }

  /**
   * 释放资源
   */
  dispose(): void {
    console.log("[FusionSegmenterAdapter] 释放资源");
  }

  // ========== 私有方法 ==========

  private detectSemanticBoundaries(segments: TranscriptSegment[]): number[] {
    const boundaries: number[] = [0]; // 起始边界

    for (let i = 1; i < segments.length; i++) {
      const prev = segments[i - 1];
      const curr = segments[i];

      // 检测语义角色变化
      if (prev.semantic_role.type !== curr.semantic_role.type) {
        boundaries.push((prev.end + curr.start) / 2);
        continue;
      }

      // 检测语义角色内部的关键转折点
      if (
        curr.semantic_role.type === "main_point" &&
        curr.semantic_role.keywords.some((k) => k !== prev.semantic_role.keywords[0])
      ) {
        // 新话题开始
        boundaries.push((prev.end + curr.start) / 2);
      }

      // 检测时间间隔（超过 2 秒的沉默可能是边界）
      const gap = curr.start - prev.end;
      if (gap > 2) {
        boundaries.push((prev.end + curr.start) / 2);
      }
    }

    return [...new Set(boundaries)].sort((a, b) => a - b);
  }

  private detectVisualBoundaries(shots: VisualShot[]): number[] {
    const boundaries: number[] = [0];

    for (let i = 1; i < shots.length; i++) {
      const prev = shots[i - 1];
      const curr = shots[i];

      // 检测场景变化
      if (prev.scene !== curr.scene) {
        boundaries.push((prev.end + curr.start) / 2);
        continue;
      }

      // 检测动作变化
      if (prev.action !== curr.action) {
        boundaries.push((prev.end + curr.start) / 2);
        continue;
      }

      // 检测相机角度大幅变化
      if (this.cameraAngleChange(prev.camera, curr.camera) > 3) {
        boundaries.push((prev.end + curr.start) / 2);
      }
    }

    return [...new Set(boundaries)].sort((a, b) => a - b);
  }

  private detectSpeakerBoundaries(segments: TranscriptSegment[]): number[] {
    if (!this.config.enableSpeakerChange) return [];

    const boundaries: number[] = [0];

    for (let i = 1; i < segments.length; i++) {
      const prev = segments[i - 1];
      const curr = segments[i];

      if (prev.speaker_id !== curr.speaker_id) {
        boundaries.push((prev.end + curr.start) / 2);
      }
    }

    return boundaries;
  }

  private mergeBoundaries(semantic: number[], visual: number[], speaker: number[]): number[] {
    const allBoundaries = [...semantic, ...visual, ...speaker];
    const uniqueBoundaries = [...new Set(allBoundaries)].sort((a, b) => a - b);

    // 合并过近的边界（小于 1 秒的间隔）
    const merged: number[] = [];
    for (const boundary of uniqueBoundaries) {
      if (merged.length === 0 || boundary - merged[merged.length - 1] >= 1) {
        merged.push(boundary);
      }
    }

    return merged;
  }

  private createClipSegment(
    clipId: string,
    segment: TranscriptSegment,
    visuals: VisualShot[],
    vector?: AdjectiveVector,
  ): ClipSegment {
    const duration = segment.end - segment.start;

    // 检测切分原因
    const cutReasons = this.determineCutReasons(segment, visuals);

    // 确定内容角色
    const contentRole = this.determineContentRole(segment);

    // 确定视觉角色
    const visualRole = this.determineVisualRole(visuals);

    // 估算质量分数
    const score = this.estimateClipQuality(segment, visuals, vector);

    // 生成推荐动作
    const recommendedAction = this.generateRecommendedAction(segment, visuals, vector, score);

    return {
      clip_id: clipId,
      start: segment.start,
      end: segment.end,
      duration,
      transcript_segment_id: segment.segment_id,
      visual_shot_ids: visuals.map((v) => v.shot_id),
      cut_reasons: cutReasons,
      content_role: contentRole,
      visual_role: visualRole,
      emotion: vector?.style || "neutral",
      score,
      recommended_action: recommendedAction,
      adjective_vector: vector,
    };
  }

  private determineCutReasons(segment: TranscriptSegment, visuals: VisualShot[]): CutReason[] {
    const reasons: CutReason[] = [];

    // 语义完整
    if (segment.semantic_role.type === "main_point") {
      reasons.push("semantic_complete");
    }

    // 视觉稳定
    if (visuals.length > 0) {
      const avgQuality = visuals.reduce((sum, v) => sum + v.visual_quality, 0) / visuals.length;
      if (avgQuality > 0.7) {
        reasons.push("visual_stable");
      }
    }

    // 好节奏（长度适中）
    const duration = segment.end - segment.start;
    if (duration >= 5 && duration <= 20) {
      reasons.push("good_pacing");
    }

    // 说话人变化
    reasons.push("speaker_change");

    return reasons;
  }

  private determineContentRole(segment: TranscriptSegment): ContentRole {
    switch (segment.semantic_role.type) {
      case "opening_hook":
        return "opening";
      case "punch_line":
        return "punch_line";
      case "example":
        return "example";
      case "evidence":
        return "evidence";
      case "transition":
        return "transition";
      case "closing":
        return "closing";
      default:
        return "main_content";
    }
  }

  private determineVisualRole(visuals: VisualShot[]): VisualRole {
    if (visuals.length === 0) return "main_talking_head";

    const primaryShot = visuals[0];

    switch (primaryShot.action) {
      case "talking_head":
      case "presenting":
        return "main_talking_head";
      case "gesture":
        return "side_talking_head";
      case "working":
        return "presentation";
      default:
        return "broll";
    }
  }

  private estimateClipQuality(
    segment: TranscriptSegment,
    visuals: VisualShot[],
    vector?: AdjectiveVector,
  ): number {
    let score = 0.5; // 基础分数

    // 文本质量
    const fillerRatio = segment.filler_words.length / segment.text.length;
    score += 0.2 * (1 - fillerRatio); // 填充词越少越好

    // 视觉质量
    if (visuals.length > 0) {
      const avgVisualQuality =
        visuals.reduce((sum, v) => sum + v.visual_quality, 0) / visuals.length;
      score += 0.2 * avgVisualQuality;
    }

    // 时长合适度
    const duration = segment.end - segment.start;
    if (duration >= 5 && duration <= 20) {
      score += 0.1;
    }

    // 形容词向量强度
    if (vector) {
      score += 0.1 * vector.intensity;
    }

    return Math.min(Math.max(score, 0), 1);
  }

  private generateRecommendedAction(
    segment: TranscriptSegment,
    visuals: VisualShot[],
    vector?: AdjectiveVector,
    score: number = 0.5,
  ): RecommendedAction {
    const fillerCount = segment.filler_words.length;
    const needsFillerRemoval = fillerCount > 2;

    // 判断是否需要 B-roll
    const needsBroll = visuals.length === 0 || score < 0.6;

    // 生成 B-roll 查询词
    let brollQuery = "";
    if (needsBroll && vector) {
      brollQuery = vector.broll_keywords.join(" ");
    } else if (needsBroll && segment.semantic_role.keywords.length > 0) {
      brollQuery = segment.semantic_role.keywords[0];
    }

    // 确定字幕样式
    let captionStyle = "neutral_standard";
    if (vector) {
      captionStyle = vector.caption_style;
    }

    return {
      keep: score > 0.3,
      remove_fillers: needsFillerRemoval,
      add_broll: needsBroll,
      broll_query: brollQuery,
      caption_style: captionStyle,
    };
  }

  private mergeClips(clips: ClipSegment[], avgScore: number): ClipSegment {
    const first = clips[0];
    const last = clips[clips.length - 1];

    // 收集所有相关的视觉切片
    const allVisualIds = clips.flatMap((c) => c.visual_shot_ids);

    // 合并推荐动作
    const shouldAddBroll = clips.some((c) => c.recommended_action.add_broll);
    const brollQueries = clips
      .filter((c) => c.recommended_action.broll_query)
      .map((c) => c.recommended_action.broll_query);

    return {
      clip_id: first.clip_id,
      start: first.start,
      end: last.end,
      duration: last.end - first.start,
      transcript_segment_id: first.transcript_segment_id,
      visual_shot_ids: [...new Set(allVisualIds)],
      cut_reasons: ["semantic_complete", "good_pacing"],
      content_role: first.content_role,
      visual_role: first.visual_role,
      emotion: first.emotion,
      score: avgScore,
      recommended_action: {
        keep: true,
        remove_fillers: clips.some((c) => c.recommended_action.remove_fillers),
        add_broll: shouldAddBroll,
        broll_query: brollQueries[0] || "",
        caption_style: first.recommended_action.caption_style,
      },
    };
  }

  private getBufferDuration(clips: ClipSegment[]): number {
    if (clips.length === 0) return 0;
    return clips[clips.length - 1].end - clips[0].start;
  }

  private timeRangesOverlap(
    a: { start: number; end: number },
    b: { start: number; end: number },
  ): boolean {
    return a.start < b.end && b.start < a.end;
  }

  private cameraAngleChange(a: string, b: string): number {
    const order: Record<string, number> = {
      extreme_wide: 1,
      wide: 2,
      medium: 3,
      close_up: 4,
      extreme_close_up: 5,
      over_shoulder: 3,
      pov: 4,
      aerial: 2,
      unknown: 3,
    };

    return Math.abs((order[a] || 3) - (order[b] || 3));
  }
}

// 导出单例
export const fusionSegmenterAdapter = new FusionSegmenterAdapter();

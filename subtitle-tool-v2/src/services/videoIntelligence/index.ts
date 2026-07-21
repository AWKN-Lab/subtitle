/**
 * Video Intelligence Layer - Service Index
 * 五层架构服务导出
 */

// Types
export * from "../types/videoIntelligence";

// Layer 1: Audio Text Tower
export { WhisperXAdapter, whisperXAdapter } from "./whisperXAdapter";
export type { WhisperXResult } from "../types/videoIntelligence";

// Layer 2: Visual Understanding Tower
export { InternVLAdapter, internVLAdapter } from "./internVLAdapter";
export type { InternVLResult, InternVLConfig } from "./internVLAdapter";

// Layer 3: Adjective Vector Layer
export { CLIPAdapter, clipAdapter } from "./clipAdapter";
export type { CLIPAdjectiveResult } from "../types/videoIntelligence";

// Layer 4: Fusion Segmenter
export { FusionSegmenterAdapter, fusionSegmenterAdapter } from "./fusionSegmenterAdapter";
export type { FusionResult, FusionConfig } from "./fusionSegmenterAdapter";

// Layer 5: Render Planner
export { RenderPlannerAdapter, renderPlannerAdapter } from "./renderPlannerAdapter";
export type { RenderResult, RenderConfig } from "./renderPlannerAdapter";

/**
 * VideoIntelligencePipeline - 完整处理流程
 *
 * 使用示例：
 *
 * ```typescript
 * import { VideoIntelligencePipeline } from './services/videoIntelligence';
 *
 * const pipeline = new VideoIntelligencePipeline();
 *
 * const result = await pipeline.process('input/video.mp4');
 * // result.clip_segments - 融合后的切片
 * // result.render_plan - 渲染计划
 * ```
 */
export class VideoIntelligencePipeline {
  private whisperX = whisperXAdapter;
  private internVL = internVLAdapter;
  private clip = clipAdapter;
  private fusion = fusionSegmenterAdapter;
  private render = renderPlannerAdapter;

  async initialize(): Promise<void> {
    console.log("[VideoIntelligencePipeline] 初始化五层架构...");
    await Promise.all([
      this.whisperX.initialize(),
      this.internVL.initialize(),
      this.clip.initialize(),
      this.fusion.initialize(),
      this.render.initialize(),
    ]);
    console.log("[VideoIntelligencePipeline] 初始化完成");
  }

  async process(videoPath: string): Promise<{
    clip_segments: import("../types/videoIntelligence").ClipSegment[];
    render_plan: import("../types/videoIntelligence").RenderPlan;
  }> {
    console.log("[VideoIntelligencePipeline] 开始处理:", videoPath);

    // Step 1: 音频提取（由调用者准备）
    const audioPath = videoPath.replace(/\.[^.]+$/, "_audio.wav");

    // Step 2: Layer 1 - 音频文本塔
    console.log("[VideoIntelligencePipeline] Layer 1: 音频文本分析...");
    const transcriptResult = await this.whisperX.transcribe(audioPath);
    const transcriptSegments = await this.whisperX.generateSemanticSegments(
      transcriptResult.transcript_segments,
    );

    // Step 3: Layer 2 - 视觉理解塔
    console.log("[VideoIntelligencePipeline] Layer 2: 视觉理解分析...");
    const visualResult = await this.internVL.analyzeVideo(videoPath);

    // Step 4: Layer 3 - 形容词向量层
    console.log("[VideoIntelligencePipeline] Layer 3: 形容词向量生成...");
    const adjectiveVectors = await this.clip.vectorizeBatch(
      transcriptSegments,
      visualResult.visual_shots,
    );

    // Step 5: Layer 4 - 声画融合层
    console.log("[VideoIntelligencePipeline] Layer 4: 声画融合...");
    const fusionResult = await this.fusion.fuse(
      transcriptSegments,
      visualResult.visual_shots,
      adjectiveVectors,
    );

    // 优化切片
    const optimizedClips = await this.fusion.optimizeClips(fusionResult.clip_segments);

    // Step 6: Layer 5 - 渲染指令层
    console.log("[VideoIntelligencePipeline] Layer 5: 渲染计划生成...");
    const renderResult = await this.render.generatePlan(optimizedClips);

    console.log("[VideoIntelligencePipeline] 处理完成:", {
      clips: optimizedClips.length,
      duration: renderResult.estimated_duration,
    });

    return {
      clip_segments: optimizedClips,
      render_plan: renderResult.render_plan,
    };
  }

  dispose(): void {
    this.whisperX.dispose();
    this.internVL.dispose();
    this.clip.dispose();
    this.fusion.dispose();
    this.render.dispose();
  }
}

// 导出便捷函数
export async function processVideo(videoPath: string): Promise<{
  clip_segments: import("../types/videoIntelligence").ClipSegment[];
  render_plan: import("../types/videoIntelligence").RenderPlan;
}> {
  const pipeline = new VideoIntelligencePipeline();
  await pipeline.initialize();
  try {
    return await pipeline.process(videoPath);
  } finally {
    pipeline.dispose();
  }
}

/**
 * Layer 5: Render Planner Adapter
 * 渲染指令层 - 输出剪辑决策 JSON + 渲染工程文件
 *
 * 功能：
 * - 基于 clip_segments 生成 timeline
 * - 生成 render_plan.json
 * - 输出 FFmpeg/MoviePy 渲染命令
 */

import type {
  RenderResult,
  RenderPlan,
  ClipSegment,
  TimelineClip,
  TrackType,
  BlendMode,
  AdjectiveVector,
} from "../types/videoIntelligence";

export interface RenderConfig {
  outputWidth: number;
  outputHeight: number;
  frameRate: number;
  outputFormat: string;
  backgroundMusicVolume: number;
  voiceVolume: number;
  sfxVolume: number;
}

const DEFAULT_CONFIG: RenderConfig = {
  outputWidth: 1920,
  outputHeight: 1080,
  frameRate: 30,
  outputFormat: "mp4",
  backgroundMusicVolume: 0.2,
  voiceVolume: 1.0,
  sfxVolume: 0.5,
};

export class RenderPlannerAdapter {
  name = "RenderPlannerAdapter";
  version = "1.0.0";

  private config: RenderConfig;

  constructor(config: Partial<RenderConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * 初始化适配器
   */
  async initialize(): Promise<void> {
    console.log("[RenderPlannerAdapter] 初始化渲染指令层适配器");
    console.log("[RenderPlannerAdapter] 配置:", this.config);
  }

  /**
   * 生成渲染计划
   */
  async generatePlan(clips: ClipSegment[]): Promise<RenderResult> {
    console.log("[RenderPlannerAdapter] 生成渲染计划:", clips.length, "个切片");

    const timeline: TimelineClip[] = [];

    for (const clip of clips) {
      // 跳过低质量切片
      if (!clip.recommended_action.keep && clip.score < 0.3) {
        console.log("[RenderPlannerAdapter] 跳过低质量切片:", clip.clip_id);
        continue;
      }

      // 主视频轨
      timeline.push(this.createMainVideoClip(clip));

      // B-roll 轨（如果需要）
      if (clip.recommended_action.add_broll && clip.recommended_action.broll_query) {
        timeline.push(this.createBrollClip(clip));
      }

      // 字幕轨
      timeline.push(this.createCaptionClip(clip));
    }

    // 计算总时长
    const totalDuration = clips.length > 0 ? Math.max(...clips.map((c) => c.end)) : 0;

    const renderPlan: RenderPlan = {
      timeline,
      total_duration: totalDuration,
      resolution: {
        width: this.config.outputWidth,
        height: this.config.outputHeight,
      },
      frame_rate: this.config.frameRate,
      output_format: this.config.outputFormat,
      audio_mix: {
        background_music_volume: this.config.backgroundMusicVolume,
        voice_volume: this.config.voiceVolume,
        sfx_volume: this.config.sfxVolume,
      },
    };

    console.log("[RenderPlannerAdapter] 渲染计划生成完成:", {
      clips: timeline.length,
      duration: totalDuration,
    });

    return {
      render_plan: renderPlan,
      estimated_duration: totalDuration,
    };
  }

  /**
   * 生成 FFmpeg 命令
   */
  generateFFmpegCommands(plan: RenderPlan): string[] {
    const commands: string[] = [];

    // 1. 提取音频
    commands.push(
      `# 提取人声
ffmpeg -i input.mp4 -vn -acodec pcm_s16le -ar 44100 -ac 2 voice.wav`,
    );

    // 2. 准备 B-roll 文件（示例）
    const brollClips = plan.timeline.filter((c) => c.type === "broll");
    if (brollClips.length > 0) {
      commands.push(
        `# 下载/准备 B-roll
# ffmpeg -i search_query.mp4 -vf "scale=1920:1080" broll_001.mp4`,
      );
    }

    // 3. 合并视频（复杂滤镜链）
    commands.push(
      `# 合并视频轨
ffmpeg \\
  -i main_video.mp4 \\
  -i broll_001.mp4 \\
  -i caption.png \\
  -filter_complex "[0:v][1:v]overlay=0:0[v];[v][2:v]overlay=0:H-h" \\
  -map "[v]" \\
  -c:v libx264 -preset medium -crf 23 \\
  output.mp4`,
    );

    // 4. 混合音频
    commands.push(
      `# 混合音频
ffmpeg \\
  -i video_with_broll.mp4 \\
  -i voice.wav \\
  -i background_music.mp3 \\
  -filter_complex "[1:a]volume=1.0[voice];[2:a]volume=0.2[bg];[voice][bg]amix=inputs=2:duration=longest" \\
  -c:a aac -b:a 192k \\
  final_output.mp4`,
    );

    // 5. 烧录字幕
    commands.push(
      `# 烧录字幕
ffmpeg -i final_output.mp4 -vf "subtitles=subtitle.srt" \\
  -c:a copy final_with_subtitle.mp4`,
    );

    return commands;
  }

  /**
   * 生成 MoviePy 代码
   */
  generateMoviePyCode(plan: RenderPlan): string {
    return `"""
MoviePy 渲染脚本
自动生成，请勿手动修改
"""

from moviepy.editor import *
import numpy as np

# 配置
CONFIG = {
    "width": ${this.config.outputWidth},
    "height": ${this.config.outputHeight},
    "fps": ${this.config.frameRate},
}

def render_video():
    clips = []

${plan.timeline.map((clip, i) => this.generateClipCode(clip, i)).join("\n\n")}

    # 合并所有剪辑
    final_clip = CompositeVideoClip(clips, size=(CONFIG["width"], CONFIG["height"]}))
    final_clip.write_videofile("output.mp4", fps=CONFIG["fps"], codec='libx264')

if __name__ == "__main__":
    render_video()
`;
  }

  /**
   * 输出 JSON 格式的渲染计划
   */
  exportToJSON(plan: RenderPlan, outputPath: string): string {
    return JSON.stringify(plan, null, 2);
  }

  /**
   * 释放资源
   */
  dispose(): void {
    console.log("[RenderPlannerAdapter] 释放资源");
  }

  // ========== 私有方法 ==========

  private createMainVideoClip(clip: ClipSegment): TimelineClip {
    return {
      type: "main_video",
      source: "input.mp4", // 占位符，实际会被替换
      start: clip.start,
      end: clip.end,
      source_start: clip.start,
      source_end: clip.end,
      track: "V1",
      blend: "cut",
    };
  }

  private createBrollClip(clip: ClipSegment): TimelineClip {
    const brollQuery = clip.recommended_action.broll_query || "stock video";

    return {
      type: "broll",
      source: `broll_search:${brollQuery}`, // B-roll 搜索查询
      start: clip.start + (clip.end - clip.start) * 0.3, // 在切片中间插入
      end: clip.start + (clip.end - clip.start) * 0.7,
      track: "V2",
      blend: "crossfade",
    };
  }

  private createCaptionClip(clip: ClipSegment): TimelineClip {
    // 根据 adjective_vector 确定字幕样式
    const captionStyle = clip.adjective_vector?.caption_style || "neutral_standard";

    return {
      type: "caption",
      source: `caption:${captionStyle}`, // 字幕样式标识
      start: clip.start,
      end: clip.end,
      track: "V3",
      style: captionStyle,
    };
  }

  private generateClipCode(clip: TimelineClip, index: number): string {
    if (clip.type === "main_video") {
      return `    # Clip ${index + 1}: Main Video (${clip.start}s - ${clip.end}s)
    clip_${index + 1} = VideoFileClip("${clip.source}") \\
        .subclip(${clip.start}, ${clip.end})
    clips.append(clip_${index + 1})`;
    } else if (clip.type === "broll") {
      return `    # Clip ${index + 1}: B-roll (${clip.start}s - ${clip.end}s)
    broll_${index + 1} = VideoFileClip("${clip.source}") \\
        .subclip(${clip.start - clip.start}, ${clip.end - clip.start}) \\
        .set_start(${clip.start})
    clips.append(broll_${index + 1})`;
    } else {
      return `    # Clip ${index + 1}: Caption
    caption_${index + 1} = TextClip("${clip.style}", fontsize=24, color='white') \\
        .set_start(${clip.start}) \\
        .set_duration(${clip.end - clip.start})
    clips.append(caption_${index + 1})`;
    }
  }
}

// 导出单例
export const renderPlannerAdapter = new RenderPlannerAdapter();

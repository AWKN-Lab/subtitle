/**
 * Layer 2: InternVL Visual Analyzer Adapter
 * 视觉理解塔 - 抽帧 + 视觉模型识别 + shot 检测 + 情绪识别
 *
 * 功能：
 * - 视频抽帧
 * - InternVL 视觉理解（主体/动作/场景/情绪）
 * - 生成 visual_shots.json
 * - 生成 frames/ 目录
 */

import { isTauri, invokeCommand } from "../../bridge";
import type {
  InternVLResult,
  VisualShot,
  SceneType,
  ActionType,
  CameraAngle,
  EmotionType,
  UsableAsType,
  ProcessingOptions,
  TimeRange,
} from "../types/videoIntelligence";

export interface InternVLConfig {
  modelPath: string;
  device: "cpu" | "cuda";
  maxFrames?: number;
  frameInterval?: number;
}

// 场景分类映射
const SCENE_KEYWORDS: Record<SceneType, string[]> = {
  indoor_office: ["办公室", "写字楼", "会议室", "desk", "office", "meeting"],
  indoor_home: ["家里", "客厅", "卧室", "home", "living room", "bedroom"],
  indoor_public: ["咖啡厅", "餐厅", "商店", "public", "cafe", "restaurant", "store"],
  outdoor_street: ["街道", "路边", "street", "road", "sidewalk"],
  outdoor_nature: ["自然", "公园", "森林", "nature", "park", "forest", "mountain"],
  outdoor_urban: ["城市", "建筑", "urban", "city", "building"],
  studio: ["演播室", "摄影棚", "studio", "studio"],
  virtual: ["虚拟", "CG", "特效", "virtual", "CGI", "animation"],
  unknown: ["unknown"],
};

// 动作分类映射
const ACTION_KEYWORDS: Record<ActionType, string[]> = {
  talking_head: ["说话", "演讲", "口播", "talking", "speaking", "presenting", "narrating"],
  gesture: ["手势", "比划", "gesture", "pointing", "waving"],
  walking: ["走路", "行走", "walking", "moving", "running"],
  working: ["工作", "操作", "typing", "working", "typing", "computing"],
  presenting: ["演示", "展示", "presenting", "showing", "demo"],
  interaction: ["互动", "交流", "interaction", "talking", "responding"],
  static: ["静止", "固定", "static", "standing", "sitting"],
  unknown: ["unknown"],
};

// 相机角度分类
const CAMERA_KEYWORDS: Record<CameraAngle, string[]> = {
  extreme_wide: ["全景", "广阔", "wide shot", "establishing"],
  wide: ["宽", "全景", "wide", "full"],
  medium: ["中景", "medium", "half body"],
  close_up: ["特写", "close up", "face"],
  extreme_close_up: ["面部特写", "extreme close up", "detail"],
  over_shoulder: ["过肩", "over shoulder", "OHS"],
  pov: ["主观", "POV", "first person"],
  aerial: ["俯拍", "航拍", "aerial", "drone", "top down"],
  unknown: ["unknown"],
};

export class InternVLAdapter {
  name = "InternVLAdapter";
  version = "1.0.0";

  private config: InternVLConfig;
  private frameCache: Map<string, string[]> = new Map();

  constructor(config: InternVLConfig) {
    this.config = {
      modelPath: config.modelPath || "internvl",
      device: config.device || "cuda",
      maxFrames: config.maxFrames || 100,
      frameInterval: config.frameInterval || 1, // 每秒抽1帧
    };
  }

  /**
   * 初始化适配器
   */
  async initialize(): Promise<void> {
    console.log("[InternVLAdapter] 初始化视觉理解塔适配器");
    console.log("[InternVLAdapter] 配置:", this.config);

    // 检查模型是否可用
    try {
      const available = await invokeCommand<boolean>("check_internvl_available");
      if (!available) {
        console.warn("[InternVLAdapter] InternVL 模型不可用，将使用降级方案");
      }
    } catch {
      console.warn("[InternVLAdapter] 无法检查 InternVL 状态，使用降级方案");
    }
  }

  /**
   * 分析视频
   * @param videoPath 视频文件路径
   * @param options 处理选项
   */
  async analyzeVideo(videoPath: string, options: ProcessingOptions = {}): Promise<InternVLResult> {
    console.log("[InternVLAdapter] 开始分析视频:", videoPath);

    try {
      // 执行视频分析（通过 Tauri 调用 Python 后端）
      const result = await invokeCommand<{
        shots: VisualShot[];
        frame_count: number;
        model_used: string;
      }>("run_internvl_analysis", {
        videoPath: videoPath,
        maxFrames: options.frame_extraction_interval
          ? Math.floor((options as any).duration / options.frame_extraction_interval)
          : this.config.maxFrames,
        frameInterval: this.config.frameInterval,
      });

      console.log("[InternVLAdapter] 分析完成:", {
        shots: result.shots.length,
        frames: result.frame_count,
        model: result.model_used,
      });

      return {
        visual_shots: result.shots,
        frame_extraction_count: result.frame_count,
        model_used: result.model_used,
      };
    } catch (error) {
      console.error("[InternVLAdapter] 分析失败:", error);
      // 降级方案：基于视频信息生成基础 shots
      return this.fallbackAnalyze(videoPath, options);
    }
  }

  /**
   * 抽帧
   * @param videoPath 视频路径
   * @param interval 抽帧间隔（秒）
   */
  async extractFrames(videoPath: string, interval: number = 1): Promise<string[]> {
    console.log("[InternVLAdapter] 抽帧:", { videoPath, interval });

    // 检查缓存
    const cacheKey = `${videoPath}:${interval}`;
    if (this.frameCache.has(cacheKey)) {
      return this.frameCache.get(cacheKey)!;
    }

    try {
      const result = await invokeCommand<{
        frame_paths: string[];
      }>("extract_video_frames", {
        videoPath: videoPath,
        interval: interval,
        outputDir: "frames",
      });

      this.frameCache.set(cacheKey, result.frame_paths);
      return result.frame_paths;
    } catch (error) {
      console.error("[InternVLAdapter] 抽帧失败:", error);
      return [];
    }
  }

  /**
   * 分析单帧图像
   */
  async analyzeFrame(framePath: string, timeRange?: TimeRange): Promise<Partial<VisualShot>> {
    console.log("[InternVLAdapter] 分析单帧:", framePath);

    try {
      const result = await invokeCommand<{
        objects: string[];
        scene: string;
        action: string;
        camera: string;
        quality: number;
        emotions: string[];
        description: string;
      }>("run_internvl_frame_analysis", {
        framePath: framePath,
      });

      return {
        objects: result.objects,
        scene: this.parseScene(result.scene),
        action: this.parseAction(result.action),
        camera: this.parseCamera(result.camera),
        visual_quality: result.quality,
        emotions: result.emotions as EmotionType[],
        description: result.description,
      };
    } catch (error) {
      console.error("[InternVLAdapter] 单帧分析失败:", error);
      return this.fallbackAnalyzeFrame(framePath);
    }
  }

  /**
   * 批量分析视觉切片
   */
  async analyzeShots(
    shots: VisualShot[],
    progressCallback?: (current: number, total: number) => void,
  ): Promise<VisualShot[]> {
    console.log("[InternVLAdapter] 批量分析视觉切片:", shots.length);

    const analyzedShots: VisualShot[] = [];

    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i];

      // 分析该切片的中间帧
      const midTime = (shot.start + shot.end) / 2;
      const framePath = await this.getFrameAtTime(shot, midTime);

      if (framePath) {
        const analysis = await this.analyzeFrame(framePath, { start: shot.start, end: shot.end });
        analyzedShots.push({
          ...shot,
          ...analysis,
        });
      } else {
        analyzedShots.push(shot);
      }

      if (progressCallback) {
        progressCallback(i + 1, shots.length);
      }
    }

    return analyzedShots;
  }

  /**
   * 释放资源
   */
  dispose(): void {
    console.log("[InternVLAdapter] 释放资源");
    this.frameCache.clear();
  }

  // ========== 私有方法 ==========

  private async fallbackAnalyze(
    videoPath: string,
    options: ProcessingOptions,
  ): Promise<InternVLResult> {
    console.log("[InternVLAdapter] 使用降级分析方案");

    // 基于视频元数据生成基础视觉切片
    try {
      const duration = await invokeCommand<number>("get_video_duration", {
        videoPath: videoPath,
      });

      const fps = await invokeCommand<number>("get_video_fps", {
        videoPath: videoPath,
      });

      // 生成基础 shots（每5秒一个切块）
      const shotDuration = 5;
      const shots: VisualShot[] = [];

      for (let start = 0; start < duration; start += shotDuration) {
        const end = Math.min(start + shotDuration, duration);
        const shotId = `shot_${String(shots.length + 1).padStart(3, "0")}`;

        shots.push({
          shot_id: shotId,
          start,
          end,
          objects: [],
          scene: "unknown",
          action: "unknown",
          camera: "unknown",
          visual_quality: 0.5,
          emotions: ["neutral"],
          usable_as: ["main_talk"],
        });
      }

      return {
        visual_shots: shots,
        frame_extraction_count: Math.floor(duration / 5),
        model_used: "fallback-metadata",
      };
    } catch {
      return {
        visual_shots: [],
        frame_extraction_count: 0,
        model_used: "none",
      };
    }
  }

  private fallbackAnalyzeFrame(framePath: string): Partial<VisualShot> {
    return {
      objects: [],
      scene: "unknown",
      action: "unknown",
      camera: "medium",
      visual_quality: 0.5,
      emotions: ["neutral"],
      usable_as: ["main_talk"],
    };
  }

  private async getFrameAtTime(shot: VisualShot, time: number): Promise<string | null> {
    // 从缓存中查找或生成帧路径
    const frameName = `frame_${shot.shot_id}_${time.toFixed(2)}.jpg`;
    return `frames/${frameName}`;
  }

  private parseScene(sceneStr: string): SceneType {
    const lower = sceneStr.toLowerCase();

    for (const [scene, keywords] of Object.entries(SCENE_KEYWORDS)) {
      if (keywords.some((k) => lower.includes(k))) {
        return scene as SceneType;
      }
    }

    return "unknown";
  }

  private parseAction(actionStr: string): ActionType {
    const lower = actionStr.toLowerCase();

    for (const [action, keywords] of Object.entries(ACTION_KEYWORDS)) {
      if (keywords.some((k) => lower.includes(k))) {
        return action as ActionType;
      }
    }

    return "unknown";
  }

  private parseCamera(cameraStr: string): CameraAngle {
    const lower = cameraStr.toLowerCase();

    for (const [camera, keywords] of Object.entries(CAMERA_KEYWORDS)) {
      if (keywords.some((k) => lower.includes(k))) {
        return camera as CameraAngle;
      }
    }

    return "medium";
  }

  private determineUsableAs(scene: SceneType, action: ActionType, quality: number): UsableAsType[] {
    const usable: UsableAsType[] = ["main_talk"];

    if (quality > 0.7) {
      usable.push("broll_candidate");
    }

    if (scene === "studio" || action === "presenting") {
      usable.push("explain_segment");
    }

    if (action === "gesture") {
      usable.push("transition");
    }

    return usable;
  }
}

// 导出单例（需要配置）
export const internVLAdapter = new InternVLAdapter({
  modelPath: "",
  device: "cuda",
});

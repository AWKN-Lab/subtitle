/**
 * Video Intelligence Layer - Core Types
 * 五层架构核心数据类型
 *
 * Layer 1: AudioTextAnalyzer - ASR + word-level timestamps + semantic roles
 * Layer 2: VisualAnalyzer - frame extraction + visual model recognition
 * Layer 3: AdjectiveVectorizer - style tags vectorization
 * Layer 4: FusionSegmenter - semantic + visual + rhythm boundary fusion
 * Layer 5: RenderPlanner - clip decisions JSON + render engineering files
 */

// ============================================
// Layer 1: Audio Text Tower Types
// ============================================

export interface WordTimestamp {
  text: string;
  start: number; // seconds
  end: number; // seconds
  confidence?: number;
}

export interface Speaker {
  id: string;
  name: string;
  gender?: "male" | "female" | "unknown";
  reference_audio_path?: string;
  reference_text?: string;
}

export interface SemanticRole {
  type:
    | "opening_hook"
    | "main_point"
    | "evidence"
    | "example"
    | "punch_line"
    | "transition"
    | "closing";
  keywords: string[];
  filler_words: string[];
}

export interface TranscriptSegment {
  segment_id: string;
  start: number; // seconds
  end: number; // seconds
  text: string;
  words: WordTimestamp[];
  speaker_id?: string;
  semantic_role: SemanticRole;
  language?: string;
  detectedLanguage?: string;
  needsTranslation?: boolean;
}

// ============================================
// Layer 2: Visual Understanding Tower Types
// ============================================

export type SceneType =
  | "indoor_office"
  | "indoor_home"
  | "indoor_public"
  | "outdoor_street"
  | "outdoor_nature"
  | "outdoor_urban"
  | "studio"
  | "virtual"
  | "unknown";

export type ActionType =
  | "talking_head"
  | "gesture"
  | "walking"
  | "working"
  | "presenting"
  | "interaction"
  | "static"
  | "unknown";

export type CameraAngle =
  | "extreme_wide"
  | "wide"
  | "medium"
  | "close_up"
  | "extreme_close_up"
  | "over_shoulder"
  | "pov"
  | "aerial"
  | "unknown";

export type EmotionType =
  | "neutral"
  | "happy"
  | "sad"
  | "angry"
  | "surprised"
  | "focused"
  | "excited";

export type UsableAsType =
  | "main_talk"
  | "explain_segment"
  | "broll_candidate"
  | "transition"
  | "title_card";

export interface VisualShot {
  shot_id: string;
  start: number; // seconds
  end: number; // seconds
  frame_paths?: string[]; // extracted frame paths
  objects: string[];
  scene: SceneType;
  action: ActionType;
  camera: CameraAngle;
  visual_quality: number; // 0-1 score
  emotions: EmotionType[];
  usable_as: UsableAsType[];
  description?: string;
}

// ============================================
// Layer 3: Adjective Vector Layer Types
// ============================================

export type StyleAdjective =
  | "professional"
  | "casual"
  | "warm"
  | "cold"
  | "premium"
  | "energetic"
  | "calm"
  | "tense"
  | "dramatic"
  | "minimalist"
  | "colorful"
  | "monochrome"
  | "vintage"
  | "modern"
  | "futuristic";

export interface AdjectiveVector {
  segment_id: string;
  style: StyleAdjective;
  intensity: number; // 0-1, how strong the style is
  color_temperature: "warm" | "neutral" | "cold";
  pacing: "slow" | "medium" | "fast";
  formality: "formal" | "neutral" | "informal";
  emotional_tone: string[];
  broll_keywords: string[]; // suggested B-roll search terms
  caption_style: string; // recommended caption style
}

// ============================================
// Layer 4: Fusion Layer Types
// ============================================

export type CutReason =
  | "semantic_complete" // semantic boundary
  | "visual_stable" // camera/frame is stable
  | "good_pacing" // rhythm boundary
  | "speaker_change" // speaker transition
  | "scene_change" // scene cut
  | "pause_detected" // natural pause
  | "max_duration_reached"; // length limit

export type ContentRole =
  | "opening"
  | "main_content"
  | "punch_line"
  | "evidence"
  | "example"
  | "transition"
  | "closing"
  | "background";

export type VisualRole =
  | "main_talking_head"
  | "side_talking_head"
  | "presentation"
  | "broll"
  | "title_card"
  | "transition"
  | "background";

export interface RecommendedAction {
  keep: boolean;
  remove_fillers: boolean;
  add_broll: boolean;
  broll_query: string;
  caption_style: string;
  transition_effect?: string;
  speed_adjustment?: number; // 0.8-1.4 for timing sync
}

export interface ClipSegment {
  clip_id: string;
  start: number;
  end: number;
  duration: number;
  transcript_segment_id: string;
  visual_shot_ids: string[];
  cut_reasons: CutReason[];
  content_role: ContentRole;
  visual_role: VisualRole;
  emotion: string;
  score: number; // 0-1 quality score
  recommended_action: RecommendedAction;
  adjective_vector?: AdjectiveVector;
}

// ============================================
// Layer 5: Render Planner Types
// ============================================

export type TrackType = "main_video" | "broll" | "caption" | "subtitle" | "audio" | "music" | "sfx";
export type BlendMode = "cut" | "crossfade" | "overlay" | "slide" | "blur";

export interface TimelineClip {
  type: TrackType;
  source: string; // file path or query
  start: number; // timeline position (seconds)
  end: number; // timeline position (seconds)
  source_start?: number; // for partial source usage
  source_end?: number;
  track: string; // e.g., "V1", "V2", "A1"
  blend?: BlendMode;
  volume?: number; // for audio tracks
  style?: string; // caption style, effect name, etc.
  metadata?: Record<string, unknown>;
}

export interface RenderPlan {
  timeline: TimelineClip[];
  total_duration: number;
  resolution?: { width: number; height: number };
  frame_rate?: number;
  output_format?: string;
  audio_mix?: {
    background_music_volume: number;
    voice_volume: number;
    sfx_volume: number;
  };
}

// ============================================
// Job Manifest Types
// ============================================

export type JobStatus = "pending" | "running" | "completed" | "failed" | "paused";

export interface SegmentStatus {
  segment_id: string;
  status: JobStatus;
  audio_path?: string;
  error?: string;
  retry_count?: number;
}

export interface VideoIntelligenceJob {
  job_id: string;
  video_path: string;
  created_at: string;
  updated_at: string;
  status: JobStatus;
  layers_completed: number[]; // 1-5
  segments: TranscriptSegment[];
  visual_shots: VisualShot[];
  clip_segments: ClipSegment[];
  render_plan?: RenderPlan;
  manifest_path?: string;
}

// ============================================
// Adapter Output Types
// ============================================

export interface WhisperXResult {
  transcript_segments: TranscriptSegment[];
  speakers: Speaker[];
  language_detected: string;
  model_used: string;
}

export interface InternVLResult {
  visual_shots: VisualShot[];
  frame_extraction_count: number;
  model_used: string;
}

export interface CLIPAdjectiveResult {
  adjective_vectors: AdjectiveVector[];
  style_scores: Record<string, number>;
}

export interface FusionResult {
  clip_segments: ClipSegment[];
  fusion_method: string;
  cut_count: number;
}

export interface RenderResult {
  render_plan: RenderPlan;
  estimated_duration: number;
  output_path?: string;
}

// ============================================
// Utility Types
// ============================================

export interface TimeRange {
  start: number;
  end: number;
}

export interface ProcessingOptions {
  language?: string;
  max_segment_duration?: number;
  min_segment_duration?: number;
  confidence_threshold?: number;
  enable_speaker_diarization?: boolean;
  frame_extraction_interval?: number; // seconds between frames
}

export interface SubtitleSegment {
  id: string;
  startTime: number;
  endTime: number;
  sourceText: string;
  translatedText?: string;
  status?: "raw" | "edited" | "translated";
  voice?: string;
  speakerId?: number;
  detectedLanguage?: string;
  needsTranslation?: boolean;
}

export type TranscriptStatus = "idle" | "processing" | "done" | "failed";
export type TranslationStatus = "idle" | "processing" | "done" | "failed";
export type ExportStatus = "idle" | "processing" | "done" | "failed";
export type TemplateApplyStatus = "idle" | "applied" | "adjusted";

export interface Project {
  projectId: string;
  projectName: string;
  videoPath: string;
  audioPath?: string;
  duration?: number;
  sourceLanguage?: string;
  targetLanguage?: string;
  transcriptStatus: TranscriptStatus;
  translationStatus: TranslationStatus;
  exportStatus: ExportStatus;
  subtitles: SubtitleSegment[];
  templateId?: string;
  templateApplyStatus?: TemplateApplyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SubtitleRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MaskStyle {
  mode: "solid";
  color: string;
  opacity?: number;
}

export interface SubtitleStyle {
  fontSize: number;
  color: string;
  backgroundColor?: string;
  lineMode: "single" | "double";
  position?: "top" | "bottom";
  maxLines?: number;
  positionOffsetY?: number;
  positionOffsetX?: number;
  width: number;
}

export interface ExportPreset {
  format: "srt" | "burned-video";
  namingRule?: string;
}

export interface Template {
  templateId: string;
  templateName: string;
  projectGroupKey?: string;
  subtitleRegion: SubtitleRegion;
  maskStyle: MaskStyle;
  subtitleStyle: SubtitleStyle;
  exportPreset?: ExportPreset;
  createdAt: string;
  updatedAt: string;
}

export interface RegionDraft {
  x: number;
  y: number;
  width: number;
  height: number;
  source: "default" | "detected" | "manual";
}

export interface LogoOverlayConfig {
  enabled: boolean;
  imageUrl?: string;
  imageName?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
}

export type DubbingStatus =
  | "idle"
  | "previewing"
  | "synthesizing"
  | "merging"
  | "burning"
  | "replacing"
  | "lip-syncing"
  | "done"
  | "failed";

export interface DubbingState {
  status: DubbingStatus;
  currentSegmentIndex: number;
  progress: number;
  error?: string;
}

export interface SpeakerInfo {
  id: number;
  label: string;
  originalLabel: string;
  startTime: number;
  endTime: number;
  duration: number;
  refAudioPath?: string;
  refAudioDuration?: number;
  assignedVoice?: string;
  assignedEngine?: string;
}

export interface ClonedVoiceInfo {
  voice_id: string;
  voice_name: string;
  prompt_lang: string;
  created_at: string;
  duration?: number;
}

export interface AudioQualityReport {
  duration: number;
  silence_ratio: number;
  is_valid: boolean;
  warnings: string[];
  errors: string[];
}

export interface AutoCloneResult {
  success: boolean;
  speaker_id: number;
  voice_id?: string;
  message: string;
}

export type TTSEngineType = "edge" | "piper" | "mms" | "gptsovits" | "minimax";

export interface TTSEngineConfigField {
  label: string;
  value: string;
  type: "string" | "password";
  default: string;
}

export interface TTSEngineInfo {
  id: TTSEngineType;
  name: string;
  description: string;
  type: "online" | "offline" | "local";
  available: boolean;
  voices: Array<{ value: string; label: string }>;
  config: Record<string, TTSEngineConfigField>;
}

export interface TTSEnginesResponse {
  engines: TTSEngineInfo[];
}

export interface SpeakerProfile {
  speakerId: string;
  displayName: string;
  referenceAudioPath: string;
  referenceAudioQuality: number;
  engine: TTSEngineType;
  targetVoice: string;
  clonedVoiceId: string;
  color: string;
  segmentsCount: number;
}

export interface SpeakerProfileMap {
  [speakerId: string]: SpeakerProfile;
}

/**
 * Video Intelligence Layer - Type Exports
 */

// Core types
export * from "./videoAsset";

// Adapter types
export interface BaseAdapter {
  name: string;
  version: string;
  initialize(): Promise<void>;
  dispose(): void;
}

// Adapter config types
export interface WhisperXConfig {
  model_size: "tiny" | "base" | "small" | "medium" | "large";
  device: "cpu" | "cuda";
  language?: string;
  compute_type?: "int8" | "float16" | "float32";
}

export interface InternVLConfig {
  model_path: string;
  device: "cpu" | "cuda";
  max_frames?: number;
  frame_interval?: number;
}

export interface CLIPConfig {
  model_name: "ViT-B/32" | "ViT-B/16" | "ViT-L/14";
  device: "cpu" | "cuda";
}

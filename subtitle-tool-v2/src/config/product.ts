import packageInfo from "../../package.json";

function envFlag(name: string, fallback: boolean): boolean {
  const value = import.meta.env[name];
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

export const PRODUCT = Object.freeze({
  name: "智影字幕通",
  dubbingModuleName: "智音通",
  version: packageInfo.version,
  release: "v1.3 Recovery Release",
  channel: "recovery" as const,
});

export const FEATURE_FLAGS = Object.freeze({
  batchTasks: envFlag("VITE_FEATURE_BATCH_TASKS", false),
  projectGroups: envFlag("VITE_FEATURE_PROJECT_GROUPS", false),
  oneClick: envFlag("VITE_FEATURE_ONE_CLICK", false),
  douyinImport: envFlag("VITE_FEATURE_DOUYIN_IMPORT", false),
  examples: envFlag("VITE_FEATURE_EXAMPLES", false),
  banners: envFlag("VITE_FEATURE_BANNERS", false),
  webCommercial: envFlag("VITE_FEATURE_WEB_COMMERCIAL", false),
  experimentalDubbing: envFlag("VITE_FEATURE_EXPERIMENTAL_DUBBING", false),
  templateCalibration: envFlag("VITE_FEATURE_TEMPLATE_CALIBRATION", true),
});

export type ProductFeature = keyof typeof FEATURE_FLAGS;

export function isFeatureEnabled(feature: ProductFeature): boolean {
  return FEATURE_FLAGS[feature];
}

const getEnvUrl = (keys: string[], fallback: string): string => {
  for (const key of keys) {
    const value = import.meta.env[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return fallback;
};

const isCloud =
  typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1";

const backendUrl = getEnvUrl(
  ["VITE_BACKEND_API_URL", "VITE_BACKEND_URL"],
  isCloud ? "/subtitle/api" : "http://localhost:19003/api",
);

const whisperServiceRoot = isCloud
  ? "/subtitle/proxy/whisper"
  : "http://localhost:19002";
const translateServiceRoot = isCloud
  ? "/subtitle/proxy/translate"
  : "http://localhost:19004";
const speakerServiceRoot = isCloud
  ? "/subtitle/proxy/speaker"
  : "http://localhost:19006";

export const API_BASE_URL = backendUrl;

export const servicesConfig = {
  // 调用方直接 fetch 下列地址，本地默认值必须包含完整接口路径。
  whisperUrl: getEnvUrl(
    ["VITE_WHISPER_API_URL", "VITE_WHISPER_URL"],
    `${whisperServiceRoot}/transcribe`,
  ),
  whisperHealthUrl: getEnvUrl(
    ["VITE_WHISPER_HEALTH_API_URL"],
    `${whisperServiceRoot}/health`,
  ),
  backendUrl,
  translateUrl: getEnvUrl(
    ["VITE_TRANSLATE_API_URL", "VITE_TRANSLATE_URL"],
    `${translateServiceRoot}/translate-subtitles`,
  ),
  translateQualityUrl: getEnvUrl(
    ["VITE_TRANSLATE_QUALITY_API_URL"],
    `${translateServiceRoot}/translate-quality`,
  ),
  translateHealthUrl: getEnvUrl(
    ["VITE_TRANSLATE_HEALTH_API_URL"],
    `${translateServiceRoot}/health`,
  ),
  ttsUrl: getEnvUrl(
    ["VITE_TTS_API_URL", "VITE_TTS_URL"],
    isCloud ? "/subtitle/proxy/tts" : "http://localhost:19005",
  ),
  speakerUrl: getEnvUrl(
    ["VITE_SPEAKER_API_URL", "VITE_SPEAKER_URL"],
    speakerServiceRoot,
  ),
  speakerHealthUrl: getEnvUrl(
    ["VITE_SPEAKER_HEALTH_API_URL"],
    `${speakerServiceRoot}/health`,
  ),
  adaptTimingUrl: getEnvUrl(
    ["VITE_ADAPT_TIMING_API_URL", "VITE_ADAPT_TIMING_URL"],
    "http://localhost:19003",
  ),
  apiGatewayUrl: getEnvUrl(["VITE_API_GATEWAY_URL"], ""),
};

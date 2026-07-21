const getEnvUrl = (key: string, fallback: string): string => {
  return import.meta.env[key] || fallback;
};

const isCloud = typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1";

export const servicesConfig = {
  whisperUrl: getEnvUrl("VITE_WHISPER_URL", isCloud ? "/subtitle/proxy/whisper" : "http://localhost:19002"),
  backendUrl: getEnvUrl("VITE_BACKEND_URL", isCloud ? "/subtitle/api" : "http://localhost:19003/api"),
  translateUrl: getEnvUrl("VITE_TRANSLATE_URL", isCloud ? "/subtitle/proxy/translate" : "http://localhost:19004"),
  ttsUrl: getEnvUrl("VITE_TTS_URL", isCloud ? "/subtitle/proxy/tts" : "http://localhost:19005"),
  speakerUrl: getEnvUrl("VITE_SPEAKER_URL", isCloud ? "/subtitle/proxy/speaker" : "http://localhost:19006"),
  adaptTimingUrl: getEnvUrl("VITE_ADAPT_TIMING_URL", "http://localhost:9003"),
  apiGatewayUrl: getEnvUrl("VITE_API_GATEWAY_URL", ""),
};

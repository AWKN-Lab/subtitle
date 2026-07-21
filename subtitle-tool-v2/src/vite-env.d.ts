/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_WHISPER_URL: string;
  readonly VITE_BACKEND_URL: string;
  readonly VITE_TRANSLATE_URL: string;
  readonly VITE_TTS_URL: string;
  readonly VITE_SPEAKER_URL: string;
  readonly VITE_ADAPT_TIMING_URL: string;
  readonly VITE_API_GATEWAY_URL: string;
  readonly VITE_WHISPER_API_URL: string;
  readonly VITE_TRANSLATE_API_URL: string;
  readonly VITE_BACKEND_API_URL: string;
  readonly VITE_TTS_API_URL: string;
  readonly VITE_AUTOMATION_API_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

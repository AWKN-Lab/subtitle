import { useState, useRef } from "react";
import { ttsService } from "../services/ttsService";

type TTSEngine = "edge" | "piper" | "mms" | "gptsovits" | "minimax";

interface VoicePreviewProps {
  engine: TTSEngine;
  voice: string;
  rate: number;
  targetLanguage: string;
}

const PREVIEW_TEXT: Record<string, string> = {
  en: "Hello, this is a preview of the selected voice.",
  zh: "你好，这是所选声音的试听效果。",
  ja: "こんにちは、選択した音声のプレビューです。",
  fil: "Kumusta, ito ang preview ng napiling boses.",
  ko: "안녕하세요, 선택한 음성의 미리보기입니다.",
  fr: "Bonjour, ceci est un aperçu de la voix sélectionnée.",
  de: "Hallo, dies ist eine Vorschau der ausgewählten Stimme.",
  es: "Hola, esta es una vista previa de la voz seleccionada.",
};

export default function VoicePreview({
  engine,
  voice,
  rate,
  targetLanguage,
}: VoicePreviewProps) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  async function handlePreview() {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }

    try {
      setPlaying(true);
      const text = PREVIEW_TEXT[targetLanguage] || PREVIEW_TEXT["en"];
      const result = await ttsService.synthesizeBase64(text, voice, rate, engine);
      const audio = ttsService.playBase64(result.audio_base64);
      audioRef.current = audio;
      audio.onended = () => setPlaying(false);
      audio.onerror = () => setPlaying(false);
    } catch (err) {
      console.error("[VoicePreview] 试听失败:", err);
      setPlaying(false);
    }
  }

  return (
    <button
      className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium bg-gray-50 text-gray-600 hover:bg-gray-100 transition-colors"
      onClick={handlePreview}
    >
      {playing ? (
        <>
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
          停止
        </>
      ) : (
        <>
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
            <polygon points="5,3 19,12 5,21" />
          </svg>
          试听声音
        </>
      )}
    </button>
  );
}

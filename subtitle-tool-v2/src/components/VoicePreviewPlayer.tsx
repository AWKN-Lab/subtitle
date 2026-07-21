import { useState, useRef } from "react";
import { servicesConfig } from "../config/services";

interface VoicePreviewPlayerProps {
  voiceId: string;
  engineId: string;
  language: string;
  size?: "small" | "normal";
}

export function VoicePreviewPlayer({
  voiceId,
  engineId,
  language,
  size = "small",
}: VoicePreviewPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const BASE = servicesConfig.backendUrl;
  const previewUrl = `${BASE}/v1/voices/preview/${voiceId}?engine_id=${engineId}&language=${language}`;

  const handlePlay = async () => {
    if (isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
      return;
    }

    setIsLoading(true);

    if (!audioRef.current) {
      audioRef.current = new Audio(previewUrl);
      audioRef.current.onended = () => setIsPlaying(false);
      audioRef.current.onerror = () => {
        setIsPlaying(false);
        setIsLoading(false);
      };
    }

    try {
      await audioRef.current.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    } finally {
      setIsLoading(false);
    }
  };

  const iconSize = size === "small" ? 14 : 18;
  const btnSize = size === "small" ? 24 : 32;

  return (
    <button
      onClick={handlePlay}
      disabled={isLoading}
      style={{
        width: `${btnSize}px`,
        height: `${btnSize}px`,
        borderRadius: "50%",
        border: "1px solid rgba(59,130,246,0.3)",
        backgroundColor: isPlaying ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.8)",
        cursor: isLoading ? "wait" : "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: `${iconSize}px`,
        transition: "all 0.2s",
        padding: 0,
      }}
      title="试听声音"
    >
      {isLoading ? "⏳" : isPlaying ? "⏸" : "▶"}
    </button>
  );
}

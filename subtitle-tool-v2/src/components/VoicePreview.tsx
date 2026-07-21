/**
 * 配音预览组件
 * 单句文本转语音预览
 */

import { useState, useRef } from "react";
import { ttsService, TTSHealth } from "../services/ttsService";

interface VoicePreviewProps {
  text: string;
  disabled?: boolean;
  onPreviewEnd?: () => void;
}

export function VoicePreview({ text, disabled = false, onPreviewEnd }: VoicePreviewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [health, setHealth] = useState<TTSHealth | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const checkHealth = async () => {
    const healthStatus = await ttsService.checkHealth();
    setHealth(healthStatus);
    return healthStatus;
  };

  const handlePreview = async () => {
    if (!text || disabled) return;

    const healthStatus = await checkHealth();
    if (healthStatus?.status !== "healthy") {
      setStatus("TTS 服务不可用");
      return;
    }

    setIsPlaying(true);
    setStatus("正在合成...");

    try {
      const result = await ttsService.synthesizeBase64(text);

      setStatus("正在播放...");

      const audio = new Audio(`data:audio/wav;base64,${result.audio_base64}`);
      audioRef.current = audio;

      audio.onended = () => {
        setIsPlaying(false);
        setStatus("");
        onPreviewEnd?.();
      };

      audio.onerror = () => {
        setIsPlaying(false);
        setStatus("播放失败");
      };

      await audio.play();
    } catch (error) {
      console.error("[VoicePreview] Error:", error);
      setIsPlaying(false);
      setStatus("合成失败");
    }
  };

  const handleStop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setStatus("");
  };

  return (
    <div className="voice-preview">
      <div className="voice-preview-controls">
        <button
          onClick={isPlaying ? handleStop : handlePreview}
          disabled={disabled || !text}
          className={`voice-btn ${isPlaying ? "playing" : ""}`}
        >
          {isPlaying ? (
            <>
              <span className="icon">⏹</span>
              停止
            </>
          ) : (
            <>
              <span className="icon">🔊</span>
              预览配音
            </>
          )}
        </button>

        {status && <span className="status-text">{status}</span>}

        {health?.status !== "healthy" && <span className="warning-text">服务不可用</span>}
      </div>

      <style>{`
        .voice-preview {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .voice-preview-controls {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .voice-btn {
          display: flex;
          align-items: center;
          gap: 4px;
          padding: 6px 12px;
          border: none;
          border-radius: 4px;
          background-color: #4a90d9;
          color: white;
          font-size: 13px;
          cursor: pointer;
          transition: all 0.2s;
        }

        .voice-btn:hover:not(:disabled) {
          background-color: #357abd;
        }

        .voice-btn:disabled {
          background-color: #ccc;
          cursor: not-allowed;
        }

        .voice-btn.playing {
          background-color: #e74c3c;
        }

        .voice-btn .icon {
          font-size: 14px;
        }

        .status-text {
          font-size: 12px;
          color: #666;
        }

        .warning-text {
          font-size: 12px;
          color: #e74c3c;
        }
      `}</style>
    </div>
  );
}

export default VoicePreview;

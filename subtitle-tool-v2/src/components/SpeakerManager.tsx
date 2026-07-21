/**
 * Speaker Manager Panel
 * 说话人管理面板：显示说话人列表、参考音频预览、引擎选择
 */

import { useState, useEffect } from "react";
import { ttsService } from "../services/ttsService";

import { SpeakerInfo } from "../types";

interface SpeakerManagerProps {
  speakers: Array<{
    id: number;
    original_label: string;
    start_time: number;
    end_time: number;
    duration: number;
  }>;
  sourceVideoPath?: string;
  onSpeakerUpdate?: (speakers: SpeakerInfo[]) => void;
  onEngineChange?: (speakerId: number, engine: string, voice: string) => void;
}

const ENGINE_OPTIONS = [
  { value: "piper", label: "Piper (本地)" },
  { value: "edge", label: "Edge TTS (在线)" },
  { value: "gptsovits", label: "GPT-SoVITS (克隆)" },
  { value: "minimax", label: "MiniMax (在线)" },
];

const VOICE_OPTIONS = {
  piper: {
    en: ["en_US-lessac-high", "en_US-lessac-medium", "en_US-amy-medium", "en_US-joe-medium"],
    zh: ["zh_CN-xiao_ya-medium", "zh_CN-chaowen-medium"],
    ja: ["zh_CN-xiao_ya-medium"], // fallback: 使用中文音色
    fil: ["en_US-lessac-high"], // fallback: 使用英文音色
  },
  edge: {
    en: ["en-US-AriaNeural", "en-US-JennyNeural", "en-US-GuyNeural", "en-US-SaraNeural"],
    zh: ["zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural", "zh-CN-XiaoyiNeural"],
    ja: ["ja-JP-NanamiNeural", "ja-JP-KeitaNeural"],
  },
  gptsovits: {
    zh: ["fulina", "hutao", "narrator"],
    en: ["fulina", "hutao", "narrator"],
    ja: ["ja_default", "fulina", "hutao", "narrator"],
    fil: ["narrator", "fulina", "hutao"],
  },
  minimax: {
    zh: ["Aiden", "Emily"],
    en: ["Aiden", "Emily"],
    ja: ["Aiden", "Emily"], // 复用英文音色
  },
};

export function SpeakerManager({
  speakers,
  sourceVideoPath,
  onSpeakerUpdate: _onSpeakerUpdate,
  onEngineChange,
}: SpeakerManagerProps) {
  const [speakerList, setSpeakerList] = useState<SpeakerInfo[]>([]);
  const [isExtractingRef, setIsExtractingRef] = useState(false);
  const [previewingSpeakerId, setPreviewingSpeakerId] = useState<number | null>(null);
  const [previewAudio, setPreviewAudio] = useState<HTMLAudioElement | null>(null);
  const [expandedSpeakers, setExpandedSpeakers] = useState<Set<number>>(new Set());

  // 转换 speakers 格式
  useEffect(() => {
    const list = speakers.map((spk, index) => ({
      id: spk.id,
      label: `说话人 ${index + 1}`,
      originalLabel: spk.original_label,
      startTime: spk.start_time,
      endTime: spk.end_time,
      duration: spk.duration,
      assignedEngine: "edge",
      assignedVoice: "en-US-AriaNeural",
    }));
    setSpeakerList(list);
  }, [speakers]);

  // 提取参考音频
  const handleExtractRefAudio = async (speakerId: number) => {
    if (!sourceVideoPath) {
      alert("请提供源视频路径");
      return;
    }

    setIsExtractingRef(true);
    try {
      // 调用后端提取参考音频
      const result = await ttsService.extractSpeakerReference(speakerId, sourceVideoPath);
      if (result.success) {
        setSpeakerList((prev) =>
          prev.map((spk) =>
            spk.id === speakerId
              ? {
                  ...spk,
                  refAudioPath: result.audio_path,
                  refAudioDuration: result.duration,
                }
              : spk,
          ),
        );
      }
    } catch (error) {
      console.error("[SpeakerManager] 提取参考音频失败:", error);
      alert("提取参考音频失败");
    } finally {
      setIsExtractingRef(false);
    }
  };

  // 预览参考音频
  const handlePreviewRefAudio = async (speakerId: number, audioPath: string) => {
    if (previewingSpeakerId === speakerId) {
      // 停止预览
      previewAudio?.pause();
      setPreviewingSpeakerId(null);
      return;
    }

    // 停止之前的预览
    if (previewAudio) {
      previewAudio.pause();
    }

    try {
      // 获取音频文件 URL
      const audioUrl = await ttsService.getAudioFileUrl(audioPath);
      const audio = new Audio(audioUrl);
      audio.onended = () => setPreviewingSpeakerId(null);
      audio.onerror = () => {
        console.error("[SpeakerManager] 音频播放失败");
        setPreviewingSpeakerId(null);
      };
      await audio.play();
      setPreviewAudio(audio);
      setPreviewingSpeakerId(speakerId);
    } catch (error) {
      console.error("[SpeakerManager] 预览失败:", error);
      alert("预览失败");
    }
  };

  // 切换展开状态
  const toggleExpand = (speakerId: number) => {
    const newExpanded = new Set(expandedSpeakers);
    if (newExpanded.has(speakerId)) {
      newExpanded.delete(speakerId);
    } else {
      newExpanded.add(speakerId);
    }
    setExpandedSpeakers(newExpanded);
  };

  // 处理引擎变更
  const handleEngineChange = (speakerId: number, engine: string) => {
    const voices = VOICE_OPTIONS[engine as keyof typeof VOICE_OPTIONS];
    const defaultVoice = voices?.en?.[0] || voices?.zh?.[0] || "en-US-AriaNeural";

    setSpeakerList((prev) =>
      prev.map((spk) =>
        spk.id === speakerId
          ? { ...spk, assignedEngine: engine, assignedVoice: defaultVoice }
          : spk,
      ),
    );

    onEngineChange?.(speakerId, engine, defaultVoice);
  };

  // 处理声音变更
  const handleVoiceChange = (speakerId: number, voice: string) => {
    setSpeakerList((prev) =>
      prev.map((spk) => (spk.id === speakerId ? { ...spk, assignedVoice: voice } : spk)),
    );

    const speaker = speakerList.find((spk) => spk.id === speakerId);
    if (speaker) {
      onEngineChange?.(speakerId, speaker.assignedEngine || "edge", voice);
    }
  };

  // 格式化时长
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  // 颜色映射
  const SPEAKER_COLORS = [
    "#4a90d9",
    "#e74c3c",
    "#2ecc71",
    "#f39c12",
    "#9b59b6",
    "#1abc9c",
    "#e67e22",
    "#34495e",
  ];

  if (speakerList.length === 0) {
    return (
      <div
        style={{
          padding: "16px",
          backgroundColor: "#1a1a1e",
          borderRadius: "8px",
          textAlign: "center",
          color: "#666",
        }}
      >
        暂未识别到说话人
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: "#1a1a1e",
        borderRadius: "12px",
        border: "1px solid #2a2a2e",
        padding: "16px",
        color: "#d4d4d8",
      }}
    >
      <h3
        style={{
          fontSize: "14px",
          fontWeight: "600",
          color: "#ffffff",
          marginBottom: "16px",
        }}
      >
        说话人管理 ({speakerList.length})
      </h3>

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {speakerList.map((speaker, index) => (
          <div
            key={speaker.id}
            style={{
              backgroundColor: "#252529",
              borderRadius: "8px",
              border: `2px solid ${SPEAKER_COLORS[index % SPEAKER_COLORS.length]}30`,
              overflow: "hidden",
            }}
          >
            {/* Speaker 头部 */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "12px",
                cursor: "pointer",
                backgroundColor: expandedSpeakers.has(speaker.id) ? "#2a2a2e" : "transparent",
              }}
              onClick={() => toggleExpand(speaker.id)}
            >
              {/* 颜色指示条 */}
              <div
                style={{
                  width: "4px",
                  height: "40px",
                  backgroundColor: SPEAKER_COLORS[index % SPEAKER_COLORS.length],
                  borderRadius: "2px",
                  marginRight: "12px",
                }}
              />

              {/* Speaker 信息 */}
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    fontWeight: "600",
                    color: "#ffffff",
                    marginBottom: "4px",
                  }}
                >
                  {speaker.label}
                  <span
                    style={{
                      fontSize: "12px",
                      color: "#888",
                      marginLeft: "8px",
                    }}
                  >
                    ({speaker.originalLabel})
                  </span>
                </div>
                <div
                  style={{
                    fontSize: "12px",
                    color: "#888",
                  }}
                >
                  时长: {formatDuration(speaker.duration)} | 范围:{" "}
                  {formatDuration(speaker.startTime)} - {formatDuration(speaker.endTime)}
                </div>
              </div>

              {/* 参考音频状态 */}
              <div style={{ marginRight: "12px" }}>
                {speaker.refAudioPath ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePreviewRefAudio(speaker.id, speaker.refAudioPath!);
                    }}
                    style={{
                      padding: "6px 12px",
                      backgroundColor: previewingSpeakerId === speaker.id ? "#e74c3c" : "#2ecc71",
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontSize: "12px",
                    }}
                  >
                    {previewingSpeakerId === speaker.id ? "停止" : "预览音频"}
                  </button>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleExtractRefAudio(speaker.id);
                    }}
                    disabled={isExtractingRef || !sourceVideoPath}
                    style={{
                      padding: "6px 12px",
                      backgroundColor: isExtractingRef ? "#666" : "#4a90d9",
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: isExtractingRef ? "not-allowed" : "pointer",
                      fontSize: "12px",
                    }}
                  >
                    {isExtractingRef ? "提取中..." : "提取参考音频"}
                  </button>
                )}
              </div>

              {/* 展开/收起箭头 */}
              <div
                style={{
                  color: "#888",
                  fontSize: "12px",
                  transform: expandedSpeakers.has(speaker.id) ? "rotate(180deg)" : "rotate(0deg)",
                  transition: "transform 0.2s",
                }}
              >
                ▼
              </div>
            </div>

            {/* 展开内容 */}
            {expandedSpeakers.has(speaker.id) && (
              <div
                style={{
                  padding: "12px",
                  borderTop: "1px solid #333",
                  backgroundColor: "#1e1e22",
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "12px",
                  }}
                >
                  {/* 引擎选择 */}
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        color: "#888",
                        marginBottom: "6px",
                      }}
                    >
                      TTS 引擎
                    </label>
                    <select
                      value={speaker.assignedEngine || "edge"}
                      onChange={(e) => handleEngineChange(speaker.id, e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px",
                        backgroundColor: "#252529",
                        color: "#fff",
                        border: "1px solid #333",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      {ENGINE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 声音选择 */}
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        color: "#888",
                        marginBottom: "6px",
                      }}
                    >
                      声音
                    </label>
                    <select
                      value={speaker.assignedVoice || ""}
                      onChange={(e) => handleVoiceChange(speaker.id, e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px",
                        backgroundColor: "#252529",
                        color: "#fff",
                        border: "1px solid #333",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      {(
                        VOICE_OPTIONS[
                          (speaker.assignedEngine || "edge") as keyof typeof VOICE_OPTIONS
                        ]?.en || []
                      ).map((voice) => (
                        <option key={voice} value={voice}>
                          {voice}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 参考音频信息 */}
                {speaker.refAudioPath && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "8px",
                      backgroundColor: "#252529",
                      borderRadius: "4px",
                      fontSize: "12px",
                      color: "#888",
                    }}
                  >
                    参考音频: {speaker.refAudioPath} (
                    {speaker.refAudioDuration
                      ? `${speaker.refAudioDuration.toFixed(1)}秒`
                      : "未知时长"}
                    )
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

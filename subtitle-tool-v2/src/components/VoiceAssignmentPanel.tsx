/**
 * 声音分配面板
 * 支持手动为每条字幕分配不同声音
 */

import { useState, useMemo } from "react";
import { SubtitleSegment } from "../types";

interface VoiceAssignmentPanelProps {
  subtitles: SubtitleSegment[];
  onSubtitlesChange: (subtitles: SubtitleSegment[]) => void;
  engine: "edge" | "piper" | "gptsovits" | "minimax" | "mms";
  language: "en" | "tl" | "ja" | "zh";
}

const VOICES = {
  edge: {
    en: [
      { value: "en-US-AriaNeural", label: "Aria", gender: "female" },
      { value: "en-US-JennyNeural", label: "Jenny", gender: "female" },
      { value: "en-US-GuyNeural", label: "Guy", gender: "male" },
      { value: "en-US-SaraNeural", label: "Sara", gender: "female" },
      { value: "en-US-MichelleNeural", label: "Michelle", gender: "female" },
      { value: "en-GB-SoniaNeural", label: "Sonia", gender: "female" },
      { value: "en-GB-RyanNeural", label: "Ryan", gender: "male" },
      { value: "en-AU-NatashaNeural", label: "Natasha", gender: "female" },
    ],
    zh: [
      { value: "zh-CN-XiaoxiaoNeural", label: "晓晓", gender: "female" },
      { value: "zh-CN-YunxiNeural", label: "云希", gender: "male" },
    ],
    fil: [
      { value: "fil-PH-AngeloNeural", label: "Angelo", gender: "male" },
      { value: "fil-PH-BlessicaNeural", label: "Blessica", gender: "female" },
    ],
    ja: [
      { value: "ja-JP-NanamiNeural", label: "Nanami", gender: "female" },
      { value: "ja-JP-KeitaNeural", label: "Keita", gender: "male" },
    ],
  },
  piper: {
    en: [
      { value: "en_US-lessac-high", label: "Lessac (HQ)", gender: "female" },
      { value: "en_US-lessac-medium", label: "Lessac", gender: "female" },
      { value: "en_US-amy-medium", label: "Amy", gender: "female" },
      { value: "en_US-joe-medium", label: "Joe", gender: "male" },
    ],
    zh: [
      { value: "zh_CN-xiao_ya-medium", label: "小雅", gender: "female" },
      { value: "zh_CN-chaowen-medium", label: "超文", gender: "male" },
    ],
    fil: [],
    ja: [],
  },
  gptsovits: {
    en: [
      { value: "fulina", label: "芙宁娜 (Goddess)", gender: "female" },
      { value: "hutao", label: "胡桃 (Funeral)", gender: "female" },
      { value: "narrator", label: "旁白 (Narrator)", gender: "male" },
    ],
    zh: [
      { value: "fulina", label: "芙宁娜", gender: "female" },
      { value: "hutao", label: "胡桃", gender: "female" },
      { value: "narrator", label: "旁白", gender: "male" },
    ],
    fil: [{ value: "narrator", label: "旁白 (默认)", gender: "male" }],
    ja: [{ value: "ja_default", label: "日语默认", gender: "female" }],
  },
  minimax: {
    en: [
      { value: "Aiden", label: "Aiden (Male)", gender: "male" },
      { value: "Emily", label: "Emily (Female)", gender: "female" },
    ],
    zh: [
      { value: "Aiden", label: "Aiden (男声)", gender: "male" },
      { value: "Emily", label: "Emily (女声)", gender: "female" },
    ],
    fil: [{ value: "Aiden", label: "Aiden (默认)", gender: "male" }],
    ja: [{ value: "Aiden", label: "Aiden (默认)", gender: "male" }],
  },
  mms: {
    en: [{ value: "eng", label: "English (MMS)", gender: "neutral" }],
    zh: [{ value: "zho", label: "中文 (MMS)", gender: "neutral" }],
    fil: [{ value: "tgl", label: "Tagalog (MMS)", gender: "neutral" }],
    ja: [{ value: "jpn", label: "日本語 (MMS)", gender: "neutral" }],
  },
};

// 颜色映射，用于区分不同声音
const VOICE_COLORS = [
  "#4a90d9",
  "#e74c3c",
  "#2ecc71",
  "#f39c12",
  "#9b59b6",
  "#1abc9c",
  "#e67e22",
  "#34495e",
  "#16a085",
  "#c0392b",
];

export function VoiceAssignmentPanel({
  subtitles,
  onSubtitlesChange,
  engine,
  language,
}: VoiceAssignmentPanelProps) {
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [bulkVoice, setBulkVoice] = useState<string>("");

  const availableVoices = useMemo(() => {
    const langKey =
      language === "tl" ? "fil" : language === "ja" ? "ja" : language === "zh" ? "zh" : "en";
    const engineVoices = VOICES[engine as keyof typeof VOICES];
    return engineVoices?.[langKey as keyof typeof engineVoices] || [];
  }, [engine, language]);

  // 统计每个声音的使用情况
  const voiceStats = useMemo(() => {
    const stats: Record<string, number> = {};
    subtitles.forEach((sub) => {
      const voice = sub.voice || availableVoices[0]?.value || "";
      stats[voice] = (stats[voice] || 0) + 1;
    });
    return stats;
  }, [subtitles, availableVoices]);

  // 获取声音对应的颜色
  const getVoiceColor = (voice: string) => {
    const voiceIndex = availableVoices.findIndex((v) => v.value === voice);
    return VOICE_COLORS[voiceIndex % VOICE_COLORS.length];
  };

  // 单条字幕声音变更
  const handleVoiceChange = (index: number, voice: string) => {
    const newSubtitles = [...subtitles];
    newSubtitles[index] = { ...newSubtitles[index], voice };
    onSubtitlesChange(newSubtitles);
  };

  // 批量分配声音
  const handleBulkAssign = () => {
    if (!bulkVoice || selectedIndices.size === 0) return;

    const newSubtitles = subtitles.map((sub, index) =>
      selectedIndices.has(index) ? { ...sub, voice: bulkVoice } : sub,
    );
    onSubtitlesChange(newSubtitles);
    setSelectedIndices(new Set());
  };

  // 自动分配声音（按顺序循环分配）
  const handleAutoAssign = () => {
    if (availableVoices.length === 0) return;

    const newSubtitles = subtitles.map((sub, index) => ({
      ...sub,
      voice: availableVoices[index % availableVoices.length].value,
    }));
    onSubtitlesChange(newSubtitles);
  };

  // 切换选择状态
  const toggleSelection = (index: number) => {
    const newSelected = new Set(selectedIndices);
    if (newSelected.has(index)) {
      newSelected.delete(index);
    } else {
      newSelected.add(index);
    }
    setSelectedIndices(newSelected);
  };

  // 全选/取消全选
  const toggleSelectAll = () => {
    if (selectedIndices.size === subtitles.length) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(subtitles.map((_, i) => i)));
    }
  };

  if (subtitles.length === 0) {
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
        暂无字幕数据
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
      }}
    >
      <h3
        style={{
          fontSize: "14px",
          fontWeight: "600",
          color: "#ffffff",
          marginBottom: "12px",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        🎭 声音分配 ({subtitles.length} 条字幕)
      </h3>

      {/* 统计信息 */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "12px",
          padding: "8px",
          backgroundColor: "#2a2a2e",
          borderRadius: "8px",
        }}
      >
        {availableVoices.map((voice, index) => {
          const count = voiceStats[voice.value] || 0;
          return (
            <div
              key={voice.value}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                padding: "4px 8px",
                backgroundColor: VOICE_COLORS[index % VOICE_COLORS.length] + "20",
                borderRadius: "4px",
                fontSize: "11px",
                color: VOICE_COLORS[index % VOICE_COLORS.length],
              }}
            >
              <span
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  backgroundColor: VOICE_COLORS[index % VOICE_COLORS.length],
                }}
              />
              {voice.label}: {count}
            </div>
          );
        })}
      </div>

      {/* 批量操作 */}
      <div
        style={{
          display: "flex",
          gap: "8px",
          marginBottom: "12px",
          padding: "12px",
          backgroundColor: "#2a2a2e",
          borderRadius: "8px",
        }}
      >
        <button
          onClick={toggleSelectAll}
          style={{
            padding: "6px 12px",
            backgroundColor: "#3a3a3e",
            color: "#d4d4d8",
            border: "none",
            borderRadius: "6px",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          {selectedIndices.size === subtitles.length ? "取消全选" : "全选"}({selectedIndices.size})
        </button>

        <select
          value={bulkVoice}
          onChange={(e) => setBulkVoice(e.target.value)}
          style={{
            flex: 1,
            padding: "6px",
            backgroundColor: "#1a1a1e",
            color: "#d4d4d8",
            border: "1px solid #3a3a3e",
            borderRadius: "6px",
            fontSize: "12px",
          }}
        >
          <option value="">选择声音...</option>
          {availableVoices.map((voice) => (
            <option key={voice.value} value={voice.value}>
              {voice.label} ({voice.gender === "male" ? "男" : "女"})
            </option>
          ))}
        </select>

        <button
          onClick={handleBulkAssign}
          disabled={!bulkVoice || selectedIndices.size === 0}
          style={{
            padding: "6px 12px",
            backgroundColor: bulkVoice && selectedIndices.size > 0 ? "#4a90d9" : "#666",
            color: "white",
            border: "none",
            borderRadius: "6px",
            fontSize: "12px",
            cursor: bulkVoice && selectedIndices.size > 0 ? "pointer" : "not-allowed",
          }}
        >
          批量分配
        </button>

        <button
          onClick={handleAutoAssign}
          style={{
            padding: "6px 12px",
            backgroundColor: "#2ecc71",
            color: "white",
            border: "none",
            borderRadius: "6px",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          自动分配
        </button>
      </div>

      {/* 字幕列表 */}
      <div
        style={{
          maxHeight: "300px",
          overflowY: "auto",
          borderRadius: "8px",
          border: "1px solid #2a2a2e",
        }}
      >
        {subtitles.map((subtitle, index) => {
          const voice = subtitle.voice || availableVoices[0]?.value || "";
          const voiceColor = getVoiceColor(voice);
          const isSelected = selectedIndices.has(index);

          return (
            <div
              key={subtitle.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 12px",
                borderBottom: index < subtitles.length - 1 ? "1px solid #2a2a2e" : "none",
                backgroundColor: isSelected ? "rgba(74, 144, 217, 0.1)" : "transparent",
              }}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleSelection(index)}
                style={{ cursor: "pointer" }}
              />

              <span
                style={{
                  fontSize: "11px",
                  color: "#666",
                  minWidth: "50px",
                }}
              >
                #{index + 1}
              </span>

              <span
                style={{
                  fontSize: "11px",
                  color: "#666",
                  minWidth: "60px",
                }}
              >
                {Math.floor(subtitle.startTime)}s
              </span>

              {subtitle.speakerId !== undefined && (
                <span
                  style={{
                    fontSize: "10px",
                    color: "#1abc9c",
                    backgroundColor: "rgba(26, 188, 156, 0.1)",
                    padding: "2px 6px",
                    borderRadius: "10px",
                    minWidth: "60px",
                    textAlign: "center",
                  }}
                >
                  说话人 {subtitle.speakerId}
                </span>
              )}

              <span
                style={{
                  fontSize: "12px",
                  color: "#d4d4d8",
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {subtitle.translatedText || subtitle.sourceText}
              </span>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "50%",
                    backgroundColor: voiceColor,
                  }}
                />

                <select
                  value={voice}
                  onChange={(e) => handleVoiceChange(index, e.target.value)}
                  style={{
                    padding: "4px 8px",
                    backgroundColor: "#2a2a2e",
                    color: "#d4d4d8",
                    border: "1px solid #3a3a3e",
                    borderRadius: "4px",
                    fontSize: "11px",
                    minWidth: "100px",
                  }}
                >
                  {availableVoices.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: "12px",
          fontSize: "11px",
          color: "#666",
          textAlign: "center",
        }}
      >
        提示：选择多条字幕后点击"批量分配"可统一设置声音
      </div>
    </div>
  );
}

export default VoiceAssignmentPanel;

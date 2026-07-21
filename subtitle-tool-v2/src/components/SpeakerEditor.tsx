/**
 * Speaker Editor
 * 说话人编辑器：手动修正 speaker 分配、合并说话人
 */

import { useState, useMemo } from "react";
import { SubtitleSegment } from "../types";

interface SpeakerEditorProps {
  subtitles: SubtitleSegment[];
  onSubtitlesChange: (subtitles: SubtitleSegment[]) => void;
  speakers: Array<{
    id: number;
    label: string;
    original_label: string;
  }>;
  onSpeakerMerge?: (sourceSpeakerId: number, targetSpeakerId: number) => void;
}

export function SpeakerEditor({
  subtitles,
  onSubtitlesChange,
  speakers,
  onSpeakerMerge,
}: SpeakerEditorProps) {
  const [selectedSubtitleIds, setSelectedSubtitleIds] = useState<Set<string>>(new Set());
  const [targetSpeakerId, setTargetSpeakerId] = useState<number | null>(null);
  const [showMergeConfirm, setShowMergeConfirm] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState<number | null>(null);

  // 统计每个 speaker 的字幕数量
  const speakerStats = useMemo(() => {
    const stats: Record<number, number> = {};
    speakers.forEach((spk) => {
      stats[spk.id] = subtitles.filter((sub) => sub.speakerId === spk.id).length;
    });
    return stats;
  }, [subtitles, speakers]);

  // 处理字幕选择
  const handleSubtitleSelect = (subtitleId: string) => {
    const newSelected = new Set(selectedSubtitleIds);
    if (newSelected.has(subtitleId)) {
      newSelected.delete(subtitleId);
    } else {
      newSelected.add(subtitleId);
    }
    setSelectedSubtitleIds(newSelected);
  };

  // 批量修改选中字幕的 speaker
  const handleBatchSpeakerChange = () => {
    if (targetSpeakerId === null || selectedSubtitleIds.size === 0) return;

    const newSubtitles = subtitles.map((sub) =>
      selectedSubtitleIds.has(sub.id) ? { ...sub, speakerId: targetSpeakerId } : sub,
    );
    onSubtitlesChange(newSubtitles);
    setSelectedSubtitleIds(new Set());
    setTargetSpeakerId(null);
  };

  // 开始合并说话人
  const handleStartMerge = (sourceSpeakerId: number) => {
    setMergeSourceId(sourceSpeakerId);
    setShowMergeConfirm(true);
  };

  // 确认合并说话人
  const handleConfirmMerge = () => {
    if (mergeSourceId === null || targetSpeakerId === null) return;

    // 将 source 的所有字幕转移到 target
    const newSubtitles = subtitles.map((sub) =>
      sub.speakerId === mergeSourceId ? { ...sub, speakerId: targetSpeakerId } : sub,
    );
    onSubtitlesChange(newSubtitles);
    onSpeakerMerge?.(mergeSourceId, targetSpeakerId);

    setShowMergeConfirm(false);
    setMergeSourceId(null);
    setTargetSpeakerId(null);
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

  // 按 speaker 分组显示字幕
  const subtitlesBySpeaker = useMemo(() => {
    const grouped: Record<number, SubtitleSegment[]> = {};
    speakers.forEach((spk) => {
      grouped[spk.id] = subtitles.filter((sub) => sub.speakerId === spk.id);
    });
    return grouped;
  }, [subtitles, speakers]);

  if (speakers.length === 0) {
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
        说话人分配修正
      </h3>

      {/* 批量操作栏 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "12px",
          backgroundColor: "#252529",
          borderRadius: "8px",
          marginBottom: "16px",
        }}
      >
        <span style={{ fontSize: "12px", color: "#888" }}>
          已选择 {selectedSubtitleIds.size} 条字幕
        </span>

        <select
          value={targetSpeakerId ?? ""}
          onChange={(e) => setTargetSpeakerId(e.target.value ? Number(e.target.value) : null)}
          style={{
            padding: "8px 12px",
            backgroundColor: "#1a1a1e",
            color: "#fff",
            border: "1px solid #333",
            borderRadius: "4px",
            cursor: "pointer",
            minWidth: "150px",
          }}
        >
          <option value="">选择目标说话人</option>
          {speakers.map((spk) => (
            <option key={spk.id} value={spk.id}>
              {spk.label}
            </option>
          ))}
        </select>

        <button
          onClick={handleBatchSpeakerChange}
          disabled={selectedSubtitleIds.size === 0 || targetSpeakerId === null}
          style={{
            padding: "8px 16px",
            backgroundColor:
              selectedSubtitleIds.size > 0 && targetSpeakerId !== null ? "#4a90d9" : "#666",
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor:
              selectedSubtitleIds.size > 0 && targetSpeakerId !== null ? "pointer" : "not-allowed",
            fontSize: "12px",
          }}
        >
          批量修改
        </button>

        {selectedSubtitleIds.size > 0 && (
          <button
            onClick={() => setSelectedSubtitleIds(new Set())}
            style={{
              padding: "8px 16px",
              backgroundColor: "#333",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "12px",
            }}
          >
            清除选择
          </button>
        )}
      </div>

      {/* 说话人列表 */}
      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {speakers.map((speaker, spkIndex) => (
          <div
            key={speaker.id}
            style={{
              backgroundColor: "#252529",
              borderRadius: "8px",
              border: `2px solid ${SPEAKER_COLORS[spkIndex % SPEAKER_COLORS.length]}30`,
              overflow: "hidden",
            }}
          >
            {/* Speaker 头部 */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px",
                backgroundColor: "#2a2a2e",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                {/* 颜色指示条 */}
                <div
                  style={{
                    width: "4px",
                    height: "32px",
                    backgroundColor: SPEAKER_COLORS[spkIndex % SPEAKER_COLORS.length],
                    borderRadius: "2px",
                  }}
                />
                <div>
                  <div style={{ fontWeight: "600", color: "#ffffff" }}>{speaker.label}</div>
                  <div style={{ fontSize: "12px", color: "#888" }}>
                    {speaker.original_label} · {speakerStats[speaker.id] || 0} 条字幕
                  </div>
                </div>
              </div>

              {/* 合并按钮 */}
              {speakers.length > 1 && (
                <button
                  onClick={() => handleStartMerge(speaker.id)}
                  style={{
                    padding: "6px 12px",
                    backgroundColor: "#e74c3c",
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer",
                    fontSize: "12px",
                  }}
                >
                  合并到其他
                </button>
              )}
            </div>

            {/* 该说话人的字幕列表 */}
            <div
              style={{
                maxHeight: "200px",
                overflowY: "auto",
              }}
            >
              {subtitlesBySpeaker[speaker.id]?.map((sub) => (
                <div
                  key={sub.id}
                  onClick={() => handleSubtitleSelect(sub.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    padding: "8px 12px",
                    borderBottom: "1px solid #333",
                    cursor: "pointer",
                    backgroundColor: selectedSubtitleIds.has(sub.id)
                      ? `${SPEAKER_COLORS[spkIndex % SPEAKER_COLORS.length]}30`
                      : "transparent",
                  }}
                >
                  {/* 选择框 */}
                  <div
                    style={{
                      width: "18px",
                      height: "18px",
                      borderRadius: "3px",
                      border: `2px solid ${SPEAKER_COLORS[spkIndex % SPEAKER_COLORS.length]}`,
                      backgroundColor: selectedSubtitleIds.has(sub.id)
                        ? SPEAKER_COLORS[spkIndex % SPEAKER_COLORS.length]
                        : "transparent",
                      marginRight: "12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {selectedSubtitleIds.has(sub.id) && (
                      <span style={{ color: "#fff", fontSize: "12px" }}>✓</span>
                    )}
                  </div>

                  {/* 字幕信息 */}
                  <div style={{ flex: 1, overflow: "hidden" }}>
                    <div
                      style={{
                        fontSize: "13px",
                        color: "#d4d4d8",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {sub.translatedText || sub.sourceText}
                    </div>
                    <div style={{ fontSize: "11px", color: "#666" }}>
                      {formatTime(sub.startTime)} → {formatTime(sub.endTime)}
                    </div>
                  </div>
                </div>
              ))}

              {(!subtitlesBySpeaker[speaker.id] || subtitlesBySpeaker[speaker.id].length === 0) && (
                <div
                  style={{
                    padding: "16px",
                    textAlign: "center",
                    color: "#666",
                    fontSize: "12px",
                  }}
                >
                  暂无字幕
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 合并确认对话框 */}
      {showMergeConfirm && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              backgroundColor: "#1a1a1e",
              borderRadius: "12px",
              padding: "24px",
              maxWidth: "400px",
              width: "90%",
            }}
          >
            <h4 style={{ color: "#ffffff", marginBottom: "16px" }}>合并说话人</h4>
            <p style={{ color: "#888", marginBottom: "16px", fontSize: "13px" }}>
              将说话人 A 的所有字幕合并到说话人 B。合并后，说话人 A 将不再存在。
            </p>

            <div style={{ marginBottom: "16px" }}>
              <label
                style={{ display: "block", fontSize: "12px", color: "#888", marginBottom: "6px" }}
              >
                源说话人
              </label>
              <select
                value={mergeSourceId ?? ""}
                disabled
                style={{
                  width: "100%",
                  padding: "8px",
                  backgroundColor: "#252529",
                  color: "#fff",
                  border: "1px solid #333",
                  borderRadius: "4px",
                }}
              >
                {speakers
                  .filter((spk) => spk.id === mergeSourceId)
                  .map((spk) => (
                    <option key={spk.id} value={spk.id}>
                      {spk.label}
                    </option>
                  ))}
              </select>
            </div>

            <div style={{ marginBottom: "24px" }}>
              <label
                style={{ display: "block", fontSize: "12px", color: "#888", marginBottom: "6px" }}
              >
                目标说话人
              </label>
              <select
                value={targetSpeakerId ?? ""}
                onChange={(e) => setTargetSpeakerId(e.target.value ? Number(e.target.value) : null)}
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
                <option value="">选择目标说话人</option>
                {speakers
                  .filter((spk) => spk.id !== mergeSourceId)
                  .map((spk) => (
                    <option key={spk.id} value={spk.id}>
                      {spk.label}
                    </option>
                  ))}
              </select>
            </div>

            <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
              <button
                onClick={() => {
                  setShowMergeConfirm(false);
                  setMergeSourceId(null);
                  setTargetSpeakerId(null);
                }}
                style={{
                  padding: "8px 16px",
                  backgroundColor: "#333",
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontSize: "13px",
                }}
              >
                取消
              </button>
              <button
                onClick={handleConfirmMerge}
                disabled={targetSpeakerId === null}
                style={{
                  padding: "8px 16px",
                  backgroundColor: targetSpeakerId !== null ? "#e74c3c" : "#666",
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: targetSpeakerId !== null ? "pointer" : "not-allowed",
                  fontSize: "13px",
                }}
              >
                确认合并
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms.toString().padStart(3, "0")}`;
}

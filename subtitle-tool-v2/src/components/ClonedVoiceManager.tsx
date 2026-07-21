/**
 * 克隆声音管理面板
 * 展示、预览、删除、重命名已克隆的声音
 */

import { useState, useEffect } from "react";
import { ttsService } from "../services/ttsService";
import { ClonedVoiceInfo } from "../types";

interface ClonedVoiceManagerProps {
  onVoiceSelect?: (voiceId: string) => void;
  selectedVoiceId?: string | null;
}

export function ClonedVoiceManager({ onVoiceSelect, selectedVoiceId }: ClonedVoiceManagerProps) {
  const [clonedVoices, setClonedVoices] = useState<ClonedVoiceInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [editingVoiceId, setEditingVoiceId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  /**
   * 加载克隆声音列表
   */
  const loadClonedVoices = async () => {
    setIsLoading(true);
    try {
      const voices = await ttsService.getClonedVoices();
      setClonedVoices(voices);
    } catch (error) {
      console.error("[ClonedVoiceManager] 加载克隆声音失败:", error);
      alert("加载克隆声音失败：" + (error instanceof Error ? error.message : "未知错误"));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadClonedVoices();
  }, []);

  /**
   * 预览克隆声音
   * @param voiceId 克隆声音ID
   */
  const handlePreview = async (voiceId: string) => {
    if (previewingVoiceId === voiceId) {
      // 如果正在播放同一个声音，则停止
      setPreviewingVoiceId(null);
      return;
    }

    setPreviewingVoiceId(voiceId);
    try {
      const result = await ttsService.previewClonedVoice(voiceId);
      const audio = new Audio(`data:audio/wav;base64,${result.audio_base64}`);
      audio.onended = () => setPreviewingVoiceId(null);
      audio.onerror = () => {
        console.error("[ClonedVoiceManager] 音频播放失败");
        setPreviewingVoiceId(null);
      };
      await audio.play();
    } catch (error) {
      console.error("[ClonedVoiceManager] 预览失败:", error);
      alert("预览失败：" + (error instanceof Error ? error.message : "未知错误"));
      setPreviewingVoiceId(null);
    }
  };

  /**
   * 开始重命名
   * @param voice 克隆声音信息
   */
  const startRename = (voice: ClonedVoiceInfo) => {
    setEditingVoiceId(voice.voice_id);
    setEditName(voice.voice_name);
  };

  /**
   * 确认重命名
   * @param voiceId 克隆声音ID
   */
  const confirmRename = async (voiceId: string) => {
    if (!editName.trim()) {
      alert("声音名称不能为空");
      return;
    }

    try {
      const updated = await ttsService.renameClonedVoice(voiceId, editName.trim());
      setClonedVoices((prev) => prev.map((v) => (v.voice_id === voiceId ? updated : v)));
      setEditingVoiceId(null);
      setEditName("");
    } catch (error) {
      console.error("[ClonedVoiceManager] 重命名失败:", error);
      alert("重命名失败：" + (error instanceof Error ? error.message : "未知错误"));
    }
  };

  /**
   * 取消重命名
   */
  const cancelRename = () => {
    setEditingVoiceId(null);
    setEditName("");
  };

  /**
   * 删除克隆声音
   * @param voiceId 克隆声音ID
   * @param voiceName 声音名称（用于确认提示）
   */
  const handleDelete = async (voiceId: string, voiceName: string) => {
    const confirmed = confirm(`确定要删除克隆声音「${voiceName}」吗？此操作不可恢复。`);
    if (!confirmed) return;

    try {
      await ttsService.deleteClonedVoice(voiceId);
      setClonedVoices((prev) => prev.filter((v) => v.voice_id !== voiceId));
    } catch (error) {
      console.error("[ClonedVoiceManager] 删除失败:", error);
      alert("删除失败：" + (error instanceof Error ? error.message : "未知错误"));
    }
  };

  /**
   * 格式化日期时间
   * @param dateStr ISO 日期字符串
   */
  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleString("zh-CN");
    } catch {
      return dateStr;
    }
  };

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
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "12px",
        }}
      >
        <h3
          style={{
            fontSize: "14px",
            fontWeight: "600",
            color: "#ffffff",
            margin: 0,
          }}
        >
          🎙️ 已克隆的声音
        </h3>
        <button
          onClick={loadClonedVoices}
          disabled={isLoading}
          style={{
            padding: "4px 10px",
            fontSize: "11px",
            backgroundColor: "#2a2a2e",
            color: "#d4d4d8",
            border: "1px solid #3a3a3e",
            borderRadius: "6px",
            cursor: isLoading ? "not-allowed" : "pointer",
            opacity: isLoading ? 0.6 : 1,
          }}
        >
          {isLoading ? "🔄" : "↻"} 刷新
        </button>
      </div>

      {isLoading && clonedVoices.length === 0 ? (
        <div
          style={{
            padding: "24px",
            textAlign: "center",
            fontSize: "12px",
            color: "#666",
          }}
        >
          正在加载...
        </div>
      ) : clonedVoices.length === 0 ? (
        <div
          style={{
            padding: "24px",
            textAlign: "center",
            fontSize: "12px",
            color: "#666",
          }}
        >
          暂无克隆的声音
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          {clonedVoices.map((voice) => (
            <div
              key={voice.voice_id}
              style={{
                padding: "10px 12px",
                backgroundColor:
                  selectedVoiceId === voice.voice_id ? "rgba(46, 204, 113, 0.1)" : "#2a2a2e",
                border: `1px solid ${selectedVoiceId === voice.voice_id ? "rgba(46, 204, 113, 0.3)" : "#3a3a3e"}`,
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              {/* 声音信息 */}
              <div style={{ flex: 1, minWidth: 0 }}>
                {editingVoiceId === voice.voice_id ? (
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") confirmRename(voice.voice_id);
                        if (e.key === "Escape") cancelRename();
                      }}
                      autoFocus
                      style={{
                        flex: 1,
                        padding: "4px 8px",
                        backgroundColor: "#1a1a1e",
                        color: "#d4d4d8",
                        border: "1px solid #4a90d9",
                        borderRadius: "4px",
                        fontSize: "12px",
                      }}
                    />
                    <button
                      onClick={() => confirmRename(voice.voice_id)}
                      style={{
                        padding: "4px 8px",
                        fontSize: "11px",
                        backgroundColor: "#2ecc71",
                        color: "white",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      ✓
                    </button>
                    <button
                      onClick={cancelRename}
                      style={{
                        padding: "4px 8px",
                        fontSize: "11px",
                        backgroundColor: "#444",
                        color: "#999",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        fontSize: "13px",
                        color: "#ffffff",
                        fontWeight: "500",
                        marginBottom: "2px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {voice.voice_name}
                    </div>
                    <div
                      style={{
                        fontSize: "11px",
                        color: "#888",
                        display: "flex",
                        gap: "8px",
                      }}
                    >
                      <span>语言: {voice.prompt_lang}</span>
                      <span>创建于: {formatDate(voice.created_at)}</span>
                      {voice.duration !== undefined && (
                        <span>时长: {voice.duration.toFixed(1)}s</span>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* 操作按钮 */}
              {editingVoiceId !== voice.voice_id && (
                <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                  {/* 预览按钮 */}
                  <button
                    onClick={() => handlePreview(voice.voice_id)}
                    title="预览"
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      backgroundColor: previewingVoiceId === voice.voice_id ? "#e74c3c" : "#3a3a3e",
                      color: "white",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                    }}
                  >
                    {previewingVoiceId === voice.voice_id ? "⏹" : "▶"}
                  </button>

                  {/* 重命名按钮 */}
                  <button
                    onClick={() => startRename(voice)}
                    title="重命名"
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      backgroundColor: "#3a3a3e",
                      color: "#d4d4d8",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                    }}
                  >
                    ✏️
                  </button>

                  {/* 删除按钮 */}
                  <button
                    onClick={() => handleDelete(voice.voice_id, voice.voice_name)}
                    title="删除"
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      backgroundColor: "#3a3a3e",
                      color: "#e74c3c",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                    }}
                  >
                    🗑️
                  </button>

                  {/* 选择按钮 */}
                  {onVoiceSelect && (
                    <button
                      onClick={() => onVoiceSelect(voice.voice_id)}
                      title="选择此声音"
                      style={{
                        padding: "4px 8px",
                        fontSize: "12px",
                        backgroundColor: selectedVoiceId === voice.voice_id ? "#2ecc71" : "#3a3a3e",
                        color: "white",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                      }}
                    >
                      {selectedVoiceId === voice.voice_id ? "✓" : "选择"}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default ClonedVoiceManager;

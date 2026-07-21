import { SubtitleSegment } from "../types";
import { useSubtitleEditor } from "../hooks/useSubtitleEditor";
import { useUndoRedo } from "../hooks/useUndoRedo";
import { useRef, useEffect, useCallback } from "react";

interface SubtitleEditorProps {
  subtitles: SubtitleSegment[];
  currentTime: number;
  onSubtitlesChange: (subtitles: SubtitleSegment[]) => void;
  onSeek?: (time: number) => void;
  showFindBar?: boolean;
  onFindBarClose?: () => void;
}

export function SubtitleEditor({
  subtitles,
  currentTime,
  onSubtitlesChange,
  onSeek,
  showFindBar,
  onFindBarClose,
}: SubtitleEditorProps) {
  const undoRedo = useUndoRedo<SubtitleSegment[]>();
  const initialized = useRef(false);

  const wrappedOnSubtitlesChange = useCallback(
    (newSubtitles: SubtitleSegment[]) => {
      undoRedo.push(newSubtitles);
      onSubtitlesChange(newSubtitles);
    },
    [undoRedo, onSubtitlesChange],
  );

  const editor = useSubtitleEditor(subtitles, wrappedOnSubtitlesChange);
  const listRef = useRef<HTMLDivElement>(null);
  const lastScrolledId = useRef<string | null>(null);

  useEffect(() => {
    if (!initialized.current) {
      undoRedo.push(subtitles);
      initialized.current = true;
    }
  }, [subtitles, undoRedo]);

  const handleUndo = useCallback(() => {
    const prev = undoRedo.undo();
    if (prev !== null) {
      onSubtitlesChange(prev);
    }
  }, [undoRedo, onSubtitlesChange]);

  const handleRedo = useCallback(() => {
    const next = undoRedo.redo();
    if (next !== null) {
      onSubtitlesChange(next);
    }
  }, [undoRedo, onSubtitlesChange]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "z") {
          e.preventDefault();
          handleUndo();
        } else if (e.key === "y") {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleUndo, handleRedo]);

  const formatTimeDisplay = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handleImportSRT = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      try {
        const parsedSubtitles = parseSRT(content);
        if (parsedSubtitles.length > 0) {
          const mergedSubtitles = [...subtitles, ...parsedSubtitles];
          mergedSubtitles.sort((a, b) => a.startTime - b.startTime);
          wrappedOnSubtitlesChange(mergedSubtitles);
          alert(`成功导入 ${parsedSubtitles.length} 条字幕`);
        }
      } catch {
        alert("SRT文件解析失败");
      }
    };
    reader.readAsText(file, "UTF-8");
    event.target.value = "";
  };

  const parseSRT = (content: string): SubtitleSegment[] => {
    const lines = content.split(/\r?\n/);
    const subtitles: SubtitleSegment[] = [];
    let i = 0;

    while (i < lines.length) {
      while (i < lines.length && lines[i].trim() === "") i++;
      if (i >= lines.length) break;

      i++;

      if (i < lines.length) {
        const timeMatch = lines[i].match(
          /(\d{2}):(\d{2}):(\d{2}),(\d{3}) --> (\d{2}):(\d{2}):(\d{2}),(\d{3})/,
        );
        if (timeMatch) {
          const startTime =
            parseInt(timeMatch[1]) * 3600 +
            parseInt(timeMatch[2]) * 60 +
            parseInt(timeMatch[3]) +
            parseInt(timeMatch[4]) / 1000;
          const endTime =
            parseInt(timeMatch[5]) * 3600 +
            parseInt(timeMatch[6]) * 60 +
            parseInt(timeMatch[7]) +
            parseInt(timeMatch[8]) / 1000;

          i++;
          const textLines: string[] = [];
          while (i < lines.length && lines[i].trim() !== "") {
            textLines.push(lines[i]);
            i++;
          }

          subtitles.push({
            id: `imported-${Date.now()}-${subtitles.length}`,
            startTime,
            endTime,
            sourceText: textLines.join("\n"),
            translatedText: "",
          });
        } else {
          i++;
        }
      }
    }

    return subtitles;
  };

  // 自动滚动到当前字幕
  useEffect(() => {
    const currentSub = subtitles.find(
      (sub) => currentTime >= sub.startTime && currentTime <= sub.endTime,
    );
    if (currentSub && currentSub.id !== lastScrolledId.current) {
      lastScrolledId.current = currentSub.id;
      setTimeout(() => {
        const el = document.getElementById(`sub-item-${currentSub.id}`);
        el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 50);
    }
  }, [currentTime, subtitles]);

  return (
    <div
      style={{
        backgroundColor: "#0d0d0f",
        borderRadius: "8px",
        padding: "16px",
        maxHeight: "300px",
        overflowY: "auto",
      }}
      ref={listRef}
    >
      {showFindBar && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            marginBottom: "8px",
            padding: "6px 10px",
            backgroundColor: "#1a1a1e",
            borderRadius: "6px",
            border: "1px solid #3a3a3e",
          }}
        >
          <span style={{ fontSize: "12px", color: "#71717a" }}>🔍</span>
          <input
            type="text"
            placeholder="搜索字幕..."
            autoFocus
            style={{
              flex: 1,
              backgroundColor: "transparent",
              border: "none",
              color: "#d4d4d8",
              fontSize: "12px",
              outline: "none",
            }}
          />
          <button
            onClick={onFindBarClose}
            style={{
              backgroundColor: "transparent",
              border: "none",
              color: "#71717a",
              cursor: "pointer",
              fontSize: "14px",
            }}
          >
            ✕
          </button>
        </div>
      )}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "12px",
        }}
      >
        <span style={{ fontSize: "12px", color: "#71717a" }}>共 {subtitles.length} 条字幕</span>
        <div style={{ display: "flex", gap: "8px" }}>
          <input
            type="file"
            id="import-srt"
            accept=".srt"
            style={{ display: "none" }}
            onChange={handleImportSRT}
          />
          <label
            htmlFor="import-srt"
            style={{
              ...buttonSecondaryStyle,
              padding: "6px 12px",
              fontSize: "12px",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            📥 导入 SRT
          </label>
          <button
            onClick={() => editor.insertSubtitle(currentTime)}
            style={{
              ...buttonSecondaryStyle,
              padding: "6px 12px",
              fontSize: "12px",
            }}
          >
            ➕ 插入字幕
          </button>
        </div>
      </div>
      {subtitles.length === 0 ? (
        <p style={{ fontSize: "13px", color: "#71717a", textAlign: "center", padding: "24px" }}>
          暂无字幕，请先转写
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {subtitles.map((sub, index) => {
            const isEditing = editor.editingId === sub.id;
            const isCurrent = currentTime >= sub.startTime && currentTime <= sub.endTime;

            return (
              <div
                key={sub.id}
                id={`sub-item-${sub.id}`}
                style={{
                  backgroundColor: isCurrent ? "rgba(6, 182, 212, 0.15)" : "#1a1a1e",
                  border: isCurrent ? "1px solid #06b6d4" : "1px solid #2a2a2e",
                  borderRadius: "6px",
                  padding: "10px",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
                onClick={() => {
                  if (onSeek) {
                    onSeek(sub.startTime);
                  }
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "4px",
                  }}
                >
                  <span style={{ fontSize: "11px", color: "#71717a" }}>
                    {formatTimeDisplay(sub.startTime)} - {formatTimeDisplay(sub.endTime)}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "10px", color: "#52525b" }}>#{index + 1}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        editor.startEditing(sub, "source");
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        fontSize: "12px",
                        cursor: "pointer",
                        opacity: 0.6,
                        padding: "0 4px",
                        transition: "all 0.2s",
                      }}
                      title="编辑原文"
                    >
                      ✏️
                    </button>
                    {sub.translatedText && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          editor.startEditing(sub, "translated");
                        }}
                        style={{
                          background: "none",
                          border: "none",
                          fontSize: "12px",
                          cursor: "pointer",
                          opacity: 0.6,
                          padding: "0 4px",
                          transition: "all 0.2s",
                        }}
                        title="编辑译文"
                      >
                        🌐
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        editor.deleteSubtitle(sub.id);
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        fontSize: "14px",
                        color: "#ef4444",
                        cursor: "pointer",
                        opacity: 0.6,
                        padding: "0 4px",
                        transition: "all 0.2s",
                      }}
                      title="删除此字幕"
                    >
                      🗑
                    </button>
                  </div>
                </div>

                {isEditing && editor.editingField === "source" ? (
                  <div onClick={(e) => e.stopPropagation()}>
                    <textarea
                      value={editor.editingText}
                      onChange={(e) => editor.setEditingText(e.target.value)}
                      onKeyDown={editor.handleEditingKeyDown}
                      onBlur={editor.saveEditing}
                      autoFocus
                      style={{
                        width: "100%",
                        padding: "6px",
                        backgroundColor: "#25252b",
                        border: "1px solid #06b6d4",
                        borderRadius: "4px",
                        color: "#ffffff",
                        fontSize: "13px",
                        resize: "vertical",
                        minHeight: "40px",
                        outline: "none",
                      }}
                    />
                    <div style={{ fontSize: "10px", color: "#71717a", marginTop: "4px" }}>
                      Enter 保存 | Esc 取消
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <div
                      style={{ fontSize: "13px", color: "#d4d4d8", marginBottom: "4px", flex: 1 }}
                    >
                      {sub.sourceText}
                    </div>
                    {sub.detectedLanguage && sub.needsTranslation && (
                      <span
                        style={{
                          fontSize: "10px",
                          color: "#f59e0b",
                          backgroundColor: "rgba(245, 158, 11, 0.15)",
                          padding: "1px 6px",
                          borderRadius: "3px",
                          whiteSpace: "nowrap",
                          marginBottom: "4px",
                        }}
                      >
                        {sub.detectedLanguage === "fr"
                          ? "法语"
                          : sub.detectedLanguage === "en"
                            ? "英语"
                            : sub.detectedLanguage}
                      </span>
                    )}
                  </div>
                )}

                {isEditing && editor.editingField === "translated" ? (
                  <div onClick={(e) => e.stopPropagation()}>
                    <textarea
                      value={editor.editingText}
                      onChange={(e) => editor.setEditingText(e.target.value)}
                      onKeyDown={editor.handleEditingKeyDown}
                      onBlur={editor.saveEditing}
                      autoFocus
                      style={{
                        width: "100%",
                        padding: "6px",
                        backgroundColor: "#25252b",
                        border: "1px solid #06b6d4",
                        borderRadius: "4px",
                        color: "#ffffff",
                        fontSize: "13px",
                        resize: "vertical",
                        minHeight: "40px",
                        outline: "none",
                      }}
                    />
                    <div style={{ fontSize: "10px", color: "#71717a", marginTop: "4px" }}>
                      Enter 保存 | Esc 取消
                    </div>
                  </div>
                ) : sub.translatedText ? (
                  <div style={{ fontSize: "13px", color: "#06b6d4" }}>{sub.translatedText}</div>
                ) : (
                  <div style={{ fontSize: "12px", color: "#52525b", fontStyle: "italic" }}>
                    双击添加翻译...
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const buttonBaseStyle = {
  padding: "10px 16px",
  borderRadius: "8px",
  fontSize: "13px",
  fontWeight: "500",
  border: "none",
  cursor: "pointer",
  transition: "all 0.2s",
};

const buttonSecondaryStyle = {
  ...buttonBaseStyle,
  backgroundColor: "#25252b",
  color: "#d4d4d8",
  border: "1px solid #3a3a42",
};

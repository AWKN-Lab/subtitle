import { useState, useRef, useCallback, useEffect } from "react";
import { SubtitleSegment } from "../types";

interface SubtitleEditorProps {
  subtitles: SubtitleSegment[];
  currentTime: number;
  onSeek?: (time: number) => void;
  onUpdate?: (id: string, patch: Partial<SubtitleSegment>) => void;
}

interface HistoryEntry {
  subtitles: SubtitleSegment[];
  description: string;
}

export default function SubtitleEditor({
  subtitles,
  currentTime,
  onSeek,
  onUpdate,
}: SubtitleEditorProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editField, setEditField] = useState<"source" | "translated" | null>(null);
  const [editValue, setEditValue] = useState("");
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const historyRef = useRef<HistoryEntry[]>([]);
  const historyIdxRef = useRef(-1);

  useEffect(() => {
    if (subtitles.length > 0 && historyRef.current.length === 0) {
      pushHistory(subtitles, "初始字幕");
    }
  }, []);

  function pushHistory(subs: SubtitleSegment[], desc: string) {
    const idx = historyIdxRef.current;
    const newHistory = historyRef.current.slice(0, idx + 1);
    newHistory.push({ subtitles: JSON.parse(JSON.stringify(subs)), description: desc });
    if (newHistory.length > 50) newHistory.shift();
    historyRef.current = newHistory;
    historyIdxRef.current = newHistory.length - 1;
  }

  const undo = useCallback(() => {
    const idx = historyIdxRef.current;
    if (idx <= 0) return;
    historyIdxRef.current = idx - 1;
    const prev = historyRef.current[idx - 1];
    prev.subtitles.forEach((s) => {
      onUpdate?.(s.id, s);
    });
  }, [onUpdate]);

  const redo = useCallback(() => {
    const idx = historyIdxRef.current;
    if (idx >= historyRef.current.length - 1) return;
    historyIdxRef.current = idx + 1;
    const next = historyRef.current[idx + 1];
    next.subtitles.forEach((s) => {
      onUpdate?.(s.id, s);
    });
  }, [onUpdate]);

  useEffect(() => {
    function handleKeydown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "y") {
        e.preventDefault();
        redo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "f") {
        e.preventDefault();
        setSearchVisible(true);
      }
      if (e.key === "Escape") {
        setSearchVisible(false);
        commitEdit();
      }
    }
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [undo, redo]);

  function startEdit(id: string, field: "source" | "translated", value: string) {
    setEditingId(id);
    setEditField(field);
    setEditValue(value);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function commitEdit() {
    if (!editingId || !editField) return;
    const patch: Partial<SubtitleSegment> = {};
    if (editField === "source") patch.sourceText = editValue;
    else patch.translatedText = editValue;
    onUpdate?.(editingId, patch);
    pushHistory(
      subtitles.map((s) =>
        s.id === editingId ? { ...s, ...patch } : s
      ),
      `编辑${editField === "source" ? "原文" : "译文"}`
    );
    setEditingId(null);
    setEditField(null);
    setEditValue("");
  }

  function handleReplaceAll() {
    if (!searchText) return;
    const updated = subtitles.map((s) => {
      const newSource = s.sourceText.split(searchText).join(replaceText);
      const newTranslated = (s.translatedText || "").split(searchText).join(replaceText);
      return {
        ...s,
        sourceText: newSource,
        translatedText: newTranslated || undefined,
      };
    });
    updated.forEach((s) => onUpdate?.(s.id, s));
    pushHistory(updated, `替换: "${searchText}" → "${replaceText}"`);
  }

  if (subtitles.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
        暂无字幕，请先进行转写
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {searchVisible && (
        <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200">
          <input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="查找..."
            className="flex-1 px-2 py-1 text-xs border border-gray-200 rounded"
          />
          <input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="替换..."
            className="flex-1 px-2 py-1 text-xs border border-gray-200 rounded"
          />
          <button
            onClick={handleReplaceAll}
            className="px-2 py-1 text-xs bg-cyan-500 text-white rounded hover:bg-cyan-600"
          >
            全部替换
          </button>
          <button
            onClick={() => setSearchVisible(false)}
            className="text-gray-400 hover:text-gray-600 text-xs"
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-50 z-10">
            <tr>
              <th className="text-left px-3 py-2 text-gray-500 font-medium w-24">时间</th>
              <th className="text-left px-3 py-2 text-gray-500 font-medium">原文</th>
              <th className="text-left px-3 py-2 text-gray-500 font-medium">译文</th>
            </tr>
          </thead>
          <tbody>
            {subtitles.map((sub) => {
              const isActive =
                currentTime >= sub.startTime && currentTime <= sub.endTime;
              const isEditing = editingId === sub.id;

              return (
                <tr
                  key={sub.id}
                  className={`border-b border-gray-100 cursor-pointer transition-colors ${
                    isActive
                      ? "bg-cyan-50 border-l-2 border-l-cyan-500"
                      : "hover:bg-gray-50"
                  }`}
                  onClick={() => onSeek?.(sub.startTime)}
                >
                  <td className="px-3 py-2 text-gray-400 text-xs tabular-nums whitespace-nowrap">
                    {formatTime(sub.startTime)} → {formatTime(sub.endTime)}
                  </td>
                  <td
                    className="px-3 py-2 text-gray-800"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startEdit(sub.id, "source", sub.sourceText);
                    }}
                  >
                    {isEditing && editField === "source" ? (
                      <input
                        ref={inputRef}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitEdit();
                          e.stopPropagation();
                        }}
                        className="w-full px-1 py-0.5 text-sm border border-cyan-300 rounded"
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      highlightText(sub.sourceText, searchText)
                    )}
                  </td>
                  <td
                    className="px-3 py-2 text-gray-600"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startEdit(sub.id, "translated", sub.translatedText || "");
                    }}
                  >
                    {isEditing && editField === "translated" ? (
                      <input
                        ref={inputRef}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitEdit();
                          e.stopPropagation();
                        }}
                        className="w-full px-1 py-0.5 text-sm border border-cyan-300 rounded"
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : sub.translatedText ? (
                      highlightText(sub.translatedText, searchText)
                    ) : (
                      <span className="text-gray-300 italic">未翻译</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function formatTime(s: number): string {
  if (!Number.isFinite(s)) return "0:00.0";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.floor((s % 1) * 10);
  return `${m}:${sec.toString().padStart(2, "0")}.${ms}`;
}

function highlightText(text: string, search: string) {
  if (!search) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegex(search)})`, "gi"));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === search.toLowerCase() ? (
          <mark key={i} className="bg-yellow-200 rounded px-0.5">
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

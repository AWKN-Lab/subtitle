import { useState, useCallback } from "react";
import { SubtitleSegment } from "../types";

export function useSubtitleEditor(
  subtitles: SubtitleSegment[],
  onSubtitlesChange: (subtitles: SubtitleSegment[]) => void,
) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingField, setEditingField] = useState<"source" | "translated" | null>(null);
  const [editingText, setEditingText] = useState("");

  const startEditing = useCallback((subtitle: SubtitleSegment, field: "source" | "translated") => {
    setEditingId(subtitle.id);
    setEditingField(field);
    setEditingText(field === "source" ? subtitle.sourceText : subtitle.translatedText || "");
  }, []);

  const saveEditing = useCallback(() => {
    if (!editingId || !editingField) return;

    const updatedSubtitles = subtitles.map((sub) => {
      if (sub.id === editingId) {
        if (editingField === "source") {
          return { ...sub, sourceText: editingText };
        } else if (editingField === "translated") {
          return { ...sub, translatedText: editingText };
        }
      }
      return sub;
    });

    onSubtitlesChange(updatedSubtitles);
    setEditingId(null);
    setEditingField(null);
    setEditingText("");
  }, [editingId, editingField, editingText, subtitles, onSubtitlesChange]);

  const cancelEditing = useCallback(() => {
    setEditingId(null);
    setEditingField(null);
    setEditingText("");
  }, []);

  const deleteSubtitle = useCallback(
    (subtitleId: string) => {
      const updatedSubtitles = subtitles.filter((sub) => sub.id !== subtitleId);
      onSubtitlesChange(updatedSubtitles);
    },
    [subtitles, onSubtitlesChange],
  );

  const insertSubtitle = useCallback(
    (currentTime: number) => {
      const newSubtitle: SubtitleSegment = {
        id: `sub-${Date.now()}`,
        startTime: currentTime,
        endTime: currentTime + 2,
        sourceText: "双击编辑原文",
        translatedText: "",
      };
      const updatedSubtitles = [...subtitles, newSubtitle];
      updatedSubtitles.sort((a, b) => a.startTime - b.startTime);
      onSubtitlesChange(updatedSubtitles);
    },
    [subtitles, onSubtitlesChange],
  );

  const handleEditingKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        saveEditing();
      } else if (e.key === "Escape") {
        cancelEditing();
      }
    },
    [saveEditing, cancelEditing],
  );

  return {
    editingId,
    editingField,
    editingText,
    setEditingText,
    startEditing,
    saveEditing,
    cancelEditing,
    deleteSubtitle,
    insertSubtitle,
    handleEditingKeyDown,
  };
}

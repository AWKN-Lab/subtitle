import { useState, useCallback, useMemo } from "react";
import { SubtitleSegment } from "../types";
import { ffmpegService, type ExtractAudioResult } from "../services/ffmpegService";
import aiService from "../services/aiService";
import { generateSrtContent } from "../utils/srt";

export function useBusinessProcess() {
  const [isExtracting, setIsExtracting] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  /**
   * 原路径模式：直接从本地文件路径提取音频（无需 Blob → File 转换）
   */
  const extractAudioFromPath = useCallback(
    async (sourceVideoPath: string): Promise<ExtractAudioResult> => {
      setIsExtracting(true);
      try {
        const result = await ffmpegService.extractAudioFromPath(sourceVideoPath);
        return result;
      } catch (error) {
        console.error("[BusinessProcess] 原路径模式音频提取失败:", error);
        throw error;
      } finally {
        setIsExtracting(false);
      }
    },
    [],
  );

  const transcribe = useCallback(
    async (
      audioPath: string,
      sourceLanguage?: string,
      orientation?: string,
      signal?: AbortSignal,
    ): Promise<SubtitleSegment[]> => {
      setIsTranscribing(true);
      try {
        const result = await aiService.transcribe(audioPath, sourceLanguage, orientation, signal);
        return result;
      } catch (error: unknown) {
        if (error instanceof Error && error.message === "__ABORTED__") {
          console.log("[BusinessProcess] 转写已中止");
          return [];
        }
        console.error("[BusinessProcess] 转写失败:", error);
        throw error;
      } finally {
        setIsTranscribing(false);
      }
    },
    [],
  );

  const translate = useCallback(
    async (
      subtitles: SubtitleSegment[],
      targetLanguage: string,
      sourceLanguage: string = "zh",
    ): Promise<SubtitleSegment[]> => {
      setIsTranslating(true);
      try {
        const result = await aiService.translate(subtitles, targetLanguage, sourceLanguage);
        return result;
      } catch (error) {
        console.error("[BusinessProcess] 翻译失败:", error);
        throw error;
      } finally {
        setIsTranslating(false);
      }
    },
    [],
  );

  const translateToEnglish = useCallback(
    async (subtitles: SubtitleSegment[]): Promise<SubtitleSegment[]> => {
      setIsTranslating(true);
      try {
        const result = await aiService.translate(subtitles, "en");
        return result;
      } catch (error) {
        console.error("[BusinessProcess] 英文翻译失败:", error);
        throw error;
      } finally {
        setIsTranslating(false);
      }
    },
    [],
  );

  const exportSRT = useCallback(
    (subtitles: SubtitleSegment[], videoName: string, targetLanguage: string): void => {
      setIsExporting(true);
      try {
        const srtContent = generateSrtContent(subtitles);

        const blob = new Blob([srtContent], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${videoName.replace(/\.[^/.]+$/, "")}_${targetLanguage}.srt`;
        link.click();
        URL.revokeObjectURL(url);

        alert("SRT 导出成功");
      } catch (error) {
        console.error("导出失败:", error);
        alert("导出失败");
      } finally {
        setIsExporting(false);
      }
    },
    [],
  );

  const blobUrlToFile = useCallback(async (blobUrl: string, filename: string): Promise<File> => {
    const response = await fetch(blobUrl);
    const blob = await response.blob();
    return new File([blob], filename, { type: blob.type });
  }, []);

  const parseSRT = useCallback((content: string): SubtitleSegment[] => {
    const lines = content.split(/\r?\n/);
    const subtitles: SubtitleSegment[] = [];
    let i = 0;

    while (i < lines.length) {
      // 跳过空行
      while (i < lines.length && lines[i].trim() === "") i++;
      if (i >= lines.length) break;

      // 序号行
      i++;

      // 时间行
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

          // 文本行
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
  }, []);

  const generateSRT = useCallback((subtitles: SubtitleSegment[]): string => {
    return generateSrtContent(subtitles);
  }, []);

  return useMemo(
    () => ({
      isExtracting,
      isTranscribing,
      isTranslating,
      isExporting,
      extractAudioFromPath,
      transcribe,
      translate,
      translateToEnglish,
      exportSRT,
      blobUrlToFile,
      parseSRT,
      generateSRT,
    }),
    [
      isExtracting,
      isTranscribing,
      isTranslating,
      isExporting,
      extractAudioFromPath,
      transcribe,
      translate,
      translateToEnglish,
      exportSRT,
      blobUrlToFile,
      parseSRT,
      generateSRT,
    ],
  );
}

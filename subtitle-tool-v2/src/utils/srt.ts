import type { SubtitleSegment } from "../types";

/**
 * 将秒数格式化为 SRT 时间格式 HH:MM:SS,mmm
 * @param seconds 秒数
 * @returns SRT 格式时间字符串
 */
export function formatSrtTime(seconds: number): string {
  const ms = String(Math.floor((seconds % 1) * 1000)).padStart(3, "0");
  const ss = String(Math.floor(seconds % 60)).padStart(2, "0");
  const mm = String(Math.floor((seconds / 60) % 60)).padStart(2, "0");
  const hh = String(Math.floor(seconds / 3600)).padStart(2, "0");
  return `${hh}:${mm}:${ss},${ms}`;
}

/**
 * 根据字幕段列表生成 SRT 格式内容
 * @param subtitles 字幕段数组
 * @returns SRT 格式字符串
 */
export function generateSrtContent(subtitles: SubtitleSegment[]): string {
  return subtitles
    .map((sub, index) => {
      const text = sub.translatedText || sub.sourceText;
      return `${index + 1}\n${formatSrtTime(sub.startTime)} --> ${formatSrtTime(sub.endTime)}\n${text}\n`;
    })
    .join("\n\n");
}

/**
 * TTS Service 单元测试
 */
import { describe, it, expect, beforeEach } from "vitest";
import { ttsService, mapToPiperVoice, normalizeSegmentsForPiper } from "../ttsService";

describe("TTSService", () => {
  beforeEach(() => {
    // 清理所有进行中的请求
    ttsService.stopAll();
  });

  describe("mapToPiperVoice", () => {
    it("应该正确映射 Edge voice 到 Piper voice", () => {
      expect(mapToPiperVoice("en-US-AriaNeural")).toBe("en_US-lessac-high");
      expect(mapToPiperVoice("zh-CN-XiaoxiaoNeural")).toBe("zh_CN-xiao_ya-medium");
    });

    it("应该返回默认 voice 当映射不存在时", () => {
      expect(mapToPiperVoice("unknown-voice")).toBe("en_US-lessac-high");
    });

    it("应该直接返回 Piper voice 格式", () => {
      expect(mapToPiperVoice("en_US-lessac-high")).toBe("en_US-lessac-high");
    });
  });

  describe("normalizeSegmentsForPiper", () => {
    it("应该为所有 segment 添加默认 voice", () => {
      const segments = [
        { text: "Hello", start_time: 0, end_time: 1 },
        { text: "World", start_time: 1, end_time: 2 },
      ];
      const result = normalizeSegmentsForPiper(segments, "en_US-lessac-high");
      expect(result[0].voice).toBe("en_US-lessac-high");
      expect(result[1].voice).toBe("en_US-lessac-high");
    });

    it("应该保留已有的 voice 设置", () => {
      const segments = [{ text: "Hello", start_time: 0, end_time: 1, voice: "custom-voice" }];
      const result = normalizeSegmentsForPiper(segments, "en_US-lessac-high");
      expect(result[0].voice).toBe("custom-voice");
    });
  });

  describe("AbortController", () => {
    it("应该能够取消请求", () => {
      const controller = new AbortController();
      controller.abort();
      expect(controller.signal.aborted).toBe(true);
    });

    it("stopAll 应该清理所有请求", () => {
      // 调用 stopAll 不应该抛出错误
      expect(() => ttsService.stopAll()).not.toThrow();
    });
  });

  describe("assignVoicesBySpeakers", () => {
    it("应该根据时间重叠分配声音", () => {
      const subtitles = [
        { id: "1", startTime: 0, endTime: 2 },
        { id: "2", startTime: 3, endTime: 5 },
      ];
      const diarizationResult = {
        segments: [
          { speaker_id: 1, start_time: 0, end_time: 2 },
          { speaker_id: 2, start_time: 3, end_time: 5 },
        ],
      };
      const mappings = [
        { speaker_id: 1, voice: "voice1" },
        { speaker_id: 2, voice: "voice2" },
      ];

      const result = ttsService.assignVoicesBySpeakers(
        subtitles,
        diarizationResult as any,
        mappings as any,
      );

      expect(result).toHaveLength(2);
      expect(result[0].voice).toBe("voice1");
      expect(result[1].voice).toBe("voice2");
    });
  });
});

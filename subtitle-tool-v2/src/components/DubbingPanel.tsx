/**
 * 配音面板组件
 * 提供英文配音功能：单句预览 + 音轨替换 + 多声音分配
 */

import { useState, useEffect, useRef } from "react";
import { isTauri, invokeCommand, getAudioUrl, openFolder } from "../bridge";
import {
  ttsService,
  TTSHealth,
  mapToPiperVoice,
  normalizeSegmentsForPiper,
  TTS_API_URL,
} from "../services/ttsService";
import aiService from "../services/aiService";
import { pollJobStatus } from "../utils/pollJobStatus";
import { showConfirm } from "../utils/showConfirm";
import { VoiceAssignmentPanel } from "./VoiceAssignmentPanel";
import { ClonedVoiceManager } from "./ClonedVoiceManager";
import { TTSEngineSelector } from "./TTSEngineSelector";
import { SubtitleSegment, DubbingStatus, TTSEngineType, TTSEngineInfo } from "../types";
import { MediaSearchPanel } from "./MediaSearchPanel";

interface DubbingPanelProps {
  subtitles: SubtitleSegment[];
  videoName: string;
  targetLanguage: string;
  sourceVideoPath?: string;
  onSubtitlesChange?: (subtitles: SubtitleSegment[]) => void;
  onStatusChange?: (status: DubbingStatus) => void;
  onDubbingComplete?: (result: { videoPath: string; audioPath?: string }) => void;
}

// 语言代码映射，确保tl和fil之间的转换正确
const LANGUAGE_MAP: Record<string, "en" | "fil" | "ja" | "zh"> = {
  en: "en",
  tl: "fil",
  ja: "ja",
  zh: "zh",
};

type VoiceOption = { value: string; label: string };

const VOICES: Record<string, Record<string, VoiceOption[]>> = {
  edge: {
    en: [
      { value: "en-US-AriaNeural", label: "Aria (女声, 自然)" },
      { value: "en-US-JennyNeural", label: "Jenny (女声, 自然)" },
      { value: "en-US-GuyNeural", label: "Guy (男声, 自然)" },
      { value: "en-US-SaraNeural", label: "Sara (女声, 自然)" },
      { value: "en-GB-SoniaNeural", label: "Sonia (女声, 英式)" },
    ],
    zh: [
      { value: "zh-CN-XiaoxiaoNeural", label: "晓晓 (女声, 自然)" },
      { value: "zh-CN-YunxiNeural", label: "云希 (男声, 自然)" },
      { value: "zh-CN-XiaoyiNeural", label: "晓伊 (女声, 自然)" },
    ],
    fil: [
      { value: "fil-PH-AngeloNeural", label: "Angelo (男声, 菲律宾)" },
      { value: "fil-PH-BlessicaNeural", label: "Blessica (女声, 菲律宾)" },
    ],
    ja: [
      { value: "ja-JP-NanamiNeural", label: "Nanami (女声, 日语)" },
      { value: "ja-JP-KeitaNeural", label: "Keita (男声, 日语)" },
    ],
  },
  piper: {
    en: [
      { value: "en_US-lessac-high", label: "Lessac (女声, 高质量)" },
      { value: "en_US-lessac-medium", label: "Lessac (女声, 中等)" },
      { value: "en_US-amy-medium", label: "Amy (女声, 本地)" },
      { value: "en_US-joe-medium", label: "Joe (男声, 本地)" },
    ],
    zh: [
      { value: "zh_CN-xiao_ya-medium", label: "小雅 (女声, 本地)" },
      { value: "zh_CN-chaowen-medium", label: "超文 (男声, 本地)" },
    ],
    fil: [], // Piper 暂不支持菲律宾语
    ja: [], // Piper 暂不支持日语
  },
  minimax: {
    zh: [
      { value: "Aiden", label: "Aiden (男声, 中文自然)" },
      { value: "Emily", label: "Emily (女声, 中文自然)" },
    ],
    en: [
      { value: "Aiden", label: "Aiden (Male, English)" },
      { value: "Emily", label: "Emily (Female, English)" },
    ],
    fil: [{ value: "Aiden", label: "Aiden (默认)" }],
    ja: [{ value: "Aiden", label: "Aiden (默认)" }],
  },
  gptsovits: {
    zh: [
      { value: "fulina", label: "芙宁娜 - 水神，戏剧腔调" },
      { value: "hutao", label: "胡桃 - 往生堂主，活泼俏皮" },
      { value: "narrator", label: "旁白 - 沉稳男声" },
    ],
    en: [
      { value: "fulina", label: "Fulina (Goddess Voice)" },
      { value: "hutao", label: "Hutao (Funeral Director)" },
      { value: "narrator", label: "Narrator (Deep male)" },
    ],
    fil: [{ value: "narrator", label: "Narrator (默认)" }],
    ja: [{ value: "ja_default", label: "日语默认角色" }],
  },
  mms: {
    en: [{ value: "eng", label: "English (MMS)" }],
    zh: [{ value: "zho", label: "中文 (MMS)" }],
    fil: [{ value: "tgl", label: "Tagalog (MMS)" }],
    ja: [{ value: "jpn", label: "日本語 (MMS)" }],
  },
};

export function DubbingPanel({
  subtitles,
  videoName,
  targetLanguage,
  sourceVideoPath,
  onSubtitlesChange,
  onStatusChange,
  onDubbingComplete,
}: DubbingPanelProps) {
  const [selectedEngine, setSelectedEngine] = useState<TTSEngineType>("edge");
  const [dubbingLanguage, setDubbingLanguage] = useState<"en" | "tl" | "ja">(
    targetLanguage === "tl" ? "tl" : targetLanguage === "ja" ? "ja" : "en",
  );
  const [health, setHealth] = useState<TTSHealth | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1.0);
  const [selectedVoice, setSelectedVoice] = useState<string>("en-US-AriaNeural");
  const [isReplacingAudio, setIsReplacingAudio] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  // 断点恢复：缓存已合成成功的 segment 文件名 + 已完成数
  const completedSegmentsRef = useRef<string[]>([]);
  const mountedRef = useRef(true);
  const timersRef = useRef<ReturnType<typeof setInterval>[]>([]);
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((id) => clearInterval(id));
    };
  }, []);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [recognizeStep, setRecognizeStep] = useState<string>("");
  const [countdown, setCountdown] = useState<number>(0);
  // GPT-SoVITS 状态
  const [gptsovitsAvailable, setGptsovitsAvailable] = useState(false);
  // 克隆声音状态
  const [clonedVoiceId, setClonedVoiceId] = useState<string | null>(null);
  const [clonedVoiceName, setClonedVoiceName] = useState<string>("");
  const [isCloning, setIsCloning] = useState(false);
  const [cloneStatus, setCloneStatus] = useState("");
  // 克隆对话框
  const [showCloneDialog, setShowCloneDialog] = useState(false);
  const [refAudioBase64, setRefAudioBase64] = useState("");
  const [refPromptText, setRefPromptText] = useState("");
  const [refAudioLang, setRefAudioLang] = useState("zh");
  const [isRecognizingRefAudio, setIsRecognizingRefAudio] = useState(false);
  const [dubbingStep, setDubbingStep] = useState<0 | 1 | 2 | 3>(0);
  const [mergedAudioPath, setMergedAudioPath] = useState<string>("");
  const [replacedVideoPath, setReplacedVideoPath] = useState<string>("");
  // 增强的状态管理
  const [dubbingState, setDubbingState] = useState<
    "idle" | "synthesizing" | "merging" | "replacing" | "lip-syncing" | "burning" | "completed" | "failed"
  >("idle");
  const [errorDetails, setErrorDetails] = useState<string>("");
  // 克隆声音管理面板
  const [showVoiceManager, setShowVoiceManager] = useState(false);
  // 说话人克隆状态
  const [speakerCloneStatus, setSpeakerCloneStatus] = useState<Record<number, string>>({});
  // 识别到的说话人列表（用于克隆）
  const [detectedSpeakers, setDetectedSpeakers] = useState<Array<{ id: number; label: string }>>(
    [],
  );
  // 背景音乐保留相关状态
  const [enableBackgroundMusic, setEnableBackgroundMusic] = useState(false);
  const [separatedAudioInfo, setSeparatedAudioInfo] = useState<{
    vocals_path: string;
    accompaniment_path: string;
  } | null>(null);
  const [, setMixedAudioPath] = useState<string>("");
  const [lipSyncedVideoPath, setLipSyncedVideoPath] = useState<string>("");
  const [isLipSyncing, setIsLipSyncing] = useState(false);
  const [, setEnableLipSync] = useState(false);
  const [enableQualityTranslation, setEnableQualityTranslation] = useState(false);
  const [enableTimeAdaptation, setEnableTimeAdaptation] = useState(false);
  const [, setEngineList] = useState<TTSEngineInfo[]>([]);
  const [mediaSearchVisible, setMediaSearchVisible] = useState(false);
  const [currentDraftName, setCurrentDraftName] = useState("");

  useEffect(() => {
    checkTTSHealth();
  }, []);

  // 组件卸载时清理所有定时器和轮询
  useEffect(() => {
    return () => {
      // 清理所有可能活跃的定时器
      ttsService.stopAll();
    };
  }, []);

  // 引擎切换时重置声音选择
  useEffect(() => {
    const voicesForEngine = VOICES[selectedEngine]?.[LANGUAGE_MAP[dubbingLanguage]];
    if (voicesForEngine && voicesForEngine.length > 0) {
      // 如果当前选中的声音不在新引擎的列表中，则选择第一个
      if (!voicesForEngine.find((v) => v.value === selectedVoice)) {
        setSelectedVoice(voicesForEngine[0].value);
      }
    }
  }, [selectedEngine, dubbingLanguage, selectedVoice]);

  const checkTTSHealth = async () => {
    try {
      const healthStatus = await ttsService.checkHealth();
      setHealth(healthStatus);
      // 检查 GPT-SoVITS 状态
      if (healthStatus.engines?.gptsovits) {
        try {
          const gptStatus = await ttsService.checkGPTSovitsStatus();
          setGptsovitsAvailable(gptStatus.available);
        } catch {
          setGptsovitsAvailable(false);
        }
      }
      // MiniMax 引擎由后端自动 fallback，无需前端额外检测
      return healthStatus;
    } catch {
      setHealth({ status: "unavailable", engine: "unknown", voices_available: [] });
      return null;
    }
  };

  // 提取视频片段作为参考音频
  const extractReferenceAudio = async () => {
    if (!sourceVideoPath) {
      alert("请先导入视频");
      return null;
    }

    try {
      if (!isTauri) {
        alert("此功能需要桌面端环境");
        return null;
      }
      const audioData = await invokeCommand<{
        audioPath: string;
        audioFilename: string;
        duration: number;
      }>("extract_audio_local", {
        videoPath: sourceVideoPath,
      });

      const response = await fetch(getAudioUrl(audioData.audioPath));
      const blob = await response.blob();
      const arrayBuffer = await blob.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      let binary = "";
      for (let i = 0; i < uint8Array.length; i++) {
        binary += String.fromCharCode(uint8Array[i]);
      }
      const base64 = btoa(binary);

      setRefAudioBase64(base64);

      setIsRecognizingRefAudio(true);
      setRefPromptText("");
      try {
        const langMap: Record<string, string> = {
          zh: "zh",
          en: "en",
          ja: "ja",
          ko: "ko",
          fil: "tl",
        };
        const whisperLang = langMap[refAudioLang] || undefined;
        const segments = await aiService.transcribe(audioData.audioPath, whisperLang);
        if (segments.length > 0) {
          const recognizedText = segments
            .map((seg) => seg.sourceText)
            .filter(Boolean)
            .join("");
          setRefPromptText(recognizedText);
        }
      } catch (recognizeError) {
        console.warn("[DubbingPanel] 参考音频文本识别失败，用户需手动输入:", recognizeError);
      } finally {
        setIsRecognizingRefAudio(false);
      }

      return base64;
    } catch (error) {
      console.error("[DubbingPanel] 提取参考音频失败:", error);
      alert("提取参考音频失败：" + (error instanceof Error ? error.message : "未知错误"));
      return null;
    }
  };

  // 克隆视频声音
  const handleCloneVoice = async () => {
    if (!refAudioBase64) {
      alert("请先提取参考音频");
      return;
    }
    if (!refPromptText.trim()) {
      alert("请输入参考音频说的内容");
      return;
    }

    setIsCloning(true);
    setCloneStatus("正在克隆声音...");

    try {
      const result = await ttsService.cloneVoice(
        refAudioBase64,
        refPromptText.trim(),
        refAudioLang,
        "视频原声",
      );

      setClonedVoiceId(result.voice_id);
      setClonedVoiceName(result.voice_name);
      setCloneStatus("声音克隆成功！");
      setShowCloneDialog(false);

      // 切换到使用克隆声音
      setSelectedEngine("gptsovits");
      setSelectedVoice(result.voice_id);

      alert(`声音克隆成功！已使用「${result.voice_name}」生成配音`);
    } catch (error) {
      console.error("[DubbingPanel] 声音克隆失败:", error);
      setCloneStatus("克隆失败：" + (error instanceof Error ? error.message : "未知错误"));
    } finally {
      setIsCloning(false);
    }
  };

  const handlePreview = async (subtitle: SubtitleSegment, index: number) => {
    // 使用字幕文本进行配音（sourceText 或 translatedText）
    const text = subtitle.translatedText || subtitle.sourceText;
    if (!text) return;

    if (health?.status !== "healthy") {
      setStatus("TTS 服务不可用");
      return;
    }

    setPreviewIndex(index);
    setIsPlaying(true);
    setStatus("正在合成...");
    onStatusChange?.("synthesizing");

    try {
      let result;
      try {
        if (selectedEngine === "gptsovits") {
          if (clonedVoiceId && selectedVoice === clonedVoiceId) {
            const targetLang =
              dubbingLanguage === "en"
                ? "en"
                : dubbingLanguage === "tl"
                  ? "fil"
                  : dubbingLanguage === "ja"
                    ? "ja"
                    : "en";
            result = await ttsService.synthesizeWithClonedBase64(
              text,
              clonedVoiceId,
              targetLang,
              voiceSpeed,
            );
          } else {
            result = await ttsService.synthesizeGPTSovitsBase64(text, selectedVoice, voiceSpeed);
          }
        } else if (selectedEngine === "minimax") {
          result = await ttsService.synthesizeBase64(text, selectedVoice, voiceSpeed, "minimax");
        } else {
          result = await ttsService.synthesizeBase64(text, selectedVoice, voiceSpeed, "edge");
        }
      } catch (ttsError) {
        if (selectedEngine === "edge") {
          console.warn("[DubbingPanel] Edge TTS 失败，尝试 MiniMax:", ttsError);
          setStatus("⚠️ Edge TTS 失败，正在尝试 MiniMax...");
          try {
            result = await ttsService.synthesizeBase64(text, selectedVoice, voiceSpeed, "minimax");
          } catch (minimaxError) {
            throw new Error(
              `Edge TTS 和 MiniMax 均失败。Edge: ${(ttsError as Error).message}，MiniMax: ${(minimaxError as Error).message}`,
            );
          }
        } else {
          throw ttsError;
        }
      }

      setStatus("正在播放...");

      // 根据引擎选择正确的 MIME 类型
      const mimeType = selectedEngine === "gptsovits" ? "audio/wav" : "audio/mpeg";
      const audio = new Audio(`data:${mimeType};base64,${result.audio_base64}`);
      audio.onended = () => {
        setIsPlaying(false);
        setStatus("");
        setPreviewIndex(null);
        onStatusChange?.("idle");
      };
      audio.onerror = () => {
        setIsPlaying(false);
        setStatus("播放失败");
        setPreviewIndex(null);
        onStatusChange?.("idle");
      };

      await audio.play();
    } catch (error) {
      console.error("[DubbingPanel] Preview error:", error);
      setIsPlaying(false);
      setStatus("合成失败");
      setPreviewIndex(null);
      onStatusChange?.("failed");
    }
  };

  const handleStopPreview = () => {
    ttsService.stopAll();
    setIsPlaying(false);
    setStatus("");
    setPreviewIndex(null);
    onStatusChange?.("idle");
  };

  const handleAutoSpeakerRecognition = async () => {
    if (!sourceVideoPath || subtitles.length === 0) {
      setStatus("请先导入视频并转写字幕");
      return;
    }

    // 估算音频时长（秒）：取最后一条字幕的结束时间作为参考
    const estimatedDuration =
      subtitles.length > 0 ? Math.max(...subtitles.map((s) => s.endTime)) : 60;

    setIsRecognizing(true);
    setRecognizeStep("extract");
    setCountdown(5); // 提取音频预估 5 秒

    // 启动倒计时
    let countdownVal = 5;
    const timer = setInterval(() => {
      countdownVal--;
      setCountdown(countdownVal);
      if (countdownVal <= 0) {
        clearInterval(timer);
      }
    }, 1000);
    timersRef.current.push(timer);

    try {
      // 1. 用 Tauri 从源视频提取音频到临时文件
      let audioFilePath = "";
      if (isTauri) {
        const extractResult = await invokeCommand<{
          audioPath: string;
          audioFilename: string;
          duration: number;
        }>("extract_audio_local", {
          videoPath: sourceVideoPath,
        });
        audioFilePath = extractResult.audioPath;
      } else {
        throw new Error("说话人识别需要桌面端环境");
      }

      clearInterval(timer);
      setRecognizeStep("diarize");
      const diarizeTime = Math.max(10, Math.round(estimatedDuration * 0.8));
      setCountdown(diarizeTime);
      countdownVal = diarizeTime;
      const diarizeTimer = setInterval(() => {
        countdownVal--;
        setCountdown(countdownVal);
        if (countdownVal <= 0) clearInterval(diarizeTimer);
      }, 1000);
      timersRef.current.push(diarizeTimer);

      setStatus(`正在识别说话人... (约${diarizeTime}秒)`);

      // 2. 使用音频 URL 方式调用说话人识别
      let diarizationResult;
      try {
        const audioResp = await fetch(getAudioUrl(audioFilePath));
        const audioBlob = await audioResp.blob();
        const audioFile = new File([audioBlob], "audio.aac", { type: "audio/aac" });
        diarizationResult = await ttsService.speakerDiarization(audioFile);
      } catch (speakerError) {
        console.warn("[DubbingPanel] 说话人识别服务不可用，降级为单一说话人:", speakerError);
        clearInterval(diarizeTimer);
        // 降级：所有字幕分配给说话人1
        diarizationResult = {
          success: true,
          total_speakers: 1,
          speakers: [
            { id: 1, original_label: "speaker_1", start_time: 0, end_time: 0, duration: 0 },
          ],
          segments: subtitles.map((s, i) => ({
            speaker_id: 1,
            start_time: s.startTime,
            end_time: s.endTime,
            segment_index: i,
            duration: s.endTime - s.startTime,
          })),
        };
        setStatus("⚠️ 说话人识别服务未启动，已降级为单一说话人模式");
        await new Promise((r) => setTimeout(r, 1500)); // 让用户看到提示
      }

      if (!diarizationResult.success || diarizationResult.total_speakers === 0) {
        throw new Error("未识别到说话人");
      }

      clearInterval(diarizeTimer);
      setRecognizeStep("map");
      setCountdown(3);
      countdownVal = 3;
      const mapTimer = setInterval(() => {
        countdownVal--;
        setCountdown(countdownVal);
        if (countdownVal <= 0) clearInterval(mapTimer);
      }, 1000);
      timersRef.current.push(mapTimer);

      setStatus("正在映射声音... (约3秒)");

      // 3. 为每个说话人分配声音（含降级逻辑）
      let mappingResult;
      try {
        mappingResult = await ttsService.mapSpeakersToVoices(
          diarizationResult.speakers,
          dubbingLanguage,
          selectedEngine,
        );
      } catch (mapError) {
        console.warn("[DubbingPanel] 声音映射服务不可用，使用默认声音:", mapError);
        clearInterval(mapTimer);
        // 降级：为每个说话人分配默认声音
        const defaultVoiceMap: Record<number, string> = {};
        const defaultVoices =
          dubbingLanguage === "en"
            ? ["en-US-AriaNeural", "en-US-GuyNeural", "en-US-JennyNeural", "en-US-DavisNeural"]
            : dubbingLanguage === "ja"
              ? ["ja-JP-NanamiNeural", "ja-JP-KeitaNeural"]
              : [
                  "zh-CN-XiaoxiaoNeural",
                  "zh-CN-YunxiNeural",
                  "zh-CN-XiaoyiNeural",
                  "zh-CN-YunjianNeural",
                ];
        diarizationResult.speakers.forEach((speaker, i) => {
          defaultVoiceMap[speaker.id] = defaultVoices[i % defaultVoices.length];
        });
        mappingResult = {
          success: true,
          mappings: diarizationResult.speakers.map((speaker, i) => ({
            speaker_id: speaker.id,
            voice: defaultVoiceMap[speaker.id],
            voice_name: defaultVoices[i % defaultVoices.length],
          })),
        };
        setStatus("⚠️ 声音映射服务未启动，已使用默认声音");
        await new Promise((r) => setTimeout(r, 1500));
      }

      clearInterval(mapTimer);
      setRecognizeStep("assign");
      setCountdown(2);
      countdownVal = 2;
      const assignTimer = setInterval(() => {
        countdownVal--;
        setCountdown(countdownVal);
        if (countdownVal <= 0) clearInterval(assignTimer);
      }, 1000);
      timersRef.current.push(assignTimer);

      setStatus("正在更新字幕... (约2秒)");

      // 4. 为字幕分配相应的声音
      const voiceAssignments = ttsService.assignVoicesBySpeakers(
        subtitles,
        diarizationResult,
        mappingResult.mappings,
      );

      // 5. 更新字幕
      const updatedSubtitles = subtitles.map((subtitle) => {
        const assignment = voiceAssignments.find((assign) => assign.id === subtitle.id);
        return {
          ...subtitle,
          speakerId: assignment?.speakerId,
          voice: assignment?.voice || subtitle.voice,
        };
      });

      // 6. 通知父组件更新字幕
      onSubtitlesChange?.(updatedSubtitles);

      // 7. 保存检测到的说话人列表，用于后续克隆
      setDetectedSpeakers(
        diarizationResult.speakers.map((s) => ({
          id: s.id,
          label: s.original_label || `说话人${s.id}`,
        })),
      );

      clearInterval(assignTimer);
      setStatus(`成功识别 ${diarizationResult.total_speakers} 个说话人并分配声音`);
    } catch (error) {
      console.error("说话人识别失败:", error);
      setStatus(
        "说话人识别失败：" + (error instanceof Error ? error.message : "请检查服务是否运行"),
      );
    } finally {
      setIsRecognizing(false);
      setRecognizeStep("");
      setCountdown(0);
    }
  };

  /**
   * 克隆单个说话人的声音
   * @param speakerId 说话人ID
   */
  const handleCloneSpeaker = async (speakerId: number) => {
    if (!sourceVideoPath) {
      alert("请先导入视频");
      return;
    }

    setSpeakerCloneStatus((prev) => ({ ...prev, [speakerId]: "正在提取音频..." }));

    try {
      // 1. 找到该说话人的时间范围
      const speakerSubtitles = subtitles.filter((s) => s.speakerId === speakerId);
      if (speakerSubtitles.length === 0) {
        throw new Error("未找到该说话人的字幕");
      }

      // 取该说话人前3条字幕对应的时间段作为参考音频
      const refSubtitles = speakerSubtitles.slice(0, 3);
      const startTime = Math.min(...refSubtitles.map((s) => s.startTime));
      const endTime = Math.max(...refSubtitles.map((s) => s.endTime));

      // 2. 调用 Tauri 提取该时间段的音频
      const audioData = await invokeCommand<{
        audioPath: string;
        audioFilename: string;
        duration: number;
      }>("extract_audio_segment", {
        videoPath: sourceVideoPath,
        startTime,
        endTime,
      });

      setSpeakerCloneStatus((prev) => ({ ...prev, [speakerId]: "正在读取音频..." }));

      // 3. 读取音频文件并转为 Base64
      const response = await fetch(getAudioUrl(audioData.audioPath));
      const blob = await response.blob();
      const arrayBuffer = await blob.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      let binary = "";
      for (let i = 0; i < uint8Array.length; i++) {
        binary += String.fromCharCode(uint8Array[i]);
      }
      const base64 = btoa(binary);

      // 4. 获取参考文本（该说话人的字幕文本拼接）
      const promptText = refSubtitles.map((s) => s.translatedText || s.sourceText).join(" ");

      setSpeakerCloneStatus((prev) => ({ ...prev, [speakerId]: "正在克隆声音..." }));

      // 5. 调用克隆 API
      const result = await ttsService.cloneVoice(
        base64,
        promptText,
        dubbingLanguage === "en" ? "en" : dubbingLanguage === "tl" ? "fil" : "ja",
        `说话人${speakerId}`,
      );

      setSpeakerCloneStatus((prev) => ({
        ...prev,
        [speakerId]: `✅ 已克隆：${result.voice_name}`,
      }));

      // 自动切换到克隆声音
      setSelectedEngine("gptsovits");
      setSelectedVoice(result.voice_id);
      setClonedVoiceId(result.voice_id);
      setClonedVoiceName(result.voice_name);
    } catch (error) {
      console.error(`[DubbingPanel] 克隆说话人${speakerId}失败:`, error);
      setSpeakerCloneStatus((prev) => ({
        ...prev,
        [speakerId]: "❌ 失败：" + (error instanceof Error ? error.message : "未知错误"),
      }));
    }
  };

  /**
   * 克隆所有说话人的声音
   */
  const handleCloneAllSpeakers = async () => {
    if (detectedSpeakers.length === 0) {
      alert("请先进行说话人识别");
      return;
    }

    for (const speaker of detectedSpeakers) {
      await handleCloneSpeaker(speaker.id);
    }
  };

  const handleGenerateDubbing = async () => {
    if (!sourceVideoPath || subtitles.length === 0) {
      alert("请先导入视频并转写字幕");
      return;
    }

    if (health?.status !== "healthy") {
      alert("TTS 服务不可用");
      return;
    }

    if (enableBackgroundMusic && sourceVideoPath) {
      try {
        setStatus("正在分离背景音乐...");
        setDubbingState("synthesizing");

        const separateResult = await ttsService.separateAudio(sourceVideoPath);
        if (separateResult.success) {
          setSeparatedAudioInfo({
            vocals_path: separateResult.vocals_path,
            accompaniment_path: separateResult.accompaniment_path,
          });
          console.log("[DubbingPanel] 音频分离完成:", separateResult);
        }
      } catch (sepError) {
        console.warn("[DubbingPanel] 背景音乐分离失败，继续使用原音频:", sepError);
        // 分离失败不影响主流程，使用原音频继续
      }
    }

    const confirmed = await showConfirm("即将生成配音音频，这可能需要几分钟。是否继续？", {
      title: "生成配音确认",
    });
    if (!confirmed) return;

    setIsReplacingAudio(true);
    setDubbingState("synthesizing");
    setErrorDetails("");
    onStatusChange?.("synthesizing");

    const resumeFromIndex = completedSegmentsRef.current.length;

    try {
      const segments = subtitles.map((sub) => ({
        text: sub.translatedText || sub.sourceText,
        start_time: sub.startTime,
        end_time: sub.endTime,
        voice: sub.voice || selectedVoice,
      }));

      const invalidSegments = segments.filter((seg) => {
        const text = (seg.text || "").trim();
        return (
          !text ||
          !Number.isFinite(Number(seg.start_time)) ||
          !Number.isFinite(Number(seg.end_time)) ||
          Number(seg.end_time) <= Number(seg.start_time)
        );
      });
      if (invalidSegments.length > 0) {
        console.warn(
          "[DubbingPanel] 存在无效字幕段:",
          invalidSegments.length,
          "条",
          invalidSegments.slice(0, 5),
        );
      }

      const segmentsToSynthesize = segments.slice(resumeFromIndex);
      const previousSegments = completedSegmentsRef.current.slice();

      if (segmentsToSynthesize.length === 0 && previousSegments.length > 0) {
      } else if (segmentsToSynthesize.length === 0) {
        throw new Error("没有可合成的字幕");
      }

      setProgress(resumeFromIndex > 0 ? Math.floor((resumeFromIndex / segments.length) * 90) : 0);
      setStatus(
        `正在合成配音... ${resumeFromIndex > 0 ? `(从第${resumeFromIndex + 1}条恢复)` : ""}`,
      );
      setDubbingState("synthesizing");

      let dubbingResult;
      if (selectedEngine === "gptsovits") {
        const targetLang =
          dubbingLanguage === "en"
            ? "en"
            : dubbingLanguage === "tl"
              ? "fil"
              : dubbingLanguage === "ja"
                ? "ja"
                : "en";

        // 检查是否有字幕按说话人分配了克隆声音
        const hasSpeakerClonedVoices = subtitles.some(
          (sub) => sub.speakerId && speakerCloneStatus[sub.speakerId]?.includes("✅"),
        );

        if (hasSpeakerClonedVoices) {
          // 按说话人使用对应的克隆声音批量合成
          const speakerVoiceMap = new Map<number, string>();
          detectedSpeakers.forEach((speaker) => {
            const status = speakerCloneStatus[speaker.id];
            if (status && status.includes("✅")) {
              // 从状态文本中提取 voice_id（格式：✅ 已克隆：voice_name）
              // 实际 voice_id 需要从克隆结果中存储，这里使用 speakerId 映射
              const clonedVoice = subtitles.find(
                (sub) => sub.speakerId === speaker.id && sub.voice?.startsWith("cloned_"),
              );
              if (clonedVoice?.voice) {
                speakerVoiceMap.set(speaker.id, clonedVoice.voice);
              }
            }
          });

          if (speakerVoiceMap.size > 0) {
            // 将 segments 按 speakerId 分组，分别使用对应的克隆声音合成
            const segmentsBySpeaker = new Map<number, typeof segmentsToSynthesize>();
            const speakerIndices = new Map<number, number[]>();

            segmentsToSynthesize.forEach((seg, idx) => {
              const subtitle = subtitles[resumeFromIndex + idx];
              const speakerId = subtitle?.speakerId;
              if (speakerId && speakerVoiceMap.has(speakerId)) {
                if (!segmentsBySpeaker.has(speakerId)) {
                  segmentsBySpeaker.set(speakerId, []);
                  speakerIndices.set(speakerId, []);
                }
                segmentsBySpeaker.get(speakerId)!.push(seg);
                speakerIndices.get(speakerId)!.push(idx);
              }
            });

            // 分别合成每个说话人的片段
            const allResults: Array<{
              index: number;
              text: string;
              voice: string;
              audio_url: string;
              start_time: number;
              duration: number;
            }> = [];
            let currentTime = 0;

            for (const [speakerId, segs] of segmentsBySpeaker) {
              const voiceId = speakerVoiceMap.get(speakerId)!;
              const result = await ttsService.synthesizeWithClonedBatchStream(
                segs,
                voiceId,
                targetLang,
                voiceSpeed,
                (index, _total, _text) => {
                  const globalIndex =
                    resumeFromIndex + (speakerIndices.get(speakerId)?.[index] ?? index);
                  const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
                  setProgress(pct);
                  setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
                },
              );

              if (result.segments) {
                result.segments.forEach((seg, idx) => {
                  const originalIndex = speakerIndices.get(speakerId)?.[idx] ?? idx;
                  allResults.push({
                    index: originalIndex,
                    text: seg.text,
                    voice: voiceId,
                    audio_url: seg.audio_url,
                    start_time: currentTime,
                    duration: seg.duration,
                  });
                  currentTime += seg.duration;
                });
              }
            }

            // 按原始索引排序
            allResults.sort((a, b) => a.index - b.index);

            dubbingResult = {
              success: true,
              segments: allResults,
              engine: "gptsovits-cloned",
              total_duration: currentTime,
            };
          } else {
            // 回退到单一克隆声音或预设声音
            if (clonedVoiceId && selectedVoice === clonedVoiceId) {
              dubbingResult = await ttsService.synthesizeWithClonedBatchStream(
                segmentsToSynthesize,
                clonedVoiceId,
                targetLang,
                voiceSpeed,
                (index, _total, _text) => {
                  const globalIndex = resumeFromIndex + index;
                  const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
                  setProgress(pct);
                  setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
                },
              );
            } else {
              const gptSegments = segmentsToSynthesize.map((seg) => ({
                ...seg,
                voice_id: seg.voice || selectedVoice,
              }));

              dubbingResult = await ttsService.synthesizeGPTSovitsBatchStream(
                gptSegments,
                selectedVoice,
                voiceSpeed,
                (index, _total, _text) => {
                  const globalIndex = resumeFromIndex + index;
                  const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
                  setProgress(pct);
                  setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
                },
              );
            }
          }
        } else if (clonedVoiceId && selectedVoice === clonedVoiceId) {
          dubbingResult = await ttsService.synthesizeWithClonedBatchStream(
            segmentsToSynthesize,
            clonedVoiceId,
            targetLang,
            voiceSpeed,
            (index, _total, _text) => {
              const globalIndex = resumeFromIndex + index;
              const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
              setProgress(pct);
              setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
            },
          );
        } else {
          const gptSegments = segmentsToSynthesize.map((seg) => ({
            ...seg,
            voice_id: seg.voice || selectedVoice,
          }));

          dubbingResult = await ttsService.synthesizeGPTSovitsBatchStream(
            gptSegments,
            selectedVoice,
            voiceSpeed,
            (index, _total, _text) => {
              const globalIndex = resumeFromIndex + index;
              const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
              setProgress(pct);
              setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
            },
          );
        }
      } else if (selectedEngine === "minimax") {
        dubbingResult = await ttsService.synthesizeBatchStream(
          segmentsToSynthesize,
          selectedVoice,
          voiceSpeed,
          "minimax",
          (index, _total, _text) => {
            const globalIndex = resumeFromIndex + index;
            const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
            setProgress(pct);
            setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
          },
        );
      } else {
        // 尝试使用首选引擎，失败时自动降级到 Piper
        try {
          dubbingResult = await ttsService.synthesizeBatchStream(
            segmentsToSynthesize,
            selectedVoice,
            voiceSpeed,
            selectedEngine,
            (index, _total, _text) => {
              const globalIndex = resumeFromIndex + index;
              const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
              setProgress(pct);
              setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
            },
          );
        } catch (ttsError) {
          console.warn("[DubbingPanel] 首选引擎失败，尝试降级到 Piper:", ttsError);
          setStatus("首选引擎失败，正在尝试 Piper...");

          try {
            const piperVoice = mapToPiperVoice(selectedVoice);
            const cleanSegments = normalizeSegmentsForPiper(segmentsToSynthesize, selectedVoice);
            if (cleanSegments.length === 0) {
              throw new Error("降级清洗后无有效字幕段");
            }
            console.log("[DubbingPanel] Piper 降级：", {
              originalVoice: selectedVoice,
              mappedVoice: piperVoice,
              originalCount: segmentsToSynthesize.length,
              cleanCount: cleanSegments.length,
            });
            dubbingResult = await ttsService.synthesizeBatch(
              cleanSegments,
              piperVoice,
              voiceSpeed,
              "piper",
            );
            setProgress(Math.floor(90));
            setStatus(`Piper 批量合成完成 (${cleanSegments.length}段)`);
          } catch (piperError) {
            const piperErrMsg =
              piperError instanceof Error ? piperError.message : String(piperError);
            const ttsErrMsg = ttsError instanceof Error ? ttsError.message : String(ttsError);
            throw new Error(
              `所有 TTS 引擎均失败: 首选(${ttsErrMsg.slice(0, 100)}); Piper(${piperErrMsg.slice(0, 100)})`,
            );
          }
        }
      }

      const newSegments = dubbingResult.segments.map((s) => {
        const filename = s.audio_url.replace("/tts/", "");
        return filename;
      });
      const allSegmentFiles = [...previousSegments, ...newSegments];

      completedSegmentsRef.current = allSegmentFiles;

      setProgress(92);
      setStatus("正在合并音频...");
      setDubbingState("merging");
      onStatusChange?.("merging");

      let localMergedAudioPath = "";
      console.log(
        "[DubbingPanel] 准备合并音频, 段数:",
        allSegmentFiles.length,
        "前3段:",
        allSegmentFiles.slice(0, 3),
      );
      if (allSegmentFiles.length > 0) {
        const mergeResp = await fetch(`${TTS_API_URL}/merge-audio`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segment_files: allSegmentFiles,
            subtitles: subtitles.map((sub) => ({
              start_time: sub.startTime,
              end_time: sub.endTime,
            })),
            async_mode: true,
          }),
        });
        if (!mergeResp.ok) {
          const errData = await mergeResp
            .json()
            .catch(() => ({ detail: `HTTP ${mergeResp.status}` }));
          const errorMessage = `音频合并失败: ${errData.detail || mergeResp.status}`;
          console.error("[DubbingPanel] 合并失败:", errorMessage);
          throw new Error(errorMessage);
        }
        const mergeData = await mergeResp.json();
        const jobId = mergeData.job_id;

        setStatus("正在合并音频...");
        const mergeResult = await pollJobStatus({
          jobId,
          taskName: "音频合并",
          timeoutMs: 300000,
          onProgress: (p) => setProgress(92 + Math.floor(p * 0.03)),
          onMessage: (msg) => setStatus(msg),
          shouldStop: () => !mountedRef.current,
        });
        if (!mergeResult || Object.keys(mergeResult).length === 0) {
          try {
            const finalResp = await fetch(`${TTS_API_URL}/job/${jobId}/status`);
            if (finalResp.ok) {
              const finalStatus = await finalResp.json();
              if (finalStatus.status === "failed") {
                throw new Error(`音频合并失败: ${finalStatus.error || "未知错误"}`);
              }
            }
          } catch (fetchErr) {
            if (fetchErr instanceof Error && fetchErr.message.startsWith("音频合并失败")) {
              throw fetchErr;
            }
          }
          throw new Error("合并音频失败：未获取到音频文件路径（任务可能超时或服务异常）");
        }
        localMergedAudioPath = mergeResult?.audio_path || "";
        console.log("[DubbingPanel] 合并完整结果:", JSON.stringify(mergeResult, null, 2));
        console.log("[DubbingPanel] audio_path 类型:", typeof mergeResult?.audio_path);
        console.log("[DubbingPanel] audio_path 值:", mergeResult?.audio_path);
        console.log(
          "[DubbingPanel] result 所有键:",
          mergeResult ? Object.keys(mergeResult) : "null",
        );
        if (!localMergedAudioPath && mergeResult) {
          console.error("[DubbingPanel] ⚠️ 合并结果存在但 audio_path 为空，可能的原因:");
          console.error("  1. FFmpeg 合并失败（检查后端日志）");
          console.error("  2. 部分音频文件缺失（293段中可能有缺失）");
          console.error("  3. Job 系统返回格式异常");
        }
      }

      if (!localMergedAudioPath) {
        console.error("[DubbingPanel] 合并音频路径为空，无法继续替换配音");
        throw new Error("合并音频失败：未获取到音频文件路径");
      }

      // 如果启用了背景音乐保留，混回背景音
      let finalAudioPath = localMergedAudioPath;
      if (enableBackgroundMusic && separatedAudioInfo?.accompaniment_path) {
        try {
          setStatus("正在混回背景音乐...");
          const mixResult = await ttsService.mixBackgroundAudio(
            localMergedAudioPath,
            separatedAudioInfo.accompaniment_path,
          );
          if (mixResult.success) {
            finalAudioPath = mixResult.mixed_path;
            setMixedAudioPath(mixResult.mixed_path);
            console.log("[DubbingPanel] 背景音乐混回完成:", mixResult);
          }
        } catch (mixError) {
          console.warn("[DubbingPanel] 背景音乐混回失败，使用原配音:", mixError);
          // 混回失败不影响主流程，使用合并后的配音继续
        }
      }

      setMergedAudioPath(finalAudioPath);
      setDubbingStep(1);
      setProgress(100);
      setStatus('配音音频已生成，请点击"替换配音"继续');
      onStatusChange?.("idle");
      setIsReplacingAudio(false);
    } catch (error) {
      console.error("[DubbingPanel] Generate dubbing error:", error);
      const errMsg = error instanceof Error ? error.message : "未知错误";
      setStatus(
        `配音生成失败：${errMsg}${completedSegmentsRef.current.length > 0 ? `（已合成 ${completedSegmentsRef.current.length} 条，点击重试从断点继续）` : ""}`,
      );
      setDubbingState("failed");
      setErrorDetails(errMsg);
      onStatusChange?.("failed");
      setIsReplacingAudio(false);
    }
  };

  const handleReplaceAudioTrack = async () => {
    if (!sourceVideoPath || !mergedAudioPath) {
      alert("请先生成配音音频");
      return;
    }

    setIsReplacingAudio(true);
    setDubbingState("replacing");
    setErrorDetails("");
    onStatusChange?.("replacing");

    try {
      const baseName = videoName.replace(/\.[^.]+$/, "");
      const outputFilename = `${baseName}_replaced.mp4`;

      setStatus("正在提交音频替换任务...");
      const replaceResp = await fetch(`${TTS_API_URL}/replace-audio-async`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_video_path: sourceVideoPath,
          audio_path: mergedAudioPath,
          output_filename: outputFilename,
        }),
      });
      if (!replaceResp.ok) {
        const errData = await replaceResp
          .json()
          .catch(() => ({ detail: `HTTP ${replaceResp.status}` }));
        throw new Error(`音频替换失败: ${errData.detail || replaceResp.status}`);
      }
      const replaceData = await replaceResp.json();
      const replaceJobId = replaceData.job_id;

      setStatus("正在替换配音...");
      const replaceResult = await pollJobStatus({
        jobId: replaceJobId,
        taskName: "音频替换",
        timeoutMs: 600000,
        onProgress: (p) => setProgress(p),
        onMessage: (msg) => setStatus(msg),
        shouldStop: () => !mountedRef.current,
      });

      setReplacedVideoPath(replaceResult.output_path || "");
      setDubbingStep(2);
      setProgress(100);
      setStatus('配音已替换，请点击"烧录字幕"导出视频');
      onStatusChange?.("idle");
      setIsReplacingAudio(false);
    } catch (error) {
      console.error("[DubbingPanel] Replace audio track error:", error);
      const errMsg = error instanceof Error ? error.message : "未知错误";
      setStatus(`音频替换失败：${errMsg}`);
      setDubbingState("failed");
      setErrorDetails(errMsg);
      onStatusChange?.("failed");
      setIsReplacingAudio(false);
    }
  };

  const handleLipSync = async () => {
    if (!replacedVideoPath || !mergedAudioPath) {
      alert("请先生成配音并替换音轨");
      return;
    }

    const confirmed = await showConfirm("口型同步需要 GPU，可能需要几分钟。是否继续？", {
      title: "口型同步确认",
    });
    if (!confirmed) return;

    setIsLipSyncing(true);
    setDubbingState("lip-syncing");
    setErrorDetails("");
    onStatusChange?.("lip-syncing");

    try {
      setStatus("正在进行口型同步...");

      const result = await ttsService.lipSync(replacedVideoPath, mergedAudioPath);

      if (result.success && result.video_path) {
        setLipSyncedVideoPath(result.video_path);
        setEnableLipSync(true);
        setStatus('口型同步完成！可以点击"烧录字幕"导出视频');
      } else {
        throw new Error(result.message || "口型同步失败");
      }
    } catch (error) {
      console.error("[DubbingPanel] 口型同步失败:", error);
      const errMsg = error instanceof Error ? error.message : "未知错误";
      setStatus(`口型同步失败：${errMsg}`);
      setErrorDetails(errMsg);
      setDubbingState("failed");
      onStatusChange?.("failed");
    } finally {
      setIsLipSyncing(false);
    }
  };

  const handleBurnSubtitles = async () => {
    if (!replacedVideoPath) {
      alert("请先替换配音");
      return;
    }

    setIsReplacingAudio(true);
    setDubbingState("burning");
    setErrorDetails("");
    onStatusChange?.("burning");

    // 如果启用了口型同步，使用口型同步后的视频
    const sourceVideoPath = lipSyncedVideoPath || replacedVideoPath;

    try {
      const srtContent = subtitles
        .map((sub, i) => {
          const text = sub.translatedText || sub.sourceText;
          const ms = String(Math.floor((sub.endTime % 1) * 1000)).padStart(3, "0");
          const ss = String(Math.floor(sub.endTime % 60)).padStart(2, "0");
          const mm = String(Math.floor((sub.endTime / 60) % 60)).padStart(2, "0");
          const hh = String(Math.floor(sub.endTime / 3600)).padStart(2, "0");
          const msS = String(Math.floor((sub.startTime % 1) * 1000)).padStart(3, "0");
          const ssS = String(Math.floor(sub.startTime % 60)).padStart(2, "0");
          const mmS = String(Math.floor((sub.startTime / 60) % 60)).padStart(2, "0");
          const hhS = String(Math.floor(sub.startTime / 3600)).padStart(2, "0");
          return `${i + 1}\n${hhS}:${mmS}:${ssS},${msS} --> ${hh}:${mm}:${ss},${ms}\n${text}\n`;
        })
        .join("\n\n");

      const baseName = videoName.replace(/\.[^.]+$/, "");
      const outputFilename = `${baseName}_dubbed_${dubbingLanguage}.mp4`;

      setStatus("正在提交字幕烧录任务...");
      const burnResp = await fetch(`${TTS_API_URL}/burn-subtitles-async`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_video_path: sourceVideoPath,
          srt_content: srtContent,
          output_filename: outputFilename,
        }),
      });
      if (!burnResp.ok) {
        const errData = await burnResp.json().catch(() => ({ detail: `HTTP ${burnResp.status}` }));
        throw new Error(`字幕烧录失败: ${errData.detail || burnResp.status}`);
      }
      const burnData = await burnResp.json();
      const burnJobId = burnData.job_id;

      setStatus("正在烧录字幕...");
      const burnResult = await pollJobStatus({
        jobId: burnJobId,
        taskName: "字幕烧录",
        timeoutMs: 600000,
        onProgress: (p) => setProgress(p),
        onMessage: (msg) => setStatus(msg),
        shouldStop: () => !mountedRef.current,
      });

      setDubbingStep(3);
      setProgress(100);
      setStatus("视频导出完成！");
      onStatusChange?.("done");

      if (burnResult.output_path) {
        onDubbingComplete?.({
          videoPath: burnResult.output_path,
          audioPath: mergedAudioPath || undefined,
        });
        if (videoName) {
          setCurrentDraftName(videoName);
        }
      }

      completedSegmentsRef.current = [];

      if (isTauri) {
        try {
          const { confirm } = await import("@tauri-apps/plugin-dialog");
          await confirm(`配音生成成功！\n输出：${burnResult?.output_path}`, {
            title: "配音完成",
            okLabel: "打开文件夹",
            cancelLabel: "关闭",
          });
          const outputPath = burnResult?.output_path;
          if (outputPath) await openFolder(outputPath);
        } catch {}
      } else {
        alert("配音生成成功！视频音轨已替换。");
      }

      setTimeout(() => {
        setIsReplacingAudio(false);
        setProgress(0);
        setStatus("");
        onStatusChange?.("idle");
      }, 2000);
    } catch (error) {
      console.error("[DubbingPanel] Burn subtitles error:", error);
      const errMsg = error instanceof Error ? error.message : "未知错误";
      setStatus(`字幕烧录失败：${errMsg}`);
      setDubbingState("failed");
      setErrorDetails(errMsg);
      onStatusChange?.("failed");
      setIsReplacingAudio(false);
    }
  };

  const hasTranslatedText = subtitles.some((sub) => sub.translatedText || sub.sourceText);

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
        🎤{" "}
        {dubbingLanguage === "en"
          ? "英文配音"
          : dubbingLanguage === "ja"
            ? "日语配音"
            : "菲律宾语配音"}
      </h3>

      {health?.status === "healthy" ? (
        <div
          style={{
            padding: "8px 12px",
            backgroundColor: "rgba(46, 204, 113, 0.1)",
            borderRadius: "8px",
            marginBottom: "12px",
            fontSize: "12px",
            color: "#2ecc71",
          }}
        >
          ✅ {health.engine}
        </div>
      ) : (
        <div
          style={{
            padding: "12px",
            backgroundColor: "rgba(231, 76, 60, 0.1)",
            borderRadius: "8px",
            marginBottom: "12px",
            fontSize: "12px",
            color: "#e74c3c",
          }}
        >
          ⚠️ TTS 服务不可用
          <br />
          <span style={{ color: "#999" }}>
            运行 <code>python tts_api.py</code> 启动服务
          </span>
        </div>
      )}

      <div style={{ marginBottom: "12px" }}>
        <label
          style={{
            display: "block",
            fontSize: "12px",
            color: "#999",
            marginBottom: "4px",
          }}
        >
          配音语言
        </label>
        <select
          value={dubbingLanguage}
          onChange={(e) => setDubbingLanguage(e.target.value as "en" | "tl" | "ja")}
          style={{
            width: "100%",
            padding: "6px 8px",
            backgroundColor: "#2a2a2e",
            color: "#d4d4d8",
            border: "1px solid #3a3a3e",
            borderRadius: "6px",
            fontSize: "12px",
          }}
        >
          <option value="en">英语配音</option>
          <option value="tl">菲律宾语配音</option>
          <option value="ja">日语配音</option>
        </select>
      </div>

      {/* 自动识别按钮 */}
      {subtitles.length > 0 && sourceVideoPath && (
        <button
          onClick={handleAutoSpeakerRecognition}
          disabled={isReplacingAudio}
          style={{
            width: "100%",
            padding: "8px 12px",
            backgroundColor: "#2ecc71",
            color: "white",
            border: "none",
            borderRadius: "8px",
            fontSize: "12px",
            fontWeight: "600",
            cursor: isReplacingAudio ? "not-allowed" : "pointer",
            marginBottom: "12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
          }}
        >
          {isRecognizing ? (
            <>
              <span style={{ animation: "spin 1s linear infinite" }}>🔄</span>
              {recognizeStep === "extract" && "正在提取音频"}
              {recognizeStep === "diarize" && "正在识别说话人"}
              {recognizeStep === "map" && "正在映射声音"}
              {recognizeStep === "assign" && "正在更新字幕"}
              {countdown > 0 && (
                <span style={{ marginLeft: "4px", opacity: 0.8 }}>({countdown}s)</span>
              )}
            </>
          ) : (
            <>🔍 自动识别说话人</>
          )}
        </button>
      )}

      <TTSEngineSelector
        selectedEngine={selectedEngine}
        onEngineChange={setSelectedEngine}
        onEnginesUpdate={setEngineList}
      />

      {/* 高质量翻译选项 */}
      <div
        style={{
          marginBottom: "12px",
          padding: "10px",
          backgroundColor: "rgba(155, 89, 182, 0.1)",
          borderRadius: "8px",
          border: "1px solid rgba(155, 89, 182, 0.3)",
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            cursor: "pointer",
            fontSize: "12px",
            color: "#d4d4d8",
          }}
        >
          <input
            type="checkbox"
            checked={enableQualityTranslation}
            onChange={(e) => setEnableQualityTranslation(e.target.checked)}
            style={{
              width: "16px",
              height: "16px",
              accentColor: "#9b59b6",
            }}
          />
          <span style={{ fontWeight: "500" }}>✨ 高质量翻译</span>
          <span style={{ fontSize: "10px", color: "#888" }}>(直译→反思→意译，需要 LLM API)</span>
        </label>
        {!enableQualityTranslation && (
          <div style={{ fontSize: "10px", color: "#666", marginTop: "4px", marginLeft: "24px" }}>
            关闭时使用 Argos Translate（快速但质量一般）
          </div>
        )}

        {/* 时间适配选项 */}
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            marginTop: "10px",
            cursor: "pointer",
            color: "#d4d4d4",
          }}
        >
          <input
            type="checkbox"
            checked={enableTimeAdaptation}
            onChange={(e) => setEnableTimeAdaptation(e.target.checked)}
            style={{
              width: "16px",
              height: "16px",
              accentColor: "#e67e22",
            }}
          />
          <span style={{ fontWeight: "500" }}>⏱️ 时间适配</span>
          <span style={{ fontSize: "10px", color: "#888" }}>(多级策略，自动调整语速)</span>
        </label>
        {enableTimeAdaptation && (
          <div style={{ fontSize: "10px", color: "#666", marginTop: "4px", marginLeft: "24px" }}>
            启用 LLM 精简 + 速度控制 + fade-out 截断
          </div>
        )}
      </div>

      {/* 克隆视频声音区域 */}
      {gptsovitsAvailable && (
        <div
          style={{
            marginBottom: "12px",
            padding: "12px",
            backgroundColor: "rgba(46, 204, 113, 0.1)",
            borderRadius: "8px",
            border: "1px solid rgba(46, 204, 113, 0.3)",
          }}
        >
          <div
            style={{
              fontSize: "12px",
              color: "#2ecc71",
              marginBottom: "8px",
              fontWeight: "600",
            }}
          >
            🎙️ 克隆视频声音
          </div>
          <div style={{ fontSize: "11px", color: "#888", marginBottom: "8px" }}>
            提取视频中人声，克隆音色后生成多语言配音（保持原说话人声音）
          </div>

          {clonedVoiceId ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                marginBottom: "8px",
              }}
            >
              <span style={{ fontSize: "12px", color: "#2ecc71" }}>
                ✅ 已克隆：「{clonedVoiceName}」
              </span>
              <button
                onClick={() => {
                  setClonedVoiceId(null);
                  setClonedVoiceName("");
                  setSelectedVoice("en-US-AriaNeural");
                }}
                style={{
                  padding: "2px 8px",
                  fontSize: "10px",
                  backgroundColor: "#444",
                  color: "#999",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                清除
              </button>
            </div>
          ) : (
            <div style={{ marginBottom: "8px" }}>
              <button
                onClick={() => setShowVoiceManager(true)}
                style={{
                  width: "100%",
                  padding: "6px 12px",
                  fontSize: "11px",
                  backgroundColor: "#3a3a3e",
                  color: "#d4d4d8",
                  border: "1px solid #4a4a4e",
                  borderRadius: "6px",
                  cursor: "pointer",
                  marginBottom: "8px",
                }}
              >
                📋 管理克隆声音
              </button>
            </div>
          )}
          <button
            onClick={async () => {
              setCloneStatus("正在提取参考音频并识别文本...");
              const base64 = await extractReferenceAudio();
              if (base64) {
                setShowCloneDialog(true);
                setCloneStatus("");
              } else {
                setCloneStatus("");
              }
            }}
            disabled={!sourceVideoPath || isCloning || isRecognizingRefAudio}
            style={{
              width: "100%",
              padding: "6px 12px",
              fontSize: "11px",
              backgroundColor: "#2ecc71",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: sourceVideoPath && !isCloning ? "pointer" : "not-allowed",
              opacity: sourceVideoPath && !isCloning ? 1 : 0.5,
            }}
          >
            🎤 提取并克隆视频声音
          </button>

          {cloneStatus && (
            <div style={{ fontSize: "11px", color: "#4a90d9", marginTop: "4px" }}>
              {cloneStatus}
            </div>
          )}
        </div>
      )}

      {/* 克隆对话框 */}
      {showCloneDialog && (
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
              padding: "20px",
              width: "400px",
              maxWidth: "90%",
            }}
          >
            <h4
              style={{
                fontSize: "14px",
                color: "#fff",
                marginBottom: "16px",
              }}
            >
              🎙️ 克隆视频声音
            </h4>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  color: "#999",
                  marginBottom: "4px",
                }}
              >
                参考音频语言
              </label>
              <select
                value={refAudioLang}
                onChange={(e) => setRefAudioLang(e.target.value)}
                style={{
                  width: "100%",
                  padding: "6px 8px",
                  backgroundColor: "#2a2a2e",
                  color: "#d4d4d8",
                  border: "1px solid #3a3a3e",
                  borderRadius: "6px",
                  fontSize: "12px",
                }}
              >
                <option value="zh">中文</option>
                <option value="en">英文</option>
                <option value="ja">日文</option>
                <option value="ko">韩文</option>
                <option value="fil">菲律宾语</option>
              </select>
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  color: "#999",
                  marginBottom: "4px",
                }}
              >
                参考音频说的内容（5-15秒清晰人声）
              </label>
              <textarea
                value={refPromptText}
                onChange={(e) => setRefPromptText(e.target.value)}
                placeholder={
                  isRecognizingRefAudio ? "正在识别音频内容..." : "请输入视频中这段话说的内容..."
                }
                disabled={isRecognizingRefAudio}
                style={{
                  width: "100%",
                  padding: "8px",
                  backgroundColor: "#2a2a2e",
                  color: "#d4d4d8",
                  border: "1px solid #3a3a3e",
                  borderRadius: "6px",
                  fontSize: "12px",
                  minHeight: "80px",
                  resize: "vertical",
                  opacity: isRecognizingRefAudio ? 0.6 : 1,
                }}
              />
              {isRecognizingRefAudio && (
                <div
                  style={{
                    fontSize: "11px",
                    color: "#4a90d9",
                    marginTop: "4px",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <div
                    style={{
                      width: "10px",
                      height: "10px",
                      border: "2px solid #4a90d9",
                      borderTopColor: "transparent",
                      borderRadius: "50%",
                      animation: "spin 1s linear infinite",
                    }}
                  />
                  正在自动识别音频内容...
                </div>
              )}
              <div style={{ fontSize: "10px", color: "#666", marginTop: "4px" }}>
                {refPromptText
                  ? "已自动识别，可手动修正"
                  : "GPT-SoVITS 会克隆这个声音，然后用相同的音色生成目标语言的配音"}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                gap: "8px",
                justifyContent: "flex-end",
              }}
            >
              <button
                onClick={() => setShowCloneDialog(false)}
                style={{
                  padding: "8px 16px",
                  fontSize: "12px",
                  backgroundColor: "#444",
                  color: "#999",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                取消
              </button>
              <button
                onClick={handleCloneVoice}
                disabled={isCloning || !refAudioBase64 || !refPromptText.trim()}
                style={{
                  padding: "8px 16px",
                  fontSize: "12px",
                  backgroundColor: isCloning ? "#666" : "#2ecc71",
                  color: "white",
                  border: "none",
                  borderRadius: "6px",
                  cursor: isCloning ? "not-allowed" : "pointer",
                }}
              >
                {isCloning ? "克隆中..." : "开始克隆"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ marginBottom: "12px" }}>
        <label
          style={{
            display: "block",
            fontSize: "12px",
            color: "#999",
            marginBottom: "4px",
          }}
        >
          声音选择{" "}
          {selectedEngine === "gptsovits"
            ? "(GPT-SoVITS 角色)"
            : selectedEngine === "minimax"
              ? "(MiniMax 音色)"
              : ""}
        </label>
        <select
          value={selectedVoice}
          onChange={(e) => setSelectedVoice(e.target.value)}
          style={{
            width: "100%",
            padding: "6px 8px",
            backgroundColor: "#2a2a2e",
            color: "#d4d4d8",
            border: "1px solid #3a3a3e",
            borderRadius: "6px",
            fontSize: "12px",
          }}
        >
          {(VOICES[selectedEngine]?.[LANGUAGE_MAP[dubbingLanguage]] || []).map((voice) => (
            <option key={voice.value} value={voice.value}>
              {voice.label}
            </option>
          ))}
        </select>
      </div>

      <div style={{ marginBottom: "12px" }}>
        <label
          style={{
            display: "block",
            fontSize: "12px",
            color: "#999",
            marginBottom: "4px",
          }}
        >
          语速: {voiceSpeed.toFixed(1)}x
        </label>
        <input
          type="range"
          min="0.5"
          max="2.0"
          step="0.1"
          value={voiceSpeed}
          onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
          style={{ width: "100%" }}
        />
      </div>

      {/* 背景音乐保留选项 */}
      <div
        style={{
          marginBottom: "12px",
          padding: "10px",
          backgroundColor: "rgba(46, 204, 113, 0.1)",
          borderRadius: "8px",
          border: "1px solid rgba(46, 204, 113, 0.3)",
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            cursor: "pointer",
            fontSize: "12px",
            color: "#d4d4d8",
          }}
        >
          <input
            type="checkbox"
            checked={enableBackgroundMusic}
            onChange={(e) => setEnableBackgroundMusic(e.target.checked)}
            style={{ width: "16px", height: "16px" }}
          />
          <span>🎵 保留背景音乐</span>
        </label>
        <div
          style={{
            fontSize: "11px",
            color: "#888",
            marginTop: "4px",
            marginLeft: "24px",
          }}
        >
          分离人声后，混回原视频背景音乐（需安装 Demucs）
        </div>
      </div>

      {/* 说话人克隆区域 */}
      {detectedSpeakers.length > 0 && (
        <div
          style={{
            marginBottom: "12px",
            padding: "12px",
            backgroundColor: "rgba(155, 89, 182, 0.1)",
            borderRadius: "8px",
            border: "1px solid rgba(155, 89, 182, 0.3)",
          }}
        >
          <div
            style={{
              fontSize: "12px",
              color: "#9b59b6",
              marginBottom: "8px",
              fontWeight: "600",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span>🎭 说话人声音克隆</span>
            <button
              onClick={handleCloneAllSpeakers}
              style={{
                padding: "4px 10px",
                fontSize: "11px",
                backgroundColor: "#9b59b6",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              全部克隆
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {detectedSpeakers.map((speaker) => (
              <div
                key={speaker.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "6px 10px",
                  backgroundColor: "#2a2a2e",
                  borderRadius: "6px",
                }}
              >
                <span style={{ fontSize: "12px", color: "#d4d4d8" }}>{speaker.label}</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  {speakerCloneStatus[speaker.id] && (
                    <span style={{ fontSize: "11px", color: "#888" }}>
                      {speakerCloneStatus[speaker.id]}
                    </span>
                  )}
                  <button
                    onClick={() => handleCloneSpeaker(speaker.id)}
                    disabled={speakerCloneStatus[speaker.id]?.startsWith("正在")}
                    style={{
                      padding: "4px 10px",
                      fontSize: "11px",
                      backgroundColor: speakerCloneStatus[speaker.id]?.startsWith("✅")
                        ? "#2ecc71"
                        : "#3a3a3e",
                      color: "white",
                      border: "none",
                      borderRadius: "4px",
                      cursor: speakerCloneStatus[speaker.id]?.startsWith("正在")
                        ? "not-allowed"
                        : "pointer",
                      opacity: speakerCloneStatus[speaker.id]?.startsWith("正在") ? 0.6 : 1,
                    }}
                  >
                    {speakerCloneStatus[speaker.id]?.startsWith("✅") ? "已克隆" : "克隆声音"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 声音分配面板 */}
      {subtitles.length > 0 && (
        <VoiceAssignmentPanel
          subtitles={subtitles}
          onSubtitlesChange={onSubtitlesChange || (() => {})}
          engine={selectedEngine}
          language={dubbingLanguage}
        />
      )}

      {subtitles.length > 0 && hasTranslatedText ? (
        <div style={{ marginBottom: "12px" }}>
          <div
            style={{
              fontSize: "12px",
              color: "#999",
              marginBottom: "8px",
            }}
          >
            单句预览（点击播放）：
          </div>
          <div
            style={{
              maxHeight: "200px",
              overflowY: "auto",
              borderRadius: "8px",
              border: "1px solid #2a2a2e",
            }}
          >
            {subtitles.slice(0, 5).map((sub, index) => (
              <div
                key={sub.id}
                onClick={() =>
                  previewIndex === index && isPlaying
                    ? handleStopPreview()
                    : handlePreview(sub, index)
                }
                style={{
                  padding: "8px 12px",
                  borderBottom: index < 4 ? "1px solid #2a2a2e" : "none",
                  cursor: previewIndex === index && isPlaying ? "pointer" : "pointer",
                  backgroundColor: previewIndex === index ? "#2a2a2e" : "transparent",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span
                  style={{
                    fontSize: "11px",
                    color: "#666",
                    minWidth: "40px",
                  }}
                >
                  {Math.floor(sub.startTime)}s
                </span>
                <span
                  style={{
                    fontSize: "12px",
                    color: previewIndex === index && isPlaying ? "#4a90d9" : "#d4d4d8",
                    flex: 1,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {sub.translatedText || sub.sourceText}
                </span>
                {previewIndex === index && isPlaying ? (
                  <span style={{ color: "#e74c3c", fontSize: "12px" }}>⏹</span>
                ) : (
                  <span style={{ color: "#4a90d9", fontSize: "12px" }}>▶</span>
                )}
              </div>
            ))}
            {subtitles.length > 5 && (
              <div
                style={{
                  padding: "8px 12px",
                  textAlign: "center",
                  fontSize: "11px",
                  color: "#666",
                }}
              >
                还有 {subtitles.length - 5} 条字幕...
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          style={{
            padding: "16px",
            textAlign: "center",
            fontSize: "12px",
            color: "#666",
            marginBottom: "12px",
          }}
        >
          {subtitles.length === 0 ? "请先转写字幕" : "暂无翻译文本"}
        </div>
      )}

      {status && (
        <div
          style={{
            padding: "8px 12px",
            backgroundColor:
              dubbingState === "failed" ? "rgba(231, 76, 60, 0.1)" : "rgba(74, 144, 217, 0.1)",
            borderRadius: "8px",
            marginBottom: "12px",
            fontSize: "12px",
            color: dubbingState === "failed" ? "#e74c3c" : "#4a90d9",
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {isReplacingAudio && (
              <div
                style={{
                  width: "60px",
                  height: "4px",
                  backgroundColor: "#2a2a2e",
                  borderRadius: "2px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${progress}%`,
                    height: "100%",
                    backgroundColor: "#4a90d9",
                    transition: "width 0.3s",
                  }}
                />
              </div>
            )}
            {status}
          </div>
          {errorDetails && dubbingState === "failed" && (
            <div style={{ fontSize: "11px", color: "#e74c3c", opacity: 0.8 }}>
              错误详情: {errorDetails}
            </div>
          )}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div
          style={{
            fontSize: "12px",
            color: "#999",
            marginBottom: "4px",
            textAlign: "center",
          }}
        >
          配音流程（3步）
        </div>

        <button
          onClick={handleGenerateDubbing}
          disabled={isReplacingAudio || health?.status !== "healthy" || subtitles.length === 0}
          style={{
            width: "100%",
            padding: "10px 16px",
            backgroundColor:
              isReplacingAudio && dubbingStep === 0
                ? "#666"
                : dubbingStep >= 1
                  ? "#2ecc71"
                  : "#4a90d9",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor:
              isReplacingAudio || health?.status !== "healthy" || subtitles.length === 0
                ? "not-allowed"
                : "pointer",
            fontSize: "13px",
            fontWeight: "500",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            opacity: dubbingStep >= 1 ? 0.7 : 1,
          }}
        >
          {dubbingStep >= 1 ? "✅ 1. 生成配音" : "🎤 1. 生成配音"}
        </button>

        <button
          onClick={handleReplaceAudioTrack}
          disabled={isReplacingAudio || dubbingStep < 1 || !mergedAudioPath}
          title={!mergedAudioPath && dubbingStep >= 1 ? "配音音频路径未获取到，请重新生成配音" : ""}
          style={{
            width: "100%",
            padding: "10px 16px",
            backgroundColor:
              isReplacingAudio && dubbingStep === 1
                ? "#666"
                : dubbingStep >= 2
                  ? "#2ecc71"
                  : "#e67e22",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor:
              isReplacingAudio || dubbingStep < 1 || !mergedAudioPath ? "not-allowed" : "pointer",
            fontSize: "13px",
            fontWeight: "500",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            opacity: dubbingStep < 1 ? 0.4 : dubbingStep >= 2 ? 0.7 : 1,
          }}
        >
          {dubbingStep >= 2
            ? "✅ 2. 替换配音"
            : !mergedAudioPath && dubbingStep >= 1
              ? "⚠️ 2. 替换配音（音频路径缺失）"
              : "🔄 2. 替换配音"}
        </button>

        {/* 口型同步按钮 */}
        <button
          onClick={handleLipSync}
          disabled={isLipSyncing || dubbingStep < 2 || !replacedVideoPath || !mergedAudioPath}
          title={!replacedVideoPath ? "请先替换配音" : "使用 MuseTalk 进行口型同步（需要 GPU）"}
          style={{
            width: "100%",
            padding: "10px 16px",
            backgroundColor: isLipSyncing ? "#666" : lipSyncedVideoPath ? "#2ecc71" : "#9b59b6",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor: isLipSyncing || dubbingStep < 2 ? "not-allowed" : "pointer",
            fontSize: "13px",
            fontWeight: "500",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            opacity: dubbingStep < 2 ? 0.4 : 1,
          }}
        >
          {lipSyncedVideoPath ? "✅ 口型同步" : isLipSyncing ? "⏳ 口型同步中..." : "🎭 口型同步"}
        </button>

        <button
          onClick={handleBurnSubtitles}
          disabled={isReplacingAudio || dubbingStep < 2 || !replacedVideoPath}
          style={{
            width: "100%",
            padding: "10px 16px",
            backgroundColor:
              isReplacingAudio && dubbingStep === 2
                ? "#666"
                : dubbingStep >= 3
                  ? "#2ecc71"
                  : "#9b59b6",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor:
              isReplacingAudio || dubbingStep < 2 || !replacedVideoPath ? "not-allowed" : "pointer",
            fontSize: "13px",
            fontWeight: "500",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            opacity: dubbingStep < 2 ? 0.4 : dubbingStep >= 3 ? 0.7 : 1,
          }}
        >
          {dubbingStep >= 3 ? "✅ 3. 烧录字幕" : "📝 3. 烧录字幕（配音视频）"}
        </button>

        <button
          onClick={() => setMediaSearchVisible(true)}
          style={{
            width: "100%",
            padding: "10px 16px",
            backgroundColor: "#2ecc71",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: "500",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
          }}
        >
          🎬 搜索素材
        </button>
      </div>

      {/* 克隆声音管理面板弹窗 */}
      {showVoiceManager && (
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
              padding: "20px",
              width: "500px",
              maxWidth: "90%",
              maxHeight: "80vh",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "16px",
              }}
            >
              <h4
                style={{
                  fontSize: "14px",
                  color: "#fff",
                  margin: 0,
                }}
              >
                📋 克隆声音管理
              </h4>
              <button
                onClick={() => setShowVoiceManager(false)}
                style={{
                  padding: "4px 10px",
                  fontSize: "12px",
                  backgroundColor: "#444",
                  color: "#999",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                ✕ 关闭
              </button>
            </div>
            <ClonedVoiceManager
              onVoiceSelect={(voiceId) => {
                setSelectedVoice(voiceId);
                setShowVoiceManager(false);
                // 如果选择了克隆声音，自动切换到 gptsovits 引擎
                setSelectedEngine("gptsovits");
              }}
              selectedVoiceId={selectedVoice}
            />
          </div>
        </div>
      )}

      <MediaSearchPanel
        visible={mediaSearchVisible}
        onClose={() => setMediaSearchVisible(false)}
        draftName={currentDraftName}
        onVideoAdded={(path) => {
          console.log("视频已添加到草稿:", path);
        }}
      />
    </div>
  );
}

export default DubbingPanel;

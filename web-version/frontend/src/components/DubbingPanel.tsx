import { useState, useEffect, useRef } from "react";
import {
  ttsService,
  TTS_API_URL,
  mapToPiperVoice,
  normalizeSegmentsForPiper,
} from "../services/ttsService";
import type { TTSHealth } from "../services/ttsService";
import { fileApi } from "../services/api";
import TTSEngineSelector from "./TTSEngineSelector";
import VoicePreview from "./VoicePreview";
import {
  SubtitleSegment,
  TTSEngineType,
} from "../types";

interface DubbingPanelProps {
  subtitles: SubtitleSegment[];
  videoName: string;
  targetLanguage: string;
  fileId?: string;
  onSubtitlesChange?: (subtitles: SubtitleSegment[]) => void;
  onStatusChange?: (status: string) => void;
  onDubbingComplete?: (result: { videoUrl: string; audioUrl?: string }) => void;
}

type VoiceOption = { value: string; label: string };

const LANGUAGE_MAP: Record<string, string> = {
  en: "en",
  tl: "fil",
  ja: "ja",
  zh: "zh",
};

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
    fil: [],
    ja: [],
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

async function pollTtsJob(
  jobId: string,
  taskName: string,
  timeoutMs: number,
  onProgress?: (p: number) => void,
  onMessage?: (msg: string) => void,
): Promise<Record<string, unknown>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const resp = await fetch(`${TTS_API_URL}/job/${jobId}/status`);
    if (!resp.ok) throw new Error(`${taskName}状态查询失败`);
    const data = await resp.json();
    if (data.status === "completed") {
      onProgress?.(1);
      return data.result || data;
    }
    if (data.status === "failed") {
      throw new Error(`${taskName}失败: ${data.error || "未知错误"}`);
    }
    if (data.progress !== undefined) onProgress?.(data.progress);
    if (data.message) onMessage?.(data.message);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`${taskName}超时`);
}

async function fetchAudioAsBase64(audioUrl: string): Promise<string> {
  const resp = await fetch(audioUrl);
  const blob = await resp.blob();
  const arrayBuffer = await blob.arrayBuffer();
  const uint8 = new Uint8Array(arrayBuffer);
  let binary = "";
  for (let i = 0; i < uint8.length; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}

export function DubbingPanel({
  subtitles,
  videoName,
  targetLanguage,
  fileId,
  onSubtitlesChange,
  onStatusChange,
  onDubbingComplete,
}: DubbingPanelProps) {
  const [selectedEngine, setSelectedEngine] = useState<TTSEngineType>("edge");
  const [dubbingLanguage, setDubbingLanguage] = useState<string>(
    targetLanguage === "tl" ? "tl" : targetLanguage === "ja" ? "ja" : targetLanguage === "zh" ? "zh" : "en",
  );
  const [health, setHealth] = useState<TTSHealth | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState("");
  const [voiceSpeed, setVoiceSpeed] = useState(1.0);
  const [selectedVoice, setSelectedVoice] = useState("en-US-AriaNeural");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const completedSegmentsRef = useRef<string[]>([]);
  const mountedRef = useRef(true);
  const timersRef = useRef<ReturnType<typeof setInterval>[]>([]);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [recognizeStep, setRecognizeStep] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [gptsovitsAvailable, setGptsovitsAvailable] = useState(false);
  const [clonedVoiceId, setClonedVoiceId] = useState<string | null>(null);
  const [clonedVoiceName, setClonedVoiceName] = useState("");
  const [isCloning, setIsCloning] = useState(false);
  const [cloneStatus, setCloneStatus] = useState("");
  const [showCloneDialog, setShowCloneDialog] = useState(false);
  const [refAudioBase64, setRefAudioBase64] = useState("");
  const [refPromptText, setRefPromptText] = useState("");
  const [refAudioLang, setRefAudioLang] = useState("zh");
  const [isRecognizingRefAudio, setIsRecognizingRefAudio] = useState(false);
  const [dubbingStep, setDubbingStep] = useState<0 | 1 | 2 | 3>(0);
  const [mergedAudioPath, setMergedAudioPath] = useState("");
  const [replacedVideoPath, setReplacedVideoPath] = useState("");
  const [dubbingState, setDubbingState] = useState<
    "idle" | "synthesizing" | "merging" | "replacing" | "burning" | "completed" | "failed"
  >("idle");
  const [errorDetails, setErrorDetails] = useState("");
  const [speakerCloneStatus, setSpeakerCloneStatus] = useState<Record<number, string>>({});
  const [detectedSpeakers, setDetectedSpeakers] = useState<Array<{ id: number; label: string }>>([]);
  const [enableBackgroundMusic, setEnableBackgroundMusic] = useState(false);
  const [separatedAudioInfo, setSeparatedAudioInfo] = useState<{
    vocals_path: string;
    accompaniment_path: string;
  } | null>(null);
  const [enableQualityTranslation, setEnableQualityTranslation] = useState(false);
  const [enableTimeAdaptation, setEnableTimeAdaptation] = useState(false);
  const [videoSourcePath, setVideoSourcePath] = useState("");
  const [voiceAssignments, setVoiceAssignments] = useState<Record<number, string>>({});

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      timersRef.current.forEach((id) => clearInterval(id));
    };
  }, []);

  useEffect(() => {
    checkTTSHealth();
  }, []);

  useEffect(() => {
    if (!fileId) return;
    fileApi
      .getInfo(String(fileId))
      .then((resp) => {
        const p = resp.data?.storage_path || resp.data?.path || "";
        setVideoSourcePath(p);
      })
      .catch(() => {});
  }, [fileId]);

  useEffect(() => {
    const langKey = LANGUAGE_MAP[dubbingLanguage] || "en";
    const voicesForEngine = VOICES[selectedEngine]?.[langKey];
    if (voicesForEngine && voicesForEngine.length > 0) {
      if (!voicesForEngine.find((v) => v.value === selectedVoice)) {
        setSelectedVoice(voicesForEngine[0].value);
      }
    }
  }, [selectedEngine, dubbingLanguage, selectedVoice]);

  const checkTTSHealth = async () => {
    try {
      const healthStatus = await ttsService.checkHealth();
      setHealth(healthStatus);
      if (healthStatus.engines?.gptsovits) {
        try {
          const gptStatus = await ttsService.checkGPTSovitsStatus();
          setGptsovitsAvailable(gptStatus.available);
        } catch {
          setGptsovitsAvailable(false);
        }
      }
      return healthStatus;
    } catch {
      setHealth({ status: "unavailable", engine: "unknown", voices_available: [] });
      return null;
    }
  };

  const extractReferenceAudio = async (): Promise<string | null> => {
    if (!fileId) {
      alert("请先上传视频");
      return null;
    }
    try {
      const extractResp = await fetch(`/subtitle/api/v1/files/${fileId}/extract-audio`, {
        method: "POST",
      });
      if (!extractResp.ok) throw new Error("提取音频失败");
      const extractData = await extractResp.json();
      const audioUrl = extractData.audio_url || `/subtitle/api/v1/files/${fileId}/audio`;
      const base64 = await fetchAudioAsBase64(audioUrl);
      setRefAudioBase64(base64);
      setIsRecognizingRefAudio(true);
      try {
        await new Promise((r) => setTimeout(r, 100));
      } catch {
        // no transcribe service in web yet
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
              dubbingLanguage === "en" ? "en" : dubbingLanguage === "tl" ? "fil" : dubbingLanguage === "ja" ? "ja" : "zh";
            result = await ttsService.synthesizeWithClonedBase64(text, clonedVoiceId, targetLang, voiceSpeed);
          } else {
            result = await ttsService.synthesizeGPTSovitsBase64(text, selectedVoice, voiceSpeed);
          }
        } else if (selectedEngine === "minimax") {
          result = await ttsService.synthesizeBase64(text, selectedVoice, voiceSpeed, "minimax");
        } else {
          result = await ttsService.synthesizeBase64(text, selectedVoice, voiceSpeed, selectedEngine);
        }
      } catch (ttsError) {
        if (selectedEngine === "edge") {
          console.warn("[DubbingPanel] Edge TTS 失败，尝试 MiniMax:", ttsError);
          setStatus("Edge TTS 失败，正在尝试 MiniMax...");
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
    if (!fileId || subtitles.length === 0) {
      setStatus("请先上传视频并转写字幕");
      return;
    }
    const estimatedDuration = subtitles.length > 0 ? Math.max(...subtitles.map((s) => s.endTime)) : 60;
    setIsRecognizing(true);
    setRecognizeStep("extract");
    setCountdown(5);
    let countdownVal = 5;
    const timer = setInterval(() => {
      countdownVal--;
      setCountdown(countdownVal);
      if (countdownVal <= 0) clearInterval(timer);
    }, 1000);
    timersRef.current.push(timer);
    try {
      const extractResp = await fetch(`/subtitle/api/v1/files/${fileId}/extract-audio`, {
        method: "POST",
      });
      if (!extractResp.ok) throw new Error("提取音频失败");
      const extractData = await extractResp.json();
      const audioUrl = extractData.audio_url || `/subtitle/api/v1/files/${fileId}/audio`;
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
      let diarizationResult;
      try {
        const audioResp = await fetch(audioUrl);
        const audioBlob = await audioResp.blob();
        const audioFile = new File([audioBlob], "audio.aac", { type: "audio/aac" });
        diarizationResult = await ttsService.speakerDiarization(audioFile);
      } catch (speakerError) {
        console.warn("[DubbingPanel] 说话人识别服务不可用，降级为单一说话人:", speakerError);
        clearInterval(diarizeTimer);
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
        setStatus("说话人识别服务未启动，已降级为单一说话人模式");
        await new Promise((r) => setTimeout(r, 1500));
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
      let mappingResult;
      try {
        const mapLang = dubbingLanguage === "tl" ? "tl" : dubbingLanguage as "en" | "tl" | "ja";
        mappingResult = await ttsService.mapSpeakersToVoices(
          diarizationResult.speakers,
          mapLang,
          selectedEngine,
        );
      } catch (mapError) {
        console.warn("[DubbingPanel] 声音映射服务不可用，使用默认声音:", mapError);
        clearInterval(mapTimer);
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
        setStatus("声音映射服务未启动，已使用默认声音");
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
      const voiceAssigns = ttsService.assignVoicesBySpeakers(
        subtitles,
        diarizationResult,
        mappingResult.mappings,
      );
      const updatedSubtitles = subtitles.map((subtitle) => {
        const assignment = voiceAssigns.find((assign) => assign.id === subtitle.id);
        return {
          ...subtitle,
          speakerId: assignment?.speakerId,
          voice: assignment?.voice || subtitle.voice,
        };
      });
      onSubtitlesChange?.(updatedSubtitles);
      setDetectedSpeakers(
        diarizationResult.speakers.map((s) => ({
          id: s.id,
          label: s.original_label || `说话人${s.id}`,
        })),
      );
      const newAssignments: Record<number, string> = {};
      mappingResult.mappings.forEach((m) => {
        newAssignments[m.speaker_id] = m.voice;
      });
      setVoiceAssignments(newAssignments);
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

  const handleCloneSpeaker = async (speakerId: number) => {
    if (!fileId) {
      alert("请先上传视频");
      return;
    }
    setSpeakerCloneStatus((prev) => ({ ...prev, [speakerId]: "正在提取音频..." }));
    try {
      const speakerSubtitles = subtitles.filter((s) => s.speakerId === speakerId);
      if (speakerSubtitles.length === 0) throw new Error("未找到该说话人的字幕");
      const refSubtitles = speakerSubtitles.slice(0, 3);
      const startTime = Math.min(...refSubtitles.map((s) => s.startTime));
      const endTime = Math.max(...refSubtitles.map((s) => s.endTime));
      const extractResp = await fetch(
        `/subtitle/api/v1/files/${fileId}/extract-audio?start_time=${startTime}&end_time=${endTime}`,
        { method: "POST" },
      );
      if (!extractResp.ok) throw new Error("提取音频段失败");
      const extractData = await extractResp.json();
      const audioUrl = extractData.audio_url || `/subtitle/api/v1/files/${fileId}/audio`;
      setSpeakerCloneStatus((prev) => ({ ...prev, [speakerId]: "正在读取音频..." }));
      const base64 = await fetchAudioAsBase64(audioUrl);
      const promptText = refSubtitles.map((s) => s.translatedText || s.sourceText).join(" ");
      setSpeakerCloneStatus((prev) => ({ ...prev, [speakerId]: "正在克隆声音..." }));
      const cloneLang = dubbingLanguage === "en" ? "en" : dubbingLanguage === "tl" ? "fil" : dubbingLanguage === "ja" ? "ja" : "zh";
      const result = await ttsService.cloneVoice(base64, promptText, cloneLang, `说话人${speakerId}`);
      setSpeakerCloneStatus((prev) => ({
        ...prev,
        [speakerId]: `已克隆：${result.voice_name}`,
      }));
      setSelectedEngine("gptsovits");
      setSelectedVoice(result.voice_id);
      setClonedVoiceId(result.voice_id);
      setClonedVoiceName(result.voice_name);
    } catch (error) {
      console.error(`[DubbingPanel] 克隆说话人${speakerId}失败:`, error);
      setSpeakerCloneStatus((prev) => ({
        ...prev,
        [speakerId]: "失败：" + (error instanceof Error ? error.message : "未知错误"),
      }));
    }
  };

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
    if ((!videoSourcePath && !fileId) || subtitles.length === 0) {
      alert("请先上传视频并转写字幕");
      return;
    }
    if (health?.status !== "healthy") {
      alert("TTS 服务不可用");
      return;
    }
    if (enableBackgroundMusic && videoSourcePath) {
      try {
        setStatus("正在分离背景音乐...");
        setDubbingState("synthesizing");
        const separateResult = await ttsService.separateAudio(videoSourcePath);
        if (separateResult.success) {
          setSeparatedAudioInfo({
            vocals_path: separateResult.vocals_path,
            accompaniment_path: separateResult.accompaniment_path,
          });
        }
      } catch (sepError) {
        console.warn("[DubbingPanel] 背景音乐分离失败，继续使用原音频:", sepError);
      }
    }
    if (!window.confirm("即将生成配音音频，这可能需要几分钟。是否继续？")) return;
    setIsProcessing(true);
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
        console.warn("[DubbingPanel] 存在无效字幕段:", invalidSegments.length, "条");
      }
      const segmentsToSynthesize = segments.slice(resumeFromIndex);
      const previousSegments = completedSegmentsRef.current.slice();
      if (segmentsToSynthesize.length === 0 && previousSegments.length === 0) {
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
          dubbingLanguage === "en" ? "en" : dubbingLanguage === "tl" ? "fil" : dubbingLanguage === "ja" ? "ja" : "zh";
        const hasSpeakerClonedVoices = subtitles.some(
          (sub) => sub.speakerId && speakerCloneStatus[sub.speakerId]?.includes("已克隆"),
        );
        if (hasSpeakerClonedVoices) {
          const speakerVoiceMap = new Map<number, string>();
          detectedSpeakers.forEach((speaker) => {
            const s = speakerCloneStatus[speaker.id];
            if (s && s.includes("已克隆")) {
              const clonedVoice = subtitles.find(
                (sub) => sub.speakerId === speaker.id && sub.voice?.startsWith("cloned_"),
              );
              if (clonedVoice?.voice) speakerVoiceMap.set(speaker.id, clonedVoice.voice);
            }
          });
          if (speakerVoiceMap.size > 0) {
            const allResults: Array<{
              index: number;
              text: string;
              voice: string;
              audio_url: string;
              start_time: number;
              duration: number;
            }> = [];
            let currentTime = 0;
            for (const [speakerId, voiceId] of speakerVoiceMap) {
              const speakerSegs = segmentsToSynthesize.filter((_, idx) => {
                const sub = subtitles[resumeFromIndex + idx];
                return sub?.speakerId === speakerId;
              });
              if (speakerSegs.length === 0) continue;
              const result = await ttsService.synthesizeWithClonedBatchStream(
                speakerSegs,
                voiceId,
                targetLang,
                voiceSpeed,
                (index) => {
                  const pct = Math.floor(((resumeFromIndex + index + 1) / segments.length) * 90);
                  setProgress(pct);
                  setStatus(`正在合成配音... ${resumeFromIndex + index + 1}/${segments.length}`);
                },
              );
              if (result.segments) {
                result.segments.forEach((seg) => {
                  allResults.push({
                    index: allResults.length,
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
            dubbingResult = {
              success: true,
              segments: allResults,
              engine: "gptsovits-cloned",
              total_duration: currentTime,
            };
          } else {
            if (clonedVoiceId && selectedVoice === clonedVoiceId) {
              dubbingResult = await ttsService.synthesizeWithClonedBatchStream(
                segmentsToSynthesize,
                clonedVoiceId,
                targetLang,
                voiceSpeed,
                (index) => {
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
                (index) => {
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
            (index) => {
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
            (index) => {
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
          (index) => {
            const globalIndex = resumeFromIndex + index;
            const pct = Math.floor(((globalIndex + 1) / segments.length) * 90);
            setProgress(pct);
            setStatus(`正在合成配音... ${globalIndex + 1}/${segments.length}`);
          },
        );
      } else {
        try {
          dubbingResult = await ttsService.synthesizeBatchStream(
            segmentsToSynthesize,
            selectedVoice,
            voiceSpeed,
            selectedEngine,
            (index) => {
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
            if (cleanSegments.length === 0) throw new Error("降级清洗后无有效字幕段");
            dubbingResult = await ttsService.synthesizeBatch(
              cleanSegments,
              piperVoice,
              voiceSpeed,
              "piper",
            );
            setProgress(90);
            setStatus(`Piper 批量合成完成 (${cleanSegments.length}段)`);
          } catch (piperError) {
            const piperErrMsg = piperError instanceof Error ? piperError.message : String(piperError);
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
          const errData = await mergeResp.json().catch(() => ({ detail: `HTTP ${mergeResp.status}` }));
          throw new Error(`音频合并失败: ${errData.detail || mergeResp.status}`);
        }
        const mergeData = await mergeResp.json();
        const jobId = mergeData.job_id;
        setStatus("正在合并音频...");
        const mergeResult = await pollTtsJob(
          jobId,
          "音频合并",
          300000,
          (p) => setProgress(92 + Math.floor(p * 3)),
          (msg) => setStatus(msg),
        );
        if (!mergeResult || Object.keys(mergeResult).length === 0) {
          throw new Error("合并音频失败：未获取到音频文件路径");
        }
        localMergedAudioPath = (mergeResult as Record<string, unknown>).audio_path as string || "";
        if (!localMergedAudioPath) {
          throw new Error("合并音频失败：未获取到音频文件路径");
        }
      }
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
          }
        } catch (mixError) {
          console.warn("[DubbingPanel] 背景音乐混回失败，使用原配音:", mixError);
        }
      }
      setMergedAudioPath(finalAudioPath);
      setDubbingStep(1);
      setProgress(100);
      setStatus('配音音频已生成，请点击"替换配音"继续');
      onStatusChange?.("idle");
      setIsProcessing(false);
    } catch (error) {
      console.error("[DubbingPanel] Generate dubbing error:", error);
      const errMsg = error instanceof Error ? error.message : "未知错误";
      setStatus(
        `配音生成失败：${errMsg}${completedSegmentsRef.current.length > 0 ? `（已合成 ${completedSegmentsRef.current.length} 条，点击重试从断点继续）` : ""}`,
      );
      setDubbingState("failed");
      setErrorDetails(errMsg);
      onStatusChange?.("failed");
      setIsProcessing(false);
    }
  };

  const handleReplaceAudioTrack = async () => {
    if (!videoSourcePath || !mergedAudioPath) {
      alert("请先生成配音音频");
      return;
    }
    setIsProcessing(true);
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
          source_video_path: videoSourcePath,
          audio_path: mergedAudioPath,
          output_filename: outputFilename,
        }),
      });
      if (!replaceResp.ok) {
        const errData = await replaceResp.json().catch(() => ({ detail: `HTTP ${replaceResp.status}` }));
        throw new Error(`音频替换失败: ${errData.detail || replaceResp.status}`);
      }
      const replaceData = await replaceResp.json();
      const replaceJobId = replaceData.job_id;
      setStatus("正在替换配音...");
      const replaceResult = await pollTtsJob(
        replaceJobId,
        "音频替换",
        600000,
        (p) => setProgress(p),
        (msg) => setStatus(msg),
      );
      setReplacedVideoPath((replaceResult as Record<string, unknown>).output_path as string || "");
      setDubbingStep(2);
      setProgress(100);
      setStatus('配音已替换，请点击"烧录字幕"导出视频');
      onStatusChange?.("idle");
      setIsProcessing(false);
    } catch (error) {
      console.error("[DubbingPanel] Replace audio track error:", error);
      const errMsg = error instanceof Error ? error.message : "未知错误";
      setStatus(`音频替换失败：${errMsg}`);
      setDubbingState("failed");
      setErrorDetails(errMsg);
      onStatusChange?.("failed");
      setIsProcessing(false);
    }
  };

  const handleBurnSubtitles = async () => {
    if (!replacedVideoPath) {
      alert("请先替换配音");
      return;
    }
    setIsProcessing(true);
    setDubbingState("burning");
    setErrorDetails("");
    onStatusChange?.("burning");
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
          source_video_path: replacedVideoPath,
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
      const burnResult = await pollTtsJob(
        burnJobId,
        "字幕烧录",
        600000,
        (p) => setProgress(p),
        (msg) => setStatus(msg),
      );
      setDubbingStep(3);
      setProgress(100);
      setStatus("视频导出完成！");
      onStatusChange?.("done");
      const outputPath = (burnResult as Record<string, unknown>).output_path as string;
      if (outputPath) {
        const videoUrl = `${TTS_API_URL}/audio/file?path=${encodeURIComponent(outputPath)}`;
        const audioUrl = mergedAudioPath
          ? `${TTS_API_URL}/audio/file?path=${encodeURIComponent(mergedAudioPath)}`
          : undefined;
        onDubbingComplete?.({ videoUrl, audioUrl });
      }
      completedSegmentsRef.current = [];
      setTimeout(() => {
        setIsProcessing(false);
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
      setIsProcessing(false);
    }
  };

  const handleVoiceAssignmentChange = (speakerId: number, voice: string) => {
    setVoiceAssignments((prev) => ({ ...prev, [speakerId]: voice }));
    const updatedSubtitles = subtitles.map((sub) => {
      if (sub.speakerId === speakerId) {
        return { ...sub, voice };
      }
      return sub;
    });
    onSubtitlesChange?.(updatedSubtitles);
  };

  const hasTranslatedText = subtitles.some((sub) => sub.translatedText || sub.sourceText);
  const langKey = LANGUAGE_MAP[dubbingLanguage] || "en";
  const currentVoices = VOICES[selectedEngine]?.[langKey] || [];
  const uniqueSpeakers = Array.from(
    new Set(subtitles.filter((s) => s.speakerId != null).map((s) => s.speakerId!)),
  );

  const langLabel =
    dubbingLanguage === "en" ? "英文配音" : dubbingLanguage === "ja" ? "日语配音" : dubbingLanguage === "zh" ? "中文配音" : "菲律宾语配音";

  return (
    <div className="flex flex-col gap-3 p-4 bg-white rounded-xl border border-gray-200">
      <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
        🎤 {langLabel}
      </h3>

      {health?.status === "healthy" ? (
        <div className="px-3 py-1.5 bg-green-50 rounded-md text-xs text-green-700">
          ✅ {health.engine}
        </div>
      ) : (
        <div className="px-3 py-2 bg-red-50 rounded-md text-xs text-red-600">
          ⚠️ TTS 服务不可用
          <br />
          <span className="text-red-400">运行 python tts_api.py 启动服务</span>
        </div>
      )}

      <div>
        <label className="block text-xs text-gray-500 mb-1">配音语言</label>
        <select
          value={dubbingLanguage}
          onChange={(e) => setDubbingLanguage(e.target.value)}
          className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white"
        >
          <option value="en">英语配音</option>
          <option value="zh">中文配音</option>
          <option value="tl">菲律宾语配音</option>
          <option value="ja">日语配音</option>
        </select>
      </div>

      {subtitles.length > 0 && fileId && (
        <button
          onClick={handleAutoSpeakerRecognition}
          disabled={isProcessing}
          className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-green-500 text-white hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {isRecognizing ? (
            <>
              <span className="animate-spin">🔄</span>
              {recognizeStep === "extract" && "正在提取音频"}
              {recognizeStep === "diarize" && "正在识别说话人"}
              {recognizeStep === "map" && "正在映射声音"}
              {recognizeStep === "assign" && "正在更新字幕"}
              {countdown > 0 && <span className="opacity-80">({countdown}s)</span>}
            </>
          ) : (
            <>🔍 自动识别说话人</>
          )}
        </button>
      )}

      <TTSEngineSelector
        currentEngine={selectedEngine}
        onEngineChange={(e) => {
          setSelectedEngine(e);
        }}
      />

      <div className="p-2.5 bg-purple-50 rounded-lg border border-purple-200">
        <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-700">
          <input
            type="checkbox"
            checked={enableQualityTranslation}
            onChange={(e) => setEnableQualityTranslation(e.target.checked)}
            className="w-4 h-4 accent-purple-500"
          />
          <span className="font-medium">✨ 高质量翻译</span>
          <span className="text-[10px] text-gray-400">(直译→反思→意译，需要 LLM API)</span>
        </label>
        {!enableQualityTranslation && (
          <div className="text-[10px] text-gray-400 mt-1 ml-6">
            关闭时使用 Argos Translate（快速但质量一般）
          </div>
        )}
        <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 mt-2.5">
          <input
            type="checkbox"
            checked={enableTimeAdaptation}
            onChange={(e) => setEnableTimeAdaptation(e.target.checked)}
            className="w-4 h-4 accent-orange-500"
          />
          <span className="font-medium">⏱️ 时间适配</span>
          <span className="text-[10px] text-gray-400">(多级策略，自动调整语速)</span>
        </label>
        {enableTimeAdaptation && (
          <div className="text-[10px] text-gray-400 mt-1 ml-6">
            启用 LLM 精简 + 速度控制 + fade-out 截断
          </div>
        )}
      </div>

      {gptsovitsAvailable && (
        <div className="p-3 bg-green-50 rounded-lg border border-green-200">
          <div className="text-xs text-green-700 mb-2 font-semibold">🎙️ 克隆视频声音</div>
          <div className="text-[11px] text-gray-500 mb-2">
            提取视频中人声，克隆音色后生成多语言配音（保持原说话人声音）
          </div>
          {clonedVoiceId ? (
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs text-green-600">✅ 已克隆：「{clonedVoiceName}」</span>
              <button
                onClick={() => {
                  setClonedVoiceId(null);
                  setClonedVoiceName("");
                  setSelectedVoice("en-US-AriaNeural");
                }}
                className="px-2 py-0.5 text-[10px] bg-gray-200 text-gray-500 rounded hover:bg-gray-300"
              >
                清除
              </button>
            </div>
          ) : null}
          <button
            onClick={async () => {
              setCloneStatus("正在提取参考音频...");
              const base64 = await extractReferenceAudio();
              if (base64) {
                setShowCloneDialog(true);
                setCloneStatus("");
              } else {
                setCloneStatus("");
              }
            }}
            disabled={!fileId || isCloning || isRecognizingRefAudio}
            className="w-full px-3 py-1.5 text-[11px] bg-green-500 text-white rounded-md hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            🎤 提取并克隆视频声音
          </button>
          {cloneStatus && (
            <div className="text-[11px] text-blue-500 mt-1">{cloneStatus}</div>
          )}
        </div>
      )}

      {showCloneDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-5 w-[400px] max-w-[90%] shadow-xl">
            <h4 className="text-sm text-gray-800 mb-4 font-semibold">🎙️ 克隆视频声音</h4>
            <div className="mb-3">
              <label className="block text-xs text-gray-500 mb-1">参考音频语言</label>
              <select
                value={refAudioLang}
                onChange={(e) => setRefAudioLang(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white"
              >
                <option value="zh">中文</option>
                <option value="en">英文</option>
                <option value="ja">日文</option>
                <option value="ko">韩文</option>
                <option value="fil">菲律宾语</option>
              </select>
            </div>
            <div className="mb-3">
              <label className="block text-xs text-gray-500 mb-1">
                参考音频说的内容（5-15秒清晰人声）
              </label>
              <textarea
                value={refPromptText}
                onChange={(e) => setRefPromptText(e.target.value)}
                placeholder="请输入视频中这段话说的内容..."
                disabled={isRecognizingRefAudio}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-md bg-white min-h-[80px] resize-y disabled:opacity-60"
              />
              <div className="text-[10px] text-gray-400 mt-1">
                {refPromptText ? "可手动修正" : "GPT-SoVITS 会克隆这个声音，然后用相同的音色生成目标语言的配音"}
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowCloneDialog(false)}
                className="px-4 py-2 text-xs bg-gray-100 text-gray-500 rounded-md hover:bg-gray-200"
              >
                取消
              </button>
              <button
                onClick={handleCloneVoice}
                disabled={isCloning || !refAudioBase64 || !refPromptText.trim()}
                className="px-4 py-2 text-xs bg-green-500 text-white rounded-md hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isCloning ? "克隆中..." : "开始克隆"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs text-gray-500 mb-1">
          声音选择{" "}
          {selectedEngine === "gptsovits"
            ? "(GPT-SoVITS 角色)"
            : selectedEngine === "minimax"
              ? "(MiniMax 音色)"
              : ""}
        </label>
        {currentVoices.length === 0 ? (
          <div className="text-xs text-gray-400 py-1">该引擎暂不支持此语言</div>
        ) : (
          <select
            value={selectedVoice}
            onChange={(e) => setSelectedVoice(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white"
          >
            {currentVoices.map((voice) => (
              <option key={voice.value} value={voice.value}>
                {voice.label}
              </option>
            ))}
          </select>
        )}
      </div>

      <div>
        <label className="block text-xs text-gray-500 mb-1">
          语速: {voiceSpeed.toFixed(1)}x
        </label>
        <input
          type="range"
          min="0.5"
          max="2.0"
          step="0.1"
          value={voiceSpeed}
          onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
          className="w-full accent-cyan-500"
        />
      </div>

      {selectedVoice && (
        <VoicePreview
          engine={selectedEngine}
          voice={selectedVoice}
          rate={voiceSpeed}
          targetLanguage={dubbingLanguage === "tl" ? "fil" : dubbingLanguage}
        />
      )}

      <div className="p-2.5 bg-green-50 rounded-lg border border-green-200">
        <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-700">
          <input
            type="checkbox"
            checked={enableBackgroundMusic}
            onChange={(e) => setEnableBackgroundMusic(e.target.checked)}
            className="w-4 h-4"
          />
          <span>🎵 保留背景音乐</span>
        </label>
        <div className="text-[11px] text-gray-400 mt-1 ml-6">
          分离人声后，混回原视频背景音乐（需安装 Demucs）
        </div>
      </div>

      {detectedSpeakers.length > 0 && (
        <div className="p-3 bg-purple-50 rounded-lg border border-purple-200">
          <div className="text-xs text-purple-700 mb-2 font-semibold flex items-center justify-between">
            <span>🎭 说话人声音克隆</span>
            <button
              onClick={handleCloneAllSpeakers}
              className="px-2.5 py-1 text-[11px] bg-purple-500 text-white rounded hover:bg-purple-600"
            >
              全部克隆
            </button>
          </div>
          <div className="flex flex-col gap-1.5">
            {detectedSpeakers.map((speaker) => (
              <div
                key={speaker.id}
                className="flex items-center justify-between px-2.5 py-1.5 bg-white rounded-md"
              >
                <span className="text-xs text-gray-700">{speaker.label}</span>
                <div className="flex items-center gap-2">
                  {speakerCloneStatus[speaker.id] && (
                    <span className="text-[11px] text-gray-400">
                      {speakerCloneStatus[speaker.id]}
                    </span>
                  )}
                  <button
                    onClick={() => handleCloneSpeaker(speaker.id)}
                    disabled={speakerCloneStatus[speaker.id]?.startsWith("正在")}
                    className={`px-2.5 py-1 text-[11px] text-white rounded ${
                      speakerCloneStatus[speaker.id]?.includes("已克隆")
                        ? "bg-green-500"
                        : "bg-gray-400 hover:bg-gray-500"
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {speakerCloneStatus[speaker.id]?.includes("已克隆") ? "已克隆" : "克隆声音"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {uniqueSpeakers.length > 0 && (
        <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
          <div className="text-xs text-gray-600 mb-2 font-semibold">🗣️ 声音分配</div>
          <div className="flex flex-col gap-2">
            {uniqueSpeakers.map((speakerId) => (
              <div key={speakerId} className="flex items-center gap-2">
                <span className="text-xs text-gray-500 min-w-[60px]">说话人{speakerId}</span>
                <select
                  value={voiceAssignments[speakerId] || ""}
                  onChange={(e) => handleVoiceAssignmentChange(speakerId, e.target.value)}
                  className="flex-1 px-2 py-1 text-xs border border-gray-200 rounded bg-white"
                >
                  <option value="">默认声音</option>
                  {currentVoices.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {subtitles.length > 0 && hasTranslatedText ? (
        <div>
          <div className="text-xs text-gray-500 mb-2">单句预览（点击播放）：</div>
          <div className="max-h-[200px] overflow-y-auto rounded-lg border border-gray-200">
            {subtitles.slice(0, 5).map((sub, index) => (
              <div
                key={sub.id}
                onClick={() =>
                  previewIndex === index && isPlaying
                    ? handleStopPreview()
                    : handlePreview(sub, index)
                }
                className={`px-3 py-2 flex items-center gap-2 cursor-pointer transition-colors ${
                  index < 4 ? "border-b border-gray-100" : ""
                } ${previewIndex === index ? "bg-cyan-50" : "hover:bg-gray-50"}`}
              >
                <span className="text-[11px] text-gray-400 min-w-[36px]">
                  {Math.floor(sub.startTime)}s
                </span>
                <span
                  className={`text-xs flex-1 truncate ${
                    previewIndex === index && isPlaying ? "text-cyan-600" : "text-gray-700"
                  }`}
                >
                  {sub.translatedText || sub.sourceText}
                </span>
                {previewIndex === index && isPlaying ? (
                  <span className="text-red-500 text-xs">⏹</span>
                ) : (
                  <span className="text-cyan-500 text-xs">▶</span>
                )}
              </div>
            ))}
            {subtitles.length > 5 && (
              <div className="px-3 py-2 text-center text-[11px] text-gray-400">
                还有 {subtitles.length - 5} 条字幕...
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="py-4 text-center text-xs text-gray-400">
          {subtitles.length === 0 ? "请先转写字幕" : "暂无翻译文本"}
        </div>
      )}

      {status && (
        <div
          className={`px-3 py-2 rounded-lg text-xs flex flex-col gap-1 ${
            dubbingState === "failed" ? "bg-red-50 text-red-600" : "bg-blue-50 text-blue-600"
          }`}
        >
          <div className="flex items-center gap-2">
            {isProcessing && (
              <div className="w-16 h-1 bg-gray-200 rounded overflow-hidden">
                <div
                  className="h-full bg-cyan-500 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
            {status}
          </div>
          {errorDetails && dubbingState === "failed" && (
            <div className="text-[11px] text-red-400">错误详情: {errorDetails}</div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="text-xs text-gray-400 text-center mb-1">配音流程（3步）</div>

        <button
          onClick={handleGenerateDubbing}
          disabled={isProcessing || health?.status !== "healthy" || subtitles.length === 0}
          className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            dubbingStep >= 1
              ? "bg-green-100 text-green-700"
              : "bg-cyan-500 text-white hover:bg-cyan-600"
          }`}
        >
          {dubbingStep >= 1 ? "✅ 1. 生成配音" : "🎤 1. 生成配音"}
        </button>

        <button
          onClick={handleReplaceAudioTrack}
          disabled={isProcessing || dubbingStep < 1 || !mergedAudioPath}
          className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            dubbingStep >= 2
              ? "bg-green-100 text-green-700"
              : "bg-orange-500 text-white hover:bg-orange-600"
          }`}
        >
          {dubbingStep >= 2
            ? "✅ 2. 替换配音"
            : !mergedAudioPath && dubbingStep >= 1
              ? "⚠️ 2. 替换配音（音频路径缺失）"
              : "🔄 2. 替换配音"}
        </button>

        <button
          onClick={handleBurnSubtitles}
          disabled={isProcessing || dubbingStep < 2 || !replacedVideoPath}
          className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            dubbingStep >= 3
              ? "bg-green-100 text-green-700"
              : "bg-purple-500 text-white hover:bg-purple-600"
          }`}
        >
          {dubbingStep >= 3 ? "✅ 3. 烧录字幕" : "📝 3. 烧录字幕（配音视频）"}
        </button>

        {dubbingStep >= 3 && replacedVideoPath && (
          <a
            href={`${TTS_API_URL}/audio/file?path=${encodeURIComponent(replacedVideoPath)}`}
            download
            className="w-full px-3 py-2.5 rounded-lg text-sm font-medium bg-gradient-to-r from-purple-500 to-pink-500 text-white text-center hover:from-purple-600 hover:to-pink-600 transition-colors"
          >
            ⬇️ 下载配音视频
          </a>
        )}
      </div>
    </div>
  );
}

export default DubbingPanel;

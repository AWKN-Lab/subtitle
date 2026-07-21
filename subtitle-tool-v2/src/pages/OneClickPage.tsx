/**
 * 一键转写页面
 * 场景：日语/中文视频 → 任意字幕语言 → 任意配音语言
 * 流程：提取音频 → 转写 → (翻译 + 配音) 并行
 */

import { useState, useRef, useCallback, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { pickVideo, saveFile, openFolder, invokeCommand } from "../bridge";
import { useBusinessProcess } from "../hooks/useBusinessProcess";
import { ttsService, TTS_API_URL } from "../services/ttsService";
import { LANG_OPTIONS } from "../constants/languages";
import { generateSrtContent } from "../utils/srt";
import { aiAutomationService } from "../services/aiAutomationService";
import { SubtitleSegment } from "../types";

type Step =
  | "idle"
  | "extracting"
  | "transcribing"
  | "translating"
  | "dubbing"
  | "composing"
  | "done"
  | "error";
type Mode = "preset" | "ai";

interface StepInfo {
  key: Step;
  label: string;
  icon: string;
}

const STEPS: StepInfo[] = [
  { key: "extracting", label: "提取音频", icon: "🎵" },
  { key: "transcribing", label: "转写", icon: "📝" },
  { key: "translating", label: "翻译字幕", icon: "🌐" },
  { key: "dubbing", label: "生成配音", icon: "🎤" },
  { key: "composing", label: "合成视频", icon: "🎬" },
];

interface Preset {
  label: string;
  sourceLang: string;
  subtitleLang: string;
  dubbingLang: string;
}

const PRESETS: Preset[] = [
  { label: "🇨🇳中文→英语字幕+英语配音", sourceLang: "zh", subtitleLang: "en", dubbingLang: "en" },
  { label: "🇨🇳中文→菲语字幕+英语配音", sourceLang: "zh", subtitleLang: "tl", dubbingLang: "en" },
  { label: "🇨🇳中文→菲语字幕+菲语配音", sourceLang: "zh", subtitleLang: "tl", dubbingLang: "tl" },
  { label: "🇯🇵日语→英语字幕+英语配音", sourceLang: "ja", subtitleLang: "en", dubbingLang: "en" },
  { label: "🇯🇵日语→菲语字幕+英语配音", sourceLang: "ja", subtitleLang: "tl", dubbingLang: "en" },
  { label: "🇯🇵日语→菲语字幕+菲语配音", sourceLang: "ja", subtitleLang: "tl", dubbingLang: "tl" },
];

const VOICE_MAP: Record<string, { voice: string; engine: "edge" | "piper" }> = {
  en: { voice: "en-US-AriaNeural", engine: "edge" },
  zh: { voice: "zh-CN-XiaoxiaoNeural", engine: "edge" },
  ja: { voice: "ja-JP-NanamiNeural", engine: "edge" },
  ko: { voice: "ko-KR-SunHiNeural", engine: "edge" },
  tl: { voice: "fil-PH-BlessicaNeural", engine: "edge" },
  th: { voice: "th-TH-PremwadeeNeural", engine: "edge" },
  vi: { voice: "vi-VN-HoaiMyNeural", engine: "edge" },
  id: { voice: "id-ID-GadisNeural", engine: "edge" },
  ms: { voice: "ms-MY-YasminNeural", engine: "edge" },
  ru: { voice: "ru-RU-SvetlanaNeural", engine: "edge" },
  fr: { voice: "fr-FR-DeniseNeural", engine: "edge" },
  de: { voice: "de-DE-KatjaNeural", engine: "edge" },
  es: { voice: "es-ES-ElviraNeural", engine: "edge" },
  pt: { voice: "pt-BR-FranciscaNeural", engine: "edge" },
  it: { voice: "it-IT-ElsaNeural", engine: "edge" },
  hi: { voice: "hi-IN-SwaraNeural", engine: "edge" },
  ar: { voice: "ar-SA-ZariyahNeural", engine: "edge" },
  tr: { voice: "tr-TR-EmelNeural", engine: "edge" },
  nl: { voice: "nl-NL-ColetteNeural", engine: "edge" },
  pl: { voice: "pl-PL-AgnieszkaNeural", engine: "edge" },
  uk: { voice: "uk-UA-PolinaNeural", engine: "edge" },
};

export default function OneClickPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const business = useBusinessProcess();

  const [videoPath, setVideoPath] = useState("");
  const [videoName, setVideoName] = useState("");
  const [sourceLang, setSourceLang] = useState("zh");
  const [subtitleLang, setSubtitleLang] = useState("en");
  const [dubbingLang, setDubbingLang] = useState("en");
  const [presetUsed, setPresetUsed] = useState<Preset | null>(null);

  const [currentStep, setCurrentStep] = useState<Step>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [completedSteps, setCompletedSteps] = useState<Set<Step>>(new Set());
  const [subtitles, setSubtitles] = useState<SubtitleSegment[]>([]);
  const [, setSrtDownloaded] = useState(false);
  const [exportedPath, setExportedPath] = useState("");

  const [exampleContent, setExampleContent] = useState("");
  const [exampleName, setExampleName] = useState("");

  // 进度追踪
  const [progressTotal, setProgressTotal] = useState(0);
  const [progressCurrent, setProgressCurrent] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [stepStartTime, setStepStartTime] = useState(0);
  const [estimatedSecondsLeft, setEstimatedSecondsLeft] = useState(0);

  // AI自动化模式
  const [mode, setMode] = useState<Mode>("preset");
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiParsed, setAiParsed] = useState<{
    success: boolean;
    parsed: { type: string; params: Record<string, unknown>; confidence: number };
    suggested_workflow: unknown[];
  } | null>(null);
  const [aiTaskId, setAiTaskId] = useState("");
  const [aiProgress, setAiProgress] = useState(0);
  const [, setAiStepName] = useState("");
  const aiPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const transcribeAbortRef = useRef<AbortController | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 从预设案例加载内容
  useEffect(() => {
    const state = location.state as Record<string, unknown> | null;
    if (state?.exampleContent) {
      setExampleContent(state.exampleContent as string);
      setExampleName((state.exampleName as string) || "");
    } else {
      const storedContent = sessionStorage.getItem("exampleContent");
      const storedName = sessionStorage.getItem("exampleName");
      if (storedContent) {
        setExampleContent(storedContent);
        setExampleName(storedName || "");
      }
    }
  }, [location.state]);

  // 倒计时 hook：根据进度和已用时间预估剩余时间
  useEffect(() => {
    if (countdownRef.current) clearInterval(countdownRef.current);

    if (
      currentStep !== "idle" &&
      currentStep !== "done" &&
      currentStep !== "error" &&
      progressTotal > 0 &&
      progressCurrent > 0 &&
      stepStartTime > 0
    ) {
      const elapsed = (Date.now() - stepStartTime) / 1000;
      const perItem = elapsed / progressCurrent;
      const remaining = Math.ceil(perItem * (progressTotal - progressCurrent));
      setEstimatedSecondsLeft(remaining);

      countdownRef.current = setInterval(() => {
        const elapsed2 = (Date.now() - stepStartTime) / 1000;
        const perItem2 = elapsed2 / progressCurrent;
        const remaining2 = Math.max(0, Math.ceil(perItem2 * (progressTotal - progressCurrent)));
        setEstimatedSecondsLeft(remaining2);
      }, 1000);
    } else {
      setEstimatedSecondsLeft(0);
    }

    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [currentStep, progressTotal, progressCurrent, stepStartTime]);

  useEffect(() => {
    return () => {
      if (aiPollRef.current) clearInterval(aiPollRef.current);
    };
  }, []);

  const formatCountdown = useCallback((seconds: number) => {
    if (seconds <= 0) return "";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}分${s}秒` : `${s}秒`;
  }, []);

  // 选择视频
  const handleSelectVideo = async () => {
    try {
      const result = await pickVideo();
      if (result) {
        setVideoPath(result.path);
        setVideoName(result.name);
      }
    } catch (e) {
      console.error("选择视频失败:", e);
    }
  };

  // 应用预设
  const applyPreset = (preset: Preset) => {
    setSourceLang(preset.sourceLang);
    setSubtitleLang(preset.subtitleLang);
    setDubbingLang(preset.dubbingLang);
    setPresetUsed(preset);
  };

  // 停止
  const handleStop = () => {
    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
      transcribeAbortRef.current = null;
    }
    setCurrentStep("idle");
    setErrorMsg("已停止");
    setProgressTotal(0);
    setProgressCurrent(0);
    setProgressText("");
    setEstimatedSecondsLeft(0);
  };

  // 导出 SRT 到视频同目录
  const handleExportSRT = async () => {
    if (subtitles.length === 0) return;
    const srtContent = generateSrtContent(subtitles);
    const srtFilename = `${videoName.replace(/\.[^.]+$/, "")}_${subtitleLang}.srt`;

    try {
      const videoDir = videoPath.replace(/[\\/][^\\/]+$/, "");
      const savedPath = await saveFile(srtContent, srtFilename, videoDir);
      if (savedPath) {
        setExportedPath(savedPath);
        setSrtDownloaded(true);
      }
    } catch (err) {
      console.error("保存 SRT 失败:", err);
    }
  };

  // 打开导出文件所在文件夹
  const handleOpenFolder = async () => {
    if (!exportedPath) return;
    try {
      await openFolder(exportedPath);
    } catch (err) {
      console.error("打开文件夹失败:", err);
    }
  };

  const parseExampleContent = (content: string): SubtitleSegment[] => {
    const lines = content.split(/\n/);
    const subtitles: SubtitleSegment[] = [];
    let currentText: string[] = [];
    let lastTime = 0;

    for (const line of lines) {
      const timeMatch = line.match(/\[(\d{2}):(\d{2}):(\d{2})\]\s*(.*)/);
      if (timeMatch) {
        const hours = parseInt(timeMatch[1]);
        const minutes = parseInt(timeMatch[2]);
        const seconds = parseInt(timeMatch[3]);
        const text = timeMatch[4];

        const startTime = hours * 3600 + minutes * 60 + seconds;
        if (currentText.length > 0) {
          subtitles.push({
            id: `example-${subtitles.length}`,
            startTime: lastTime,
            endTime: startTime,
            sourceText: currentText.join("\n"),
            translatedText: "",
          });
        }
        currentText = [text];
        lastTime = startTime;
      } else if (line.trim() && !line.startsWith("♪")) {
        const trimmed = line.trim().replace(/^♪\s*/, "").replace(/\s*♪$/, "");
        if (trimmed) {
          currentText.push(trimmed);
        }
      }
    }

    if (currentText.length > 0 && lastTime > 0) {
      subtitles.push({
        id: `example-${subtitles.length}`,
        startTime: lastTime,
        endTime: lastTime + 5,
        sourceText: currentText.join("\n"),
        translatedText: "",
      });
    }

    return subtitles;
  };

  // 一键开始
  const handleStart = async () => {
    // 如果有预设案例示例文本，直接解析使用
    if (exampleContent) {
      try {
        const parsed = parseExampleContent(exampleContent);
        if (parsed.length > 0) {
          setSubtitles(parsed);
          setCurrentStep("done");
          setCompletedSteps(new Set(["extracting", "transcribing", "translating", "dubbing", "composing"]));
          alert(`✅ 预设案例加载成功！\n共 ${parsed.length} 条字幕示例`);
        } else {
          alert("示例文本解析失败，请检查格式");
        }
        return;
      } catch (err) {
        console.error("[OneClick] 示例解析失败:", err);
        alert("解析示例文本失败");
        return;
      }
    }

    if (!videoPath) {
      alert("请先选择视频文件");
      return;
    }

    setCurrentStep("extracting");
    setErrorMsg("");
    setCompletedSteps(new Set());
    setSubtitles([]);
    setSrtDownloaded(false);
    setExportedPath("");
    setProgressTotal(0);
    setProgressCurrent(0);
    setProgressText("");
    setStepStartTime(0);
    setEstimatedSecondsLeft(0);

    try {
      // Step 1: 提取音频
      const audioResult = await business.extractAudioFromPath(videoPath);
      console.log("[OneClick] 音频提取结果:", JSON.stringify(audioResult));
      if (!audioResult.audioPath) {
        throw new Error("音频提取失败：返回路径为空");
      }
      setCurrentStep("transcribing");

      // Step 2: 转写
      transcribeAbortRef.current = new AbortController();
      const transcribed = await business.transcribe(
        audioResult.audioPath,
        sourceLang === "auto" ? undefined : sourceLang,
        undefined,
        transcribeAbortRef.current.signal,
      );
      transcribeAbortRef.current = null;

      if (transcribed.length === 0) {
        setCurrentStep("error");
        setErrorMsg("转写被中止或无结果");
        return;
      }

      setSubtitles(transcribed);
      setCompletedSteps(new Set(["extracting", "transcribing"]));

      // Step 3: 先翻译字幕（配音需要用译文字幕）
      setCurrentStep("translating");

      const translatedResult = await business.translate(
        transcribed,
        subtitleLang,
        sourceLang === "auto" ? "zh" : sourceLang,
      );

      setSubtitles(translatedResult);
      setCompletedSteps(new Set(["extracting", "transcribing", "translating"]));

      // Step 4: 用译文字幕生成配音（流式，带进度）
      setCurrentStep("dubbing");
      setStepStartTime(Date.now());
      setProgressTotal(translatedResult.length);
      setProgressCurrent(0);

      const voiceConfig = VOICE_MAP[dubbingLang] || VOICE_MAP.en;
      const dubbingResult = await ttsService.synthesizeBatchStream(
        translatedResult.map((s: SubtitleSegment) => ({
          text: s.translatedText || s.sourceText || "",
          start_time: s.startTime,
          end_time: s.endTime,
          voice: voiceConfig.voice,
        })),
        voiceConfig.voice,
        1.0,
        voiceConfig.engine,
        (index, _total, text) => {
          setProgressCurrent(index + 1);
          setProgressText(text ? `${text.slice(0, 20)}...` : "");
        },
      );

      setProgressCurrent(translatedResult.length);
      setEstimatedSecondsLeft(0);
      setCompletedSteps(new Set(["extracting", "transcribing", "translating", "dubbing"]));

      // Step 5: 合并配音音频
      setCurrentStep("composing");

      const segmentFiles = dubbingResult.segments.map((s) => {
        const filename = s.audio_url.replace("/tts/", "");
        if (filename.match(/\.\w+$/)) return filename;
        return `${filename}.mp3`;
      });

      let mergedAudioPath = "";
      if (segmentFiles.length > 0) {
        try {
          const mergeResp = await fetch(`${TTS_API_URL}/merge-audio`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              segment_files: segmentFiles,
              subtitles: translatedResult.map((sub) => ({
                start_time: sub.startTime,
                end_time: sub.endTime,
              })),
            }),
          });
          if (mergeResp.ok) {
            const mergeData = await mergeResp.json();
            mergedAudioPath = mergeData.audio_path;
            console.log("[OneClick] 音频合并完成:", mergedAudioPath);
          } else {
            const errData = await mergeResp
              .json()
              .catch(() => ({ detail: `HTTP ${mergeResp.status}` }));
            console.error("[OneClick] 音频合并失败:", errData);
            throw new Error(`配音合并失败: ${errData.detail || mergeResp.status}`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error("[OneClick] 音频合并出错:", msg);
          throw new Error(`配音合并失败: ${msg}`);
        }
      }

      // 生成 SRT 字幕内容
      const srtContent = generateSrtContent(translatedResult);

      // 输出文件名
      const baseName = videoName.replace(/\.[^.]+$/, "");
      const outputFilename = `${baseName}_${subtitleLang}.mp4`;

      // 调用 Rust 合成视频
      const composeResult = await invokeCommand<{ outputPath: string }>("compose_video", {
        sourceVideoPath: videoPath,
        srtContent: srtContent,
        audioPath: mergedAudioPath || "",
        outputFilename: outputFilename,
      });

      console.log("[OneClick] 视频合成完成:", JSON.stringify(composeResult));
      setExportedPath(composeResult.outputPath);
      setCompletedSteps(
        new Set(["extracting", "transcribing", "translating", "dubbing", "composing"]),
      );
      setCurrentStep("done");
    } catch (err: unknown) {
      transcribeAbortRef.current = null;
      if (err instanceof Error && err.message === "__ABORTED__") {
        setCurrentStep("idle");
        return;
      }
      console.error("[OneClick] 流程出错:", err);
      setCurrentStep("error");
      setErrorMsg(err instanceof Error ? err.message : "未知错误");
    }
  };

  const isRunning = currentStep !== "idle" && currentStep !== "done" && currentStep !== "error";
  const isDone = currentStep === "done";
  const isError = currentStep === "error";
  const isAiRunning = !!aiTaskId && aiProgress < 100 && !isDone && !isError;

  // AI解析指令
  const handleAiParse = async () => {
    if (!aiInstruction.trim()) return;
    try {
      const result = await aiAutomationService.parseInstruction(aiInstruction, videoPath);
      setAiParsed(result);
    } catch (err: unknown) {
      setErrorMsg(`AI解析失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // AI开始执行任务
  const handleAiStart = async () => {
    if (!videoPath || !aiParsed) return;
    try {
      setErrorMsg("");
      setAiProgress(0);
      setAiStepName("准备中...");

      const result = await aiAutomationService.executeAutomation(aiInstruction, videoPath);
      setAiTaskId(result.task_id);

      // 开始轮询任务状态
      if (aiPollRef.current) clearInterval(aiPollRef.current);
      aiPollRef.current = setInterval(async () => {
        try {
          const { task } = await aiAutomationService.getTaskStatus(result.task_id);
          setAiProgress(task.progress);
          setAiStepName(task.current_step_name);

          if (task.status === "completed" || task.status === "failed") {
            if (aiPollRef.current) clearInterval(aiPollRef.current);
            if (task.status === "completed") {
              setCurrentStep("done");
              setAiProgress(100);
              // 尝试从结果中提取导出路径
              const composeResult = task.result?.step_compose?.output;
              if (composeResult?.output_path) {
                setExportedPath(composeResult.output_path);
              }
            } else {
              setCurrentStep("error");
              setErrorMsg(task.error_message || "AI任务执行失败");
            }
          }
        } catch (err) {
          console.error("轮询AI任务状态失败:", err);
        }
      }, 1000);
    } catch (err: unknown) {
      setErrorMsg(`AI执行失败: ${err instanceof Error ? err.message : String(err)}`);
      setCurrentStep("error");
    }
  };

  const containerStyle: React.CSSProperties = {
    minHeight: "100vh",
    backgroundColor: "#f5f7fa",
    color: "#1e3a5f",
    padding: "32px",
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  };

  const cardStyle: React.CSSProperties = {
    backgroundColor: "rgba(255,255,255,0.85)",
    backdropFilter: "blur(16px)",
    border: "1px solid rgba(0,0,0,0.06)",
    borderRadius: "20px",
    padding: "28px",
    maxWidth: "720px",
    margin: "0 auto",
    boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
  };

  const rowStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginBottom: "12px",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: "13px",
    color: "#4b5563",
    minWidth: "80px",
  };

  const selectStyle: React.CSSProperties = {
    flex: 1,
    padding: "8px 12px",
    backgroundColor: "rgba(243,244,246,0.8)",
    border: "1px solid rgba(0,0,0,0.08)",
    borderRadius: "8px",
    color: "#1e3a5f",
    fontSize: "13px",
    outline: "none",
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        {/* 标题 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "24px",
          }}
        >
          <h1 style={{ fontSize: "20px", fontWeight: 700, color: "#1e3a5f", margin: 0 }}>
            🎯 一键转写 {exampleName ? `- ${exampleName}` : ""}
          </h1>
          <button
            onClick={() => navigate("/")}
            style={{
              padding: "6px 16px",
              backgroundColor: "rgba(243,244,246,0.8)",
              border: "1px solid rgba(0,0,0,0.08)",
              borderRadius: "8px",
              color: "#4b5563",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            ← 返回
          </button>
        </div>

        {/* 示例内容提示 */}
        {exampleContent && (
          <div
            style={{
              marginBottom: "20px",
              padding: "16px",
              backgroundColor: "rgba(59, 130, 246, 0.08)",
              borderRadius: "12px",
              border: "1px solid rgba(59, 130, 246, 0.2)",
            }}
          >
            <div style={{ fontSize: "12px", color: "#3b82f6", marginBottom: "8px", fontWeight: 500 }}>
              📝 已加载预设案例示例文本
            </div>
            <div
              style={{
                fontSize: "12px",
                color: "#666",
                maxHeight: "100px",
                overflow: "auto",
                whiteSpace: "pre-wrap",
                fontFamily: "monospace",
                backgroundColor: "rgba(243, 244, 246, 0.6)",
                padding: "8px",
                borderRadius: "6px",
              }}
            >
              {exampleContent.slice(0, 500)}
              {exampleContent.length > 500 && "..."}
            </div>
          </div>
        )}

        {/* 模式切换 */}
        <div style={{ marginBottom: "20px", display: "flex", gap: "8px" }}>
          <button
            onClick={() => setMode("preset")}
            style={{
              flex: 1,
              padding: "10px",
              backgroundColor: mode === "preset" ? "#3b82f6" : "rgba(243,244,246,0.8)",
              border: `1px solid ${mode === "preset" ? "#3b82f6" : "rgba(0,0,0,0.08)"}`,
              borderRadius: "8px",
              color: mode === "preset" ? "#fff" : "#4b5563",
              fontSize: "13px",
              cursor: "pointer",
            }}
          >
            ⚙️ 预设模式
          </button>
          <button
            onClick={() => setMode("ai")}
            style={{
              flex: 1,
              padding: "10px",
              backgroundColor: mode === "ai" ? "#8b5cf6" : "rgba(243,244,246,0.8)",
              border: `1px solid ${mode === "ai" ? "#8b5cf6" : "rgba(0,0,0,0.08)"}`,
              borderRadius: "8px",
              color: mode === "ai" ? "#fff" : "#4b5563",
              fontSize: "13px",
              cursor: "pointer",
            }}
          >
            🤖 AI智能模式
          </button>
        </div>

        {/* AI智能模式 - 自然语言输入 */}
        {mode === "ai" && (
          <div
            style={{
              marginBottom: "20px",
              padding: "16px",
              backgroundColor: "rgba(243,244,246,0.6)",
              borderRadius: "12px",
              border: "1px solid rgba(0,0,0,0.06)",
            }}
          >
            <div style={{ fontSize: "12px", color: "#666", marginBottom: "8px" }}>
              用自然语言描述你的需求
            </div>
            <textarea
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder="例如：把这个中文视频翻译成英语字幕并配上英语配音..."
              disabled={isAiRunning}
              style={{
                width: "100%",
                minHeight: "80px",
                padding: "12px",
                backgroundColor: "rgba(243,244,246,0.8)",
                border: "1px solid rgba(0,0,0,0.08)",
                borderRadius: "8px",
                color: "#1e3a5f",
                fontSize: "13px",
                resize: "vertical",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
            {aiParsed && (
              <div
                style={{
                  marginTop: "12px",
                  padding: "12px",
                  backgroundColor: "rgba(243,244,246,0.6)",
                  borderRadius: "8px",
                }}
              >
                <div style={{ fontSize: "11px", color: "#666", marginBottom: "4px" }}>
                  AI解析结果
                </div>
                <div style={{ fontSize: "12px", color: "#a1a1aa" }}>
                  类型: <span style={{ color: "#8b5cf6" }}>{aiParsed.parsed?.type || "未知"}</span>
                  {aiParsed.parsed?.confidence && (
                    <span> (置信度: {Math.round(aiParsed.parsed.confidence * 100)}%)</span>
                  )}
                </div>
                {aiParsed.parsed?.params && Object.keys(aiParsed.parsed.params).length > 0 && (
                  <div style={{ fontSize: "11px", color: "#666", marginTop: "4px" }}>
                    参数: {JSON.stringify(aiParsed.parsed.params)}
                  </div>
                )}
              </div>
            )}
            <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
              <button
                onClick={handleAiParse}
                disabled={!aiInstruction.trim() || isAiRunning}
                style={{
                  flex: 1,
                  padding: "10px",
                  backgroundColor: "rgba(243,244,246,0.8)",
                  border: "1px solid rgba(0,0,0,0.08)",
                  borderRadius: "8px",
                  color: "#4b5563",
                  fontSize: "12px",
                  cursor: !aiInstruction.trim() || isAiRunning ? "not-allowed" : "pointer",
                  opacity: !aiInstruction.trim() || isAiRunning ? 0.6 : 1,
                }}
              >
                🔍 解析指令
              </button>
              <button
                onClick={handleAiStart}
                disabled={!videoPath || !aiParsed || isAiRunning}
                style={{
                  flex: 2,
                  padding: "10px",
                  background: "linear-gradient(135deg, #8b5cf6, #06b6d4)",
                  border: "none",
                  borderRadius: "8px",
                  color: "#fff",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: !videoPath || !aiParsed || isAiRunning ? "not-allowed" : "pointer",
                  opacity: !videoPath || !aiParsed || isAiRunning ? 0.6 : 1,
                }}
              >
                🤖 AI自动执行
              </button>
            </div>
          </div>
        )}

        {/* 预设场景 */}
        {mode === "preset" && (
          <div style={{ marginBottom: "24px" }}>
            <div style={{ fontSize: "12px", color: "#666", marginBottom: "8px" }}>
              快速场景（点击应用）
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => applyPreset(preset)}
                  style={{
                    padding: "6px 12px",
                    backgroundColor:
                      presetUsed?.label === preset.label ? "#3b82f6" : "rgba(243,244,246,0.8)",
                    border: `1px solid ${presetUsed?.label === preset.label ? "#3b82f6" : "rgba(0,0,0,0.08)"}`,
                    borderRadius: "8px",
                    color: presetUsed?.label === preset.label ? "#fff" : "#4b5563",
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 视频选择 */}
        <div style={{ marginBottom: "20px" }}>
          <div style={rowStyle}>
            <span style={labelStyle}>视频文件</span>
            <button
              onClick={handleSelectVideo}
              disabled={isRunning}
              style={{
                flex: 1,
                padding: "10px 16px",
                backgroundColor: "rgba(243,244,246,0.8)",
                border: "1px solid rgba(0,0,0,0.08)",
                borderRadius: "8px",
                color: videoName ? "#10b981" : "#4b5563",
                fontSize: "13px",
                cursor: isRunning ? "not-allowed" : "pointer",
                textAlign: "left" as const,
              }}
            >
              {videoName || "点击选择视频文件..."}
            </button>
          </div>
        </div>

        {/* 三语言选择 */}
        <div style={{ marginBottom: "20px" }}>
          <div style={{ fontSize: "12px", color: "#666", marginBottom: "8px" }}>语言配置</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px" }}>
            <div>
              <div style={rowStyle}>
                <span style={labelStyle}>源语言</span>
              </div>
              <select
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
                disabled={isRunning}
                style={{ ...selectStyle, cursor: isRunning ? "not-allowed" : "pointer" }}
              >
                {Object.entries(LANG_OPTIONS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div style={rowStyle}>
                <span style={labelStyle}>字幕语言</span>
              </div>
              <select
                value={subtitleLang}
                onChange={(e) => setSubtitleLang(e.target.value)}
                disabled={isRunning}
                style={{ ...selectStyle, cursor: isRunning ? "not-allowed" : "pointer" }}
              >
                {Object.entries(LANG_OPTIONS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div style={rowStyle}>
                <span style={labelStyle}>配音语言</span>
              </div>
              <select
                value={dubbingLang}
                onChange={(e) => setDubbingLang(e.target.value)}
                disabled={isRunning}
                style={{ ...selectStyle, cursor: isRunning ? "not-allowed" : "pointer" }}
              >
                {Object.entries(LANG_OPTIONS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 进度条 */}
        {(isRunning || isDone || isError) && (
          <div
            style={{
              marginBottom: "20px",
              padding: "16px",
              backgroundColor: "rgba(243,244,246,0.6)",
              borderRadius: "12px",
            }}
          >
            <div style={{ fontSize: "12px", color: "#666", marginBottom: "12px" }}>
              {isDone ? "✅ 全部完成" : isError ? "❌ 出错" : "🔄 进行中"}
              {isRunning && estimatedSecondsLeft > 0 && (
                <span style={{ marginLeft: "12px", color: "#3b82f6" }}>
                  预计剩余 {formatCountdown(estimatedSecondsLeft)}
                </span>
              )}
            </div>
            <div
              style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: "8px" }}
            >
              {STEPS.map((step) => {
                const done = completedSteps.has(step.key);
                const active = currentStep === step.key && !done;
                return (
                  <div
                    key={step.key}
                    style={{
                      textAlign: "center",
                      padding: "8px",
                      backgroundColor: done
                        ? "rgba(16,185,129,0.15)"
                        : active
                          ? "rgba(59,130,246,0.15)"
                          : "rgba(243,244,246,0.8)",
                      borderRadius: "8px",
                      border: `1px solid ${done ? "#10b981" : active ? "#3b82f6" : "rgba(0,0,0,0.08)"}`,
                    }}
                  >
                    <div style={{ fontSize: "16px", marginBottom: "4px" }}>{step.icon}</div>
                    <div
                      style={{
                        fontSize: "11px",
                        color: done ? "#10b981" : active ? "#3b82f6" : "#666",
                      }}
                    >
                      {done ? "✓" : active ? "⟳" : "○"} {step.label}
                    </div>
                    {active && progressTotal > 0 && (
                      <div style={{ marginTop: "4px" }}>
                        <div style={{ fontSize: "10px", color: "#3b82f6" }}>
                          {progressCurrent}/{progressTotal}
                        </div>
                        <div
                          style={{
                            marginTop: "2px",
                            height: "3px",
                            backgroundColor: "rgba(243,244,246,0.8)",
                            borderRadius: "2px",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              height: "100%",
                              width: `${progressTotal > 0 ? (progressCurrent / progressTotal) * 100 : 0}%`,
                              backgroundColor: "#3b82f6",
                              borderRadius: "2px",
                              transition: "width 0.3s ease",
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {/* 当前处理的字幕预览 */}
            {isRunning && progressText && (
              <div
                style={{
                  marginTop: "8px",
                  fontSize: "11px",
                  color: "#6b7280",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                正在合成: {progressText}
              </div>
            )}
            {errorMsg && (
              <div style={{ marginTop: "12px", fontSize: "12px", color: "#ef4444" }}>
                错误: {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* 结果区 */}
        {isDone && subtitles.length > 0 && (
          <div
            style={{
              marginBottom: "20px",
              padding: "16px",
              backgroundColor: "rgba(243,244,246,0.6)",
              borderRadius: "12px",
              border: "1px solid rgba(16,185,129,0.2)",
            }}
          >
            <div style={{ fontSize: "13px", color: "#10b981", marginBottom: "8px" }}>
              ✅ 完成！共 {subtitles.length} 条字幕，视频已生成
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {exportedPath && (
                <button
                  onClick={handleOpenFolder}
                  style={{
                    padding: "8px 16px",
                    backgroundColor: "#10b981",
                    border: "none",
                    borderRadius: "8px",
                    color: "#fff",
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  📂 打开视频所在文件夹
                </button>
              )}
              <button
                onClick={handleExportSRT}
                style={{
                  padding: "8px 16px",
                  backgroundColor: "#3b82f6",
                  border: "none",
                  borderRadius: "8px",
                  color: "#fff",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                📄 导出 SRT 字幕
              </button>
            </div>
            {exportedPath && (
              <div
                style={{
                  marginTop: "8px",
                  fontSize: "11px",
                  color: "#666",
                  wordBreak: "break-all",
                }}
              >
                视频位置：{exportedPath}
              </div>
            )}
          </div>
        )}

        {/* 底部按钮 */}
        <div style={{ display: "flex", gap: "12px" }}>
          {!isRunning ? (
            <button
              onClick={handleStart}
              disabled={!videoPath}
              style={{
                flex: 1,
                padding: "14px",
                background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
                border: "none",
                borderRadius: "12px",
                color: "#fff",
                fontSize: "15px",
                fontWeight: 600,
                cursor: videoPath ? "pointer" : "not-allowed",
                opacity: videoPath ? 1 : 0.6,
              }}
            >
              🚀 开始一键转写
            </button>
          ) : (
            <button
              onClick={handleStop}
              style={{
                flex: 1,
                padding: "14px",
                backgroundColor: "#ef4444",
                border: "none",
                borderRadius: "12px",
                color: "#fff",
                fontSize: "15px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              ⏹ 停止
            </button>
          )}
        </div>

        {/* 说明 */}
        <div style={{ marginTop: "16px", fontSize: "11px", color: "#555", lineHeight: 1.6 }}>
          {mode === "ai"
            ? "AI智能模式：用自然语言描述需求，AI自动解析并执行完整工作流。"
            : "预设模式：自动完成音频提取→转写→翻译→配音→合成视频，输出到视频同目录。"}
        </div>
      </div>
    </div>
  );
}

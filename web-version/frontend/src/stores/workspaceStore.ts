import { create } from "zustand";
import { persist } from "zustand/middleware";
import { SubtitleSegment, SubtitleStyle, LogoOverlayConfig } from "../types";

interface WorkspaceState {
  fileId: string | null;
  videoUrl: string | null;
  fileName: string;
  subtitles: SubtitleSegment[];
  subtitleStyle: SubtitleStyle;
  logoOverlay: LogoOverlayConfig | null;
  audioFileId: string | null;
  jobId: string | null;
  jobStatus: "idle" | "processing" | "completed" | "failed";
  isExtracting: boolean;
  isTranscribing: boolean;
  isTranslating: boolean;
  isDubbing: boolean;
  isExporting: boolean;
  sourceLanguage: string;
  targetLanguage: string;
  currentTime: number;
  duration: number;

  setFileId: (id: string | null) => void;
  setVideoUrl: (url: string | null) => void;
  setFileName: (name: string) => void;
  setSubtitles: (subs: SubtitleSegment[]) => void;
  updateSubtitle: (id: string, patch: Partial<SubtitleSegment>) => void;
  updateSubtitleText: (id: string, field: "source" | "translated", text: string) => void;
  updateSubtitleTime: (id: string, field: "startTime" | "endTime", time: number) => void;
  setSubtitleStyle: (style: Partial<SubtitleStyle>) => void;
  setLogoOverlay: (config: LogoOverlayConfig | null) => void;
  setAudioFileId: (id: string | null) => void;
  setJobId: (id: string | null) => void;
  setJobStatus: (status: "idle" | "processing" | "completed" | "failed") => void;
  setIsExtracting: (v: boolean) => void;
  setIsTranscribing: (v: boolean) => void;
  setIsTranslating: (v: boolean) => void;
  setIsDubbing: (v: boolean) => void;
  setIsExporting: (v: boolean) => void;
  setSourceLanguage: (lang: string) => void;
  setTargetLanguage: (lang: string) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  reset: () => void;
}

const defaultSubtitleStyle: SubtitleStyle = {
  fontSize: 24,
  color: "#ffffff",
  backgroundColor: "rgba(0,0,0,0.7)",
  lineMode: "single",
  position: "bottom",
  maxLines: 2,
  positionOffsetY: 30,
  positionOffsetX: 0,
  width: 80,
};

const initialState = {
  fileId: null as string | null,
  videoUrl: null as string | null,
  fileName: "",
  subtitles: [] as SubtitleSegment[],
  subtitleStyle: defaultSubtitleStyle,
  logoOverlay: null as LogoOverlayConfig | null,
  audioFileId: null as string | null,
  jobId: null as string | null,
  jobStatus: "idle" as const,
  isExtracting: false,
  isTranscribing: false,
  isTranslating: false,
  isDubbing: false,
  isExporting: false,
  sourceLanguage: "auto",
  targetLanguage: "en",
  currentTime: 0,
  duration: 0,
};

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      ...initialState,

      setFileId: (id) => set({ fileId: id }),
      setVideoUrl: (url) => set({ videoUrl: url }),
      setFileName: (name) => set({ fileName: name }),
      setSubtitles: (subs) => set({ subtitles: subs }),
      updateSubtitle: (id, patch) =>
        set((state) => ({
          subtitles: state.subtitles.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        })),
      updateSubtitleText: (id, field, text) =>
        set((state) => ({
          subtitles: state.subtitles.map((s) =>
            s.id === id
              ? { ...s, [field === "source" ? "sourceText" : "translatedText"]: text }
              : s
          ),
        })),
      updateSubtitleTime: (id, field, time) =>
        set((state) => ({
          subtitles: state.subtitles.map((s) =>
            s.id === id ? { ...s, [field]: time } : s
          ),
        })),
      setSubtitleStyle: (style) =>
        set((state) => ({ subtitleStyle: { ...state.subtitleStyle, ...style } })),
      setLogoOverlay: (config) => set({ logoOverlay: config }),
      setAudioFileId: (id) => set({ audioFileId: id }),
      setJobId: (id) => set({ jobId: id }),
      setJobStatus: (status) => set({ jobStatus: status }),
      setIsExtracting: (v) => set({ isExtracting: v }),
      setIsTranscribing: (v) => set({ isTranscribing: v }),
      setIsTranslating: (v) => set({ isTranslating: v }),
      setIsDubbing: (v) => set({ isDubbing: v }),
      setIsExporting: (v) => set({ isExporting: v }),
      setSourceLanguage: (lang) => set({ sourceLanguage: lang }),
      setTargetLanguage: (lang) => set({ targetLanguage: lang }),
      setCurrentTime: (t) => set({ currentTime: t }),
      setDuration: (d) => set({ duration: d }),
      reset: () => set(initialState),
    }),
    {
      name: "workspace-storage",
      partialize: (state) => ({
        subtitles: state.subtitles,
        subtitleStyle: state.subtitleStyle,
        logoOverlay: state.logoOverlay,
        sourceLanguage: state.sourceLanguage,
        targetLanguage: state.targetLanguage,
      }),
    }
  )
);

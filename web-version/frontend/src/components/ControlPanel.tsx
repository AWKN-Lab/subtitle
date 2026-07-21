import { LANG_OPTIONS, SOURCE_LANG_OPTIONS } from "../constants/languages";

interface ControlPanelProps {
  isExtracting: boolean;
  isTranscribing: boolean;
  isTranslating: boolean;
  isExporting: boolean;
  sourceLanguage: string;
  targetLanguage: string;
  hasVideo: boolean;
  hasSubtitles: boolean;
  hasTranslation: boolean;
  onSourceLanguageChange: (lang: string) => void;
  onTargetLanguageChange: (lang: string) => void;
  onExtractAudio: () => void;
  onTranscribe: () => void;
  onTranslate: () => void;
  onExportSRT: () => void;
  onExportVideo: () => void;
}

export default function ControlPanel({
  isExtracting,
  isTranscribing,
  isTranslating,
  isExporting,
  sourceLanguage,
  targetLanguage,
  hasVideo,
  hasSubtitles,
  hasTranslation,
  onSourceLanguageChange,
  onTargetLanguageChange,
  onExtractAudio,
  onTranscribe,
  onTranslate,
  onExportSRT,
  onExportVideo,
}: ControlPanelProps) {
  return (
    <div className="flex flex-col gap-4 p-4">
      <h3 className="text-sm font-semibold text-gray-700">操作流程</h3>

      <div className="space-y-3">
        <div>
          <label className="block text-xs text-gray-500 mb-1">源语言</label>
          <select
            value={sourceLanguage}
            onChange={(e) => onSourceLanguageChange(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white"
          >
            {Object.entries(SOURCE_LANG_OPTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">目标语言</label>
          <select
            value={targetLanguage}
            onChange={(e) => onTargetLanguageChange(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white"
          >
            {Object.entries(LANG_OPTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-3 space-y-2">
        <StepButton
          label="提取音频"
          loading={isExtracting}
          disabled={!hasVideo || isExtracting}
          onClick={onExtractAudio}
          step={1}
        />
        <StepButton
          label="语音转写"
          loading={isTranscribing}
          disabled={!hasVideo || isTranscribing}
          onClick={onTranscribe}
          step={2}
        />
        <StepButton
          label="翻译字幕"
          loading={isTranslating}
          disabled={!hasSubtitles || isTranslating}
          onClick={onTranslate}
          step={3}
        />
      </div>

      <div className="border-t border-gray-100 pt-3 space-y-2">
        <StepButton
          label="导出 SRT"
          loading={isExporting}
          disabled={!hasSubtitles || isExporting}
          onClick={onExportSRT}
          step={4}
          variant="secondary"
        />
        <StepButton
          label="导出视频"
          loading={isExporting}
          disabled={!hasTranslation || isExporting}
          onClick={onExportVideo}
          step={5}
          variant="secondary"
        />
      </div>
    </div>
  );
}

function StepButton({
  label,
  loading,
  disabled,
  onClick,
  step,
  variant = "primary",
}: {
  label: string;
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
  step: number;
  variant?: "primary" | "secondary";
}) {
  const base =
    "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
  const styles =
    variant === "primary"
      ? `${base} bg-gradient-to-r from-cyan-500 to-blue-500 text-white hover:from-cyan-600 hover:to-blue-600`
      : `${base} bg-gray-100 text-gray-700 hover:bg-gray-200`;

  return (
    <button className={styles} disabled={disabled || loading} onClick={onClick}>
      <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-xs">
        {step}
      </span>
      {loading ? (
        <span className="flex items-center gap-2">
          <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
              fill="none"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          处理中...
        </span>
      ) : (
        label
      )}
    </button>
  );
}

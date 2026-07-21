interface ControlPanelProps {
  audioPath: string;
  transcriptStatus: string;
  translationStatus: string;
  targetLanguage: string;
  sourceLanguage: string;
  onExtractAudio: () => void;
  onTranscribe: () => void;
  onStopTranscribe: () => void;
  onTranslate: () => void;
  onExportSRT: () => void;
  onExportVideo: (format: "mkv" | "mp4") => void;
  onBurnVideo: (format: "mp4") => void;
  onStopBurn: () => void;
  isExtracting: boolean;
  isTranscribing: boolean;
  isTranslating: boolean;
  isExporting: boolean;
  onTargetLanguageChange: (language: string) => void;
  onSourceLanguageChange: (language: string) => void;
  videoName: string;
  hasVideo: boolean;
  transcriptRemainingTime?: number;
  translationRemainingTime?: number;
}

export function ControlPanel({
  audioPath,
  transcriptStatus,
  translationStatus,
  targetLanguage,
  sourceLanguage,
  onExtractAudio,
  onTranscribe,
  onStopTranscribe,
  onTranslate,
  onExportSRT,
  onExportVideo,
  onBurnVideo,
  onStopBurn,
  isExtracting,
  isTranscribing,
  isTranslating,
  isExporting,
  onTargetLanguageChange,
  onSourceLanguageChange,
  videoName,
  hasVideo,
  transcriptRemainingTime = 0,
  translationRemainingTime = 0,
}: ControlPanelProps) {
  return (
    <div style={panelStyle}>
      <h3 style={{ fontSize: "14px", fontWeight: "600", color: "#ffffff", marginBottom: "16px" }}>
        操作流程
      </h3>

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <button
            onClick={onExtractAudio}
            disabled={isExtracting || !videoName}
            style={{
              ...buttonSecondaryStyle,
              width: "100%",
              opacity: !videoName ? 0.5 : 1,
              cursor: !videoName ? "not-allowed" : "pointer",
            }}
          >
            {isExtracting ? (
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div
                  style={{
                    width: "14px",
                    height: "14px",
                    border: "2px solid #d4d4d8",
                    borderTop: "2px solid transparent",
                    borderRadius: "50%",
                    animation: "spin 1s linear infinite",
                  }}
                />
                提取中...
              </span>
            ) : (
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
                  />
                </svg>
                提取音频
              </span>
            )}
          </button>
          {audioPath && (
            <div style={{ fontSize: "12px", color: "#10b981", marginTop: "4px" }}>✓ 音频已提取</div>
          )}
        </div>

        <div>
          <div style={{ marginBottom: "8px" }}>
            <label
              style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "4px" }}
            >
              源语言（转写）
            </label>
            <select
              value={sourceLanguage}
              onChange={(e) => onSourceLanguageChange(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "#25252b",
                border: "1px solid #3a3a42",
                borderRadius: "6px",
                color: "#d4d4d8",
                fontSize: "13px",
                outline: "none",
              }}
            >
              <option value="auto">自动检测</option>
              <option value="zh">中文</option>
              <option value="en">英语</option>
              <option value="ja">日语</option>
              <option value="ko">韩语</option>
              <option value="th">泰语</option>
              <option value="vi">越南语</option>
              <option value="id">印尼语</option>
              <option value="ms">马来语</option>
              <option value="tl">菲律宾语</option>
            </select>
          </div>
          <button
            onClick={
              isTranscribing || transcriptStatus === "processing" ? onStopTranscribe : onTranscribe
            }
            disabled={!audioPath && !(isTranscribing || transcriptStatus === "processing")}
            style={{
              ...buttonSecondaryStyle,
              width: "100%",
              opacity: !audioPath ? 0.5 : 1,
              cursor: !audioPath ? "not-allowed" : "pointer",
              backgroundColor:
                isTranscribing || transcriptStatus === "processing" ? "#ef4444" : undefined,
            }}
          >
            {isTranscribing || transcriptStatus === "processing" ? (
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  width: "100%",
                  color: "#fff",
                }}
              >
                <span style={{ fontSize: "14px" }}>⏹</span>
                <span style={{ flex: 1 }}>停止转写</span>
                {transcriptRemainingTime > 0 && (
                  <span style={{ fontSize: "11px", opacity: 0.8 }}>
                    ⏰ {transcriptRemainingTime}s
                  </span>
                )}
              </span>
            ) : (
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                  />
                </svg>
                转写字幕
              </span>
            )}
          </button>
          {transcriptStatus === "done" && (
            <div style={{ fontSize: "12px", color: "#10b981", marginTop: "4px" }}>✓ 转写完成</div>
          )}
          {transcriptStatus === "failed" && (
            <div style={{ fontSize: "12px", color: "#ef4444", marginTop: "4px" }}>✗ 转写失败</div>
          )}
        </div>

        <div>
          <div style={{ marginBottom: "8px" }}>
            <label
              style={{ fontSize: "12px", color: "#a1a1aa", display: "block", marginBottom: "4px" }}
            >
              目标语言
            </label>
            <select
              value={targetLanguage}
              onChange={(e) => onTargetLanguageChange(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "#25252b",
                border: "1px solid #3a3a42",
                borderRadius: "6px",
                color: "#d4d4d8",
                fontSize: "13px",
                outline: "none",
              }}
            >
              <option value="en">英语</option>
              <option value="zh">中文</option>
              <option value="ja">日语</option>
              <option value="ko">韩语</option>
              <option value="th">泰语</option>
              <option value="vi">越南语</option>
              <option value="id">印尼语</option>
              <option value="ms">马来语</option>
              <option value="tl">菲律宾语</option>
            </select>
          </div>
          <button
            onClick={onTranslate}
            disabled={
              isTranslating || translationStatus === "processing" || transcriptStatus !== "done"
            }
            style={{
              ...buttonSecondaryStyle,
              width: "100%",
              opacity: transcriptStatus !== "done" ? 0.5 : 1,
              cursor: transcriptStatus !== "done" ? "not-allowed" : "pointer",
            }}
          >
            {isTranslating || translationStatus === "processing" ? (
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div
                  style={{
                    width: "14px",
                    height: "14px",
                    border: "2px solid #d4d4d8",
                    borderTop: "2px solid transparent",
                    borderRadius: "50%",
                    animation: "spin 1s linear infinite",
                  }}
                />
                翻译中...
              </span>
            ) : (
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
                  />
                </svg>
                翻译字幕
              </span>
            )}
          </button>
          {(isTranslating || translationStatus === "processing") &&
            translationRemainingTime > 0 && (
              <div style={{ fontSize: "12px", color: "#f59e0b", marginTop: "4px" }}>
                ⏰ 预计剩余: {translationRemainingTime} 秒
              </div>
            )}
          {translationStatus === "done" && (
            <div style={{ fontSize: "12px", color: "#10b981", marginTop: "4px" }}>✓ 翻译完成</div>
          )}
          {translationStatus === "failed" && (
            <div style={{ fontSize: "12px", color: "#ef4444", marginTop: "4px" }}>✗ 翻译失败</div>
          )}
        </div>

        <div style={{ paddingTop: "12px", borderTop: "1px solid #2a2a2e" }}>
          <div style={{ marginBottom: "8px", fontSize: "12px", color: "#a1a1aa" }}>
            导出字幕文件
          </div>
          <button
            onClick={onExportSRT}
            disabled={isExporting || translationStatus !== "done"}
            style={{
              ...buttonSecondaryStyle,
              width: "100%",
              marginBottom: "8px",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <svg
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              导出 SRT 字幕
            </span>
          </button>

          <div
            style={{ marginBottom: "8px", fontSize: "12px", color: "#a1a1aa", marginTop: "12px" }}
          >
            导出带字幕视频（播放器可切换开关）
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={() => onExportVideo("mkv")}
              disabled={isExporting || translationStatus !== "done" || !hasVideo}
              style={{
                ...buttonPrimaryStyle,
                flex: 1,
                opacity: translationStatus !== "done" || !hasVideo ? 0.5 : 1,
                cursor: translationStatus !== "done" || !hasVideo ? "not-allowed" : "pointer",
              }}
              title="MKV 格式，支持 SRT 字幕，兼容性更好"
            >
              {isExporting ? "..." : "📦 MKV"}
            </button>
            <button
              onClick={() => onExportVideo("mp4")}
              disabled={isExporting || translationStatus !== "done" || !hasVideo}
              style={{
                ...buttonPrimaryStyle,
                flex: 1,
                opacity: translationStatus !== "done" || !hasVideo ? 0.5 : 1,
                cursor: translationStatus !== "done" || !hasVideo ? "not-allowed" : "pointer",
              }}
              title="MP4 格式，兼容性最强"
            >
              {isExporting ? "..." : "📦 MP4"}
            </button>
          </div>
          {!hasVideo && translationStatus === "done" && (
            <div style={{ fontSize: "11px", color: "#f59e0b", marginTop: "4px" }}>
              ⚠️ 请重新导入视频以导出视频文件
            </div>
          )}

          <div
            style={{ marginBottom: "8px", fontSize: "12px", color: "#a1a1aa", marginTop: "12px" }}
          >
            烧录字幕到视频画面（永久固化，不可关闭）
          </div>
          <button
            onClick={isExporting ? onStopBurn : () => onBurnVideo("mp4")}
            disabled={
              !isExporting &&
              (translationStatus !== "done" ||
                !hasVideo ||
                isExtracting ||
                isTranscribing ||
                isTranslating)
            }
            style={{
              ...buttonBurnStyle,
              width: "100%",
              background: isExporting
                ? "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)"
                : (buttonBurnStyle.background as string),
              opacity:
                !isExporting &&
                (translationStatus !== "done" ||
                  !hasVideo ||
                  isExtracting ||
                  isTranscribing ||
                  isTranslating)
                  ? 0.5
                  : 1,
              cursor:
                !isExporting &&
                (translationStatus !== "done" ||
                  !hasVideo ||
                  isExtracting ||
                  isTranscribing ||
                  isTranslating)
                  ? "not-allowed"
                  : "pointer",
            }}
            title={isExporting ? "点击停止烧录" : "将字幕烧录进视频画面，输出 MP4，处理时间较长"}
          >
            {isExporting ? (
              <span style={{ display: "flex", alignItems: "center", gap: "8px", color: "#fff" }}>
                <span style={{ fontSize: "14px" }}>⏹</span>
                停止烧录
              </span>
            ) : (
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                🔥 烧录字幕 (MP4)
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

const panelStyle = {
  backgroundColor: "#1a1a1e",
  borderRadius: "16px",
  border: "1px solid #2a2a2e",
  padding: "20px",
};

const buttonBaseStyle = {
  padding: "10px 16px",
  borderRadius: "8px",
  fontSize: "13px",
  fontWeight: "500",
  border: "none",
  cursor: "pointer",
  transition: "all 0.2s",
};

const buttonPrimaryStyle = {
  ...buttonBaseStyle,
  background: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)",
  color: "#ffffff",
};

const buttonSecondaryStyle = {
  ...buttonBaseStyle,
  backgroundColor: "#25252b",
  color: "#d4d4d8",
  border: "1px solid #3a3a42",
};

const buttonBurnStyle = {
  ...buttonBaseStyle,
  background: "linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)",
  color: "#ffffff",
};

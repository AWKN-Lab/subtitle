import { useState, useEffect } from "react";
import { importDouyinVideo } from "../bridge";

interface DouyinImportModalProps {
  open: boolean;
  onClose: () => void;
  onVideoImported: (videoPath: string, videoName: string) => void;
}

export function DouyinImportModal({
  open,
  onClose,
  onVideoImported,
}: DouyinImportModalProps) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!open) {
      setUrl("");
      setLoading(false);
      setProgress("");
      setError(null);
      setSuccess(false);
    }
  }, [open]);

  const handleImport = async () => {
    if (!url.trim()) {
      setError("请输入抖音分享链接");
      return;
    }

    const isDouyinUrl =
      url.includes("douyin.com") ||
      url.includes("v.douyin.com") ||
      url.includes("aweme.sn");

    if (!isDouyinUrl) {
      setError("请输入有效的抖音分享链接");
      return;
    }

    setLoading(true);
    setError(null);
    setProgress("正在解析链接...");
    setSuccess(false);

    try {
      setProgress("正在获取视频信息...");

      const data = await importDouyinVideo(url.trim());

      setProgress("视频下载完成，正在准备...");

      const fileName = data.title
        ? `${data.title.substring(0, 30)}.mp4`
        : `douyin_${data.video_id || "video"}.mp4`;

      setSuccess(true);

      setTimeout(() => {
        onVideoImported(data.file_path, fileName);
        onClose();
      }, 500);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "下载失败，请重试";
      setError(errorMessage);
      setLoading(false);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text);
      }
    } catch (err) {
      console.error("粘贴失败:", err);
    }
  };

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.7)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          backgroundColor: "#1a1a1e",
          borderRadius: "16px",
          padding: "24px",
          width: "420px",
          maxWidth: "90%",
          border: "1px solid #3a3a3e",
          boxShadow: "0 20px 60px rgba(0,0,0,0.5)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "24px" }}>🎵</span>
            <h3 style={{ color: "#ffffff", fontSize: "18px", fontWeight: 600, margin: 0 }}>
              抖音视频导入
            </h3>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: "#71717a",
              fontSize: "20px",
              cursor: "pointer",
              padding: "4px",
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ marginBottom: "16px" }}>
          <label
            style={{
              fontSize: "13px",
              color: "#a1a1aa",
              display: "block",
              marginBottom: "8px",
            }}
          >
            抖音分享链接
          </label>
          <div style={{ display: "flex", gap: "8px" }}>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !loading) {
                  handleImport();
                }
              }}
              placeholder="粘贴抖音分享链接，如 https://v.douyin.com/xxx"
              disabled={loading}
              style={{
                flex: 1,
                padding: "12px 14px",
                backgroundColor: "#25252b",
                border: error ? "1px solid #ef4444" : "1px solid #3a3a42",
                borderRadius: "8px",
                color: "#ffffff",
                fontSize: "13px",
                outline: "none",
              }}
            />
            <button
              onClick={handlePaste}
              disabled={loading}
              style={{
                padding: "8px 12px",
                backgroundColor: "#3a3a3e",
                border: "none",
                borderRadius: "6px",
                color: "#d4d4d8",
                fontSize: "12px",
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.5 : 1,
              }}
            >
              📋 粘贴
            </button>
          </div>
          {error && (
            <div
              style={{
                color: "#fca5a5",
                fontSize: "12px",
                marginTop: "6px",
              }}
            >
              {error}
            </div>
          )}
        </div>

        <div
          style={{
            backgroundColor: "#25252b",
            borderRadius: "8px",
            padding: "12px",
            marginBottom: "16px",
          }}
        >
          <div style={{ fontSize: "12px", color: "#71717a", marginBottom: "6px" }}>
            支持的链接格式
          </div>
          <div style={{ fontSize: "11px", color: "#a1a1aa", lineHeight: 1.6 }}>
            • 短链接：v.douyin.com/xxx
            <br />
            • 长链接：www.douyin.com/video/xxx
            <br />
            • 分享文本（含 ## 分隔符）
          </div>
        </div>

        {progress && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "12px",
              backgroundColor: "#1a2a3b",
              borderRadius: "8px",
              marginBottom: "16px",
            }}
          >
            {loading && !success && (
              <div
                style={{
                  width: "16px",
                  height: "16px",
                  border: "2px solid #38bdf8",
                  borderTopColor: "transparent",
                  borderRadius: "50%",
                  animation: "spin 1s linear infinite",
                }}
              />
            )}
            {success && <span style={{ fontSize: "16px" }}>✅</span>}
            <span
              style={{
                fontSize: "13px",
                color: success ? "#6ee7b7" : "#38bdf8",
              }}
            >
              {progress}
            </span>
          </div>
        )}

        <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
          <button
            onClick={onClose}
            disabled={loading}
            style={{
              padding: "10px 20px",
              backgroundColor: "#3a3a3e",
              color: "#d4d4d8",
              border: "none",
              borderRadius: "8px",
              fontSize: "13px",
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.5 : 1,
            }}
          >
            取消
          </button>
          <button
            onClick={handleImport}
            disabled={loading || !url.trim()}
            style={{
              padding: "10px 20px",
              background: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 500,
              cursor: loading || !url.trim() ? "not-allowed" : "pointer",
              opacity: loading || !url.trim() ? 0.5 : 1,
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            {loading ? (
              <>
                <div
                  style={{
                    width: "14px",
                    height: "14px",
                    border: "2px solid #ffffff",
                    borderTopColor: "transparent",
                    borderRadius: "50%",
                    animation: "spin 1s linear infinite",
                  }}
                />
                下载中...
              </>
            ) : (
              <>🎵 下载视频</>
            )}
          </button>
        </div>

        <style>{`
          @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    </div>
  );
}
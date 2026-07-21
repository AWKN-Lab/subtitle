import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { openFolder } from "../bridge";

interface TemplateInfo {
  templateId: string;
  templateName: string;
  subtitleRegion?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  maskStyle?: {
    color: string;
    opacity?: number;
  };
}

interface ExportedFile {
  name: string;
  type: "srt" | "video";
  path?: string;
  templateInfo?: TemplateInfo | null;
}

export default function ExportResultPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [exportedFiles, setExportedFiles] = useState<ExportedFile[]>([]);
  const [hasTemplateUsed, setHasTemplateUsed] = useState(false);

  useEffect(() => {
    const storedFiles = sessionStorage.getItem("exportedFiles");
    if (storedFiles) {
      const files = JSON.parse(storedFiles);
      setExportedFiles(files);
      setHasTemplateUsed(files.some((f: ExportedFile) => f.templateInfo));
    }
  }, []);

  const handleOpenDirectory = async () => {
    try {
      if (exportedFiles.length > 0 && exportedFiles[0].path) {
        const filePath = exportedFiles[0].path;
        const directoryPath =
          filePath.substring(0, filePath.lastIndexOf("\\")) ||
          filePath.substring(0, filePath.lastIndexOf("/"));

        if (window.__TAURI__) {
          await openFolder(directoryPath);
        } else {
          navigator.clipboard.writeText(directoryPath);
          alert(`已复制目录路径到剪贴板：\n${directoryPath}`);
        }
        return;
      }

      alert("请先导出文件");
    } catch (error) {
      console.error("打开目录失败:", error);
      alert("打开目录失败，请手动查找文件");
    }
  };

  const handleCopyPath = (file: ExportedFile) => {
    if (file.path) {
      navigator.clipboard.writeText(file.path);
      alert("路径已复制到剪贴板");
    }
  };

  const handleBackToWorkspace = () => {
    if (projectId) {
      navigate(`/workspace/${projectId}`);
    }
  };

  const handleBackToHome = () => {
    navigate("/");
  };

  const cardStyle: React.CSSProperties = {
    backgroundColor: "rgba(255,255,255,0.85)",
    backdropFilter: "blur(16px)",
    borderRadius: "20px",
    border: "1px solid rgba(0,0,0,0.06)",
    padding: "40px",
    maxWidth: "640px",
    width: "100%",
    boxShadow: "0 8px 32px rgba(0,0,0,0.06)",
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#f5f7fa",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div style={cardStyle}>
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <div
            style={{
              width: "72px",
              height: "72px",
              backgroundColor: "rgba(34,197,94,0.12)",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px",
              fontSize: "36px",
            }}
          >
            ✅
          </div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, color: "#1e3a5f", marginBottom: "8px" }}>
            导出成功！
          </h1>
          <p style={{ fontSize: "14px", color: "#4b5563", margin: 0 }}>您的字幕文件已成功导出</p>
        </div>

        {hasTemplateUsed && (
          <div
            style={{
              marginBottom: "24px",
              padding: "16px",
              backgroundColor: "rgba(99,102,241,0.06)",
              borderRadius: "12px",
              border: "1px solid rgba(99,102,241,0.15)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
              <span style={{ fontSize: "20px" }}>📋</span>
              <h3 style={{ fontSize: "14px", fontWeight: 600, color: "#312e81", margin: 0 }}>
                使用了模板设置
              </h3>
            </div>
            <p style={{ fontSize: "12px", color: "#4338ca", margin: 0 }}>
              本次导出生效了模板的字幕区域和样式设置，后续分集可复用相同模板。
            </p>
          </div>
        )}

        <div style={{ marginBottom: "32px" }}>
          <h2 style={{ fontSize: "16px", fontWeight: 600, color: "#1e3a5f", marginBottom: "16px" }}>
            导出文件
          </h2>
          {exportedFiles.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px", color: "#9ca3af" }}>
              <p style={{ margin: 0 }}>暂无导出文件</p>
              <p style={{ fontSize: "12px", marginTop: "8px" }}>请在工作区中导出字幕或视频</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {exportedFiles.map((file, index) => (
                <div
                  key={index}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 16px",
                    backgroundColor: "rgba(243,244,246,0.6)",
                    borderRadius: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                    <span style={{ fontSize: "24px" }}>{file.type === "srt" ? "📄" : "🎬"}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "13px", fontWeight: 500, color: "#1e3a5f" }}>
                        {file.name}
                      </div>
                      {file.path && (
                        <div
                          style={{
                            fontSize: "11px",
                            color: "#9ca3af",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            maxWidth: "300px",
                          }}
                        >
                          {file.path}
                        </div>
                      )}
                      {file.templateInfo && (
                        <div style={{ fontSize: "11px", color: "#4338ca", marginTop: "2px" }}>
                          📋 {file.templateInfo.templateName}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    {file.path && (
                      <button
                        onClick={() => handleCopyPath(file)}
                        style={{
                          padding: "6px 12px",
                          backgroundColor: "rgba(99,102,241,0.1)",
                          color: "#4338ca",
                          border: "none",
                          borderRadius: "8px",
                          fontSize: "12px",
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        复制路径
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: "12px" }}>
          <button
            onClick={handleOpenDirectory}
            style={{
              flex: 1,
              padding: "12px",
              background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
              color: "#fff",
              border: "none",
              borderRadius: "12px",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            📁 打开项目目录
          </button>
          <button
            onClick={handleBackToWorkspace}
            style={{
              flex: 1,
              padding: "12px",
              backgroundColor: "transparent",
              color: "#3b82f6",
              border: "2px solid #3b82f6",
              borderRadius: "12px",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🔄 返回工作区
          </button>
          <button
            onClick={handleBackToHome}
            style={{
              flex: 1,
              padding: "12px",
              backgroundColor: "rgba(243,244,246,0.8)",
              color: "#4b5563",
              border: "none",
              borderRadius: "12px",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🏠 返回首页
          </button>
        </div>
      </div>
    </div>
  );
}

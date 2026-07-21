import { useState, useRef, useCallback } from "react";

interface BatchImportZoneProps {
  onFilesSelected: (files: File[]) => void;
  maxFiles?: number;
  acceptedTypes?: string[];
}

const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/x-matroska", "video/x-msvideo", "video/webm"];
const VIDEO_EXTENSIONS = [".mp4", ".mov", ".mkv", ".avi", ".m4v", ".webm"];

export function BatchImportZone({
  onFilesSelected,
  maxFiles = 20,
  acceptedTypes = VIDEO_TYPES,
}: BatchImportZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filterFiles = useCallback(
    (files: FileList | File[]) => {
      return Array.from(files).filter((f) => {
        const ext = "." + f.name.split(".").pop()?.toLowerCase();
        return acceptedTypes.includes(f.type) || VIDEO_EXTENSIONS.includes(ext);
      }).slice(0, maxFiles);
    },
    [acceptedTypes, maxFiles],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      if (e.dataTransfer.files.length > 0) {
        const filtered = filterFiles(e.dataTransfer.files);
        setSelectedFiles(filtered);
        if (filtered.length > 0) onFilesSelected(filtered);
      }
    },
    [filterFiles, onFilesSelected],
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        const filtered = filterFiles(e.target.files);
        setSelectedFiles(filtered);
        if (filtered.length > 0) onFilesSelected(filtered);
      }
    },
    [filterFiles, onFilesSelected],
  );

  const handleClick = () => fileInputRef.current?.click();

  return (
    <div
      onClick={handleClick}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        backgroundColor: isDragging ? "rgba(59,130,246,0.08)" : "rgba(255,255,255,0.72)",
        backdropFilter: "blur(16px)",
        borderRadius: "20px",
        border: isDragging ? "2px solid #3b82f6" : "2px dashed rgba(59,130,246,0.35)",
        padding: "40px 32px",
        textAlign: "center",
        cursor: "pointer",
        transition: "all 0.3s",
        boxShadow: isDragging ? "0 8px 32px rgba(59,130,246,0.15)" : "0 4px 20px rgba(0,0,0,0.04)",
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={VIDEO_EXTENSIONS.join(",")}
        onChange={handleFileSelect}
        style={{ display: "none" }}
      />
      <div
        style={{
          width: "64px",
          height: "64px",
          margin: "0 auto 16px",
          background: "linear-gradient(135deg, rgba(59,130,246,0.15), rgba(6,182,212,0.15))",
          borderRadius: "16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "28px",
        }}
      >
        📂
      </div>
      <h3 style={{ fontSize: "16px", fontWeight: 600, marginBottom: "6px", color: "#1e3a5f" }}>
        {isDragging ? "松开即可导入" : "批量导入视频"}
      </h3>
      <p style={{ fontSize: "12px", color: "#6b7280", margin: "4px 0 0" }}>
        拖拽或点击选择，最多 {maxFiles} 个文件
      </p>
      {selectedFiles.length > 0 && (
        <div style={{ marginTop: "12px", fontSize: "12px", color: "#3b82f6", fontWeight: 500 }}>
          已选择 {selectedFiles.length} 个文件
        </div>
      )}
    </div>
  );
}

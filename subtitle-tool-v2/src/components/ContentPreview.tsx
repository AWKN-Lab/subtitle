import React, { useState } from "react";
import { Spin, Button, Modal, Space } from "antd";
import { FullscreenOutlined, DownloadOutlined, PlayCircleOutlined, PauseCircleOutlined } from "@ant-design/icons";
import "./ContentPreview.css";

export type MediaType = "audio" | "image" | "video" | "text" | "unknown";

export interface ContentPreviewProps {
  url: string;
  title?: string;
  showDownload?: boolean;
  className?: string;
}

function getMediaType(url: string, title?: string): MediaType {
  const lowerUrl = url.toLowerCase();
  const lowerTitle = title?.toLowerCase() || "";

  if (
    lowerUrl.endsWith(".mp3") ||
    lowerUrl.endsWith(".wav") ||
    lowerUrl.endsWith(".m4a") ||
    lowerUrl.endsWith(".ogg") ||
    lowerTitle.includes("音频") ||
    lowerTitle.includes("配音")
  ) {
    return "audio";
  }

  if (
    lowerUrl.endsWith(".jpg") ||
    lowerUrl.endsWith(".jpeg") ||
    lowerUrl.endsWith(".png") ||
    lowerUrl.endsWith(".gif") ||
    lowerUrl.endsWith(".webp") ||
    lowerTitle.includes("图片")
  ) {
    return "image";
  }

  if (
    lowerUrl.endsWith(".mp4") ||
    lowerUrl.endsWith(".webm") ||
    lowerUrl.endsWith(".avi") ||
    lowerUrl.endsWith(".mov") ||
    lowerTitle.includes("视频")
  ) {
    return "video";
  }

  if (lowerUrl.endsWith(".txt") || lowerUrl.endsWith(".srt")) {
    return "text";
  }

  return "unknown";
}

export const ContentPreview: React.FC<ContentPreviewProps> = ({
  url,
  title,
  showDownload = true,
  className = "",
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [imagePreviewVisible, setImagePreviewVisible] = useState(false);
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);

  const mediaType = getMediaType(url, title);

  const handleLoad = () => {
    setLoading(false);
    setError(false);
  };

  const handleError = () => {
    setLoading(false);
    setError(true);
  };

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = url;
    a.download = url.split("/").pop() || "download";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const togglePlayPause = () => {
    if (mediaType === "audio" && audioRef.current) {
      if (isPaused) {
        audioRef.current.play();
        setIsPaused(false);
      } else {
        audioRef.current.pause();
        setIsPaused(true);
      }
    }
    if (mediaType === "video" && videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        videoRef.current.play();
        setIsPlaying(true);
      }
    }
  };

  const renderContent = () => {
    switch (mediaType) {
      case "audio":
        return (
          <div className="content-preview-audio">
            <audio
              ref={audioRef}
              controls
              src={url}
              onLoadedMetadata={handleLoad}
              onError={handleError}
              onPlay={() => setIsPlaying(true)}
              onPause={() => {
                setIsPlaying(false);
                setIsPaused(true);
              }}
              onEnded={() => {
                setIsPlaying(false);
                setIsPaused(false);
              }}
            >
              您的浏览器不支持音频播放。
            </audio>
            <div className="content-preview-controls">
              <Button
                type="text"
                icon={isPaused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
                onClick={togglePlayPause}
              />
            </div>
          </div>
        );

      case "image":
        return (
          <div className="content-preview-image">
            <img
              src={url}
              alt={title || "图片预览"}
              onLoad={handleLoad}
              onError={handleError}
              onClick={() => setImagePreviewVisible(true)}
              style={{ cursor: "pointer" }}
            />
            <Modal
              open={imagePreviewVisible}
              onCancel={() => setImagePreviewVisible(false)}
              onOk={() => setImagePreviewVisible(false)}
              footer={null}
              width="90vw"
              centered
              bodyStyle={{ padding: 0, background: "transparent" }}
            >
              <img
                src={url}
                alt={title || "图片预览"}
                style={{ width: "100%", display: "block" }}
              />
            </Modal>
          </div>
        );

      case "video":
        return (
          <div className="content-preview-video">
            <video
              ref={videoRef}
              controls
              src={url}
              onLoadedMetadata={handleLoad}
              onError={handleError}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
            >
              您的浏览器不支持视频播放。
            </video>
            <Button
              type="primary"
              icon={isPlaying ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
              onClick={togglePlayPause}
              className="video-play-btn"
            />
          </div>
        );

      case "text":
        return (
          <div className="content-preview-text">
            <pre>{url}</pre>
          </div>
        );

      default:
        return (
          <div className="content-preview-unknown">
            <span>不支持的文件类型: {url}</span>
          </div>
        );
    }
  };

  if (loading && mediaType !== "unknown") {
    return (
      <div className={`content-preview ${className}`}>
        <Spin tip="加载中..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className={`content-preview ${className}`}>
        <div className="content-preview-error">加载失败，请检查文件是否存在</div>
      </div>
    );
  }

  return (
    <div className={`content-preview ${className}`}>
      <div className="content-preview-toolbar">
        <Space>
          {mediaType === "image" && (
            <Button
              type="text"
              icon={<FullscreenOutlined />}
              onClick={() => setImagePreviewVisible(true)}
              title="全屏预览"
            />
          )}
          {showDownload && (
            <Button
              type="text"
              icon={<DownloadOutlined />}
              onClick={handleDownload}
              title="下载"
            />
          )}
        </Space>
      </div>
      {renderContent()}
    </div>
  );
};

export default ContentPreview;
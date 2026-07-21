import React, { useState, useEffect } from "react";
import { ContentPreview, MediaType } from "./ContentPreview";
import { Typography } from "antd";

const { Text } = Typography;

export interface MediaUrl {
  url: string;
  type: MediaType;
  title?: string;
}

const URL_PATTERNS = {
  audio: /\.(mp3|wav|m4a|ogg)(\?[^>\s]*)?$/i,
  image: /\.(jpg|jpeg|png|gif|webp)(\?[^>\s]*)?$/i,
  video: /\.(mp4|webm|avi|mov)(\?[^>\s]*)?$/i,
};

export function extractMediaUrls(text: string): MediaUrl[] {
  const urls: MediaUrl[] = [];
  const urlRegex = /(https?:\/\/[^\s<>"\[\]]+\.[^\s<>"\[\]]+)/gi;
  const matches = text.match(urlRegex) || [];

  for (const url of matches) {
    const cleanUrl = url.replace(/[.,;:)\]!?]+$/, "");
    let type: MediaType = "unknown";

    if (URL_PATTERNS.audio.test(cleanUrl)) {
      type = "audio";
    } else if (URL_PATTERNS.image.test(cleanUrl)) {
      type = "image";
    } else if (URL_PATTERNS.video.test(cleanUrl)) {
      type = "video";
    }

    if (type !== "unknown") {
      urls.push({ url: cleanUrl, type });
    }
  }

  return urls;
}

export function getTitleFromUrl(url: string): string {
  const filename = url.split("/").pop() || "";
  const nameWithoutExt = filename.replace(/\.[^.]+$/, "");
  return decodeURIComponent(nameWithoutExt.replace(/[_-]/g, " "));
}

export interface AIResponseDisplayProps {
  content: string;
  showMediaPreview?: boolean;
}

export const AIResponseDisplay: React.FC<AIResponseDisplayProps> = ({
  content,
  showMediaPreview = true,
}) => {
  const [mediaUrls, setMediaUrls] = useState<MediaUrl[]>([]);

  useEffect(() => {
    if (showMediaPreview) {
      const urls = extractMediaUrls(content);
      setMediaUrls(urls);
    }
  }, [content, showMediaPreview]);

  const renderTextWithMedia = () => {
    if (mediaUrls.length === 0) {
      return <Text>{content}</Text>;
    }

    const parts: React.ReactNode[] = [];
    let lastIndex = 0;

    const sortedUrls = mediaUrls
      .map((m) => ({ ...m, startIndex: content.indexOf(m.url) }))
      .filter((m) => m.startIndex !== -1)
      .sort((a, b) => a.startIndex - b.startIndex);

    sortedUrls.forEach((media, idx) => {
      if (media.startIndex > lastIndex) {
        parts.push(
          <Text key={`text-${idx}`}>{content.slice(lastIndex, media.startIndex)}</Text>
        );
      }

      parts.push(
        <ContentPreview
          key={`media-${idx}`}
          url={media.url}
          title={media.title || getTitleFromUrl(media.url)}
          showDownload={true}
        />
      );

      lastIndex = media.startIndex + media.url.length;
    });

    if (lastIndex < content.length) {
      parts.push(<Text key="text-end">{content.slice(lastIndex)}</Text>);
    }

    return <div>{parts}</div>;
  };

  return (
    <div className="ai-response-display">
      {renderTextWithMedia()}
    </div>
  );
};

export default AIResponseDisplay;
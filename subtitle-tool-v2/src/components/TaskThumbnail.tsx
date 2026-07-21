interface TaskThumbnailProps {
  thumbnailPath: string | null;
  videoName: string;
  size?: number;
}

export function TaskThumbnail({ thumbnailPath, videoName, size = 48 }: TaskThumbnailProps) {
  if (thumbnailPath) {
    return (
      <img
        src={thumbnailPath}
        alt={videoName}
        style={{
          width: `${size}px`,
          height: `${Math.round(size * 0.75)}px`,
          objectFit: "cover",
          borderRadius: "8px",
          border: "1px solid rgba(0,0,0,0.06)",
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: `${size}px`,
        height: `${Math.round(size * 0.75)}px`,
        background: "linear-gradient(135deg, rgba(59,130,246,0.15), rgba(6,182,212,0.15))",
        borderRadius: "8px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: `${Math.round(size * 0.4)}px`,
      }}
    >
      🎬
    </div>
  );
}

import { useState, useCallback, useRef, useEffect } from "react";
import { searchPexels as bridgeSearchPexels, isTauri } from "../bridge";
import { API_BASE_URL } from "../config/services";

interface VideoFile {
  id: number;
  quality: string;
  file_type: string;
  width: number;
  height: number;
  link: string;
}

interface MediaItem {
  id: number;
  type: "video" | "photo";
  url: string;
  image: string;
  duration: number;
  width: number;
  height: number;
  user: string;
  video_files?: VideoFile[];
  best_file?: { quality: string; link: string } | null;
  image_small?: string;
  image_medium?: string;
  image_large?: string;
  image_original?: string;
}

interface SearchResult {
  success: boolean;
  data: MediaItem[];
  total_results: number;
  page: number;
  per_page: number;
  has_next: boolean;
}

interface MediaSearchPanelProps {
  draftName?: string;
  onVideoAdded?: (localPath: string) => void;
  visible: boolean;
  onClose: () => void;
}

const DEBOUNCE_MS = 500;
const MIN_SEARCH_INTERVAL_MS = 2000;

export function MediaSearchPanel({
  draftName,
  onVideoAdded,
  visible,
  onClose,
}: MediaSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [totalResults, setTotalResults] = useState(0);
  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [addingToDraft, setAddingToDraft] = useState(false);
  const [error, setError] = useState("");
  const [searchType, setSearchType] = useState<"video" | "photo">("video");
  const [failedImages, setFailedImages] = useState<Set<number>>(new Set());
  const [rateLimitCooldown, setRateLimitCooldown] = useState(0);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSearchRef = useRef<number>(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<MediaItem[]>([]);

  useEffect(() => {
    resultsRef.current = results;
  }, [results]);

  useEffect(() => {
    if (visible && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [visible, onClose]);

  useEffect(() => {
    if (rateLimitCooldown <= 0) return;
    const timer = setInterval(() => {
      setRateLimitCooldown((prev) => {
        if (prev <= 1) return 0;
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitCooldown]);

  useEffect(() => {
    if (!visible || !hasNext || loading) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          doSearch(page + 1, true);
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visible, hasNext, loading, page]);

  const doSearch = useCallback(
    async (searchPage: number = 1, append: boolean = false) => {
      if (!query.trim()) return;
      if (rateLimitCooldown > 0) return;

      const now = Date.now();
      if (!append && now - lastSearchRef.current < MIN_SEARCH_INTERVAL_MS) return;
      lastSearchRef.current = now;

      setLoading(true);
      setError("");
      try {
        let data: SearchResult;
        if (isTauri) {
          const result = await bridgeSearchPexels(query.trim(), searchType, searchPage, 12);
          data = result as SearchResult;
        } else {
          const params = new URLSearchParams({
            query: query.trim(),
            type: searchType,
            per_page: "12",
            page: String(searchPage),
            orientation: "landscape",
          });
          const resp = await fetch(`${API_BASE_URL}/v1/media/search?${params}`);
          data = await resp.json();
          if (!data.success) throw new Error("搜索失败");
        }
        if (!isTauri && (data as any).status === 429) {
            setRateLimitCooldown(30);
            throw new Error("请求过于频繁，请30秒后重试");
          }
        const newResults = append ? [...resultsRef.current, ...data.data] : data.data;
        setResults(newResults);
        setPage(searchPage);
        setHasNext(data.has_next);
        setTotalResults(data.total_results);
      } catch (e: any) {
        setError(e.message || "搜索出错");
      } finally {
        setLoading(false);
      }
    },
    [query, searchType, rateLimitCooldown],
  );

  const handleInputChange = useCallback(
    (value: string) => {
      setQuery(value);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        if (value.trim()) doSearch(1, false);
      }, DEBOUNCE_MS);
    },
    [doSearch],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        doSearch(1, false);
      }
    },
    [doSearch],
  );

  const handleAddToDraft = useCallback(
    async (item: MediaItem, quality: string = "sd") => {
      if (!draftName) {
        setError("请先创建剪映草稿");
        return;
      }
      const videoFile = item.video_files?.find((vf) => vf.quality === quality) || item.video_files?.[0];
      if (!videoFile?.link) {
        setError("无可用视频下载链接");
        return;
      }

      setAddingToDraft(true);
      setError("");
      try {
        if (isTauri) {
          const { invoke } = await import("@tauri-apps/api/core");
          const localPath = await invoke<string>("download_pexels_video", {
            videoUrl: videoFile.link,
            videoId: item.id,
            quality,
          });
          onVideoAdded?.(localPath);
          setSelectedItem(null);
        } else {
          const resp = await fetch(`${API_BASE_URL}/v1/media/add-to-draft`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              video_url: videoFile.link,
              video_id: item.id,
              quality,
              type: item.type,
              draft_name: draftName,
              start_time_sec: 0,
              duration_sec: item.duration || 5,
              canvas_width: item.width || 1920,
              canvas_height: item.height || 1080,
            }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.detail || "添加失败");
          onVideoAdded?.(data.local_path);
          setSelectedItem(null);
        }
      } catch (e: any) {
        setError(e.message || "添加到草稿失败");
      } finally {
        setAddingToDraft(false);
      }
    },
    [draftName, onVideoAdded],
  );

  const handleImageError = useCallback((id: number) => {
    setFailedImages((prev) => new Set(prev).add(id));
  }, []);

  if (!visible) return null;

  const overlayStyle: React.CSSProperties = {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.7)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  };

  const panelStyle: React.CSSProperties = {
    backgroundColor: "#1a1a1e",
    borderRadius: "12px",
    border: "1px solid #2a2a2e",
    width: "800px",
    maxWidth: "90vw",
    maxHeight: "85vh",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  };

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 16px",
    borderBottom: "1px solid #2a2a2e",
  };

  const inputStyle: React.CSSProperties = {
    flex: 1,
    padding: "8px 12px",
    backgroundColor: "#2a2a2e",
    color: "#d4d4d8",
    border: "1px solid #3a3a3e",
    borderRadius: "6px",
    fontSize: "13px",
    outline: "none",
  };

  const btnPrimary: React.CSSProperties = {
    padding: "8px 16px",
    backgroundColor: "#4a90d9",
    color: "white",
    border: "none",
    borderRadius: "6px",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
  };

  const btnDisabled: React.CSSProperties = {
    ...btnPrimary,
    opacity: 0.5,
    cursor: "not-allowed",
  };

  const typeBtnActive: React.CSSProperties = {
    padding: "4px 12px",
    fontSize: "11px",
    border: "1px solid #4a90d9",
    backgroundColor: "#4a90d9",
    color: "white",
    borderRadius: "4px",
    cursor: "pointer",
  };

  const typeBtnInactive: React.CSSProperties = {
    padding: "4px 12px",
    fontSize: "11px",
    border: "1px solid #3a3a3e",
    backgroundColor: "transparent",
    color: "#999",
    borderRadius: "4px",
    cursor: "pointer",
  };

  const skeletonCardStyle: React.CSSProperties = {
    borderRadius: "8px",
    overflow: "hidden",
    border: "1px solid #2a2a2e",
  };

  const renderSkeleton = () => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} style={skeletonCardStyle}>
          <div
            style={{
              width: "100%",
              height: "128px",
              backgroundColor: "#2a2a2e",
              animation: "pulse 1.5s ease-in-out infinite",
            }}
          />
          <div style={{ padding: "6px 8px", backgroundColor: "#222" }}>
            <div
              style={{
                width: "60%",
                height: "10px",
                backgroundColor: "#2a2a2e",
                borderRadius: "4px",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div style={overlayStyle}>
      <style>{`@keyframes pulse { 0%,100% { opacity: 0.4; } 50% { opacity: 1; } }`}</style>
      <div style={panelStyle}>
        <div style={headerStyle}>
          <h3 style={{ fontSize: "14px", fontWeight: "600", color: "#fff", margin: 0 }}>
            🎬 素材搜索
          </h3>
          <button
            onClick={onClose}
            style={{
              padding: "4px 10px",
              fontSize: "12px",
              backgroundColor: "#444",
              color: "#999",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            ✕ 关闭
          </button>
        </div>

        <div
          style={{
            padding: "12px 16px",
            borderBottom: "1px solid #2a2a2e",
            display: "flex",
            gap: "8px",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              style={searchType === "video" ? typeBtnActive : typeBtnInactive}
              onClick={() => {
                setSearchType("video");
                setResults([]);
                setTotalResults(0);
              }}
            >
              视频
            </button>
            <button
              style={searchType === "photo" ? typeBtnActive : typeBtnInactive}
              onClick={() => {
                setSearchType("photo");
                setResults([]);
                setTotalResults(0);
              }}
            >
              图片
            </button>
          </div>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              searchType === "video"
                ? "输入关键词搜索视频素材（如：nature, city, ocean）"
                : "输入关键词搜索图片素材（如：sunset, mountain, food）"
            }
            style={inputStyle}
          />
          <button
            onClick={() => doSearch(1, false)}
            disabled={loading || !query.trim() || rateLimitCooldown > 0}
            style={
              loading || !query.trim() || rateLimitCooldown > 0 ? btnDisabled : btnPrimary
            }
          >
            {loading ? "搜索中..." : rateLimitCooldown > 0 ? `${rateLimitCooldown}s` : "搜索"}
          </button>
        </div>

        {error && (
          <div
            style={{
              padding: "8px 16px",
              fontSize: "12px",
              color: "#e74c3c",
              backgroundColor: "rgba(231, 76, 60, 0.1)",
            }}
          >
            {error}
          </div>
        )}

        <div style={{ flex: 1, overflowY: "auto", padding: "16px" }}>
          {totalResults > 0 && (
            <p style={{ fontSize: "11px", color: "#666", marginBottom: "8px" }}>
              共 {totalResults} 个结果
            </p>
          )}

          {loading && results.length === 0 ? (
            renderSkeleton()
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: "12px",
              }}
            >
              {results.map((item) => {
                const imgFailed = failedImages.has(item.id);
                const thumbSrc =
                  item.type === "photo"
                    ? item.image_medium || item.image_small
                    : item.image || item.image_medium;

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    style={{
                      position: "relative",
                      cursor: "pointer",
                      borderRadius: "8px",
                      overflow: "hidden",
                      border: "1px solid #2a2a2e",
                      transition: "border-color 0.2s",
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.borderColor = "#4a90d9";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.borderColor = "#2a2a2e";
                    }}
                  >
                    {imgFailed ? (
                      <div
                        style={{
                          width: "100%",
                          height: "128px",
                          backgroundColor: "#2a2a2e",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#666",
                          fontSize: "11px",
                        }}
                      >
                        加载失败
                      </div>
                    ) : (
                      <img
                        src={thumbSrc}
                        alt={item.user}
                        style={{
                          width: "100%",
                          height: "128px",
                          objectFit: "cover",
                          display: "block",
                        }}
                        loading="lazy"
                        onError={() => handleImageError(item.id)}
                      />
                    )}
                    <div
                      style={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        right: 0,
                        background: "linear-gradient(transparent, rgba(0,0,0,0.7))",
                        padding: "6px 8px",
                      }}
                    >
                      <span style={{ color: "#fff", fontSize: "11px" }}>
                        {item.type === "video"
                          ? `${item.duration}s`
                          : `${item.width}×${item.height}`}{" "}
                        · {item.user}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {results.length === 0 && !loading && !query && (
            <p
              style={{
                textAlign: "center",
                color: "#666",
                padding: "32px 0",
                fontSize: "12px",
              }}
            >
              输入关键词搜索素材
            </p>
          )}

          {hasNext && (
            <div
              ref={sentinelRef}
              style={{ textAlign: "center", padding: "12px 0" }}
            >
              {loading && (
                <span style={{ fontSize: "12px", color: "#666" }}>加载中...</span>
              )}
            </div>
          )}
        </div>

        {selectedItem && (
          <div
            style={{
              borderTop: "1px solid #2a2a2e",
              padding: "16px",
              backgroundColor: "#1e1e22",
            }}
          >
            <div style={{ display: "flex", gap: "16px" }}>
              <img
                src={
                  selectedItem.type === "photo"
                    ? selectedItem.image_large || selectedItem.image_medium
                    : selectedItem.image || selectedItem.image_medium
                }
                alt=""
                style={{
                  width: "192px",
                  height: "112px",
                  objectFit: "cover",
                  borderRadius: "8px",
                }}
              />
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: "12px", color: "#d4d4d8", margin: "0 0 4px" }}>
                  <span style={{ color: "#999" }}>类型:</span>{" "}
                  {selectedItem.type === "video" ? "视频" : "图片"}
                </p>
                <p style={{ fontSize: "12px", color: "#d4d4d8", margin: "0 0 4px" }}>
                  <span style={{ color: "#999" }}>作者:</span> {selectedItem.user}
                </p>
                {selectedItem.type === "video" && (
                  <p style={{ fontSize: "12px", color: "#d4d4d8", margin: "0 0 4px" }}>
                    <span style={{ color: "#999" }}>时长:</span> {selectedItem.duration}s
                  </p>
                )}
                <p style={{ fontSize: "12px", color: "#d4d4d8", margin: "0 0 8px" }}>
                  <span style={{ color: "#999" }}>尺寸:</span> {selectedItem.width}×
                  {selectedItem.height}
                </p>
                {selectedItem.type === "video" &&
                  selectedItem.video_files &&
                  selectedItem.video_files.length > 0 && (
                    <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
                      {selectedItem.video_files.map((vf) => (
                        <span
                          key={vf.id}
                          style={{
                            fontSize: "10px",
                            padding: "2px 8px",
                            borderRadius: "4px",
                            backgroundColor:
                              vf.quality === "sd"
                                ? "rgba(46, 204, 113, 0.2)"
                                : vf.quality === "hd"
                                  ? "rgba(74, 144, 217, 0.2)"
                                  : "rgba(155, 89, 182, 0.2)",
                            color:
                              vf.quality === "sd"
                                ? "#2ecc71"
                                : vf.quality === "hd"
                                  ? "#4a90d9"
                                  : "#9b59b6",
                          }}
                        >
                          {vf.quality?.toUpperCase()} {vf.width}×{vf.height}
                        </span>
                      ))}
                    </div>
                  )}
                {selectedItem.type === "photo" && (
                  <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
                    {(["small", "medium", "large", "original"] as const).map((size) => {
                      const src =
                        selectedItem[
                          `image_${size}` as keyof MediaItem
                        ] as string | undefined;
                      if (!src) return null;
                      return (
                        <span
                          key={size}
                          style={{
                            fontSize: "10px",
                            padding: "2px 8px",
                            borderRadius: "4px",
                            backgroundColor:
                              size === "original"
                                ? "rgba(155, 89, 182, 0.2)"
                                : "rgba(74, 144, 217, 0.2)",
                            color: size === "original" ? "#9b59b6" : "#4a90d9",
                          }}
                        >
                          {size.toUpperCase()}
                        </span>
                      );
                    })}
                  </div>
                )}
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => handleAddToDraft(selectedItem, "sd")}
                    disabled={addingToDraft || !draftName}
                    style={{
                      padding: "6px 12px",
                      fontSize: "12px",
                      backgroundColor:
                        addingToDraft || !draftName ? "#666" : "#4a90d9",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      cursor:
                        addingToDraft || !draftName ? "not-allowed" : "pointer",
                    }}
                  >
                    {addingToDraft
                      ? "添加中..."
                      : selectedItem.type === "video"
                        ? "添加到草稿 (SD)"
                        : "添加图片到草稿"}
                  </button>
                  {selectedItem.type === "video" &&
                    selectedItem.video_files?.some((vf) => vf.quality === "hd") && (
                      <button
                        onClick={() => handleAddToDraft(selectedItem, "hd")}
                        disabled={addingToDraft || !draftName}
                        style={{
                          padding: "6px 12px",
                          fontSize: "12px",
                          backgroundColor:
                            addingToDraft || !draftName ? "#666" : "#9b59b6",
                          color: "white",
                          border: "none",
                          borderRadius: "6px",
                          cursor:
                            addingToDraft || !draftName ? "not-allowed" : "pointer",
                        }}
                      >
                        添加到草稿 (HD)
                      </button>
                    )}
                  <button
                    onClick={() => setSelectedItem(null)}
                    style={{
                      padding: "6px 12px",
                      fontSize: "12px",
                      backgroundColor: "#444",
                      color: "#999",
                      border: "none",
                      borderRadius: "6px",
                      cursor: "pointer",
                    }}
                  >
                    取消
                  </button>
                </div>
                {!draftName && (
                  <p style={{ fontSize: "10px", color: "#e67e22", marginTop: "4px" }}>
                    请先导出剪映草稿后再添加素材
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

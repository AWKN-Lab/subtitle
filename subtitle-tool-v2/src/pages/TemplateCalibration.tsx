import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import templateService from "../services/templateService";
import templateVersionService from "../services/templateVersionService";
import { SubtitleRegion, MaskStyle, SubtitleStyle } from "../types";

interface RegionDraft extends SubtitleRegion {
  source: "default" | "auto" | "manual" | "template";
}

export default function TemplateCalibrationPage() {
  const navigate = useNavigate();

  const [videoUrl, setVideoUrl] = useState("");
  const [videoName, setVideoName] = useState("");
  const [videoSize, setVideoSize] = useState({ width: 0, height: 0 });
  const [displayScale, setDisplayScale] = useState({ x: 1, y: 1 });
  const videoRef = useRef<HTMLVideoElement>(null);

  const [templateName, setTemplateName] = useState("");
  const [subtitleRegion, setSubtitleRegion] = useState<SubtitleRegion>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });
  const [maskStyle, setMaskStyle] = useState<MaskStyle>({
    mode: "solid",
    color: "#000000",
    opacity: 0.8,
  });
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>({
    fontSize: 24,
    color: "#ffffff",
    lineMode: "single",
    positionOffsetY: 5,
    width: 85,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, displayX: 0, displayY: 0 });
  const [regionDraft, setRegionDraft] = useState<RegionDraft | null>(null);

  useEffect(() => {
    const storedUrl = sessionStorage.getItem("currentVideoUrl");
    const storedName = sessionStorage.getItem("currentVideoName");

    if (storedUrl) {
      setVideoUrl(storedUrl);
      setVideoName(storedName || "");
    }

    const currentTemplate = templateService.getCurrentTemplate();
    if (currentTemplate) {
      setTemplateName(currentTemplate.templateName);
      setSubtitleRegion(currentTemplate.subtitleRegion);
      setMaskStyle(currentTemplate.maskStyle);
      setSubtitleStyle(currentTemplate.subtitleStyle);
    }
  }, []);

  // 更新显示比例
  useEffect(() => {
    const updateScale = () => {
      if (videoRef.current && videoSize.width > 0) {
        const displayWidth = videoRef.current.clientWidth;
        const displayHeight = videoRef.current.clientHeight;
        if (displayWidth > 0 && displayHeight > 0) {
          setDisplayScale({
            x: displayWidth / videoSize.width,
            y: displayHeight / videoSize.height,
          });
        }
      }
    };

    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, [videoSize]);

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isDragging && !isResizing) return;
      if (!regionDraft) return;

      const container = document.getElementById("video-container");
      if (!container) return;

      const rect = container.getBoundingClientRect();

      // 计算鼠标在显示区域内的相对位置
      const displayX = e.clientX - rect.left;
      const displayY = e.clientY - rect.top;

      if (isDragging) {
        const dx = displayX - dragStart.x;
        const dy = displayY - dragStart.y;

        // 计算新的显示坐标
        const newDisplayX = Math.max(
          0,
          Math.min(
            rect.width - regionDraft.width / (videoSize.width / rect.width),
            dragStart.displayX + dx,
          ),
        );
        const newDisplayY = Math.max(
          0,
          Math.min(
            rect.height - regionDraft.height / (videoSize.height / rect.height),
            dragStart.displayY + dy,
          ),
        );

        // 转换为视频原始坐标进行存储
        const scaleX = videoSize.width / rect.width;
        const scaleY = videoSize.height / rect.height;

        console.log("[Drag] 移动中:", {
          displayX: newDisplayX,
          displayY: newDisplayY,
          videoX: newDisplayX * scaleX,
          videoY: newDisplayY * scaleY,
        });

        setRegionDraft({
          ...regionDraft,
          x: newDisplayX * scaleX,
          y: newDisplayY * scaleY,
          source: "manual",
        });
        setDragStart({ x: displayX, y: displayY, displayX: newDisplayX, displayY: newDisplayY });
      } else if (isResizing) {
        // 转换为视频原始坐标
        const scaleX = videoSize.width / rect.width;
        const scaleY = videoSize.height / rect.height;

        const newWidth = Math.max(100, Math.min(rect.width, displayX)) * scaleX;
        const newHeight = Math.max(30, Math.min(rect.height, displayY)) * scaleY;

        console.log("[Drag] 调整大小:", { newWidth, newHeight });

        setRegionDraft({
          ...regionDraft,
          width: newWidth,
          height: newHeight,
          source: "manual",
        });
      }
    };

    const handleGlobalMouseUp = () => {
      if (isDragging || isResizing) {
        console.log("[Drag] 鼠标释放");
        setIsDragging(false);
        setIsResizing(false);
        if (regionDraft) {
          setSubtitleRegion({
            x: regionDraft.x,
            y: regionDraft.y,
            width: regionDraft.width,
            height: regionDraft.height,
          });
        }
      }
    };

    if (isDragging || isResizing) {
      document.addEventListener("mousemove", handleGlobalMouseMove);
      document.addEventListener("mouseup", handleGlobalMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleGlobalMouseMove);
      document.removeEventListener("mouseup", handleGlobalMouseUp);
    };
  }, [isDragging, isResizing, dragStart, regionDraft, videoSize]);

  const handleVideoLoaded = () => {
    if (videoRef.current) {
      const { videoWidth, videoHeight } = videoRef.current;
      const displayWidth = videoRef.current.clientWidth;
      const displayHeight = videoRef.current.clientHeight;

      setVideoSize({ width: videoWidth, height: videoHeight });
      setDisplayScale({
        x: displayWidth / videoWidth,
        y: displayHeight / videoHeight,
      });

      if (subtitleRegion.width > 0 && subtitleRegion.height > 0) {
        setRegionDraft({
          ...subtitleRegion,
          source: "template",
        });
      } else {
        const defaultRegion = templateService.getDefaultSubtitleRegion(videoWidth, videoHeight);
        setSubtitleRegion(defaultRegion);
        setRegionDraft({
          ...defaultRegion,
          source: "default",
        });
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (!regionDraft) return;

    const container = document.getElementById("video-container");
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const displayX = e.clientX - containerRect.left;
    const displayY = e.clientY - containerRect.top;

    // 计算相对于视频原始尺寸的缩放比例
    const scaleX = videoSize.width / containerRect.width;
    const scaleY = videoSize.height / containerRect.height;

    // 计算点击位置相对于当前区域的位置
    const regionDisplayWidth = regionDraft.width / scaleX;
    const regionDisplayHeight = regionDraft.height / scaleY;
    const regionDisplayX = regionDraft.x / scaleX;
    const regionDisplayY = regionDraft.y / scaleY;

    const inResizeZone =
      displayX > regionDisplayX + regionDisplayWidth - 20 &&
      displayY > regionDisplayY + regionDisplayHeight - 20;

    if (inResizeZone) {
      setIsResizing(true);
      console.log("[Drag] 开始调整大小");
    } else {
      setIsDragging(true);
      console.log("[Drag] 开始拖拽移动");
    }
    setDragStart({ x: displayX, y: displayY, displayX, displayY });
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      alert("请输入模板名称");
      return;
    }

    const template = await templateVersionService.createTemplate({
      templateName: templateName.trim(),
      subtitleRegion,
      maskStyle,
      subtitleStyle,
    });

    templateService.setCurrentTemplate(template);
    alert("模板保存成功！");
    navigate("/workspace");
  };

  const handleApplyToCurrent = () => {
    if (!templateName.trim()) {
      alert("请输入模板名称");
      return;
    }

    templateService.setCurrentTemplate({
      templateId: `tmpl-${Date.now()}`,
      templateName: templateName.trim(),
      subtitleRegion,
      maskStyle,
      subtitleStyle,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    alert("已应用模板到当前分集");
    navigate("/workspace");
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center">
            <button
              onClick={() => navigate("/workspace")}
              className="mr-4 text-gray-600 hover:text-gray-900"
            >
              ← 返回
            </button>
            <h1 className="text-2xl font-bold text-gray-900">模板校准</h1>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-12 gap-6">
          {/* 左侧：参数设置 */}
          <div className="col-span-12 lg:col-span-3 space-y-6">
            <div className="bg-white rounded-lg shadow-sm p-4">
              <h2 className="text-lg font-semibold mb-4">模板设置</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">模板名称</label>
                  <input
                    type="text"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="如：第一季第1集模板"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="p-3 bg-gray-100 rounded-lg text-sm">
                  <h3 className="font-medium mb-2">字幕区域</h3>
                  <div className="space-y-1 text-gray-600">
                    <div>
                      位置：({subtitleRegion.x}, {subtitleRegion.y})
                    </div>
                    <div>
                      尺寸：{subtitleRegion.width} × {subtitleRegion.height}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm p-4">
              <h2 className="text-lg font-semibold mb-4">遮挡样式</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">遮挡颜色</label>
                  <input
                    type="color"
                    value={maskStyle.color}
                    onChange={(e) => setMaskStyle({ ...maskStyle, color: e.target.value })}
                    className="w-full h-10 rounded cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    透明度：{Math.round((maskStyle.opacity || 0.8) * 100)}%
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={maskStyle.opacity || 0.8}
                    onChange={(e) =>
                      setMaskStyle({ ...maskStyle, opacity: parseFloat(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm p-4">
              <h2 className="text-lg font-semibold mb-4">字幕样式</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">字号</label>
                  <select
                    value={subtitleStyle.fontSize}
                    onChange={(e) =>
                      setSubtitleStyle({ ...subtitleStyle, fontSize: parseInt(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="18">18px</option>
                    <option value="20">20px</option>
                    <option value="24">24px</option>
                    <option value="28">28px</option>
                    <option value="32">32px</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">字幕颜色</label>
                  <input
                    type="color"
                    value={subtitleStyle.color}
                    onChange={(e) => setSubtitleStyle({ ...subtitleStyle, color: e.target.value })}
                    className="w-full h-10 rounded cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">行数模式</label>
                  <select
                    value={subtitleStyle.lineMode}
                    onChange={(e) =>
                      setSubtitleStyle({
                        ...subtitleStyle,
                        lineMode: e.target.value as "single" | "double",
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  >
                    <option value="single">单行</option>
                    <option value="double">双行</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm p-4">
              <div className="space-y-3">
                <button
                  onClick={handleSaveTemplate}
                  className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                >
                  💾 保存模板
                </button>
                <button
                  onClick={handleApplyToCurrent}
                  className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                >
                  ▶ 应用到当前分集
                </button>
              </div>
            </div>
          </div>

          {/* 中间：视频预览 */}
          <div className="col-span-12 lg:col-span-6 bg-white rounded-lg shadow-sm p-4">
            <h2 className="text-lg font-semibold mb-4">视频预览 - 拖拽调整字幕区域</h2>

            {!videoUrl ? (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
                <p className="text-sm text-yellow-800 mb-4">⚠️ 未检测到视频文件</p>
                <div className="space-y-3">
                  <p className="text-xs text-yellow-700">
                    请先从首页导入视频，或点击下方按钮重新选择
                  </p>
                  <button
                    onClick={() => (window.location.href = "/")}
                    className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm"
                  >
                    🏠 返回首页导入视频
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-3 text-sm text-gray-600">
                  📁 当前视频：<span className="font-medium">{videoName}</span>
                </div>
                <div
                  id="video-container"
                  className="relative bg-gray-900 rounded-lg overflow-hidden"
                >
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    className="w-full h-auto block"
                    onLoadedMetadata={handleVideoLoaded}
                  />

                  {regionDraft && videoUrl && videoSize.width > 0 && (
                    <div
                      className="absolute border-2 border-red-500 bg-black bg-opacity-30 cursor-move select-none"
                      style={{
                        left: regionDraft.x * displayScale.x,
                        top: regionDraft.y * displayScale.y,
                        width: regionDraft.width * displayScale.x,
                        height: regionDraft.height * displayScale.y,
                        userSelect: "none",
                        WebkitUserSelect: "none",
                        MozUserSelect: "none",
                        msUserSelect: "none",
                      }}
                      onMouseDown={handleMouseDown}
                    >
                      <div className="absolute bottom-0 right-0 w-4 h-4 bg-red-500 rounded-tl-sm cursor-se-resize" />
                      <div
                        className="absolute inset-0"
                        style={{
                          backgroundColor: maskStyle.color,
                          opacity: maskStyle.opacity || 0.8,
                        }}
                      />
                      <div
                        className="absolute left-0 right-0 text-center text-white"
                        style={{
                          bottom: (subtitleStyle.positionOffsetY || 5) * displayScale.y,
                          fontSize: subtitleStyle.fontSize * displayScale.x,
                          color: subtitleStyle.color,
                          textShadow: "2px 2px 2px rgba(0,0,0,0.8)",
                        }}
                      >
                        字幕预览文字
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 p-3 bg-blue-50 rounded-lg">
                  <h4 className="text-sm font-semibold text-blue-900 mb-2">操作提示</h4>
                  <ul className="text-xs text-blue-700 space-y-1">
                    <li>• 拖拽区域框内部移动位置</li>
                    <li>• 拖拽右下角调整大小</li>
                    <li>• 调整后在左侧设置样式</li>
                    <li>• 保存模板供后续分集使用</li>
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* 右侧：预览 */}
          <div className="col-span-12 lg:col-span-3 bg-white rounded-lg shadow-sm p-4">
            <h2 className="text-lg font-semibold mb-4">实时预览</h2>

            <div className="space-y-4">
              <div className="p-3 bg-gray-100 rounded-lg">
                <h3 className="text-sm font-semibold mb-2">当前设置摘要</h3>
                <div className="text-xs space-y-1">
                  <div>
                    <strong>模板名：</strong>
                    {templateName || "未命名"}
                  </div>
                  <div>
                    <strong>字幕区：</strong>
                    {subtitleRegion.width}×{subtitleRegion.height}
                  </div>
                  <div>
                    <strong>遮挡色：</strong>
                    <span
                      className="inline-block w-4 h-4 rounded border"
                      style={{ backgroundColor: maskStyle.color, opacity: maskStyle.opacity }}
                    />
                  </div>
                  <div>
                    <strong>字幕色：</strong>
                    <span
                      className="inline-block w-4 h-4 rounded border"
                      style={{ backgroundColor: subtitleStyle.color }}
                    />
                  </div>
                  <div>
                    <strong>字号：</strong>
                    {subtitleStyle.fontSize}px
                  </div>
                </div>
              </div>

              <div className="p-3 bg-green-50 rounded-lg">
                <h3 className="text-sm font-semibold mb-2 text-green-900">效果预览</h3>
                <div className="relative bg-gray-800 rounded aspect-video overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-br from-gray-700 to-gray-900" />
                  <div
                    className="absolute"
                    style={{
                      left:
                        videoSize.width > 0
                          ? (subtitleRegion.x / videoSize.width) * 100 + "%"
                          : "0%",
                      top:
                        videoSize.height > 0
                          ? (subtitleRegion.y / videoSize.height) * 100 + "%"
                          : "80%",
                      width:
                        videoSize.width > 0
                          ? (subtitleRegion.width / videoSize.width) * 100 + "%"
                          : "100%",
                      height:
                        videoSize.height > 0
                          ? (subtitleRegion.height / videoSize.height) * 100 + "%"
                          : "15%",
                    }}
                  >
                    <div
                      className="absolute inset-0 rounded"
                      style={{
                        backgroundColor: maskStyle.color,
                        opacity: maskStyle.opacity || 0.8,
                      }}
                    />
                    <div
                      className="absolute left-0 right-0 text-center text-white"
                      style={{
                        bottom: subtitleStyle.positionOffsetY || 2,
                        fontSize: Math.max(8, subtitleStyle.fontSize * 0.3),
                        color: subtitleStyle.color,
                        textShadow: "1px 1px 1px rgba(0,0,0,0.8)",
                      }}
                    >
                      字幕示例
                    </div>
                  </div>
                </div>
              </div>

              <div className="text-xs text-gray-500">
                <p>💡 调整后的设置会自动应用预览效果，保存后可供后续分集复用。</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

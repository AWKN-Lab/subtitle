import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { isTauri, invokeCommand, pickVideo, getAudioUrl } from "../bridge";
import { showConfirm } from "../utils/showConfirm";
import { DouyinImportModal } from "../components/DouyinImportModal";
import { ExampleCards, ExampleCase } from "../components/ExampleCards";
import { loadExamples } from "../utils/loadExamples";
import { BannerCarousel } from "../components/BannerCarousel";
import { LanguageMarquee } from "../components/LanguageMarquee";
import { EngineRecommendation } from "../components/EngineRecommendation";
import { BatchImportZone } from "../components/BatchImportZone";
import type { BannerItem } from "../components/BannerCarousel";
import { fetchBannerList } from "../services/bannerService";
import { FEATURE_FLAGS, PRODUCT } from "../config/product";

export default function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [isImporting, setIsImporting] = useState(false);
  const [recentTasks, setRecentTasks] = useState<
    Array<{
      id: string;
      videoName: string;
      sourceVideoPath: string;
      proxyVideoPath?: string;
      createdAt: number;
      status: "processing" | "completed";
    }>
  >([]);
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"date" | "name">("date");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [showDouyinModal, setShowDouyinModal] = useState(false);
  const [examples, setExamples] = useState<ExampleCase[]>([]);
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [bannersLoading, setBannersLoading] = useState(true);
  const [importMode, setImportMode] = useState<"single" | "batch">("single");

  useEffect(() => {
    if (!FEATURE_FLAGS.examples) {
      setExamples([]);
      return;
    }
    loadExamples().then(setExamples).catch(console.error);
  }, []);

  useEffect(() => {
    if (!FEATURE_FLAGS.banners) {
      setBanners([]);
      setBannersLoading(false);
      return;
    }
    const loadBanners = async () => {
      try {
        const bannerList = await fetchBannerList();
        setBanners(bannerList);
      } catch (error) {
        console.error("[Home] 加载 Banner 失败:", error);
      } finally {
        setBannersLoading(false);
      }
    };
    loadBanners();
  }, []);

  const handleSelectExample = (example: ExampleCase) => {
    sessionStorage.setItem("exampleContent", example.content);
    sessionStorage.setItem("exampleSettings", JSON.stringify(example.defaultSettings));
    sessionStorage.setItem("exampleName", example.name);
    sessionStorage.setItem("exampleId", example.id);
    navigate("/one-click", {
      state: {
        exampleContent: example.content,
        exampleSettings: example.defaultSettings,
        exampleName: example.name,
      },
    });
  };

  useEffect(() => {
    try {
      const tasks = JSON.parse(localStorage.getItem("recentTasks") || "[]");
      setRecentTasks(tasks);
    } catch (e) {
      console.error("[Home] 解析最近任务失败:", e);
      localStorage.removeItem("recentTasks");
      setRecentTasks([]);
    }
  }, []);

  const handleToggleSelect = (taskId: string) => {
    const newSelected = new Set(selectedTasks);
    if (newSelected.has(taskId)) newSelected.delete(taskId);
    else newSelected.add(taskId);
    setSelectedTasks(newSelected);
  };

  const handleDeleteRecords = async () => {
    if (selectedTasks.size === 0) return;
    const confirmed = await showConfirm(
      `确定要删除选中的 ${selectedTasks.size} 条任务记录吗？\n（不会删除视频源文件）`,
      { title: "删除确认" },
    );
    if (!confirmed) return;
    const newTasks = recentTasks.filter((t) => !selectedTasks.has(t.id));
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
    setSelectedTasks(new Set());
    setIsDeleteMode(false);
  };

  const handleDeleteRecordsAndFiles = async () => {
    if (selectedTasks.size === 0) return;
    const confirmed = await showConfirm(
      `确定要删除选中的 ${selectedTasks.size} 条任务记录和对应的项目文件吗？\n（不会删除视频源文件）`,
      { title: "删除确认" },
    );
    if (!confirmed) return;
    Array.from(selectedTasks).forEach((id) => localStorage.removeItem(`project_${id}`));
    const newTasks = recentTasks.filter((t) => !selectedTasks.has(t.id));
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
    setSelectedTasks(new Set());
    setIsDeleteMode(false);
  };

  const handleToggleDeleteMode = () => {
    if (isDeleteMode) setSelectedTasks(new Set());
    setIsDeleteMode(!isDeleteMode);
  };

  const handleStartRename = (taskId: string, currentName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTaskId(taskId);
    setEditingName(currentName);
  };

  const handleConfirmRename = (taskId: string) => {
    if (!editingName.trim()) {
      setEditingTaskId(null);
      return;
    }
    const newTasks = recentTasks.map((t) =>
      t.id === taskId ? { ...t, videoName: editingName.trim() } : t,
    );
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
    setEditingTaskId(null);
    setEditingName("");
  };

  const handleCancelRename = () => {
    setEditingTaskId(null);
    setEditingName("");
  };

  const handleSingleDelete = async (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const task = recentTasks.find((t) => t.id === taskId);
    if (!task) return;
    const confirmed = await showConfirm(
      `确定要删除任务"${task.videoName}"吗？\n（不会删除视频源文件）`,
      { title: "删除确认" },
    );
    if (!confirmed) return;
    localStorage.removeItem(`project_${taskId}`);
    const newTasks = recentTasks.filter((t) => t.id !== taskId);
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
  };

  const handleDouyinVideoImported = (videoPath: string, videoName: string) => {
    sessionStorage.setItem("sourceVideoPath", videoPath);
    sessionStorage.setItem("currentVideoName", videoName);
    const taskId = Date.now().toString();
    const previewUrl = isTauri ? getAudioUrl(videoPath) : `file:///${videoPath.replace(/\\/g, "/")}`;
    const projectData = {
      sourceVideoPath: videoPath,
      videoName: videoName,
      previewUrl,
      createdAt: Date.now(),
    };
    localStorage.setItem(`project_${taskId}`, JSON.stringify(projectData));
    const newTask = {
      id: taskId,
      videoName: videoName,
      sourceVideoPath: videoPath,
      createdAt: Date.now(),
      status: "processing" as const,
    };
    const updatedTasks = [newTask, ...recentTasks].slice(0, 10);
    localStorage.setItem("recentTasks", JSON.stringify(updatedTasks));
    setRecentTasks(updatedTasks);
    navigate(`/workspace/${taskId}`, {
      state: { sourceVideoPath: videoPath, videoName: videoName, previewUrl, taskId, isNewImport: true },
    });
  };

  const handleImportVideo = async () => {
    if (isImporting) return;
    setIsImporting(true);
    try {
      let sourceVideoPath: string | null = null;
      let fileName = "video";
      let previewUrl: string = "";

      if (isTauri) {
        const result = await pickVideo();
        if (!result) {
          setIsImporting(false);
          return;
        }
        sourceVideoPath = result.path;
        fileName = result.name;
        previewUrl = getAudioUrl(sourceVideoPath);
      } else if (window.electronAPI?.dialog?.openFile) {
        const result = await window.electronAPI.dialog.openFile({
          title: "选择视频",
          filters: [{ name: "视频文件", extensions: ["mp4", "mov", "mkv", "avi", "m4v", "webm"] }],
        });
        if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
          setIsImporting(false);
          return;
        }
        sourceVideoPath = result.filePaths[0];
        fileName = sourceVideoPath.split(/[\\/]/).pop() || "video";
        previewUrl = `file:///${sourceVideoPath.replace(/\\/g, "/")}`;
      } else {
        alert("请在桌面端中使用此功能");
        setIsImporting(false);
        return;
      }

      sessionStorage.setItem("sourceVideoPath", sourceVideoPath);
      sessionStorage.setItem("currentVideoName", fileName);
      const taskId = Date.now().toString();
      const projectData = {
        sourceVideoPath,
        videoName: fileName,
        previewUrl,
        createdAt: Date.now(),
      };
      localStorage.setItem(`project_${taskId}`, JSON.stringify(projectData));
      const newTask = {
        id: taskId,
        videoName: fileName,
        sourceVideoPath,
        createdAt: Date.now(),
        status: "processing" as const,
      };
      const updatedTasks = [newTask, ...recentTasks].slice(0, 10);
      localStorage.setItem("recentTasks", JSON.stringify(updatedTasks));
      setRecentTasks(updatedTasks);
      navigate(`/workspace/${taskId}`, {
        state: { sourceVideoPath, videoName: fileName, previewUrl, taskId, isNewImport: true },
      });
    } catch (error) {
      console.error("导入视频失败:", error);
      alert("导入视频失败，请重试");
    } finally {
      setIsImporting(false);
    }
  };

  const handleTaskClick = async (task: (typeof recentTasks)[0]) => {
    if (isDeleteMode) {
      handleToggleSelect(task.id);
      return;
    }
    if (!task.sourceVideoPath) {
      alert("此任务缺少源文件路径，请重新导入视频");
      return;
    }
    if (isTauri) {
      try {
        const exists = await invokeCommand<boolean>("check_file_exists", { path: task.sourceVideoPath });
        if (!exists) {
          alert(`原视频文件已不存在：\n${task.sourceVideoPath}`);
          return;
        }
      } catch (e) {
        console.warn("[Home] 检查文件存在性失败:", e);
      }
    }
    const fileName = task.sourceVideoPath.split(/[\\/]/).pop() || task.videoName || "video";
    let previewUrl: string | null = null;
    if (isTauri) previewUrl = getAudioUrl(task.sourceVideoPath);
    else if (window.electronAPI) previewUrl = `file:///${task.sourceVideoPath.replace(/\\/g, "/")}`;
    if (!previewUrl) {
      alert("无法生成预览 URL");
      return;
    }
    const projectDataStr = localStorage.getItem(`project_${task.id}`);
    let projectData = undefined;
    try {
      projectData = projectDataStr ? JSON.parse(projectDataStr) : undefined;
    } catch {
      localStorage.removeItem(`project_${task.id}`);
    }
    navigate(`/workspace/${task.id}`, {
      state: {
        sourceVideoPath: task.sourceVideoPath,
        videoName: fileName,
        previewUrl,
        taskId: task.id,
        projectData,
        isNewImport: false,
      },
    });
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleString("zh-CN", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const filteredTasks = recentTasks
    .filter((t) => !searchQuery || t.videoName.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => {
      if (sortBy === "name") return a.videoName.localeCompare(b.videoName, "zh-CN");
      return b.createdAt - a.createdAt;
    });

  const navigationItems = [
    { label: "项目分组", path: "/project-group", enabled: FEATURE_FLAGS.projectGroups },
    { label: "批量任务", path: "/batch-task", enabled: FEATURE_FLAGS.batchTasks },
    { label: "一键转写", path: "/one-click", enabled: FEATURE_FLAGS.oneClick },
  ].filter((item) => item.enabled);

  const quickActions = [
    {
      icon: "🎬",
      label: "继续上次任务",
      enabled: true,
      action: () => navigate("/workspace", { state: { resumeLast: true } }),
    },
    {
      icon: "⚡",
      label: "一键中英互转",
      enabled: FEATURE_FLAGS.oneClick,
      action: () => navigate("/one-click", { state: { preset: "zh-en" } }),
    },
    {
      icon: "🎤",
      label: `${PRODUCT.dubbingModuleName} · 实验`,
      enabled: FEATURE_FLAGS.experimentalDubbing,
      action: () => navigate("/workspace", { state: { mode: "dubbing-only" } }),
    },
  ].filter((item) => item.enabled);

  return (
    <div
      style={{
        minHeight: "100vh",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Recovery 版本使用无外部资源依赖的确定性背景 */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          background:
            "radial-gradient(circle at 18% 22%, rgba(59,130,246,0.13), transparent 34%), radial-gradient(circle at 82% 76%, rgba(6,182,212,0.12), transparent 32%), linear-gradient(145deg, #f8fbff 0%, #eef6ff 48%, #f5fbff 100%)",
          zIndex: 0,
        }}
      />

      {/* 顶部导航栏 */}
      <header
        style={{
          padding: "16px 48px",
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          position: "relative",
          zIndex: 1,
        }}
      >
        {/* 导航按钮组 - 参考图风格 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0px",
            backgroundColor: "rgba(255,255,255,0.9)",
            backdropFilter: "blur(12px)",
            borderRadius: "12px",
            padding: "4px",
            border: "1px solid rgba(0,0,0,0.06)",
            boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
          }}
        >
          {navigationItems.map((btn) => {
            const isActive =
              location.pathname === btn.path ||
              (btn.path === "/project-group" && location.pathname === "/");
            return (
              <button
                key={btn.path}
                onClick={() => navigate(btn.path)}
                style={{
                  position: "relative",
                  padding: "10px 24px",
                  fontSize: "14px",
                  fontWeight: isActive ? 600 : 500,
                  color: isActive ? "#2563eb" : "#4b5563",
                  backgroundColor: isActive ? "rgba(59,130,246,0.08)" : "transparent",
                  border: "none",
                  borderRadius: "10px",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = "rgba(59,130,246,0.06)";
                    e.currentTarget.style.color = "#2563eb";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = "transparent";
                    e.currentTarget.style.color = "#4b5563";
                  }
                }}
              >
                {/* 线框图标 */}
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {btn.label === "项目分组" && (
                    <>
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    </>
                  )}
                  {btn.label === "批量任务" && (
                    <>
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                    </>
                  )}
                  {btn.label === "一键转写" && (
                    <>
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                    </>
                  )}
                </svg>
                {btn.label}
                {/* 选中下划线 */}
                {isActive && (
                  <div
                    style={{
                      position: "absolute",
                      bottom: "2px",
                      left: "50%",
                      transform: "translateX(-50%)",
                      width: "24px",
                      height: "2px",
                      backgroundColor: "#2563eb",
                      borderRadius: "1px",
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* 右侧设置和用户 */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <button
            onClick={() => navigate("/settings")}
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "50%",
              border: "1px solid rgba(0,0,0,0.08)",
              backgroundColor: "rgba(255,255,255,0.8)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "16px",
              color: "#4b5563",
            }}
          >
            ☀️
          </button>
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "50%",
              background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
              fontSize: "14px",
              fontWeight: 600,
            }}
          >
            👤
          </div>
        </div>
      </header>

      {/* Banner轮播区域 */}
      {!bannersLoading && banners.length > 0 && (
        <div style={{ position: "relative", zIndex: 1, marginBottom: "24px" }}>
          <BannerCarousel banners={banners} />
        </div>
      )}

      {/* 主内容区 */}
      <main
        style={{
          maxWidth: "1280px",
          margin: "0 auto",
          padding: "24px 48px 40px",
          display: "grid",
          gridTemplateColumns: "1fr 380px",
          gap: "28px",
          position: "relative",
          zIndex: 1,
        }}
      >
        {/* 左侧：导入区 + 功能特性 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* 导入模式 Tab */}
          <div style={{ display: "flex", gap: "8px" }}>
            {(["single", "batch"] as const)
              .filter((mode) => mode === "single" || FEATURE_FLAGS.batchTasks)
              .map((mode) => (
              <button
                key={mode}
                onClick={() => setImportMode(mode)}
                style={{
                  padding: "8px 20px",
                  fontSize: "13px",
                  fontWeight: importMode === mode ? 600 : 500,
                  color: importMode === mode ? "#2563eb" : "#6b7280",
                  backgroundColor: importMode === mode ? "rgba(59,130,246,0.1)" : "rgba(255,255,255,0.6)",
                  border: importMode === mode ? "1px solid rgba(59,130,246,0.3)" : "1px solid rgba(0,0,0,0.06)",
                  borderRadius: "10px",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
              >
                {mode === "single" ? "📁 单个视频" : "📂 批量处理"}
              </button>
            ))}
          </div>

          {/* 导入区域 - 单个模式 */}
          {importMode === "single" || !FEATURE_FLAGS.batchTasks ? (
          <div
            onClick={handleImportVideo}
            style={{
              backgroundColor: "rgba(255,255,255,0.72)",
              backdropFilter: "blur(16px)",
              borderRadius: "20px",
              border: "2px dashed rgba(59,130,246,0.35)",
              padding: "56px 40px",
              textAlign: "center",
              cursor: "pointer",
              transition: "all 0.3s",
              boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "rgba(59,130,246,0.6)";
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.boxShadow = "0 8px 32px rgba(59,130,246,0.12)";
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.85)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "rgba(59,130,246,0.35)";
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.boxShadow = "0 4px 20px rgba(0,0,0,0.04)";
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.72)";
            }}
          >
            <div
              style={{
                width: "80px",
                height: "80px",
                margin: "0 auto 20px",
                background: "linear-gradient(135deg, rgba(59,130,246,0.15), rgba(6,182,212,0.15))",
                borderRadius: "20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "36px",
              }}
            >
              📁
            </div>
            <h2
              style={{ fontSize: "22px", fontWeight: 600, marginBottom: "8px", color: "#1e3a5f" }}
            >
              {isImporting ? "导入中..." : "点击选择视频"}
            </h2>
            <p style={{ fontSize: "13px", color: "#6b7280", margin: 0 }}>
              支持 MP4 / MOV / MKV / AVI / M4V / WebM
            </p>
          </div>
          ) : (
            <BatchImportZone
              onFilesSelected={(files) => {
                navigate("/batch-task", { state: { files: files.map((f) => f.name) } });
              }}
            />
          )}

          {/* 抖音导入按钮 */}
          <div
            onClick={() => setShowDouyinModal(true)}
            style={{
              display: FEATURE_FLAGS.douyinImport ? "block" : "none",
              backgroundColor: "rgba(255,255,255,0.72)",
              backdropFilter: "blur(16px)",
              borderRadius: "20px",
              border: "2px dashed rgba(239,68,68,0.35)",
              padding: "32px 40px",
              textAlign: "center",
              cursor: "pointer",
              transition: "all 0.3s",
              boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "rgba(239,68,68,0.6)";
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.boxShadow = "0 8px 32px rgba(239,68,68,0.12)";
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.85)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "rgba(239,68,68,0.35)";
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.boxShadow = "0 4px 20px rgba(0,0,0,0.04)";
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.72)";
            }}
          >
            <div
              style={{
                width: "60px",
                height: "60px",
                margin: "0 auto 16px",
                background: "linear-gradient(135deg, rgba(239,68,68,0.15), rgba(244,63,94,0.15))",
                borderRadius: "16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "28px",
              }}
            >
              🎵
            </div>
            <h2
              style={{ fontSize: "18px", fontWeight: 600, marginBottom: "6px", color: "#1e3a5f" }}
            >
              从抖音链接导入
            </h2>
            <p style={{ fontSize: "12px", color: "#6b7280", margin: 0 }}>
              粘贴抖音分享链接，下载无水印视频
            </p>
          </div>

          {/* 预设案例草稿 */}
          <div
            style={{
              display: FEATURE_FLAGS.examples ? "block" : "none",
              backgroundColor: "rgba(255,255,255,0.72)",
              backdropFilter: "blur(16px)",
              borderRadius: "20px",
              border: "1px solid rgba(255,255,255,0.5)",
              padding: "20px",
              boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
            }}
          >
            <h3
              style={{
                fontSize: "14px",
                fontWeight: 600,
                margin: "0 0 14px 0",
                color: "#1e3a5f",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              ✨ 预设案例 - 快速开始
            </h3>
            <ExampleCards examples={examples} onSelectExample={handleSelectExample} />
          </div>

          {/* 功能特性 */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "14px" }}>
            {[
              { icon: "🎙️", title: "本地转写", desc: "模型与运行状态可见" },
              { icon: "✍️", title: "字幕编辑", desc: "时间轴与文本可修订" },
              { icon: "✅", title: "字幕质检", desc: "格式与时间轴检查" },
              { icon: "📄", title: "可靠导出", desc: "SRT / 软字幕 / 硬字幕" },
            ].map((f) => (
              <div
                key={f.title}
                style={{
                  backgroundColor: "rgba(255,255,255,0.72)",
                  backdropFilter: "blur(12px)",
                  borderRadius: "16px",
                  border: "1px solid rgba(255,255,255,0.5)",
                  padding: "20px 16px",
                  textAlign: "center",
                  boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
                  transition: "all 0.2s",
                }}
              >
                <div style={{ fontSize: "28px", marginBottom: "10px" }}>{f.icon}</div>
                <div
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#1e3a5f",
                    marginBottom: "4px",
                  }}
                >
                  {f.title}
                </div>
                <div style={{ fontSize: "11px", color: "#6b7280" }}>{f.desc}</div>
              </div>
            ))}
          </div>

          {/* 语言滚动展示 - 信任信号 */}
          <LanguageMarquee />

          {/* 快捷操作栏 */}
          <div
            style={{
              display: "flex",
              gap: "12px",
            }}
          >
            {quickActions.map((qa) => (
              <button
                key={qa.label}
                onClick={qa.action}
                style={{
                  flex: 1,
                  padding: "14px 12px",
                  backgroundColor: "rgba(255,255,255,0.72)",
                  backdropFilter: "blur(12px)",
                  borderRadius: "14px",
                  border: "1px solid rgba(255,255,255,0.5)",
                  cursor: "pointer",
                  textAlign: "center",
                  transition: "all 0.2s",
                  boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "rgba(59,130,246,0.08)";
                  e.currentTarget.style.transform = "translateY(-2px)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.72)";
                  e.currentTarget.style.transform = "translateY(0)";
                }}
              >
                <div style={{ fontSize: "20px", marginBottom: "6px" }}>{qa.icon}</div>
                <div style={{ fontSize: "12px", fontWeight: 500, color: "#1e3a5f" }}>{qa.label}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 右侧：最近任务 + 引擎推荐 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {/* 最近任务 */}
          <div
            style={{
              backgroundColor: "rgba(255,255,255,0.72)",
              backdropFilter: "blur(16px)",
              borderRadius: "20px",
              border: "1px solid rgba(255,255,255,0.5)",
              padding: "24px",
              boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "16px",
              }}
            >
              <h2
                style={{
                  fontSize: "16px",
                  fontWeight: 600,
                  margin: 0,
                  color: "#1e3a5f",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                🕐 最近任务
              </h2>
              <button
                onClick={() => navigate("/batch-task")}
                style={{
                  display: FEATURE_FLAGS.batchTasks ? "inline-block" : "none",
                  fontSize: "12px",
                  color: "#3b82f6",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 500,
                }}
              >
                查看全部 →
              </button>
            </div>

            {recentTasks.length > 0 && (
              <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                <input
                  type="text"
                  placeholder="搜索任务..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "8px 12px",
                    backgroundColor: "rgba(243,244,246,0.8)",
                    border: "1px solid rgba(0,0,0,0.06)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#1e3a5f",
                    outline: "none",
                  }}
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as "date" | "name")}
                  style={{
                    padding: "8px 10px",
                    backgroundColor: "rgba(243,244,246,0.8)",
                    border: "1px solid rgba(0,0,0,0.06)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#1e3a5f",
                    cursor: "pointer",
                  }}
                >
                  <option value="date">按日期</option>
                  <option value="name">按名称</option>
                </select>
              </div>
            )}

            {filteredTasks.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 20px", color: "#9ca3af" }}>
                <div style={{ fontSize: "36px", marginBottom: "12px" }}>📝</div>
                <p style={{ margin: 0, fontSize: "13px" }}>暂无最近任务</p>
                <p style={{ margin: "6px 0 0 0", fontSize: "11px" }}>选择视频开始创建字幕</p>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  maxHeight: "320px",
                  overflowY: "auto",
                }}
              >
                {filteredTasks.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => handleTaskClick(task)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "12px 14px",
                      backgroundColor:
                        isDeleteMode && selectedTasks.has(task.id)
                          ? "rgba(59,130,246,0.1)"
                          : "rgba(243,244,246,0.6)",
                      borderRadius: "12px",
                      border:
                        isDeleteMode && selectedTasks.has(task.id)
                          ? "1px solid #3b82f6"
                          : "1px solid transparent",
                      cursor: "pointer",
                      transition: "all 0.2s",
                    }}
                    onMouseEnter={(e) => {
                      if (!isDeleteMode)
                        e.currentTarget.style.backgroundColor = "rgba(229,231,235,0.8)";
                    }}
                    onMouseLeave={(e) => {
                      if (!isDeleteMode)
                        e.currentTarget.style.backgroundColor = "rgba(243,244,246,0.6)";
                    }}
                  >
                    {isDeleteMode && (
                      <input
                        type="checkbox"
                        checked={selectedTasks.has(task.id)}
                        onChange={(e) => {
                          e.stopPropagation();
                          handleToggleSelect(task.id);
                        }}
                        style={{ cursor: "pointer" }}
                      />
                    )}
                    <div
                      style={{
                        width: "40px",
                        height: "40px",
                        background:
                          "linear-gradient(135deg, rgba(59,130,246,0.15), rgba(6,182,212,0.15))",
                        borderRadius: "10px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "18px",
                      }}
                    >
                      🎬
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {editingTaskId === task.id ? (
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") handleConfirmRename(task.id);
                            if (e.key === "Escape") handleCancelRename();
                          }}
                          onBlur={() => handleConfirmRename(task.id)}
                          autoFocus
                          style={{
                            fontSize: "13px",
                            fontWeight: 500,
                            color: "#1e3a5f",
                            width: "100%",
                            padding: "2px 6px",
                            border: "1px solid #3b82f6",
                            borderRadius: "6px",
                            outline: "none",
                            backgroundColor: "#fff",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            fontSize: "13px",
                            fontWeight: 500,
                            color: "#1e3a5f",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {task.videoName}
                        </div>
                      )}
                      <div style={{ fontSize: "11px", color: "#9ca3af" }}>
                        {formatTime(task.createdAt)}
                      </div>
                    </div>
                    {!isDeleteMode && editingTaskId !== task.id && (
                      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <button
                          onClick={(e) => handleStartRename(task.id, task.videoName, e)}
                          title="重命名"
                          style={{
                            padding: "4px",
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            borderRadius: "4px",
                            color: "#9ca3af",
                            fontSize: "14px",
                            lineHeight: 1,
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = "rgba(59,130,246,0.1)";
                            e.currentTarget.style.color = "#3b82f6";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor = "transparent";
                            e.currentTarget.style.color = "#9ca3af";
                          }}
                        >
                          ✏️
                        </button>
                        <button
                          onClick={(e) => handleSingleDelete(task.id, e)}
                          title="删除"
                          style={{
                            padding: "4px",
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            borderRadius: "4px",
                            color: "#9ca3af",
                            fontSize: "14px",
                            lineHeight: 1,
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = "rgba(239,68,68,0.1)";
                            e.currentTarget.style.color = "#ef4444";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor = "transparent";
                            e.currentTarget.style.color = "#9ca3af";
                          }}
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                    <span
                      style={{
                        padding: "4px 10px",
                        backgroundColor:
                          task.status === "completed"
                            ? "rgba(34,197,94,0.12)"
                            : "rgba(251,191,36,0.12)",
                        color: task.status === "completed" ? "#16a34a" : "#d97706",
                        borderRadius: "6px",
                        fontSize: "11px",
                        fontWeight: 500,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {task.status === "completed" ? "已完成" : "处理中"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {recentTasks.length > 0 && (
              <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                {isDeleteMode ? (
                  <>
                    <button
                      onClick={handleToggleDeleteMode}
                      style={{
                        padding: "6px 12px",
                        fontSize: "12px",
                        backgroundColor: "rgba(243,244,246,0.8)",
                        border: "1px solid rgba(0,0,0,0.08)",
                        borderRadius: "8px",
                        color: "#4b5563",
                        cursor: "pointer",
                      }}
                    >
                      取消
                    </button>
                    <button
                      onClick={handleDeleteRecords}
                      disabled={selectedTasks.size === 0}
                      style={{
                        padding: "6px 12px",
                        backgroundColor: selectedTasks.size > 0 ? "#ef4444" : "#d1d5db",
                        color: "#fff",
                        border: "none",
                        borderRadius: "8px",
                        fontSize: "12px",
                        cursor: selectedTasks.size > 0 ? "pointer" : "not-allowed",
                      }}
                    >
                      删除记录
                    </button>
                    <button
                      onClick={handleDeleteRecordsAndFiles}
                      disabled={selectedTasks.size === 0}
                      style={{
                        padding: "6px 12px",
                        backgroundColor: selectedTasks.size > 0 ? "#dc2626" : "#d1d5db",
                        color: "#fff",
                        border: "none",
                        borderRadius: "8px",
                        fontSize: "12px",
                        cursor: selectedTasks.size > 0 ? "pointer" : "not-allowed",
                      }}
                    >
                      删除文件
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleToggleDeleteMode}
                    style={{
                      padding: "6px 14px",
                      fontSize: "12px",
                      backgroundColor: "rgba(243,244,246,0.8)",
                      border: "1px solid rgba(0,0,0,0.08)",
                      borderRadius: "8px",
                      color: "#4b5563",
                      cursor: "pointer",
                      marginLeft: "auto",
                    }}
                  >
                    管理
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 引擎智能推荐 */}
          <EngineRecommendation
            sourceLang="auto"
            targetLang="en"
            taskType="transcribe"
            onEngineSelect={(engineId) => { console.log("[Home] Selected engine:", engineId); }}
          />
        </div>
      </main>

      {FEATURE_FLAGS.douyinImport && (
        <DouyinImportModal
          open={showDouyinModal}
          onClose={() => setShowDouyinModal(false)}
          onVideoImported={handleDouyinVideoImported}
        />
      )}
    </div>
  );
}

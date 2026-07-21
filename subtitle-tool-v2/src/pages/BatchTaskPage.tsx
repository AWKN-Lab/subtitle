import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { isTauri } from "../bridge";
import taskQueueService, { TaskItem } from "../services/taskQueueService";
import { BatchTask } from "../services/dbService";
import BatchImportModal, { ImportRow, ImportResult } from "../components/BatchImportModal";
import batchImportService from "../services/batchImportService";

const GC = {
  backgroundColor: "rgba(255,255,255,0.6)",
  backdropFilter: "blur(20px)",
  WebkitBackdropFilter: "blur(20px)",
  borderRadius: "16px",
  border: "1px solid rgba(255,255,255,0.5)",
  boxShadow: "0 4px 24px rgba(0,0,0,0.06)",
};
const GB: React.CSSProperties = {
  backgroundColor: "rgba(255,255,255,0.5)",
  backdropFilter: "blur(10px)",
  border: "1px solid rgba(255,255,255,0.6)",
  borderRadius: "8px",
  color: "#1e3a5f",
  cursor: "pointer",
  transition: "all 0.2s",
};
const BG = "linear-gradient(135deg, #e8f0fe 0%, #f0f7ff 40%, #e0ecff 70%, #d4e4ff 100%)";

export default function BatchTaskPage() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<BatchTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTask, setSelectedTask] = useState<BatchTask | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "processing" | "completed" | "failed">(
    "all",
  );
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [wizardVideos, setWizardVideos] = useState<string[]>([]);
  const [wizardTaskType, setWizardTaskType] = useState<"transcribe" | "translate" | "export">(
    "transcribe",
  );
  const [wizardTaskName, setWizardTaskName] = useState("");
  const [showImportModal, setShowImportModal] = useState(false);

  useEffect(() => {
    loadTasks();
    const i = setInterval(loadTasks, 5000);
    return () => clearInterval(i);
  }, []);

  const loadTasks = async () => {
    try {
      setTasks(await taskQueueService.getAllTasks());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const filteredTasks = tasks.filter((t) => filter === "all" || t.status === filter);

  const badge = (s: string) => {
    const m: Record<string, [string, string, string]> = {
      pending: ["rgba(234,179,8,0.12)", "#b45309", "待处理"],
      processing: ["rgba(59,130,246,0.12)", "#2563eb", "处理中"],
      paused: ["rgba(113,113,122,0.12)", "#52525b", "已暂停"],
      completed: ["rgba(16,185,129,0.12)", "#059669", "已完成"],
      failed: ["rgba(239,68,68,0.12)", "#dc2626", "失败"],
    };
    const [bg, c, t] = m[s] || m.pending;
    return (
      <span
        style={{
          padding: "4px 12px",
          borderRadius: "9999px",
          fontSize: "12px",
          fontWeight: 500,
          backgroundColor: bg,
          color: c,
        }}
      >
        {t}
      </span>
    );
  };

  const progress = (t: BatchTask) => {
    const p = t.totalItems > 0 ? (t.processedItems.length / t.totalItems) * 100 : 0;
    return (
      <div
        style={{
          width: "100%",
          backgroundColor: "rgba(59,130,246,0.1)",
          borderRadius: "9999px",
          height: "8px",
        }}
      >
        <div
          style={{
            background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
            height: "8px",
            borderRadius: "9999px",
            width: `${p}%`,
            transition: "all 0.3s",
          }}
        />
      </div>
    );
  };

  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
      await loadTasks();
    } catch (e) {
      console.error(e);
    }
  };

  const resetWizard = () => {
    setWizardStep(0);
    setWizardVideos([]);
    setWizardTaskType("transcribe");
    setWizardTaskName("");
    setShowCreateDialog(true);
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: BG,
        color: "#1e3a5f",
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "fixed",
          top: "-20%",
          left: "-10%",
          width: "60%",
          height: "60%",
          background: "radial-gradient(ellipse, rgba(100,180,255,0.15) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "fixed",
          bottom: "-30%",
          right: "-10%",
          width: "70%",
          height: "70%",
          background: "radial-gradient(ellipse, rgba(150,200,255,0.12) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />

      <header
        style={{
          padding: "16px 32px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          position: "relative",
          zIndex: 1,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <button
            onClick={() => navigate("/")}
            style={{ ...GB, padding: "8px 16px", fontSize: "13px" }}
          >
            ← 返回
          </button>
          <h1 style={{ fontSize: "20px", fontWeight: 700, margin: 0 }}>📋 批量任务管理</h1>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            onClick={() => act(taskQueueService.clearCompletedTasks)}
            style={{ ...GB, padding: "8px 16px", fontSize: "13px" }}
          >
            清除已完成
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            style={{ ...GB, padding: "8px 16px", fontSize: "13px" }}
          >
            📥 批量导入
          </button>
          <button
            onClick={resetWizard}
            style={{
              padding: "8px 20px",
              background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
              color: "#fff",
              border: "none",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 2px 12px rgba(59,130,246,0.3)",
            }}
          >
            创建新任务
          </button>
        </div>
      </header>

      <main
        style={{
          maxWidth: "1400px",
          margin: "0 auto",
          padding: "20px 32px",
          position: "relative",
          zIndex: 1,
        }}
      >
        <div
          style={{
            marginBottom: "20px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: "13px", color: "#6b8db5" }}>筛选：</span>
          {(["all", "pending", "processing", "completed", "failed"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              style={{
                padding: "5px 14px",
                borderRadius: "9999px",
                fontSize: "12px",
                fontWeight: 500,
                backgroundColor: filter === s ? "#3b82f6" : "rgba(255,255,255,0.5)",
                color: filter === s ? "#fff" : "#1e3a5f",
                border: filter === s ? "none" : "1px solid rgba(59,130,246,0.2)",
                cursor: "pointer",
              }}
            >
              {
                {
                  all: "全部",
                  pending: "待处理",
                  processing: "处理中",
                  completed: "已完成",
                  failed: "失败",
                }[s]
              }
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: "48px", color: "#6b8db5" }}>加载中...</div>
        ) : filteredTasks.length === 0 ? (
          <div style={{ textAlign: "center", padding: "48px" }}>
            <p style={{ fontSize: "14px", color: "#8ba3c7", marginBottom: "16px" }}>暂无任务</p>
            <button
              onClick={resetWizard}
              style={{
                padding: "10px 24px",
                background: "linear-gradient(135deg, #3b82f6, #06b6d4)",
                color: "#fff",
                border: "none",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              创建第一个任务
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "16px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {filteredTasks.map((task) => (
                <div
                  key={task.taskId}
                  onClick={() => setSelectedTask(task)}
                  style={{
                    ...GC,
                    padding: "16px",
                    cursor: "pointer",
                    border:
                      selectedTask?.taskId === task.taskId
                        ? "2px solid #3b82f6"
                        : "1px solid rgba(255,255,255,0.5)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      marginBottom: "10px",
                    }}
                  >
                    <div>
                      <h3
                        style={{
                          fontSize: "14px",
                          fontWeight: 600,
                          color: "#1e3a5f",
                          marginBottom: "3px",
                        }}
                      >
                        {task.taskName}
                      </h3>
                      <p style={{ fontSize: "11px", color: "#8ba3c7", margin: 0 }}>
                        {new Date(task.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {badge(task.status)}
                  </div>
                  {progress(task)}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      marginTop: "8px",
                    }}
                  >
                    <span style={{ color: "#6b8db5" }}>
                      {task.processedItems.length} / {task.totalItems}
                    </span>
                    <span style={{ color: "#8ba3c7", textTransform: "capitalize" }}>
                      {task.type}
                    </span>
                  </div>
                  {task.failedItems.length > 0 && (
                    <div style={{ marginTop: "6px", fontSize: "11px", color: "#dc2626" }}>
                      {task.failedItems.length} 个失败
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div>
              {selectedTask ? (
                <div style={{ ...GC, padding: "24px" }}>
                  <h2
                    style={{
                      fontSize: "18px",
                      fontWeight: 600,
                      color: "#1e3a5f",
                      marginBottom: "8px",
                    }}
                  >
                    {selectedTask.taskName}
                  </h2>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      marginBottom: "20px",
                    }}
                  >
                    {badge(selectedTask.status)}
                    <span style={{ fontSize: "12px", color: "#8ba3c7" }}>
                      创建于 {new Date(selectedTask.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ marginBottom: "20px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "13px",
                        marginBottom: "8px",
                      }}
                    >
                      <span style={{ fontWeight: 500, color: "#6b8db5" }}>处理进度</span>
                      <span style={{ color: "#1e3a5f" }}>
                        {selectedTask.processedItems.length} / {selectedTask.totalItems}
                      </span>
                    </div>
                    {progress(selectedTask)}
                  </div>
                  {selectedTask.failedItems.length > 0 && (
                    <div style={{ marginBottom: "20px" }}>
                      <h3
                        style={{
                          fontSize: "13px",
                          fontWeight: 500,
                          color: "#6b8db5",
                          marginBottom: "10px",
                        }}
                      >
                        失败项目
                      </h3>
                      <div
                        style={{
                          backgroundColor: "rgba(239,68,68,0.08)",
                          borderRadius: "8px",
                          padding: "12px",
                          maxHeight: "140px",
                          overflowY: "auto",
                        }}
                      >
                        {selectedTask.failedItems.map((item, idx) => (
                          <div
                            key={idx}
                            style={{ fontSize: "12px", color: "#dc2626", marginBottom: "6px" }}
                          >
                            <strong>{item.id}:</strong> {item.error}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    {selectedTask.status === "processing" && (
                      <>
                        <button
                          onClick={() => act(() => taskQueueService.pauseTask(selectedTask.taskId))}
                          style={{
                            padding: "6px 14px",
                            backgroundColor: "rgba(234,179,8,0.12)",
                            color: "#b45309",
                            border: "1px solid rgba(234,179,8,0.3)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          ⏸ 暂停
                        </button>
                        <button
                          onClick={() =>
                            act(() => taskQueueService.cancelTask(selectedTask.taskId))
                          }
                          style={{
                            padding: "6px 14px",
                            backgroundColor: "rgba(239,68,68,0.12)",
                            color: "#dc2626",
                            border: "1px solid rgba(239,68,68,0.3)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          取消
                        </button>
                      </>
                    )}
                    {selectedTask.status === "paused" && (
                      <>
                        <button
                          onClick={() =>
                            act(() => taskQueueService.resumeTask(selectedTask.taskId))
                          }
                          style={{
                            padding: "6px 14px",
                            backgroundColor: "rgba(16,185,129,0.12)",
                            color: "#059669",
                            border: "1px solid rgba(16,185,129,0.3)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          ▶ 继续
                        </button>
                        <button
                          onClick={() =>
                            act(() => taskQueueService.cancelTask(selectedTask.taskId))
                          }
                          style={{
                            padding: "6px 14px",
                            backgroundColor: "rgba(239,68,68,0.12)",
                            color: "#dc2626",
                            border: "1px solid rgba(239,68,68,0.3)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          取消
                        </button>
                      </>
                    )}
                    {(selectedTask.status === "failed" || selectedTask.status === "completed") && (
                      <>
                        <button
                          onClick={() => act(() => taskQueueService.retryTask(selectedTask.taskId))}
                          style={{
                            padding: "6px 14px",
                            backgroundColor: "rgba(59,130,246,0.12)",
                            color: "#2563eb",
                            border: "1px solid rgba(59,130,246,0.3)",
                            borderRadius: "6px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          🔄 重试
                        </button>
                        <button
                          onClick={() =>
                            act(() => taskQueueService.deleteTask(selectedTask.taskId))
                          }
                          style={{ padding: "6px 14px", ...GB, fontSize: "12px" }}
                        >
                          🗑 删除
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ ...GC, padding: "40px", textAlign: "center" }}>
                  <p style={{ fontSize: "14px", color: "#8ba3c7" }}>选择一个任务查看详情</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {showCreateDialog && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.4)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
        >
          <div style={{ ...GC, padding: "28px", maxWidth: "500px", width: "90%" }}>
            <h3
              style={{ color: "#1e3a5f", fontSize: "16px", fontWeight: 600, marginBottom: "20px" }}
            >
              📋 创建批量任务 ({wizardStep + 1}/3)
            </h3>

            {wizardStep === 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <p style={{ color: "#6b8db5", fontSize: "13px" }}>选择要处理的视频文件</p>
                <button
                  onClick={async () => {
                    if (isTauri) {
                      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
                      const s = await openDialog({
                        title: "选择视频",
                        multiple: true,
                        filters: [
                          { name: "视频文件", extensions: ["mp4", "mov", "mkv", "avi", "m4v"] },
                        ],
                      });
                      if (s && Array.isArray(s)) setWizardVideos(s);
                    }
                  }}
                  style={{
                    padding: "12px",
                    backgroundColor: "rgba(255,255,255,0.4)",
                    color: "#1e3a5f",
                    border: "1px dashed rgba(59,130,246,0.4)",
                    borderRadius: "10px",
                    cursor: "pointer",
                    fontSize: "13px",
                  }}
                >
                  📁 选择视频文件（可多选）
                </button>
                {wizardVideos.length > 0 && (
                  <div
                    style={{
                      maxHeight: "150px",
                      overflowY: "auto",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    {wizardVideos.map((v, i) => (
                      <div
                        key={i}
                        style={{
                          fontSize: "12px",
                          color: "#6b8db5",
                          padding: "5px 10px",
                          backgroundColor: "rgba(255,255,255,0.4)",
                          borderRadius: "6px",
                        }}
                      >
                        🎬 {v.split(/[\\/]/).pop()}
                      </div>
                    ))}
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    gap: "10px",
                    justifyContent: "flex-end",
                    marginTop: "8px",
                  }}
                >
                  <button
                    onClick={() => setShowCreateDialog(false)}
                    style={{ ...GB, padding: "8px 16px" }}
                  >
                    取消
                  </button>
                  <button
                    disabled={wizardVideos.length === 0}
                    onClick={() => setWizardStep(1)}
                    style={{
                      padding: "8px 16px",
                      backgroundColor: wizardVideos.length > 0 ? "#3b82f6" : "#ccc",
                      color: "#fff",
                      border: "none",
                      borderRadius: "8px",
                      cursor: wizardVideos.length > 0 ? "pointer" : "not-allowed",
                      fontSize: "13px",
                    }}
                  >
                    下一步
                  </button>
                </div>
              </div>
            )}

            {wizardStep === 1 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <p style={{ color: "#6b8db5", fontSize: "13px" }}>选择要执行的操作</p>
                {(["transcribe", "translate", "export"] as const).map((type) => {
                  const labels = {
                    transcribe: "🎙️ 转写字幕",
                    translate: "🌐 翻译字幕",
                    export: "💾 导出视频",
                  };
                  return (
                    <div
                      key={type}
                      onClick={() => setWizardTaskType(type)}
                      style={{
                        padding: "12px",
                        backgroundColor:
                          wizardTaskType === type
                            ? "rgba(59,130,246,0.1)"
                            : "rgba(255,255,255,0.4)",
                        border:
                          wizardTaskType === type
                            ? "1px solid #3b82f6"
                            : "1px solid rgba(255,255,255,0.5)",
                        borderRadius: "10px",
                        cursor: "pointer",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "14px",
                          color: wizardTaskType === type ? "#3b82f6" : "#1e3a5f",
                          fontWeight: wizardTaskType === type ? 600 : 400,
                        }}
                      >
                        {labels[type]}
                      </span>
                    </div>
                  );
                })}
                <div style={{ marginTop: "6px" }}>
                  <label
                    style={{
                      fontSize: "12px",
                      color: "#6b8db5",
                      display: "block",
                      marginBottom: "4px",
                    }}
                  >
                    任务名称
                  </label>
                  <input
                    type="text"
                    value={wizardTaskName}
                    onChange={(e) => setWizardTaskName(e.target.value)}
                    placeholder={`批量${wizardTaskType === "transcribe" ? "转写" : wizardTaskType === "translate" ? "翻译" : "导出"}`}
                    style={{
                      width: "100%",
                      padding: "8px",
                      backgroundColor: "rgba(255,255,255,0.4)",
                      color: "#1e3a5f",
                      border: "1px solid rgba(59,130,246,0.2)",
                      borderRadius: "6px",
                      fontSize: "13px",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                  <button onClick={() => setWizardStep(0)} style={{ ...GB, padding: "8px 16px" }}>
                    上一步
                  </button>
                  <button
                    onClick={() => setWizardStep(2)}
                    style={{
                      padding: "8px 16px",
                      backgroundColor: "#3b82f6",
                      color: "#fff",
                      border: "none",
                      borderRadius: "8px",
                      cursor: "pointer",
                      fontSize: "13px",
                    }}
                  >
                    下一步
                  </button>
                </div>
              </div>
            )}

            {wizardStep === 2 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <p style={{ color: "#6b8db5", fontSize: "13px" }}>确认创建任务</p>
                <div
                  style={{
                    padding: "12px",
                    backgroundColor: "rgba(255,255,255,0.4)",
                    borderRadius: "10px",
                    border: "1px solid rgba(59,130,246,0.2)",
                  }}
                >
                  <div style={{ fontSize: "13px", color: "#1e3a5f", marginBottom: "8px" }}>
                    <strong>任务名称：</strong>
                    {wizardTaskName ||
                      `批量${wizardTaskType === "transcribe" ? "转写" : wizardTaskType === "translate" ? "翻译" : "导出"}`}
                  </div>
                  <div style={{ fontSize: "13px", color: "#1e3a5f", marginBottom: "8px" }}>
                    <strong>操作类型：</strong>
                    {
                      { transcribe: "转写字幕", translate: "翻译字幕", export: "导出视频" }[
                        wizardTaskType
                      ]
                    }
                  </div>
                  <div style={{ fontSize: "13px", color: "#1e3a5f" }}>
                    <strong>视频数量：</strong>
                    {wizardVideos.length} 个
                  </div>
                </div>
                <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                  <button onClick={() => setWizardStep(1)} style={{ ...GB, padding: "8px 16px" }}>
                    上一步
                  </button>
                  <button
                    onClick={async () => {
                      const items: TaskItem[] = wizardVideos.map((v, i) => ({
                        id: `item-${Date.now()}-${i}`,
                        name: v.split(/[\\/]/).pop() || `video-${i}`,
                        data: { videoPath: v },
                        status: "pending" as const,
                      }));
                      await taskQueueService.createTask(
                        wizardTaskName ||
                          `批量${wizardTaskType === "transcribe" ? "转写" : wizardTaskType === "translate" ? "翻译" : "导出"}`,
                        wizardTaskType,
                        items,
                      );
                      setShowCreateDialog(false);
                      loadTasks();
                    }}
                    style={{
                      padding: "8px 16px",
                      backgroundColor: "#059669",
                      color: "#fff",
                      border: "none",
                      borderRadius: "8px",
                      cursor: "pointer",
                      fontSize: "13px",
                    }}
                  >
                    ✓ 确认创建
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <BatchImportModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImport={async (rows: ImportRow[]): Promise<ImportResult> => {
          const items = rows.map((row) => ({
            title: row.title,
            content: row.content,
            tags: row.tags,
          }));

          try {
            const result = await batchImportService.importTasks(
              wizardTaskType,
              items
            );
            await loadTasks();
            return {
              total: result.total,
              success: result.success,
              failed: result.failed,
              errors: result.errors.map((e) => ({
                row: e.row,
                error: e.error,
              })),
            };
          } catch (error) {
            console.error("[BatchTaskPage] Import failed:", error);
            throw error;
          }
        }}
      />
    </div>
  );
}

/**
 * 项目组管理页面
 * 阶段三核心UI - 批量导入和管理项目组
 */

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { isTauri } from "../bridge";
import dbService, { ProjectGroup } from "../services/dbService";
import { Project } from "../types";
import { buttonPrimaryStyle, buttonSecondaryStyle } from "../styles/common";

export default function ProjectGroupPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<ProjectGroup[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<ProjectGroup | null>(null);

  const containerStyle = {
    minHeight: "100vh",
    backgroundColor: "#f5f7fa",
    display: "flex",
    flexDirection: "column" as const,
  };

  const headerStyle = {
    height: "60px",
    backgroundColor: "rgba(255,255,255,0.85)",
    backdropFilter: "blur(12px)",
    borderBottom: "1px solid rgba(0,0,0,0.06)",
    display: "flex",
    alignItems: "center",
    padding: "0 24px",
    gap: "16px",
  };

  const mainStyle = {
    flex: 1,
    padding: "24px",
    maxWidth: "1400px",
    margin: "0 auto",
    width: "100%",
  };

  const panelStyle = {
    backgroundColor: "rgba(255,255,255,0.72)",
    backdropFilter: "blur(12px)",
    borderRadius: "16px",
    border: "1px solid rgba(0,0,0,0.06)",
    padding: "20px",
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [loadedGroups, loadedProjects] = await Promise.all([
        dbService.getAllProjectGroups(),
        dbService.getAllProjects(),
      ]);
      setGroups(loadedGroups);
      setProjects(loadedProjects);
    } catch (error) {
      console.error("[ProjectGroup] 加载数据失败:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;

    try {
      const group: ProjectGroup = {
        groupId: `group-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        groupName: newGroupName.trim(),
        projectIds: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await dbService.addProjectGroup(group);
      await loadData();
      setNewGroupName("");
      setShowCreateModal(false);
    } catch (error) {
      console.error("[ProjectGroup] 创建失败:", error);
    }
  };

  const handleDeleteGroup = async (group: ProjectGroup) => {
    let confirmed = false;
    if (window.__TAURI__) {
      try {
        const { confirm } = await import("@tauri-apps/plugin-dialog");
        confirmed = await confirm(`确定要删除项目组 "${group.groupName}" 吗？`, {
          title: "删除确认",
          okLabel: "确定",
          cancelLabel: "取消",
        });
      } catch (error) {
        console.warn("Tauri dialog API 不可用，使用浏览器 confirm:", error);
        confirmed = confirm(`确定要删除项目组 "${group.groupName}" 吗？`);
      }
    } else {
      confirmed = confirm(`确定要删除项目组 "${group.groupName}" 吗？`);
    }
    if (!confirmed) return;

    try {
      await dbService.deleteProjectGroup(group.groupId);
      if (selectedGroup?.groupId === group.groupId) {
        setSelectedGroup(null);
      }
      await loadData();
    } catch (error) {
      console.error("[ProjectGroup] 删除失败:", error);
    }
  };

  const handleImportVideos = async (group: ProjectGroup) => {
    try {
      if (!isTauri) return;
      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const selected = await openDialog({
        multiple: true,
        directory: false,
        filters: [{ name: "视频文件", extensions: ["mp4", "mov", "mkv", "avi", "m4v", "webm"] }],
      });
      if (!selected) return;

      const filePaths = Array.isArray(selected) ? selected : [selected];

      for (const filePath of filePaths) {
        const fileName = filePath.split(/[\\/]/).pop() || "video";
        const project: Project = {
          projectId: `proj-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          projectName: fileName.replace(/\.[^/.]+$/, ""),
          videoPath: filePath,
          subtitles: [],
          transcriptStatus: "idle",
          translationStatus: "idle",
          exportStatus: "idle",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        await dbService.addProject(project);

        const updatedGroup: ProjectGroup = {
          ...group,
          projectIds: [...group.projectIds, project.projectId],
          updatedAt: new Date().toISOString(),
        };
        await dbService.updateProjectGroup(updatedGroup);
      }

      await loadData();
    } catch (e) {
      console.error("[ProjectGroup] 导入视频失败:", e);
    }
  };

  const getGroupProjects = (group: ProjectGroup): Project[] => {
    return group.projectIds
      .map((id) => projects.find((p) => p.projectId === id))
      .filter((p): p is Project => p !== undefined);
  };

  const handleRemoveProjectFromGroup = async (group: ProjectGroup, projectId: string) => {
    const updatedGroup: ProjectGroup = {
      ...group,
      projectIds: group.projectIds.filter((id) => id !== projectId),
      updatedAt: new Date().toISOString(),
    };
    await dbService.updateProjectGroup(updatedGroup);
    await loadData();
  };

  if (loading) {
    return (
      <div style={containerStyle}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1 }}>
          <div style={{ fontSize: "14px", color: "#4b5563" }}>加载中...</div>
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <header style={headerStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <button
            onClick={() => navigate("/")}
            style={{
              ...buttonSecondaryStyle,
              padding: "8px 16px",
            }}
          >
            ← 返回
          </button>
          <h1
            style={{
              fontSize: "20px",
              fontWeight: "600",
              color: "#1e3a5f",
            }}
          >
            项目组管理
          </h1>
        </div>
        <div style={{ flex: 1 }} />
        <button
          onClick={() => setShowCreateModal(true)}
          style={{
            ...buttonPrimaryStyle,
            padding: "8px 16px",
          }}
        >
          + 新建项目组
        </button>
      </header>

      <main style={mainStyle}>
        {groups.length === 0 ? (
          <div style={{ ...panelStyle, padding: "48px", textAlign: "center" as const }}>
            <p style={{ fontSize: "14px", color: "#a1a1aa", marginBottom: "16px" }}>还没有项目组</p>
            <p style={{ fontSize: "13px", color: "#71717a", marginBottom: "24px" }}>
              项目组用于组织和管理系列化内容，如剧集、课程等
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              style={{
                ...buttonPrimaryStyle,
                padding: "10px 24px",
              }}
            >
              创建第一个项目组
            </button>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 2fr",
              gap: "16px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column" as const, gap: "12px" }}>
              {groups.map((group) => (
                <div
                  key={group.groupId}
                  onClick={() => setSelectedGroup(group)}
                  style={{
                    backgroundColor: "rgba(243,244,246,0.6)",
                    borderRadius: "12px",
                    border:
                      selectedGroup?.groupId === group.groupId
                        ? "2px solid #06b6d4"
                        : "1px solid rgba(0,0,0,0.06)",
                    padding: "16px",
                    cursor: "pointer",
                    transition: "all 0.2s",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <div>
                      <h3
                        style={{
                          fontSize: "14px",
                          fontWeight: "600",
                          color: "#1e3a5f",
                          marginBottom: "4px",
                        }}
                      >
                        {group.groupName}
                      </h3>
                      <p style={{ fontSize: "12px", color: "#71717a" }}>
                        {group.projectIds.length} 个项目
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGroup(group);
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        fontSize: "18px",
                        cursor: "pointer",
                        opacity: 0.6,
                        transition: "opacity 0.2s",
                      }}
                    >
                      🗑
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              {selectedGroup ? (
                <div style={panelStyle}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "24px",
                    }}
                  >
                    <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#ffffff" }}>
                      {selectedGroup.groupName}
                    </h2>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        onClick={() => handleImportVideos(selectedGroup)}
                        style={{
                          ...buttonSecondaryStyle,
                          padding: "6px 12px",
                          fontSize: "12px",
                          backgroundColor: "rgba(16, 185, 129, 0.1)",
                          color: "#10b981",
                          border: "1px solid #10b981",
                        }}
                      >
                        + 批量导入视频
                      </button>
                      <button
                        onClick={() => navigate(`/batch-task?group=${selectedGroup.groupId}`)}
                        style={{
                          ...buttonSecondaryStyle,
                          padding: "6px 12px",
                          fontSize: "12px",
                        }}
                      >
                        批量处理
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "13px",
                      marginBottom: "16px",
                    }}
                  >
                    <span style={{ color: "#a1a1aa" }}>
                      共 {getGroupProjects(selectedGroup).length} 个项目
                    </span>
                    <span style={{ color: "#71717a", fontSize: "12px" }}>
                      创建于 {new Date(selectedGroup.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  {getGroupProjects(selectedGroup).length === 0 ? (
                    <div style={{ textAlign: "center" as const, padding: "32px" }}>
                      <p style={{ fontSize: "14px", color: "#a1a1aa", marginBottom: "8px" }}>
                        暂无项目
                      </p>
                      <button
                        onClick={() => handleImportVideos(selectedGroup)}
                        style={{
                          fontSize: "13px",
                          color: "#3b82f6",
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                        }}
                      >
                        导入第一个视频
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column" as const, gap: "8px" }}>
                      {getGroupProjects(selectedGroup).map((project) => (
                        <div
                          key={project.projectId}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "12px",
                            backgroundColor: "rgba(243,244,246,0.8)",
                            borderRadius: "8px",
                            transition: "all 0.2s",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                            <span style={{ fontSize: "20px" }}>🎬</span>
                            <div>
                              <p
                                style={{
                                  fontSize: "13px",
                                  fontWeight: "500",
                                  color: "#ffffff",
                                  marginBottom: "2px",
                                }}
                              >
                                {project.projectName}
                              </p>
                              <p style={{ fontSize: "11px", color: "#71717a" }}>
                                {project.videoPath}
                              </p>
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <button
                              onClick={() => navigate(`/workspace/${project.projectId}`)}
                              style={{
                                padding: "4px 12px",
                                fontSize: "12px",
                                borderRadius: "6px",
                                backgroundColor: "rgba(59, 130, 246, 0.1)",
                                color: "#3b82f6",
                                border: "1px solid #3b82f6",
                                cursor: "pointer",
                              }}
                            >
                              编辑
                            </button>
                            <button
                              onClick={() =>
                                handleRemoveProjectFromGroup(selectedGroup, project.projectId)
                              }
                              style={{
                                background: "none",
                                border: "none",
                                fontSize: "16px",
                                color: "#71717a",
                                cursor: "pointer",
                                opacity: 0.6,
                                transition: "opacity 0.2s",
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ ...panelStyle, textAlign: "center" as const }}>
                  <p style={{ fontSize: "14px", color: "#a1a1aa" }}>选择一个项目组查看详情</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {showCreateModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 50,
          }}
        >
          <div
            style={{
              backgroundColor: "rgba(255,255,255,0.72)",
              borderRadius: "16px",
              padding: "24px",
              width: "100%",
              maxWidth: "400px",
              border: "1px solid rgba(0,0,0,0.06)",
            }}
          >
            <h3
              style={{
                fontSize: "16px",
                fontWeight: "600",
                color: "#ffffff",
                marginBottom: "16px",
              }}
            >
              新建项目组
            </h3>
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="项目组名称（如：第一季、基础课程）"
              style={{
                width: "100%",
                padding: "10px 12px",
                backgroundColor: "rgba(243,244,246,0.8)",
                border: "1px solid rgba(0,0,0,0.08)",
                borderRadius: "8px",
                color: "#ffffff",
                fontSize: "13px",
                outline: "none",
                marginBottom: "16px",
              }}
              autoFocus
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                onClick={() => {
                  setNewGroupName("");
                  setShowCreateModal(false);
                }}
                style={{
                  ...buttonSecondaryStyle,
                  padding: "8px 16px",
                }}
              >
                取消
              </button>
              <button
                onClick={handleCreateGroup}
                disabled={!newGroupName.trim()}
                style={{
                  ...buttonPrimaryStyle,
                  padding: "8px 16px",
                  opacity: !newGroupName.trim() ? 0.5 : 1,
                }}
              >
                创建
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

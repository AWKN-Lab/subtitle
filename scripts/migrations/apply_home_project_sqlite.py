from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOME = ROOT / "subtitle-tool-v2" / "src" / "pages" / "Home.tsx"


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f"expected one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def main() -> None:
    text = HOME.read_text(encoding="utf-8").replace("\r\n", "\n")
    text = replace_once(
        text,
        '''import { FEATURE_FLAGS, PRODUCT } from "../config/product";
''',
        '''import { FEATURE_FLAGS, PRODUCT } from "../config/product";
import {
  createProject,
  deleteProject,
  listProjects,
  migrateLegacyProjects,
  renameProject,
  type ProjectRecord,
} from "../services/projectService";
''',
        "Project service imports",
    )
    text = replace_once(
        text,
        '''      createdAt: number;
      status: "processing" | "completed";
''',
        '''      createdAt: number;
      status: "processing" | "completed";
      currentRevisionId: string;
''',
        "task revision field",
    )

    old_load = '''  useEffect(() => {
    try {
      const tasks = JSON.parse(localStorage.getItem("recentTasks") || "[]");
      setRecentTasks(tasks);
    } catch (e) {
      console.error("[Home] 解析最近任务失败:", e);
      localStorage.removeItem("recentTasks");
      setRecentTasks([]);
    }
  }, []);
'''
    new_load = '''  const projectToTask = (project: ProjectRecord) => ({
    id: project.project_id,
    videoName: project.name || project.media_name || "未命名项目",
    sourceVideoPath: project.media_path || "",
    createdAt: Math.round(project.updated_at * 1000),
    status: "completed" as const,
    currentRevisionId: project.current_revision_id,
  });

  const reloadProjects = async () => {
    await migrateLegacyProjects();
    const projects = await listProjects(500);
    setRecentTasks(projects.map(projectToTask));
  };

  useEffect(() => {
    void reloadProjects().catch((error) => {
      console.error("[Home] 加载 SQLite 项目失败:", error);
      setRecentTasks([]);
    });
  }, []);
'''
    text = replace_once(text, old_load, new_load, "project list loading")

    old_delete = '''    const newTasks = recentTasks.filter((t) => !selectedTasks.has(t.id));
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
    setSelectedTasks(new Set());
    setIsDeleteMode(false);
'''
    new_delete = '''    const targets = recentTasks.filter((task) => selectedTasks.has(task.id));
    await Promise.all(
      targets.map((task) => deleteProject(task.id, task.currentRevisionId)),
    );
    setRecentTasks((tasks) => tasks.filter((task) => !selectedTasks.has(task.id)));
    setSelectedTasks(new Set());
    setIsDeleteMode(false);
'''
    text = replace_once(text, old_delete, new_delete, "selected project delete")

    old_delete_files = '''    Array.from(selectedTasks).forEach((id) => localStorage.removeItem(`project_${id}`));
    const newTasks = recentTasks.filter((t) => !selectedTasks.has(t.id));
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
    setSelectedTasks(new Set());
    setIsDeleteMode(false);
'''
    new_delete_files = '''    const targets = recentTasks.filter((task) => selectedTasks.has(task.id));
    await Promise.all(
      targets.map((task) => deleteProject(task.id, task.currentRevisionId)),
    );
    setRecentTasks((tasks) => tasks.filter((task) => !selectedTasks.has(task.id)));
    setSelectedTasks(new Set());
    setIsDeleteMode(false);
'''
    text = replace_once(text, old_delete_files, new_delete_files, "project and data delete")

    old_rename = '''  const handleConfirmRename = (taskId: string) => {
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
'''
    new_rename = '''  const handleConfirmRename = async (taskId: string) => {
    const nextName = editingName.trim();
    if (!nextName) {
      setEditingTaskId(null);
      return;
    }
    const task = recentTasks.find((item) => item.id === taskId);
    if (!task) return;
    try {
      const renamed = await renameProject(taskId, task.currentRevisionId, nextName);
      setRecentTasks((tasks) =>
        tasks.map((item) =>
          item.id === taskId
            ? { ...item, videoName: renamed.name, currentRevisionId: renamed.current_revision_id }
            : item,
        ),
      );
    } catch (error) {
      console.error("[Home] 项目重命名失败:", error);
      alert("项目已被其他窗口更新，请刷新后重试");
    } finally {
      setEditingTaskId(null);
      setEditingName("");
    }
  };
'''
    text = replace_once(text, old_rename, new_rename, "project rename")

    old_single_delete = '''    localStorage.removeItem(`project_${taskId}`);
    const newTasks = recentTasks.filter((t) => t.id !== taskId);
    localStorage.setItem("recentTasks", JSON.stringify(newTasks));
    setRecentTasks(newTasks);
'''
    new_single_delete = '''    try {
      await deleteProject(taskId, task.currentRevisionId);
      setRecentTasks((tasks) => tasks.filter((item) => item.id !== taskId));
    } catch (error) {
      console.error("[Home] 删除项目失败:", error);
      alert("项目已被其他窗口更新，请刷新后重试");
    }
'''
    text = replace_once(text, old_single_delete, new_single_delete, "single project delete")

    old_douyin = '''  const handleDouyinVideoImported = (videoPath: string, videoName: string) => {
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
'''
    new_douyin = '''  const handleDouyinVideoImported = async (videoPath: string, videoName: string) => {
    sessionStorage.setItem("sourceVideoPath", videoPath);
    sessionStorage.setItem("currentVideoName", videoName);
    const taskId = crypto.randomUUID();
    const previewUrl = isTauri ? getAudioUrl(videoPath) : `file:///${videoPath.replace(/\\/g, "/")}`;
    const project = await createProject({
      projectId: taskId,
      name: videoName,
      mediaPath: videoPath,
      mediaName: videoName,
      metadata: {
        workspace: {
          sourceVideoPath: videoPath,
          videoName,
          videoUrl: previewUrl,
          transcriptStatus: "idle",
          translationStatus: "idle",
          targetLanguage: "zh",
        },
      },
    });
    setRecentTasks((tasks) => [projectToTask(project), ...tasks].slice(0, 500));
    navigate(`/workspace/${taskId}`, {
      state: { sourceVideoPath: videoPath, videoName, previewUrl, taskId, isNewImport: true },
    });
  };
'''
    text = replace_once(text, old_douyin, new_douyin, "Douyin project creation")

    old_import = '''      const taskId = Date.now().toString();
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
'''
    new_import = '''      const taskId = crypto.randomUUID();
      const project = await createProject({
        projectId: taskId,
        name: fileName,
        mediaPath: sourceVideoPath,
        mediaName: fileName,
        metadata: {
          workspace: {
            sourceVideoPath,
            videoName: fileName,
            videoUrl: previewUrl,
            transcriptStatus: "idle",
            translationStatus: "idle",
            targetLanguage: "zh",
          },
        },
      });
      setRecentTasks((tasks) => [projectToTask(project), ...tasks].slice(0, 500));
      navigate(`/workspace/${taskId}`, {
'''
    text = replace_once(text, old_import, new_import, "video project creation")

    old_project_data = '''    const projectDataStr = localStorage.getItem(`project_${task.id}`);
    let projectData = undefined;
    try {
      projectData = projectDataStr ? JSON.parse(projectDataStr) : undefined;
    } catch {
      localStorage.removeItem(`project_${task.id}`);
    }
    navigate(`/workspace/${task.id}`, {
'''
    new_project_data = '''    navigate(`/workspace/${task.id}`, {
'''
    text = replace_once(text, old_project_data, new_project_data, "local project payload removal")
    text = replace_once(
        text,
        '''        taskId: task.id,
        projectData,
        isNewImport: false,
''',
        '''        taskId: task.id,
        isNewImport: false,
''',
        "navigation project data removal",
    )

    for forbidden in (
        'localStorage.setItem("recentTasks"',
        'localStorage.setItem(`project_',
        'localStorage.removeItem(`project_',
        'localStorage.getItem(`project_',
    ):
        if forbidden in text:
            raise AssertionError(f"Home still writes legacy project storage: {forbidden}")
    HOME.write_text(text, encoding="utf-8", newline="\n")
    print("Home SQLite project migration applied")


if __name__ == "__main__":
    main()

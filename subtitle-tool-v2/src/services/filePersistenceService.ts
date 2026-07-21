import { isTauri, invokeCommand } from "../bridge";
import type { SubtitleSegment } from "../types";

export interface ProjectFileData {
  projectId: string;
  videoName: string;
  videoUrl: string;
  sourceVideoPath?: string;
  audioPath?: string;
  subtitles: SubtitleSegment[];
  transcriptStatus: string;
  translationStatus: string;
  targetLanguage: string;
  subtitleStyle: any;
  logoOverlay: any;
  savedAt: string;
}

const STORAGE_KEY_PREFIX = "subtitle-tool-project-";
const PROJECT_LIST_KEY = "subtitle-tool-project-list";

function getStorageKey(projectId: string): string {
  return `${STORAGE_KEY_PREFIX}${projectId}`;
}

export const filePersistenceService = {
  async saveProject(projectData: ProjectFileData, videoPath: string): Promise<string> {
    if (isTauri) {
      try {
        const jsonStr = JSON.stringify(projectData, null, 2);
        const result = await invokeCommand<string>("save_project_to_file", {
          projectId: projectData.projectId,
          videoPath,
          projectData: jsonStr,
        });
        console.log("[FilePersistence] 项目已保存到文件系统:", result);
        return result;
      } catch (error) {
        console.error("[FilePersistence] 保存项目到文件系统失败:", error);
        throw error;
      }
    }

    try {
      const key = getStorageKey(projectData.projectId);
      localStorage.setItem(key, JSON.stringify(projectData));

      const list = this.getLocalProjectList();
      if (!list.includes(projectData.projectId)) {
        list.push(projectData.projectId);
        localStorage.setItem(PROJECT_LIST_KEY, JSON.stringify(list));
      }

      console.log("[FilePersistence] 项目已保存到 localStorage:", projectData.projectId);
      return key;
    } catch (error) {
      console.error("[FilePersistence] 保存项目到 localStorage 失败:", error);
      throw error;
    }
  },

  async loadProject(projectId: string, videoPath: string): Promise<ProjectFileData | null> {
    if (isTauri) {
      try {
        const result = await invokeCommand<string>("load_project_from_file", {
          projectId,
          videoPath,
        });
        const data = JSON.parse(result) as ProjectFileData;
        console.log("[FilePersistence] 项目已从文件系统加载:", projectId);
        return data;
      } catch {
        console.log("[FilePersistence] 项目文件不存在:", projectId);
        return null;
      }
    }

    try {
      const key = getStorageKey(projectId);
      const stored = localStorage.getItem(key);
      if (!stored) {
        console.log("[FilePersistence] 项目不存在于 localStorage:", projectId);
        return null;
      }
      const data = JSON.parse(stored) as ProjectFileData;
      console.log("[FilePersistence] 项目已从 localStorage 加载:", projectId);
      return data;
    } catch {
      console.log("[FilePersistence] 项目不存在:", projectId);
      return null;
    }
  },

  async listProjects(videoPath: string): Promise<string[]> {
    if (isTauri) {
      try {
        const result = await invokeCommand<string[]>("list_saved_projects", {
          videoPath,
        });
        console.log("[FilePersistence] 找到", result.length, "个项目");
        return result;
      } catch (error) {
        console.error("[FilePersistence] 列出项目失败:", error);
        return [];
      }
    }

    const list = this.getLocalProjectList();
    console.log("[FilePersistence] 找到", list.length, "个项目 (localStorage)");
    return list;
  },

  isTauriAvailable(): boolean {
    return isTauri;
  },

  getLocalProjectList(): string[] {
    try {
      const stored = localStorage.getItem(PROJECT_LIST_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  },
};

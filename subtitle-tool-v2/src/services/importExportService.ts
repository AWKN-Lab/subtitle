/**
 * 项目导入导出服务
 * 支持项目包导入导出，使用 JSON 格式
 */

import dbService from "./dbService";
import { Project, Template, SubtitleSegment } from "../types";

export interface ProjectExport {
  version: "1.0";
  exportAt: string;
  exportedBy: string;
  project: {
    projectId: string;
    projectName: string;
    videoName: string;
    duration: number;
    subtitles: SubtitleSegment[];
    templateId?: string;
    settings: {
      targetLanguage: string;
    };
  };
  template?: Template;
}

export interface ExportResult {
  success: boolean;
  fileName: string;
  fileSize?: number;
  error?: string;
}

export interface ImportResult {
  success: boolean;
  project?: Project;
  template?: Template;
  warnings: string[];
  error?: string;
}

class ImportExportService {
  async exportProject(
    projectId: string,
    options: {
      includeVideo?: boolean;
      includeTemplate?: boolean;
      exportedBy?: string;
    } = {},
  ): Promise<ExportResult> {
    const { includeTemplate = false, exportedBy = "anonymous" } = options;

    try {
      const project = await dbService.getProject(projectId);
      if (!project) {
        return { success: false, fileName: "", error: "项目不存在" };
      }

      let template: Template | undefined;
      if (includeTemplate && project.templateId) {
        template = (await dbService.getTemplate(project.templateId)) || undefined;
      }

      const exportData: ProjectExport = {
        version: "1.0",
        exportAt: new Date().toISOString(),
        exportedBy,
        project: {
          projectId: project.projectId,
          projectName: project.projectName,
          videoName: project.videoPath,
          duration: project.duration || 0,
          subtitles: project.subtitles,
          templateId: project.templateId,
          settings: {
            targetLanguage: project.targetLanguage || "en",
          },
        },
        template,
      };

      const jsonContent = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonContent], { type: "application/json" });

      const fileName = `${project.projectName.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "_")}_${Date.now()}.subtitle-project`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      console.log("[ImportExport] 项目导出成功:", fileName);

      return {
        success: true,
        fileName,
        fileSize: blob.size,
      };
    } catch (error: unknown) {
      console.error("[ImportExport] 项目导出失败:", error);
      return {
        success: false,
        fileName: "",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async importProject(file: File): Promise<ImportResult> {
    const warnings: string[] = [];

    try {
      const content = await file.text();
      const data = JSON.parse(content) as ProjectExport;

      if (!data.version || !data.project) {
        return { success: false, warnings: [], error: "无效的项目文件格式" };
      }

      if (data.version !== "1.0") {
        warnings.push(`文件版本为 ${data.version}，可能存在兼容性问题`);
      }

      if (data.template) {
        const existingTemplates = await dbService.getAllTemplates();
        const existingTemplate = existingTemplates.find(
          (t) => t.templateId === data.template!.templateId,
        );

        if (existingTemplate) {
          warnings.push("模板已存在，将创建新版本");
          data.template.templateId = `tmpl-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        }

        await dbService.addTemplate(data.template);
        console.log("[ImportExport] 模板导入成功:", data.template.templateId);
      }

      const projectData = data.project;

      const existingProjects = await dbService.getAllProjects();
      const existingProject = existingProjects.find((p) => p.projectId === projectData.projectId);

      if (existingProject) {
        warnings.push("项目 ID 冲突，将创建新项目");
        projectData.projectId = `proj-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      }

      const project: Project = {
        projectId: projectData.projectId,
        projectName: projectData.projectName,
        videoPath: projectData.videoName,
        duration: projectData.duration,
        subtitles: projectData.subtitles,
        templateId: data.template?.templateId || projectData.templateId,
        targetLanguage: projectData.settings.targetLanguage,
        transcriptStatus: projectData.subtitles.length > 0 ? "done" : "idle",
        translationStatus: projectData.subtitles.some((s) => s.translatedText) ? "done" : "idle",
        exportStatus: "idle",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await dbService.addProject(project);
      console.log("[ImportExport] 项目导入成功:", project.projectId);

      return {
        success: true,
        project,
        template: data.template,
        warnings,
      };
    } catch (error: unknown) {
      console.error("[ImportExport] 项目导入失败:", error);
      return {
        success: false,
        warnings: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async exportProjectGroup(groupId: string): Promise<ExportResult> {
    try {
      const group = await dbService.getProjectGroup(groupId);
      if (!group) {
        return { success: false, fileName: "", error: "项目组不存在" };
      }

      const projects = await dbService.getProjectsByGroup(groupId);

      const exportData = {
        version: "1.0",
        exportAt: new Date().toISOString(),
        type: "project-group",
        group: {
          groupId: group.groupId,
          groupName: group.groupName,
          projectCount: projects.length,
        },
        projects: projects.map((p) => ({
          projectId: p.projectId,
          projectName: p.projectName,
          videoName: p.videoPath,
          duration: p.duration,
          subtitles: p.subtitles,
          templateId: p.templateId,
        })),
        templates: [] as Template[],
      };

      const groupTemplates = await Promise.all(
        projects.filter((p) => p.templateId).map((p) => dbService.getTemplate(p.templateId!)),
      );
      exportData.templates = groupTemplates.filter((t): t is Template => t !== undefined);

      const jsonContent = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonContent], { type: "application/json" });

      const fileName = `${group.groupName.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "_")}_${Date.now()}.subtitle-project`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      console.log("[ImportExport] 项目组导出成功:", fileName);

      return {
        success: true,
        fileName,
        fileSize: blob.size,
      };
    } catch (error: unknown) {
      console.error("[ImportExport] 项目组导出失败:", error);
      return {
        success: false,
        fileName: "",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  validateExportFile(file: File): Promise<{ valid: boolean; error?: string }> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const content = e.target?.result as string;
          const data = JSON.parse(content);

          if (!data.version || !data.project) {
            resolve({ valid: false, error: "无效的项目文件格式" });
            return;
          }

          resolve({ valid: true });
        } catch {
          resolve({ valid: false, error: "无法解析 JSON 文件" });
        }
      };
      reader.onerror = () => resolve({ valid: false, error: "文件读取失败" });
      reader.readAsText(file);
    });
  }
}

export default new ImportExportService();

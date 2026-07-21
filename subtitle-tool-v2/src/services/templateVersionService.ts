/**
 * 模板版本管理服务
 * 支持模板版本控制，模板更新不影响已完成的视频
 */

import dbService from "./dbService";
import { Template, SubtitleRegion, MaskStyle, SubtitleStyle } from "../types";

export interface TemplateVersion extends Template {
  version: number;
  parentTemplateId?: string;
  changeLog?: string;
}

class TemplateVersionService {
  async createTemplate(params: {
    templateName: string;
    projectGroupKey?: string;
    subtitleRegion: SubtitleRegion;
    maskStyle: MaskStyle;
    subtitleStyle: SubtitleStyle;
    changeLog?: string;
  }): Promise<TemplateVersion> {
    const existingTemplates = await this.getAllTemplates();

    const template: TemplateVersion = {
      templateId: `tmpl-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      templateName: params.templateName,
      projectGroupKey: params.projectGroupKey,
      subtitleRegion: params.subtitleRegion,
      maskStyle: params.maskStyle,
      subtitleStyle: params.subtitleStyle,
      version: existingTemplates.length + 1,
      changeLog: params.changeLog || "初始版本",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dbService.addTemplate(template);
    console.log("[TemplateService] 模板创建成功:", template.templateId, "v" + template.version);

    return template;
  }

  async updateTemplate(
    templateId: string,
    updates: Partial<Omit<Template, "templateId" | "createdAt" | "version">>,
    changeLog?: string,
  ): Promise<TemplateVersion> {
    const oldTemplate = await this.getTemplate(templateId);
    if (!oldTemplate) {
      throw new Error(`模板不存在: ${templateId}`);
    }

    const newTemplate: TemplateVersion = {
      ...oldTemplate,
      ...updates,
      parentTemplateId: oldTemplate.templateId,
      version: oldTemplate.version + 1,
      changeLog: changeLog || `更新于 ${new Date().toLocaleString()}`,
      updatedAt: new Date().toISOString(),
    };

    delete (newTemplate as any).templateId;
    const newId = `tmpl-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const finalTemplate: TemplateVersion = {
      ...newTemplate,
      templateId: newId,
      createdAt: new Date().toISOString(),
    } as TemplateVersion;

    await dbService.addTemplate(finalTemplate);
    console.log(
      "[TemplateService] 模板更新成功:",
      oldTemplate.templateId,
      "->",
      finalTemplate.templateId,
      "v" + finalTemplate.version,
    );

    return finalTemplate;
  }

  async getTemplate(templateId: string): Promise<TemplateVersion | undefined> {
    const template = await dbService.getTemplate(templateId);
    return template as TemplateVersion | undefined;
  }

  async getAllTemplates(): Promise<TemplateVersion[]> {
    const templates = await dbService.getAllTemplates();
    return templates as TemplateVersion[];
  }

  async getLatestVersion(templateName: string): Promise<TemplateVersion | undefined> {
    const templates = await this.getAllTemplates();
    const sameNameTemplates = templates
      .filter((t) => t.templateName === templateName)
      .sort((a, b) => b.version - a.version);

    return sameNameTemplates[0];
  }

  async getVersionHistory(templateId: string): Promise<TemplateVersion[]> {
    const template = await this.getTemplate(templateId);
    if (!template) {
      return [];
    }

    const allTemplates = await this.getAllTemplates();

    const history: TemplateVersion[] = [template];
    let currentParentId = template.parentTemplateId;

    while (currentParentId) {
      const parent = allTemplates.find((t) => t.templateId === currentParentId);
      if (parent) {
        history.unshift(parent);
        currentParentId = (parent as TemplateVersion).parentTemplateId;
      } else {
        break;
      }
    }

    return history.sort((a, b) => a.version - b.version);
  }

  async compareVersions(
    templateId1: string,
    templateId2: string,
  ): Promise<{
    added: string[];
    removed: string[];
    changed: Array<{ field: string; oldValue: unknown; newValue: unknown }>;
  }> {
    const template1 = await this.getTemplate(templateId1);
    const template2 = await this.getTemplate(templateId2);

    if (!template1 || !template2) {
      throw new Error("模板不存在");
    }

    const changes = {
      added: [] as string[],
      removed: [] as string[],
      changed: [] as Array<{ field: string; oldValue: unknown; newValue: unknown }>,
    };

    const fieldsToCompare: (keyof Template)[] = ["subtitleRegion", "maskStyle", "subtitleStyle"];

    for (const field of fieldsToCompare) {
      const val1 = JSON.stringify(template1[field]);
      const val2 = JSON.stringify(template2[field]);

      if (val1 !== val2) {
        changes.changed.push({
          field,
          oldValue: template1[field],
          newValue: template2[field],
        });
      }
    }

    return changes;
  }

  async deleteTemplate(templateId: string): Promise<void> {
    const history = await this.getVersionHistory(templateId);

    for (const version of history) {
      await dbService.deleteTemplate(version.templateId);
    }

    console.log("[TemplateService] 模板及其历史版本已删除:", templateId);
  }

  async forkTemplate(templateId: string, newTemplateName: string): Promise<TemplateVersion> {
    const template = await this.getTemplate(templateId);
    if (!template) {
      throw new Error(`模板不存在: ${templateId}`);
    }

    return this.createTemplate({
      templateName: newTemplateName,
      projectGroupKey: template.projectGroupKey,
      subtitleRegion: template.subtitleRegion,
      maskStyle: template.maskStyle,
      subtitleStyle: template.subtitleStyle,
      changeLog: `从 ${template.templateName} v${template.version} 分叉`,
    });
  }

  async applyTemplateToProject(
    templateId: string,
    projectId: string,
  ): Promise<{ templateId: string; templateVersion: number }> {
    const template = await this.getTemplate(templateId);
    if (!template) {
      throw new Error(`模板不存在: ${templateId}`);
    }

    console.log(
      "[TemplateService] 项目应用模板:",
      projectId,
      "<-",
      template.templateId,
      "v" + template.version,
    );

    return {
      templateId: template.templateId,
      templateVersion: template.version,
    };
  }

  formatTemplateSummary(template: TemplateVersion): string {
    const { width, height, x, y } = template.subtitleRegion;
    return `${template.templateName} v${template.version} | 区域: ${width}×${height} @ (${x}, ${y}) | 遮挡: ${template.maskStyle.color}`;
  }
}

export default new TemplateVersionService();

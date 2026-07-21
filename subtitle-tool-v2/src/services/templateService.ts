/**
 * 模板服务
 * 负责模板的创建、读取、更新、删除和项目绑定
 */

import { Template, SubtitleRegion, MaskStyle, SubtitleStyle } from "../types";

const TEMPLATES_KEY = "subtitle_tool_templates";
const CURRENT_TEMPLATE_KEY = "subtitle_tool_current_template";

class TemplateService {
  /**
   * 创建新模板
   */
  createTemplate(params: {
    templateName: string;
    projectGroupKey?: string;
    subtitleRegion: SubtitleRegion;
    maskStyle: MaskStyle;
    subtitleStyle: SubtitleStyle;
  }): Template {
    const template: Template = {
      templateId: `tmpl-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      templateName: params.templateName,
      projectGroupKey: params.projectGroupKey,
      subtitleRegion: params.subtitleRegion,
      maskStyle: params.maskStyle,
      subtitleStyle: params.subtitleStyle,
      exportPreset: {
        format: "srt",
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 保存到本地存储
    const templates = this.getAllTemplates();
    templates.push(template);
    this.saveTemplates(templates);

    return template;
  }

  /**
   * 获取所有模板
   */
  getAllTemplates(): Template[] {
    const stored = localStorage.getItem(TEMPLATES_KEY);
    if (!stored) return [];
    try {
      return JSON.parse(stored);
    } catch {
      return [];
    }
  }

  /**
   * 根据 ID 获取模板
   */
  getTemplateById(templateId: string): Template | null {
    const templates = this.getAllTemplates();
    return templates.find((t) => t.templateId === templateId) || null;
  }

  /**
   * 更新模板
   */
  updateTemplate(templateId: string, updates: Partial<Template>): Template | null {
    const templates = this.getAllTemplates();
    const index = templates.findIndex((t) => t.templateId === templateId);

    if (index === -1) return null;

    templates[index] = {
      ...templates[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    this.saveTemplates(templates);
    return templates[index];
  }

  /**
   * 删除模板
   */
  deleteTemplate(templateId: string): boolean {
    const templates = this.getAllTemplates();
    const filtered = templates.filter((t) => t.templateId !== templateId);

    if (filtered.length === templates.length) return false;

    this.saveTemplates(filtered);
    return true;
  }

  /**
   * 保存模板列表到本地存储
   */
  private saveTemplates(templates: Template[]): void {
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templates));
  }

  /**
   * 获取项目的当前模板
   */
  getCurrentTemplate(): Template | null {
    const stored = localStorage.getItem(CURRENT_TEMPLATE_KEY);
    if (!stored) return null;
    try {
      return JSON.parse(stored);
    } catch {
      return null;
    }
  }

  /**
   * 设置项目的当前模板
   */
  setCurrentTemplate(template: Template | null): void {
    if (template) {
      localStorage.setItem(CURRENT_TEMPLATE_KEY, JSON.stringify(template));
    } else {
      localStorage.removeItem(CURRENT_TEMPLATE_KEY);
    }
  }

  /**
   * 根据项目组获取模板列表
   */
  getTemplatesByProjectGroup(projectGroupKey: string): Template[] {
    const templates = this.getAllTemplates();
    return templates.filter((t) => t.projectGroupKey === projectGroupKey);
  }

  /**
   * 获取默认字幕区域（屏幕底部 80% 宽度，10% 高度）
   */
  getDefaultSubtitleRegion(videoWidth: number, videoHeight: number): SubtitleRegion {
    return {
      x: Math.round(videoWidth * 0.1),
      y: Math.round(videoHeight * 0.85),
      width: Math.round(videoWidth * 0.8),
      height: Math.round(videoHeight * 0.1),
    };
  }

  /**
   * 获取默认遮挡样式
   */
  getDefaultMaskStyle(): MaskStyle {
    return {
      mode: "solid",
      color: "#000000",
      opacity: 0.8,
    };
  }

  /**
   * 获取默认字幕样式
   */
  getDefaultSubtitleStyle(): SubtitleStyle {
    return {
      fontSize: 24,
      color: "#FFFFFF",
      lineMode: "single",
      positionOffsetY: 0,
      width: 85,
    };
  }
}

export default new TemplateService();

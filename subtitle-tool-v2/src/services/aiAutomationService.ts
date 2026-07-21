/**
 * AI自动化服务
 * 提供自然语言指令解析、工作流执行、任务监控
 */

import { servicesConfig } from "../config/services";

const AUTOMATION_API_URL = servicesConfig.ttsUrl;

export interface AutomationTask {
  task_id: string;
  instruction: string;
  status: "pending" | "running" | "paused" | "completed" | "failed" | "retrying";
  progress: number;
  current_step: number;
  total_steps: number;
  current_step_name: string;
  result?: Record<string, any>;
  error_message: string;
  created_at: number;
  started_at?: number;
  completed_at?: number;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
}

export interface ParsedInstruction {
  type: string;
  params: Record<string, any>;
  confidence: number;
}

class AIAutomationService {
  private abortControllers: Map<string, AbortController> = new Map();

  /**
   * 创建并注册 AbortController
   */
  private createAbortController(id: string): AbortController {
    this.cancelRequest(id);
    const controller = new AbortController();
    this.abortControllers.set(id, controller);
    return controller;
  }

  /**
   * 取消请求
   */
  cancelRequest(id: string): void {
    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(id);
    }
  }

  /**
   * 解析自然语言指令
   */
  async parseInstruction(
    instruction: string,
    videoPath?: string,
  ): Promise<{
    success: boolean;
    parsed: ParsedInstruction;
    suggested_workflow: Array<{ step: string; action: string; params: Record<string, unknown> }>;
  }> {
    const controller = this.createAbortController("parseInstruction");
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/parse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ instruction, video_path: videoPath }),
    });
    this.abortControllers.delete("parseInstruction");

    if (!response.ok) {
      throw new Error(`解析指令失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 执行自动化任务
   */
  async executeAutomation(
    instruction: string,
    videoPath: string,
    context?: Record<string, any>,
  ): Promise<{
    success: boolean;
    task_id: string;
  }> {
    const controller = this.createAbortController("executeAutomation");
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ instruction, video_path: videoPath, context }),
    });
    this.abortControllers.delete("executeAutomation");

    if (!response.ok) {
      throw new Error(`执行自动化失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 执行预置工作流
   */
  async executeWorkflow(
    workflowId: string,
    videoPaths: string[],
    params?: Record<string, any>,
  ): Promise<{ success: boolean; task_id: string }> {
    const controller = this.createAbortController("executeWorkflow");
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/workflow`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ workflow_id: workflowId, video_paths: videoPaths, params }),
    });
    this.abortControllers.delete("executeWorkflow");

    if (!response.ok) {
      throw new Error(`执行工作流失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 获取工作流模板列表
   */
  async getWorkflowTemplates(): Promise<{ success: boolean; templates: WorkflowTemplate[] }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/templates`);
    if (!response.ok) {
      throw new Error(`获取模板失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 获取任务状态
   */
  async getTaskStatus(taskId: string): Promise<{ success: boolean; task: AutomationTask }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/task/${taskId}`);
    if (!response.ok) {
      throw new Error(`获取任务状态失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 获取所有任务
   */
  async getAllTasks(): Promise<{ success: boolean; tasks: AutomationTask[] }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/tasks`);
    if (!response.ok) {
      throw new Error(`获取任务列表失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 暂停任务
   */
  async pauseTask(taskId: string): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/task/${taskId}/pause`, {
      method: "POST",
    });
    if (!response.ok) {
      throw new Error(`暂停任务失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 恢复任务
   */
  async resumeTask(taskId: string): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/task/${taskId}/resume`, {
      method: "POST",
    });
    if (!response.ok) {
      throw new Error(`恢复任务失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 取消任务
   */
  async cancelTask(taskId: string): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/task/${taskId}/cancel`, {
      method: "POST",
    });
    if (!response.ok) {
      throw new Error(`取消任务失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 获取任务报告
   */
  async getTaskReport(
    taskId: string,
  ): Promise<{
    success: boolean;
    report: { summary: string; details: Record<string, unknown>; [key: string]: unknown };
  }> {
    const response = await fetch(`${AUTOMATION_API_URL}/ai/automation/task/${taskId}/report`);
    if (!response.ok) {
      throw new Error(`获取任务报告失败: ${response.statusText}`);
    }
    return response.json();
  }

  /**
   * 轮询任务状态（直到完成或失败）
   */
  async pollTaskStatus(
    taskId: string,
    onProgress?: (task: AutomationTask) => void,
    intervalMs: number = 1000,
  ): Promise<AutomationTask> {
    return new Promise((resolve, reject) => {
      const poll = async () => {
        try {
          const { task } = await this.getTaskStatus(taskId);
          onProgress?.(task);

          if (task.status === "completed" || task.status === "failed") {
            resolve(task);
          } else {
            setTimeout(poll, intervalMs);
          }
        } catch (error) {
          reject(error);
        }
      };
      poll();
    });
  }
}

export const aiAutomationService = new AIAutomationService();

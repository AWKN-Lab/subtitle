/**
 * 任务队列服务 - 支持断点续传
 * 提供批量任务的暂停、恢复、取消功能
 */

import dbService, { BatchTask } from "./dbService";

export type TaskType = "transcribe" | "translate" | "export";
export type TaskStatus = "pending" | "processing" | "paused" | "completed" | "failed";

export interface TaskProgress {
  current: number;
  total: number;
  currentItemId?: string;
  message?: string;
}

export interface TaskItem {
  id: string;
  name: string;
  data: any;
  status: "pending" | "processing" | "completed" | "failed";
  error?: string;
  result?: any;
}

class TaskQueueService {
  private currentTask: BatchTask | null = null;
  private taskItems: Map<string, TaskItem> = new Map();
  private pauseFlag: boolean = false;
  private abortFlag: boolean = false;
  private progressCallback?: (progress: TaskProgress) => void;

  async createTask(taskName: string, type: TaskType, items: TaskItem[]): Promise<BatchTask> {
    const task: BatchTask = {
      taskId: `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      taskName,
      type,
      status: "pending",
      totalItems: items.length,
      processedItems: [],
      failedItems: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dbService.addTask(task);
    items.forEach((item) => this.taskItems.set(item.id, item));

    console.log("[TaskQueue] 任务创建成功:", task.taskId);
    return task;
  }

  async startTask(
    taskId: string,
    options: {
      onProgress?: (progress: TaskProgress) => void;
      onComplete?: (task: BatchTask) => void;
      executeItem?: (item: TaskItem) => Promise<any>;
    },
  ): Promise<void> {
    const { onProgress, onComplete, executeItem } = options;

    this.progressCallback = onProgress;

    const task = await dbService.getTask(taskId);
    if (!task) {
      throw new Error(`任务不存在: ${taskId}`);
    }

    this.currentTask = task;
    this.pauseFlag = false;
    this.abortFlag = false;

    task.status = "processing";
    task.updatedAt = new Date().toISOString();
    await dbService.updateTask(task);

    console.log("[TaskQueue] 任务开始执行:", taskId);

    try {
      if (task.type === "translate") {
        await this.processTranslateTask(task, executeItem!);
      } else if (task.type === "transcribe") {
        await this.processTranscribeTask(task, executeItem!);
      } else if (task.type === "export") {
        await this.processExportTask(task, executeItem!);
      }

      if (!this.abortFlag) {
        task.status = "completed";
        console.log("[TaskQueue] 任务完成:", taskId);
      }
    } catch (error) {
      console.error("[TaskQueue] 任务执行失败:", error);
      task.status = "failed";
    }

    task.updatedAt = new Date().toISOString();
    await dbService.updateTask(task);
    this.currentTask = null;

    if (onComplete) {
      onComplete(task);
    }
  }

  private async processTranslateTask(
    task: BatchTask,
    executeItem: (item: TaskItem) => Promise<any>,
  ): Promise<void> {
    const pendingItems =
      task.processedItems.length === 0 && task.failedItems.length === 0
        ? Array.from(this.taskItems.values())
        : Array.from(this.taskItems.values()).filter(
            (item) =>
              !task.processedItems.includes(item.id) &&
              !task.failedItems.some((f) => f.id === item.id),
          );

    for (let i = 0; i < pendingItems.length; i++) {
      if (this.abortFlag) break;
      if (this.pauseFlag) {
        await this.waitForResume();
      }

      const item = pendingItems[i];
      task.status = "processing";
      task.updatedAt = new Date().toISOString();

      if (this.progressCallback) {
        this.progressCallback({
          current: task.processedItems.length,
          total: task.totalItems,
          currentItemId: item.id,
          message: `正在处理: ${item.name}`,
        });
      }

      try {
        const result = await executeItem(item);
        task.processedItems.push(item.id);
        item.status = "completed";
        item.result = result;
        console.log(`[TaskQueue] 项目处理成功: ${item.name}`);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        task.failedItems.push({ id: item.id, error: errorMessage });
        item.status = "failed";
        item.error = errorMessage;
        console.error(`[TaskQueue] 项目处理失败: ${item.name}`, error);
      }

      await dbService.updateTask(task);
    }
  }

  private async processTranscribeTask(
    task: BatchTask,
    executeItem: (item: TaskItem) => Promise<any>,
  ): Promise<void> {
    await this.processTranslateTask(task, executeItem);
  }

  private async processExportTask(
    task: BatchTask,
    executeItem: (item: TaskItem) => Promise<any>,
  ): Promise<void> {
    await this.processTranslateTask(task, executeItem);
  }

  async pauseTask(taskId: string): Promise<void> {
    if (!this.currentTask || this.currentTask.taskId !== taskId) {
      throw new Error("任务不在执行中");
    }

    this.pauseFlag = true;
    this.currentTask.status = "paused";
    this.currentTask.updatedAt = new Date().toISOString();
    await dbService.updateTask(this.currentTask);

    console.log("[TaskQueue] 任务已暂停:", taskId);
  }

  async resumeTask(taskId: string): Promise<void> {
    if (!this.currentTask || this.currentTask.taskId !== taskId) {
      throw new Error("任务不在暂停状态");
    }

    this.pauseFlag = false;
    this.currentTask.status = "processing";
    this.currentTask.updatedAt = new Date().toISOString();
    await dbService.updateTask(this.currentTask);

    console.log("[TaskQueue] 任务已恢复:", taskId);
  }

  private waitForResume(): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (!this.pauseFlag) {
          resolve();
        } else {
          setTimeout(check, 100);
        }
      };
      check();
    });
  }

  async cancelTask(taskId: string): Promise<void> {
    if (this.currentTask && this.currentTask.taskId === taskId) {
      this.abortFlag = true;
      this.pauseFlag = false;
    }

    const task = await dbService.getTask(taskId);
    if (task) {
      task.status = "failed";
      task.updatedAt = new Date().toISOString();
      await dbService.updateTask(task);
      console.log("[TaskQueue] 任务已取消:", taskId);
    }
  }

  async retryTask(taskId: string): Promise<void> {
    const task = await dbService.getTask(taskId);
    if (!task) {
      throw new Error(`任务不存在: ${taskId}`);
    }

    task.failedItems = [];
    task.status = "pending";
    task.updatedAt = new Date().toISOString();
    await dbService.updateTask(task);

    console.log("[TaskQueue] 任务已重置，准备重新执行:", taskId);
  }

  async getTask(taskId: string): Promise<BatchTask | undefined> {
    return dbService.getTask(taskId);
  }

  async getAllTasks(): Promise<BatchTask[]> {
    return dbService.getAllTasks();
  }

  async getPendingTasks(): Promise<BatchTask[]> {
    return dbService.getPendingTasks();
  }

  async deleteTask(taskId: string): Promise<void> {
    if (this.currentTask && this.currentTask.taskId === taskId) {
      this.cancelTask(taskId);
    }
    await dbService.deleteTask(taskId);
  }

  async clearCompletedTasks(): Promise<void> {
    const tasks = await dbService.getAllTasks();
    for (const task of tasks) {
      if (task.status === "completed") {
        await dbService.deleteTask(task.taskId);
      }
    }
    console.log("[TaskQueue] 已清除所有已完成任务");
  }

  getTaskProgress(task: BatchTask): TaskProgress {
    return {
      current: task.processedItems.length,
      total: task.totalItems,
      message: `${task.processedItems.length}/${task.totalItems}`,
    };
  }

  formatTaskStatus(task: BatchTask): string {
    const statusMap: Record<TaskStatus, string> = {
      pending: "⏳ 等待中",
      processing: "🔄 处理中",
      paused: "⏸️ 已暂停",
      completed: "✅ 已完成",
      failed: "❌ 失败",
    };
    return statusMap[task.status];
  }
}

export default new TaskQueueService();

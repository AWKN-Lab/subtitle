/**
 * IndexedDB 数据服务
 * 提供本地数据存储能力，支持大数据量存储
 */

import { Project, Template } from "../types";

const DB_NAME = "subtitle-tool-db";
const DB_VERSION = 1;

export interface BatchTask {
  taskId: string;
  taskName: string;
  type: "transcribe" | "translate" | "export";
  status: "pending" | "processing" | "paused" | "completed" | "failed";
  totalItems: number;
  processedItems: string[];
  failedItems: Array<{ id: string; error: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectGroup {
  groupId: string;
  groupName: string;
  projectIds: string[];
  templateId?: string;
  createdAt: string;
  updatedAt: string;
}

class DBService {
  private db: IDBDatabase | null = null;
  private dbReady: Promise<void>;
  private reconnectAttempts = 0;
  private readonly MAX_RECONNECT_ATTEMPTS = 3;

  constructor() {
    this.dbReady = this.initDB();
  }

  private async initDB(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        const error = request.error;
        console.error("[DB] 数据库打开失败:", error);
        // 提供更有用的错误信息
        if (error && error.name === "SecurityError") {
          console.error("[DB] 安全错误：可能由于隐私模式或跨域限制导致");
        }
        reject(error);
      };

      request.onsuccess = () => {
        this.db = request.result;
        this.reconnectAttempts = 0; // 重置重连计数
        console.log("[DB] 数据库初始化成功");

        // 监听数据库连接断开
        this.db.onclose = () => {
          console.warn("[DB] 数据库连接已关闭");
          this.db = null;
          this.scheduleReconnect();
        };

        this.db.onerror = (event) => {
          console.error("[DB] 数据库错误事件:", event);
        };

        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        console.log("[DB] 数据库升级中...");

        if (!db.objectStoreNames.contains("projects")) {
          const projectStore = db.createObjectStore("projects", { keyPath: "projectId" });
          projectStore.createIndex("groupId", "groupId", { unique: false });
          projectStore.createIndex("status", "status", { unique: false });
          projectStore.createIndex("createdAt", "createdAt", { unique: false });
        }

        if (!db.objectStoreNames.contains("templates")) {
          const templateStore = db.createObjectStore("templates", { keyPath: "templateId" });
          templateStore.createIndex("groupId", "groupId", { unique: false });
          templateStore.createIndex("version", "version", { unique: false });
          templateStore.createIndex("updatedAt", "updatedAt", { unique: false });
        }

        if (!db.objectStoreNames.contains("tasks")) {
          const taskStore = db.createObjectStore("tasks", { keyPath: "taskId" });
          taskStore.createIndex("status", "status", { unique: false });
          taskStore.createIndex("createdAt", "createdAt", { unique: false });
        }

        if (!db.objectStoreNames.contains("projectGroups")) {
          const groupStore = db.createObjectStore("projectGroups", { keyPath: "groupId" });
          groupStore.createIndex("createdAt", "createdAt", { unique: false });
        }

        if (!db.objectStoreNames.contains("settings")) {
          db.createObjectStore("settings", { keyPath: "key" });
        }

        console.log("[DB] 数据库升级完成");
      };
    });
  }

  /**
   * 计划重连数据库（用于连接断开时）
   */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.MAX_RECONNECT_ATTEMPTS) {
      console.error("[DB] 达到最大重连次数，无法恢复数据库连接");
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 10000);

    console.log(`[DB] 计划在 ${delay}ms 后尝试重连 (第 ${this.reconnectAttempts} 次)`);

    setTimeout(() => {
      if (!this.db) {
        console.log("[DB] 尝试重新初始化数据库...");
        this.dbReady = this.initDB();
      }
    }, delay);
  }

  /**
   * 强制重新初始化数据库
   */
  async forceReconnect(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.reconnectAttempts = 0;
    this.dbReady = this.initDB();
    await this.dbReady;
    console.log("[DB] 数据库强制重连成功");
  }

  async waitForDB(): Promise<IDBDatabase> {
    await this.dbReady;
    if (!this.db) {
      throw new Error("数据库未初始化，请尝试刷新页面或重启应用");
    }
    return this.db;
  }

  async addProject(project: Project): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects"], "readwrite");
      const store = transaction.objectStore("projects");
      const request = store.add(project);
      request.onsuccess = () => {
        console.log("[DB] 项目添加成功:", project.projectId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async updateProject(project: Project): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects"], "readwrite");
      const store = transaction.objectStore("projects");
      const request = store.put(project);
      request.onsuccess = () => {
        console.log("[DB] 项目更新成功:", project.projectId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getProject(projectId: string): Promise<Project | undefined> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects"], "readonly");
      const store = transaction.objectStore("projects");
      const request = store.get(projectId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllProjects(): Promise<Project[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects"], "readonly");
      const store = transaction.objectStore("projects");
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getProjectsByGroup(groupId: string): Promise<Project[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects"], "readonly");
      const store = transaction.objectStore("projects");
      const index = store.index("groupId");
      const request = index.getAll(groupId);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteProject(projectId: string): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projects"], "readwrite");
      const store = transaction.objectStore("projects");
      const request = store.delete(projectId);
      request.onsuccess = () => {
        console.log("[DB] 项目删除成功:", projectId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async addTemplate(template: Template): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["templates"], "readwrite");
      const store = transaction.objectStore("templates");
      const request = store.add(template);
      request.onsuccess = () => {
        console.log("[DB] 模板添加成功:", template.templateId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async updateTemplate(template: Template): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["templates"], "readwrite");
      const store = transaction.objectStore("templates");
      const request = store.put(template);
      request.onsuccess = () => {
        console.log("[DB] 模板更新成功:", template.templateId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getTemplate(templateId: string): Promise<Template | undefined> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["templates"], "readonly");
      const store = transaction.objectStore("templates");
      const request = store.get(templateId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllTemplates(): Promise<Template[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["templates"], "readonly");
      const store = transaction.objectStore("templates");
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getTemplatesByGroup(groupId: string): Promise<Template[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["templates"], "readonly");
      const store = transaction.objectStore("templates");
      const index = store.index("groupId");
      const request = index.getAll(groupId);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteTemplate(templateId: string): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["templates"], "readwrite");
      const store = transaction.objectStore("templates");
      const request = store.delete(templateId);
      request.onsuccess = () => {
        console.log("[DB] 模板删除成功:", templateId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async addTask(task: BatchTask): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["tasks"], "readwrite");
      const store = transaction.objectStore("tasks");
      const request = store.add(task);
      request.onsuccess = () => {
        console.log("[DB] 任务添加成功:", task.taskId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async updateTask(task: BatchTask): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["tasks"], "readwrite");
      const store = transaction.objectStore("tasks");
      const request = store.put(task);
      request.onsuccess = () => {
        console.log("[DB] 任务更新成功:", task.taskId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getTask(taskId: string): Promise<BatchTask | undefined> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["tasks"], "readonly");
      const store = transaction.objectStore("tasks");
      const request = store.get(taskId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllTasks(): Promise<BatchTask[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["tasks"], "readonly");
      const store = transaction.objectStore("tasks");
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getPendingTasks(): Promise<BatchTask[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["tasks"], "readonly");
      const store = transaction.objectStore("tasks");
      const index = store.index("status");
      const request = index.getAll("pending");
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteTask(taskId: string): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["tasks"], "readwrite");
      const store = transaction.objectStore("tasks");
      const request = store.delete(taskId);
      request.onsuccess = () => {
        console.log("[DB] 任务删除成功:", taskId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async addProjectGroup(group: ProjectGroup): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projectGroups"], "readwrite");
      const store = transaction.objectStore("projectGroups");
      const request = store.add(group);
      request.onsuccess = () => {
        console.log("[DB] 项目组添加成功:", group.groupId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async updateProjectGroup(group: ProjectGroup): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projectGroups"], "readwrite");
      const store = transaction.objectStore("projectGroups");
      const request = store.put(group);
      request.onsuccess = () => {
        console.log("[DB] 项目组更新成功:", group.groupId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getProjectGroup(groupId: string): Promise<ProjectGroup | undefined> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projectGroups"], "readonly");
      const store = transaction.objectStore("projectGroups");
      const request = store.get(groupId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllProjectGroups(): Promise<ProjectGroup[]> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projectGroups"], "readonly");
      const store = transaction.objectStore("projectGroups");
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteProjectGroup(groupId: string): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["projectGroups"], "readwrite");
      const store = transaction.objectStore("projectGroups");
      const request = store.delete(groupId);
      request.onsuccess = () => {
        console.log("[DB] 项目组删除成功:", groupId);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async setSetting<T>(key: string, value: T): Promise<void> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["settings"], "readwrite");
      const store = transaction.objectStore("settings");
      const request = store.put({ key, value });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getSetting<T>(key: string): Promise<T | undefined> {
    const db = await this.waitForDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["settings"], "readonly");
      const store = transaction.objectStore("settings");
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result?.value);
      request.onerror = () => reject(request.error);
    });
  }

  async clearAllData(): Promise<void> {
    const db = await this.waitForDB();
    const storeNames = ["projects", "templates", "tasks", "projectGroups", "settings"];
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, "readwrite");
      let completed = 0;
      storeNames.forEach((storeName) => {
        const store = transaction.objectStore(storeName);
        const request = store.clear();
        request.onsuccess = () => {
          completed++;
          if (completed === storeNames.length) {
            console.log("[DB] 所有数据已清除");
            resolve();
          }
        };
        request.onerror = () => reject(request.error);
      });
    });
  }
}

export default new DBService();

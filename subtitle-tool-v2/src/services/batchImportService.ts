import { API_BASE_URL } from "../config/services";

export interface ImportItem {
  title: string;
  content: string;
  tags?: string;
  metadata?: Record<string, any>;
}

export interface BatchImportResult {
  total: number;
  success: number;
  failed: number;
  results: Array<{
    row: number;
    jobId: number;
    title: string;
    status: string;
  }>;
  errors: Array<{
    row: number;
    title: string;
    error: string;
  }>;
}

export interface BatchSummary {
  total: number;
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  cancelled: number;
}

class BatchImportService {
  private baseUrl: string;

  constructor() {
    this.baseUrl = API_BASE_URL || "http://localhost:19003";
  }

  private getAuthHeaders(): HeadersInit {
    const headers: HeadersInit = {
      "Content-Type": "application/json",
    };
    const token = localStorage.getItem("auth_token");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  }

  async importTasks(
    taskType: "transcribe" | "translate" | "export",
    items: ImportItem[],
    options?: Record<string, any>
  ): Promise<BatchImportResult> {
    const response = await fetch(`${this.baseUrl}/api/v1/batch/import`, {
      method: "POST",
      headers: this.getAuthHeaders(),
      body: JSON.stringify({
        taskType,
        items,
        options,
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: "导入请求失败" }));
      throw new Error(error.detail || "批量导入失败");
    }

    return response.json();
  }

  async getSummary(): Promise<BatchSummary> {
    const response = await fetch(`${this.baseUrl}/api/v1/batch/summary`, {
      method: "GET",
      headers: this.getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error("获取统计信息失败");
    }

    return response.json();
  }
}

export default new BatchImportService();
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { taskApi } from "../services/api";
import { Clock, CheckCircle, XCircle, Loader2, ChevronDown, ChevronUp, RotateCw, Ban } from "lucide-react";

const statusColors = {
  pending: "bg-yellow-100 text-yellow-800",
  processing: "bg-blue-100 text-blue-800",
  completed: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-gray-100 text-gray-800",
};

const statusIcons = {
  pending: Clock,
  processing: Loader2,
  completed: CheckCircle,
  failed: XCircle,
  cancelled: XCircle,
};

const statusLabels = {
  pending: "等待中",
  processing: "处理中",
  completed: "已完成",
  failed: "失败",
  cancelled: "已取消",
};

export default function Tasks() {
  const queryClient = useQueryClient();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "processing" | "completed" | "failed">("all");

  const { data, isLoading } = useQuery({
    queryKey: ["tasks"],
    queryFn: () => taskApi.list(),
    refetchInterval: 5000,
  });

  const responseData = data?.data;
  const allTasks = Array.isArray(responseData) ? responseData : responseData?.tasks || [];
  const tasks = filter === "all" ? allTasks : allTasks.filter((t: any) => t.status === filter);

  const handleCancel = async (jobId: number | string) => {
    try {
      await taskApi.cancel(String(jobId));
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (e) {
      console.error("取消任务失败:", e);
    }
  };

  const handleRetry = async (jobId: number | string) => {
    try {
      await taskApi.retry(String(jobId));
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch (e) {
      console.error("重试任务失败:", e);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">任务列表</h1>
        <p className="text-gray-500 mt-1">查看所有处理任务</p>
      </div>

      <div className="mb-4 flex gap-2">
        {(["all", "pending", "processing", "completed", "failed"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-full text-sm font-medium ${
              filter === f ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {f === "all" ? "全部" : statusLabels[f as keyof typeof statusLabels]}
            {f !== "all" && (
              <span className="ml-1">({allTasks.filter((t: any) => t.status === f).length})</span>
            )}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-primary-600 animate-spin" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="bg-white rounded-lg shadow p-12 text-center">
          <p className="text-gray-500">暂无任务</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow divide-y divide-gray-200">
          {tasks.map((task: any) => {
            const taskId = task.id ?? task.job_id;
            const StatusIcon = statusIcons[task.status as keyof typeof statusIcons] || Clock;
            const isExpanded = expandedId === taskId;

            return (
              <div key={taskId}>
                <div className="p-4 flex items-center justify-between">
                  <div className="flex items-center space-x-4 flex-1 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      statusColors[task.status as keyof typeof statusColors] || "bg-gray-100"
                    }`}>
                      <StatusIcon className={`w-5 h-5 ${task.status === "processing" ? "animate-spin" : ""}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">
                        {task.task_type || `任务 #${taskId}`}
                      </p>
                      <p className="text-sm text-gray-500">
                        {new Date(task.created_at).toLocaleString("zh-CN")}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3">
                    {task.status === "processing" && (
                      <div className="w-32">
                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary-500 transition-all"
                            style={{ width: `${task.progress || 0}%` }}
                          />
                        </div>
                        <p className="text-xs text-gray-500 text-center mt-1">{task.progress || 0}%</p>
                      </div>
                    )}

                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                      statusColors[task.status as keyof typeof statusColors]
                    }`}>
                      {statusLabels[task.status as keyof typeof statusLabels]}
                    </span>

                    {(task.status === "pending" || task.status === "processing") && (
                      <button
                        onClick={() => handleCancel(taskId)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"
                        title="取消任务"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    )}

                    {task.status === "failed" && (
                      <button
                        onClick={() => handleRetry(taskId)}
                        className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded"
                        title="重试任务"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      onClick={() => setExpandedId(isExpanded ? null : taskId)}
                      className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 pb-4 pl-18">
                    <div className="bg-gray-50 rounded-lg p-4 text-sm space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-gray-500">任务 ID:</span>{" "}
                          <span className="font-mono">{taskId}</span>
                        </div>
                        <div>
                          <span className="text-gray-500">进度:</span>{" "}
                          <span>{task.progress || 0}%</span>
                        </div>
                        {task.steps && (
                          <div className="col-span-2">
                            <span className="text-gray-500">步骤:</span>{" "}
                            <span className="font-mono text-xs">{JSON.stringify(task.steps)}</span>
                          </div>
                        )}
                        {task.error_message && (
                          <div className="col-span-2">
                            <span className="text-gray-500">错误信息:</span>{" "}
                            <span className="text-red-600">{task.error_message}</span>
                          </div>
                        )}
                        {task.updated_at && (
                          <div>
                            <span className="text-gray-500">更新时间:</span>{" "}
                            <span>{new Date(task.updated_at).toLocaleString("zh-CN")}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

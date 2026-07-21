/**
 * AI自动化面板组件
 * 提供自然语言指令输入、工作流选择、任务监控功能
 */

import { useState, useEffect, useRef } from "react";
import {
  aiAutomationService,
  AutomationTask,
  WorkflowTemplate,
} from "../services/aiAutomationService";
import { AIResponseDisplay } from "./AIResponseDisplay";

interface AutomationTaskResult {
  [key: string]: unknown;
}

interface AIAutomationPanelProps {
  videoPath?: string;
  onTaskComplete?: (result: AutomationTaskResult | undefined) => void;
}

export function AIAutomationPanel({ videoPath, onTaskComplete }: AIAutomationPanelProps) {
  const [instruction, setInstruction] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentTask, setCurrentTask] = useState<AutomationTask | null>(null);
  const [tasks, setTasks] = useState<AutomationTask[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [error, setError] = useState("");
  const [parsedResult, setParsedResult] = useState<any>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval>>();

  // 加载工作流模板
  useEffect(() => {
    loadTemplates();
    loadTasks();
  }, []);

  // 轮询当前任务状态
  useEffect(() => {
    if (
      currentTask?.task_id &&
      (currentTask.status === "pending" ||
        currentTask.status === "running" ||
        currentTask.status === "retrying")
    ) {
      pollIntervalRef.current = setInterval(async () => {
        try {
          const { task } = await aiAutomationService.getTaskStatus(currentTask.task_id);
          setCurrentTask(task);

          if (task.status === "completed" || task.status === "failed") {
            clearInterval(pollIntervalRef.current);
            setIsProcessing(false);
            if (task.status === "completed") {
              onTaskComplete?.(task.result);
            }
            loadTasks(); // 刷新任务列表
          }
        } catch (err) {
          console.error("轮询任务状态失败:", err);
        }
      }, 1000);

      return () => {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
        }
      };
    }
  }, [currentTask?.task_id, currentTask?.status, onTaskComplete]);

  const loadTemplates = async () => {
    try {
      const { templates } = await aiAutomationService.getWorkflowTemplates();
      setTemplates(templates);
    } catch (err) {
      console.error("加载模板失败:", err);
    }
  };

  const loadTasks = async () => {
    try {
      const { tasks } = await aiAutomationService.getAllTasks();
      setTasks(tasks);
    } catch (err) {
      console.error("加载任务失败:", err);
    }
  };

  const handleParseInstruction = async () => {
    if (!instruction.trim()) return;

    try {
      setError("");
      const result = await aiAutomationService.parseInstruction(instruction, videoPath);
      setParsedResult(result);
    } catch (err: unknown) {
      setError(`解析失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExecute = async () => {
    if (!videoPath) {
      setError("请先选择视频文件");
      return;
    }

    try {
      setError("");
      setIsProcessing(true);
      setParsedResult(null);

      let result;
      if (selectedTemplate) {
        result = await aiAutomationService.executeWorkflow(selectedTemplate, [videoPath]);
      } else {
        result = await aiAutomationService.executeAutomation(instruction, videoPath);
      }

      const { task } = await aiAutomationService.getTaskStatus(result.task_id);
      setCurrentTask(task);
    } catch (err: unknown) {
      setError(`执行失败: ${err instanceof Error ? err.message : String(err)}`);
      setIsProcessing(false);
    }
  };

  const handlePause = async () => {
    if (!currentTask) return;
    try {
      await aiAutomationService.pauseTask(currentTask.task_id);
      const { task } = await aiAutomationService.getTaskStatus(currentTask.task_id);
      setCurrentTask(task);
    } catch (err: unknown) {
      setError(`暂停失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleResume = async () => {
    if (!currentTask) return;
    try {
      await aiAutomationService.resumeTask(currentTask.task_id);
      const { task } = await aiAutomationService.getTaskStatus(currentTask.task_id);
      setCurrentTask(task);
    } catch (err: unknown) {
      setError(`恢复失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCancel = async () => {
    if (!currentTask) return;
    try {
      await aiAutomationService.cancelTask(currentTask.task_id);
      const { task } = await aiAutomationService.getTaskStatus(currentTask.task_id);
      setCurrentTask(task);
      setIsProcessing(false);
    } catch (err: unknown) {
      setError(`取消失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "#52c41a";
      case "failed":
        return "#f5222d";
      case "running":
        return "#1890ff";
      case "paused":
        return "#faad14";
      case "retrying":
        return "#722ed1";
      default:
        return "#8c8c8c";
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "completed":
        return "已完成";
      case "failed":
        return "失败";
      case "running":
        return "进行中";
      case "paused":
        return "已暂停";
      case "retrying":
        return "重试中";
      case "pending":
        return "待处理";
      default:
        return status;
    }
  };

  return (
    <div style={{ padding: "20px", maxWidth: "800px", margin: "0 auto" }}>
      <h2>AI 自动化操作</h2>

      {/* 自然语言指令输入 */}
      <div style={{ marginBottom: "20px" }}>
        <label style={{ display: "block", marginBottom: "8px", fontWeight: "bold" }}>
          自然语言指令
        </label>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="例如：帮我把这个英文视频翻译成中文字幕，然后用女声配音"
          style={{
            width: "100%",
            height: "80px",
            padding: "10px",
            borderRadius: "4px",
            border: "1px solid #d9d9d9",
            resize: "vertical",
          }}
          disabled={isProcessing}
        />
        <div style={{ marginTop: "10px", display: "flex", gap: "10px" }}>
          <button
            onClick={handleParseInstruction}
            disabled={!instruction.trim() || isProcessing}
            style={{
              padding: "8px 16px",
              backgroundColor: "#1890ff",
              color: "white",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            解析指令
          </button>
          <button
            onClick={handleExecute}
            disabled={!instruction.trim() || isProcessing || !videoPath}
            style={{
              padding: "8px 16px",
              backgroundColor: "#52c41a",
              color: "white",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            执行自动化
          </button>
        </div>
      </div>

      {/* 工作流模板选择 */}
      <div style={{ marginBottom: "20px" }}>
        <label style={{ display: "block", marginBottom: "8px", fontWeight: "bold" }}>
          或选择预置工作流
        </label>
        <select
          value={selectedTemplate}
          onChange={(e) => setSelectedTemplate(e.target.value)}
          disabled={isProcessing}
          style={{
            width: "100%",
            padding: "8px",
            borderRadius: "4px",
            border: "1px solid #d9d9d9",
          }}
        >
          <option value="">-- 选择工作流模板 --</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name} - {template.description}
            </option>
          ))}
        </select>
        {selectedTemplate && (
          <button
            onClick={handleExecute}
            disabled={isProcessing || !videoPath}
            style={{
              marginTop: "10px",
              padding: "8px 16px",
              backgroundColor: "#52c41a",
              color: "white",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            执行工作流
          </button>
        )}
      </div>

      {/* 解析结果展示 */}
      {parsedResult && (
        <div
          style={{
            marginBottom: "20px",
            padding: "15px",
            backgroundColor: "#f6ffed",
            border: "1px solid #b7eb8f",
            borderRadius: "4px",
          }}
        >
          <h4>解析结果</h4>
          <p>
            <strong>指令类型：</strong>
            {parsedResult.parsed?.type}
          </p>
          <p>
            <strong>置信度：</strong>
            {(parsedResult.parsed?.confidence * 100).toFixed(1)}%
          </p>
          <p>
            <strong>提取参数：</strong>
          </p>
          <pre
            style={{
              backgroundColor: "#fff",
              padding: "10px",
              borderRadius: "4px",
              overflow: "auto",
            }}
          >
            {JSON.stringify(parsedResult.parsed?.params, null, 2)}
          </pre>
          <p>
            <strong>建议工作流：</strong>
          </p>
          <AIResponseDisplay
            content={JSON.stringify(parsedResult.suggested_workflow, null, 2)}
            showMediaPreview={true}
          />
        </div>
      )}

      {/* 错误提示 */}
      {error && (
        <div
          style={{
            marginBottom: "20px",
            padding: "10px",
            backgroundColor: "#fff2f0",
            border: "1px solid #ffccc7",
            borderRadius: "4px",
            color: "#cf1322",
          }}
        >
          {error}
        </div>
      )}

      {/* 当前任务进度 */}
      {currentTask && (
        <div
          style={{
            marginBottom: "20px",
            padding: "15px",
            backgroundColor: "#e6f7ff",
            border: "1px solid #91d5ff",
            borderRadius: "4px",
          }}
        >
          <h4>当前任务</h4>
          <p>
            <strong>任务ID：</strong>
            {currentTask.task_id}
          </p>
          <p>
            <strong>指令：</strong>
            {currentTask.instruction}
          </p>
          <p>
            <strong>状态：</strong>
            <span style={{ color: getStatusColor(currentTask.status) }}>
              {getStatusText(currentTask.status)}
            </span>
          </p>
          <p>
            <strong>进度：</strong>
            {currentTask.progress.toFixed(1)}%
          </p>
          <p>
            <strong>当前步骤：</strong>
            {currentTask.current_step_name || "-"}
          </p>
          <p>
            <strong>步骤：</strong>
            {currentTask.current_step} / {currentTask.total_steps}
          </p>

          {/* 进度条 */}
          <div
            style={{
              width: "100%",
              height: "20px",
              backgroundColor: "#f0f0f0",
              borderRadius: "10px",
              overflow: "hidden",
              marginTop: "10px",
            }}
          >
            <div
              style={{
                width: `${currentTask.progress}%`,
                height: "100%",
                backgroundColor: getStatusColor(currentTask.status),
                transition: "width 0.3s ease",
              }}
            />
          </div>

          {/* 操作按钮 */}
          <div style={{ marginTop: "15px", display: "flex", gap: "10px" }}>
            {currentTask.status === "running" && (
              <button onClick={handlePause} style={{ padding: "6px 12px", cursor: "pointer" }}>
                暂停
              </button>
            )}
            {currentTask.status === "paused" && (
              <button onClick={handleResume} style={{ padding: "6px 12px", cursor: "pointer" }}>
                恢复
              </button>
            )}
            {(currentTask.status === "pending" ||
              currentTask.status === "running" ||
              currentTask.status === "paused") && (
              <button
                onClick={handleCancel}
                style={{ padding: "6px 12px", cursor: "pointer", color: "#f5222d" }}
              >
                取消
              </button>
            )}
          </div>

          {/* 错误信息 */}
          {currentTask.error_message && (
            <p style={{ color: "#f5222d", marginTop: "10px" }}>
              <strong>错误：</strong>
              {currentTask.error_message}
            </p>
          )}
        </div>
      )}

      {/* 任务历史列表 */}
      <div>
        <h4>任务历史</h4>
        {tasks.length === 0 ? (
          <p style={{ color: "#8c8c8c" }}>暂无任务</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {tasks.map((task) => (
              <div
                key={task.task_id}
                style={{
                  padding: "10px",
                  border: "1px solid #d9d9d9",
                  borderRadius: "4px",
                  backgroundColor: "#fafafa",
                }}
              >
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <span style={{ fontWeight: "bold" }}>{task.instruction}</span>
                  <span style={{ color: getStatusColor(task.status), fontSize: "12px" }}>
                    {getStatusText(task.status)}
                  </span>
                </div>
                <div style={{ fontSize: "12px", color: "#8c8c8c", marginTop: "5px" }}>
                  进度: {task.progress.toFixed(1)}% | 步骤: {task.current_step}/{task.total_steps}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

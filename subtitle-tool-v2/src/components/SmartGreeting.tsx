import { useState, useEffect } from "react";
import { useAuthStore } from "../hooks/useAuthStore";
import { homeService } from "../services/homeService";

type GreetingType = "new" | "returning" | "has_task";

interface TaskInfo {
  id: number;
  name: string | null;
  status: string;
  progress: number;
}

const GREETINGS: Record<GreetingType, string[]> = {
  new: [
    "欢迎！你是想做字幕翻译、配音，还是一键转写？告诉我你的视频语言和目标语言，我帮你选最快的方式。",
    "你好！我是智影字幕通 AI 助手。上传视频、粘贴链接，或者直接告诉我你想做什么，我都能帮你。",
    "欢迎第一次使用！支持 23 种语言互转，你想从哪种语言转到哪种语言？",
  ],
  returning: [
    "欢迎回来！有什么新视频需要处理吗？",
    "欢迎回来！要试试批量模式吗？",
    "欢迎回来！今天想做什么？",
  ],
  has_task: [
    "检测到你有未完成的任务，要继续还是开始新任务？",
    "你有一个进行中的任务，要看看进度吗？",
    "有任务正在处理中，要继续处理吗？",
  ],
};

export function SmartGreeting() {
  const { isAuthenticated } = useAuthStore();
  const [greetingType, setGreetingType] = useState<GreetingType>("new");
  const [greeting, setGreeting] = useState("");
  const [lastTask, setLastTask] = useState<TaskInfo | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setGreetingType("new");
      setGreeting(GREETINGS.new[Math.floor(Math.random() * GREETINGS.new.length)]);
      return;
    }

    homeService
      .getRecentTasks(1)
      .then((res) => {
        const tasks = res.tasks;
        if (tasks.length > 0) {
          const task = tasks[0];
          if (task.status === "pending" || task.status === "processing") {
            setGreetingType("has_task");
            setLastTask({ id: task.id, name: task.video_name, status: task.status, progress: task.progress });
            const msg = GREETINGS.has_task[Math.floor(Math.random() * GREETINGS.has_task.length)];
            setGreeting(msg);
          } else {
            setGreetingType("returning");
            setGreeting(GREETINGS.returning[Math.floor(Math.random() * GREETINGS.returning.length)]);
          }
        } else {
          setGreetingType("new");
          setGreeting(GREETINGS.new[Math.floor(Math.random() * GREETINGS.new.length)]);
        }
      })
      .catch(() => {
        setGreetingType("new");
        setGreeting(GREETINGS.new[0]);
      });
  }, [isAuthenticated]);

  return (
    <div
      style={{
        padding: "16px 20px",
        backgroundColor: "rgba(59,130,246,0.06)",
        borderRadius: "12px",
        border: "1px solid rgba(59,130,246,0.15)",
      }}
    >
      <div style={{ fontSize: "14px", color: "#1e3a5f", lineHeight: 1.6 }}>{greeting}</div>
      {lastTask && greetingType === "has_task" && (
        <div
          style={{
            marginTop: "10px",
            padding: "8px 12px",
            backgroundColor: "rgba(255,255,255,0.7)",
            borderRadius: "8px",
            fontSize: "12px",
            color: "#6b7280",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span style={{ color: "#d97706" }}>⏳</span>
          <span>
            {lastTask.name || "未命名任务"} — {lastTask.progress}%
          </span>
        </div>
      )}
    </div>
  );
}

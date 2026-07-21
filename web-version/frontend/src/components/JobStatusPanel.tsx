import { useEffect, useState } from "react";
import { subscribeToJob } from "../services/sseClient";

interface JobStatusPanelProps {
  jobId: string | null;
  onComplete?: () => void;
  onFailed?: (error: string) => void;
}

export default function JobStatusPanel({ jobId, onComplete, onFailed }: JobStatusPanelProps) {
  const [status, setStatus] = useState<string>("idle");
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState<string>("");

  useEffect(() => {
    if (!jobId) return;

    const cleanup = subscribeToJob(jobId, (data) => {
      setStatus(data.status);
      setProgress(data.progress);
      setStep(data.step || "");

      if (data.status === "completed") {
        onComplete?.();
      } else if (data.status === "failed") {
        onFailed?.("任务执行失败");
      }
    });

    return cleanup;
  }, [jobId, onComplete, onFailed]);

  if (!jobId || status === "idle") return null;

  return (
    <div className="px-4 py-2 bg-gray-50 border-t border-gray-200">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-gray-600">
              {status === "processing" ? `处理中${step ? ` - ${step}` : ""}` : status === "completed" ? "完成" : "失败"}
            </span>
            <span className="text-gray-400">{Math.round(progress)}%</span>
          </div>
          <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                status === "completed"
                  ? "bg-green-500"
                  : status === "failed"
                    ? "bg-red-500"
                    : "bg-cyan-500"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

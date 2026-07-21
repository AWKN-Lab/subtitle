import { TTS_API_URL } from "../services/ttsService";

interface PollJobStatusOptions {
  jobId: string;
  taskName: string;
  timeoutMs?: number;
  onProgress?: (progress: number) => void;
  onMessage?: (message: string) => void;
  shouldStop?: () => boolean;
}

interface JobResult {
  output_path?: string;
  audio_path?: string;
  [key: string]: unknown;
}

export async function pollJobStatus(options: PollJobStatusOptions): Promise<JobResult> {
  const { jobId, taskName, timeoutMs = 600000, onProgress, onMessage, shouldStop } = options;

  const maxPolls = Math.ceil(timeoutMs / 500);
  let pollCount = 0;

  while (true) {
    await new Promise((r) => setTimeout(r, 500));
    if (shouldStop?.()) return {};
    try {
      const statusResp = await fetch(`${TTS_API_URL}/job/${jobId}/status`);
      if (!statusResp.ok) throw new Error(`状态查询失败: ${statusResp.status}`);
      const jobStatus = await statusResp.json();
      if (onProgress) onProgress(jobStatus.progress);
      if (jobStatus.message && onMessage) onMessage(jobStatus.message);
      if (jobStatus.status === "completed") {
        console.log(`[pollJobStatus] ${taskName}完成:`, jobStatus.result);
        return jobStatus.result || {};
      }
      if (jobStatus.status === "failed") {
        throw new Error(`${taskName}失败: ${jobStatus.error || "未知错误"}`);
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes("状态查询失败")) {
        console.warn(`[pollJobStatus] ${taskName}状态轮询失败，降级等待`);
        await new Promise((r) => setTimeout(r, 2000));
      } else {
        throw e;
      }
    }
    pollCount++;
    if (pollCount > maxPolls)
      throw new Error(`${taskName}超时（${Math.ceil(timeoutMs / 60000)}分钟）`);
  }
}

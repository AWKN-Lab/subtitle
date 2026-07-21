from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GATEWAY = ROOT / "subtitle-tool-v2" / "gateway_api.py"
GATEWAY_CLIENT = ROOT / "subtitle-tool-v2" / "src" / "services" / "gatewayService.ts"
AI_SERVICE = ROOT / "subtitle-tool-v2" / "src" / "services" / "aiService.ts"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def write(path: Path, content: str) -> None:
    path.write_text(content, encoding="utf-8", newline="\n")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f"expected one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def patch_gateway() -> None:
    text = read(GATEWAY)
    anchor = '''    def get_artifact(self, artifact_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM artifacts WHERE artifact_id=?", (artifact_id,)
            ).fetchone()
        if row is None:
            raise KeyError(artifact_id)
        return self._decode_artifact(row)
'''
    replacement = anchor + '''
    def read_json_artifact(self, artifact_id: str, max_bytes: int = 16 * 1024 * 1024) -> Any:
        artifact = self.get_artifact(artifact_id)
        canonical_root = ARTIFACT_ROOT.resolve()
        canonical = Path(artifact["path"]).resolve(strict=True)
        if not canonical.is_file() or not canonical.is_relative_to(canonical_root):
            raise ValueError("只允许读取 Gateway 管理的 JSON Artifact")
        if canonical.suffix.lower() != ".json":
            raise ValueError("Artifact 不是 JSON 文件")
        size = canonical.stat().st_size
        if size > max_bytes:
            raise ValueError(f"JSON Artifact 超过 {max_bytes} 字节限制")
        try:
            return json.loads(canonical.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError(f"Artifact JSON 无效: {error}") from error
'''
    text = replace_once(text, anchor, replacement, "JSON Artifact reader")

    endpoint_anchor = '''@app.get("/v1/artifacts/{artifact_id}")
async def get_artifact(artifact_id: str):
    try:
        return await asyncio.to_thread(STORE.get_artifact, artifact_id)
    except KeyError:
        raise gateway_error(404, "ARTIFACT_NOT_FOUND", "产物不存在")
'''
    endpoint_replacement = endpoint_anchor + '''

@app.get("/v1/artifacts/{artifact_id}/content")
async def get_artifact_content(artifact_id: str):
    try:
        payload = await asyncio.to_thread(STORE.read_json_artifact, artifact_id)
        return JSONResponse(content=payload)
    except KeyError:
        raise gateway_error(404, "ARTIFACT_NOT_FOUND", "产物不存在")
    except FileNotFoundError:
        raise gateway_error(410, "ARTIFACT_FILE_MISSING", "产物文件已不存在")
    except ValueError as error:
        raise gateway_error(422, "INVALID_ARTIFACT_CONTENT", str(error))
'''
    text = replace_once(text, endpoint_anchor, endpoint_replacement, "Artifact content endpoint")
    write(GATEWAY, text)


def patch_gateway_client() -> None:
    text = read(GATEWAY_CLIENT)
    text = replace_once(
        text,
        '''export async function getArtifact(artifactId: string): Promise<GatewayArtifact> {
  return gatewayJson<GatewayArtifact>(`/v1/artifacts/${encodeURIComponent(artifactId)}`);
}
''',
        '''export async function getArtifact(artifactId: string): Promise<GatewayArtifact> {
  return gatewayJson<GatewayArtifact>(`/v1/artifacts/${encodeURIComponent(artifactId)}`);
}

export async function getArtifactContent<T>(artifactId: string): Promise<T> {
  return gatewayJson<T>(`/v1/artifacts/${encodeURIComponent(artifactId)}/content`);
}
''',
        "Gateway JSON Artifact client",
    )

    old_wait = '''export async function waitForJob(
  jobId: string,
  options: {
    signal?: AbortSignal;
    pollIntervalMs?: number;
    onUpdate?: (job: GatewayJob) => void;
  } = {},
): Promise<GatewayJob> {
  const interval = Math.max(250, options.pollIntervalMs || 500);
  while (true) {
    if (options.signal?.aborted) {
      await cancelJob(jobId).catch(() => undefined);
      throw new Error("__ABORTED__");
    }
    const job = await getJob(jobId);
    options.onUpdate?.(job);
    if (["cancelled", "succeeded", "failed", "interrupted"].includes(job.status)) {
      return job;
    }
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(resolve, interval);
      options.signal?.addEventListener(
        "abort",
        () => {
          window.clearTimeout(timeout);
          reject(new Error("__ABORTED__"));
        },
        { once: true },
      );
    });
  }
}
'''
    new_wait = '''export async function waitForJob(
  jobId: string,
  options: {
    signal?: AbortSignal;
    pollIntervalMs?: number;
    onUpdate?: (job: GatewayJob) => void;
  } = {},
): Promise<GatewayJob> {
  const interval = Math.max(250, options.pollIntervalMs || 500);
  const cancelAndAbort = async (): Promise<never> => {
    await cancelJob(jobId);
    throw new Error("__ABORTED__");
  };

  while (true) {
    if (options.signal?.aborted) {
      return cancelAndAbort();
    }
    const job = await getJob(jobId);
    options.onUpdate?.(job);
    if (["cancelled", "succeeded", "failed", "interrupted"].includes(job.status)) {
      return job;
    }
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(resolve, interval);
        const abort = () => {
          window.clearTimeout(timeout);
          reject(new Error("__ABORTED__"));
        };
        options.signal?.addEventListener("abort", abort, { once: true });
      });
    } catch (error) {
      if (options.signal?.aborted) {
        return cancelAndAbort();
      }
      throw error;
    }
  }
}
'''
    text = replace_once(text, old_wait, new_wait, "confirmed abort wait")
    write(GATEWAY_CLIENT, text)


def patch_ai_service() -> None:
    text = read(AI_SERVICE)
    text = replace_once(
        text,
        '''import { gatewayFetch, getGatewaySession } from "./gatewayService";''',
        '''import {
  createJob,
  gatewayFetch,
  getArtifactContent,
  registerArtifact,
  waitForJob,
} from "./gatewayService";''',
        "Job service imports",
    )

    old_tauri = '''      if (window.__TAURI__) {
        const [{ invoke }, session] = await Promise.all([
          import("@tauri-apps/api/core"),
          getGatewaySession(),
        ]);
        const result = await invoke<WhisperResult>("transcribe_local_audio", {
          payload: {
            audioPath,
            whisperUrl: `${session.baseUrl}/v1/asr/transcribe`,
            sessionToken: session.token,
            language: sourceLanguage || null,
            orientation: orientation || null,
            timeoutSeconds: 3600,
            maxAudioBytes: 2 * 1024 * 1024 * 1024,
          },
        });
        const segments = validateWhisperResult(result);
        console.log("[AI Service] Gateway 原始路径转写完成，共", segments.length, "条字幕");
        return segments;
      }
'''
    new_tauri = '''      if (window.__TAURI__) {
        const inputArtifact = await registerArtifact({
          path: audioPath,
          kind: "source-audio",
          metadata: {
            sourceLanguage: sourceLanguage || "auto",
            orientation: orientation || null,
          },
        });
        const job = await createJob({
          type: "transcribe",
          inputRefs: [inputArtifact.artifact_id],
          payload: {
            language: sourceLanguage || "",
            orientation: orientation || "",
          },
        });
        const completed = await waitForJob(job.job_id, { signal });
        if (completed.status === "cancelled") {
          throw new Error("__ABORTED__");
        }
        if (completed.status !== "succeeded") {
          const code = completed.error?.error_code ? `[${completed.error.error_code}] ` : "";
          throw new Error(`${code}${completed.error?.message || `转写任务状态：${completed.status}`}`);
        }
        if (completed.output_refs.length !== 1) {
          throw new Error(`转写任务产物数量异常：${completed.output_refs.length}`);
        }
        const result = await getArtifactContent<WhisperResult>(completed.output_refs[0]);
        const segments = validateWhisperResult(result);
        console.log(
          "[AI Service] Gateway Job 转写完成:",
          job.job_id,
          "共",
          segments.length,
          "条字幕",
        );
        return segments;
      }
'''
    text = replace_once(text, old_tauri, new_tauri, "desktop Job transcription")
    if 'transcribe_local_audio' in text:
        raise AssertionError("desktop transcription still uses direct Rust proxy")
    write(AI_SERVICE, text)


def main() -> None:
    patch_gateway()
    patch_gateway_client()
    patch_ai_service()
    print("frontend Job transcription migration applied")


if __name__ == "__main__":
    main()

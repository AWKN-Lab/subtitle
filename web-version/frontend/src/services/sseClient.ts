import { useAuthStore } from '../stores/authStore'

export function subscribeToJob(
  jobId: string,
  onUpdate: (data: { status: string; progress: number; step?: string }) => void,
  onError?: (err: unknown) => void
): () => void {
  const token = useAuthStore.getState().accessToken
  const url = token
    ? `/subtitle/sse/jobs/${jobId}?token=${encodeURIComponent(token)}`
    : `/subtitle/sse/jobs/${jobId}`
  let eventSource: EventSource | null = null
  let pollTimer: ReturnType<typeof setInterval> | null = null

  const cleanup = () => {
    if (eventSource) {
      eventSource.close()
      eventSource = null
    }
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  const fetchOnce = async () => {
    try {
      const { jobApi } = await import('./api')
      const resp = await jobApi.get(jobId)
      const data = resp.data
      onUpdate({
        status: data.status,
        progress: data.progress ?? 0,
        step: data.current_step ?? data.step,
      })
      if (data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled') {
        cleanup()
      }
    } catch (err) {
      onError?.(err)
    }
  }

  try {
    eventSource = new EventSource(url)

    const handleUpdate = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data)
        onUpdate({
          status: data.status,
          progress: data.progress ?? 0,
          step: data.current_step ?? data.step,
        })
        if (data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled') {
          cleanup()
        }
      } catch {
        // ignore parse errors
      }
    }

    eventSource.onmessage = handleUpdate
    eventSource.addEventListener('job_update', handleUpdate)

    eventSource.onerror = (err) => {
      onError?.(err)
      cleanup()
      startPolling()
    }
  } catch {
    startPolling()
  }

  function startPolling() {
    void fetchOnce()
    if (pollTimer) return
    pollTimer = setInterval(async () => {
      await fetchOnce()
    }, 3000)
  }

  startPolling()

  return cleanup
}

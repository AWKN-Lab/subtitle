import { useState, useMemo, useEffect } from 'react'
import { X, Download, Loader2 } from 'lucide-react'
import { jobApi } from '../services/api'
import { subscribeToJob } from '../services/sseClient'
import { useChatStore } from '../stores/chatStore'
import {
  DUBBING_LANGUAGE_OPTIONS,
  TARGET_LANGUAGE_OPTIONS,
  TTS_ENGINE_OPTIONS,
  getDefaultVoice,
  getVoicesFor,
  type TtsEngine,
} from '../config/desktopOptions'

interface ArtifactItem {
  artifact_id: number
  type: string
  name: string
  size: number
  download_url: string
  previewable: boolean
}

interface AdjustDrawerProps {
  open: boolean
  onClose: () => void
  jobId: string
  artifacts: ArtifactItem[]
}

type TabKey = 'download' | 'translate' | 'synthesize' | 'merge'

export default function AdjustDrawer({ open, onClose, jobId, artifacts }: AdjustDrawerProps) {
  const [tab, setTab] = useState<TabKey>('download')
  const [submitting, setSubmitting] = useState(false)
  const { currentConversationId, addMessage, updateMessage } = useChatStore()

  const [targetLang, setTargetLang] = useState('en')
  const [dubbingLang, setDubbingLang] = useState('en')
  const [engine, setEngine] = useState<TtsEngine>('edge')
  const [voice, setVoice] = useState(getDefaultVoice('edge', 'en'))
  const [rate, setRate] = useState(1.0)
  const [pitch, setPitch] = useState(1.0)
  const [selectedAudioId, setSelectedAudioId] = useState<number | null>(null)

  const voices = useMemo(() => getVoicesFor(engine, dubbingLang), [engine, dubbingLang])

  useEffect(() => {
    if (!voices.some((v) => v.value === voice)) {
      setVoice(getDefaultVoice(engine, dubbingLang))
    }
  }, [dubbingLang, engine, voice, voices])

  useEffect(() => {
    const audioArtifacts = artifacts.filter((a) => a.type === 'audio')
    if (audioArtifacts.length === 1) {
      setSelectedAudioId(audioArtifacts[0].artifact_id)
    }
  }, [artifacts])

  const handleDownload = async (artifactId: number, name: string) => {
    try {
      const res = await jobApi.download(jobId, artifactId)
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      // ignore
    }
  }

  const handleRerun = async (fromStep: string, steps: string[], options?: object) => {
    if (!currentConversationId || submitting) return
    setSubmitting(true)
    try {
      const res = await jobApi.rerun(jobId, { from_step: fromStep, steps, options })
      const newJobId = res.data?.job_id
      if (!newJobId) return

      const msgId = addMessage(currentConversationId, {
        role: 'assistant',
        type: 'task-status',
        content: '正在重跑...',
        metadata: { jobId: String(newJobId), jobStatus: 'pending', jobProgress: 0 },
      })

      subscribeToJob(String(newJobId), (data) => {
        updateMessage(currentConversationId!, msgId, {
          metadata: { jobId: String(newJobId), jobStatus: data.status, jobProgress: data.progress, jobStep: data.step },
          content: data.status === 'completed'
            ? '任务完成！✅'
            : data.status === 'failed'
            ? '任务失败 ❌'
            : `正在处理... ${data.step || ''}`,
        })
      })

      onClose()
    } catch {
      // ignore
    } finally {
      setSubmitting(false)
    }
  }

  const hasSrt = artifacts.some((a) => a.type === 'srt')
  const hasSrtTranslated = artifacts.some((a) => a.type.startsWith('srt_'))
  const hasAudio = artifacts.some((a) => a.type === 'audio')

  const audioArtifacts = artifacts.filter((a) => a.type === 'audio')

  const tabs: { key: TabKey; label: string; disabled?: boolean }[] = [
    { key: 'download', label: '结果下载' },
    { key: 'translate', label: '翻译调整', disabled: !hasSrt },
    { key: 'synthesize', label: '配音调整', disabled: !hasSrt && !hasSrtTranslated },
    { key: 'merge', label: '合成调整', disabled: !hasAudio },
  ]

  if (!open) return null

  return (
    <>
      <div className="fixed inset-0 bg-black/30 z-40" onClick={onClose} />
      <div className="fixed right-0 top-0 h-full w-full sm:w-96 bg-white shadow-xl z-50 flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <h3 className="text-sm font-semibold text-gray-800">调整与下载</h3>
          <button onClick={onClose} className="p-1 rounded-md hover:bg-gray-100 text-gray-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex border-b border-gray-200 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => !t.disabled && setTab(t.key)}
              disabled={t.disabled}
              className={`px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === t.key
                  ? 'text-primary-600 border-b-2 border-primary-600'
                  : t.disabled
                  ? 'text-gray-300 cursor-not-allowed'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'download' && (
            <div className="space-y-2">
              {artifacts.map((a) => (
                <button
                  key={a.artifact_id}
                  onClick={() => handleDownload(a.artifact_id, a.name)}
                  className="flex items-center gap-2 w-full p-3 border border-gray-200 rounded-lg hover:border-primary-400 hover:bg-primary-50 transition-colors text-left"
                >
                  <Download className="w-4 h-4 text-primary-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{a.name}</p>
                    <p className="text-xs text-gray-400">
                      {a.size > 1024 * 1024 ? (a.size / (1024 * 1024)).toFixed(1) + ' MB' : a.size > 1024 ? (a.size / 1024).toFixed(0) + ' KB' : a.size > 0 ? a.size + ' B' : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {tab === 'translate' && (
            <div className="space-y-4">
              <label className="space-y-1 text-xs font-medium text-gray-600">
                翻译目标语言
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
                >
                  {TARGET_LANGUAGE_OPTIONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => handleRerun('translate', ['translate'], { target_lang: targetLang })}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                重新翻译
              </button>
            </div>
          )}

          {tab === 'synthesize' && (
            <div className="space-y-4">
              <label className="space-y-1 text-xs font-medium text-gray-600">
                配音语言
                <select
                  value={dubbingLang}
                  onChange={(e) => setDubbingLang(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
                >
                  {DUBBING_LANGUAGE_OPTIONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-gray-600">
                语音引擎
                <select
                  value={engine}
                  onChange={(e) => setEngine(e.target.value as TtsEngine)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
                >
                  {TTS_ENGINE_OPTIONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-gray-600">
                声音
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
                >
                  {voices.length ? (
                    voices.map((item) => (
                      <option key={item.value} value={item.value}>{item.label}</option>
                    ))
                  ) : (
                    <option value={voice}>当前引擎暂不支持该语言</option>
                  )}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-gray-600">
                语速 ({rate.toFixed(1)}x)
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={rate}
                  onChange={(e) => setRate(parseFloat(e.target.value))}
                  className="w-full accent-primary-600"
                />
                <div className="flex justify-between text-[10px] text-gray-400">
                  <span>0.5x 慢</span>
                  <span>1.0x 正常</span>
                  <span>2.0x 快</span>
                </div>
              </label>
              <label className="space-y-1 text-xs font-medium text-gray-600">
                音调 ({pitch.toFixed(1)})
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={pitch}
                  onChange={(e) => setPitch(parseFloat(e.target.value))}
                  className="w-full accent-primary-600"
                />
                <div className="flex justify-between text-[10px] text-gray-400">
                  <span>0.5 低</span>
                  <span>1.0 正常</span>
                  <span>2.0 高</span>
                </div>
              </label>
              <button
                onClick={() => handleRerun('synthesize', ['synthesize'], { engine, language: dubbingLang, voice, rate, pitch })}
                disabled={submitting || voices.length === 0}
                className="w-full inline-flex items-center justify-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                重新配音
              </button>
            </div>
          )}

          {tab === 'merge' && (
            <div className="space-y-4">
              {audioArtifacts.length > 1 && (
                <label className="space-y-1 text-xs font-medium text-gray-600">
                  选择配音音频
                  <select
                    value={selectedAudioId ?? ''}
                    onChange={(e) => setSelectedAudioId(Number(e.target.value))}
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
                  >
                    {audioArtifacts.map((a) => (
                      <option key={a.artifact_id} value={a.artifact_id}>{a.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <p className="text-xs text-gray-500">
                将已有配音音频与原视频合成，生成带配音的视频文件。
              </p>
              <button
                onClick={() => handleRerun('merge', ['merge'], selectedAudioId ? { source_artifact_id: selectedAudioId } : undefined)}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                重新合成
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

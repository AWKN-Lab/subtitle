import { useEffect, useMemo, useState, useCallback } from 'react'
import { ChatMessage, useChatStore } from '../stores/chatStore'
import { FileText, Link, Loader2, CheckCircle, XCircle, Download, RotateCcw, Trash2, Settings2 } from 'lucide-react'
import { handleJobConfigSubmit, handleModeSelect } from '../services/chatEngine'
import { subscribeToJob } from '../services/sseClient'
import { jobApi } from '../services/api'
import {
  DUBBING_LANGUAGE_OPTIONS,
  SOURCE_LANGUAGE_OPTIONS,
  TARGET_LANGUAGE_OPTIONS,
  TTS_ENGINE_OPTIONS,
  getDefaultVoice,
  getLanguageLabel,
  getVoicesFor,
  type TtsEngine,
} from '../config/desktopOptions'
import AdjustDrawer from './AdjustDrawer'

function renderMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>
    }
    return <span key={i}>{part}</span>
  })
}

function ModeSelectCard({ message }: { message: ChatMessage }) {
  const { currentConversationId, addMessage, updateMessage } = useChatStore()
  const [processing, setProcessing] = useState(false)

  const handleSelect = async (modeKey: string) => {
    if (!currentConversationId || processing) return
    setProcessing(true)

    addMessage(currentConversationId, {
      role: 'user',
      type: 'text',
      content: `我选择：${message.metadata?.modes?.find(m => m.key === modeKey)?.label || modeKey}`,
    })

    const responses = await handleModeSelect(modeKey, {
      fileId: message.metadata?.fileId,
      videoUrl: message.metadata?.videoUrl,
    })

    const lastMsgId = responses.reduce<string | null>((_, msg) => {
      return addMessage(currentConversationId, msg)
    }, null)

    const taskMsg = responses.find(r => r.type === 'task-status')
    if (taskMsg?.metadata?.jobId && lastMsgId) {
      subscribeToJob(taskMsg.metadata.jobId, (data) => {
        if (!currentConversationId) return
        updateMessage(currentConversationId, lastMsgId, {
          metadata: {
            ...taskMsg.metadata,
            jobStatus: data.status,
            jobProgress: data.progress,
            jobStep: data.step,
          },
          content: data.status === 'completed'
            ? '任务完成！✅'
            : data.status === 'failed'
            ? '任务失败 ❌'
            : `正在处理... ${data.step || ''}`,
        })
      })
    }

    setProcessing(false)
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
      <p className="text-sm font-medium text-gray-700">{message.content}</p>
      <div className="grid grid-cols-2 gap-2">
        {message.metadata?.modes?.map((mode) => (
          <button
            key={mode.key}
            onClick={() => handleSelect(mode.key)}
            disabled={processing}
            className="flex flex-col items-start p-3 border border-gray-200 rounded-lg hover:border-primary-400 hover:bg-primary-50 transition-colors text-left disabled:opacity-50"
          >
            <span className="text-sm font-medium text-gray-800">{mode.label}</span>
            <span className="text-xs text-gray-500 mt-0.5">{mode.desc}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function subscribeTaskMessage(conversationId: string, msgId: string, taskMsg: Omit<ChatMessage, 'id' | 'createdAt'>) {
  if (!taskMsg.metadata?.jobId) return

  subscribeToJob(taskMsg.metadata.jobId, (data) => {
    useChatStore.getState().updateMessage(conversationId, msgId, {
      metadata: {
        ...taskMsg.metadata,
        jobStatus: data.status,
        jobProgress: data.progress,
        jobStep: data.step,
      },
      content: data.status === 'completed'
        ? '任务完成！✅'
        : data.status === 'failed'
        ? '任务失败 ❌'
        : `正在处理... ${data.step || ''}`,
    })
  })
}

function TaskConfigCard({ message }: { message: ChatMessage }) {
  const { currentConversationId, addMessage } = useChatStore()
  const mode = message.metadata?.mode || 'translate'
  const needsTranslation = mode === 'translate' || mode === 'full_pipeline'
  const needsDubbing = mode === 'tts' || mode === 'full_pipeline'
  const [sourceLanguage, setSourceLanguage] = useState('auto')
  const [targetLanguage, setTargetLanguage] = useState('en')
  const [dubbingLanguage, setDubbingLanguage] = useState('en')
  const [engine, setEngine] = useState<TtsEngine>('edge')
  const [voice, setVoice] = useState(getDefaultVoice('edge', 'en'))
  const [processing, setProcessing] = useState(false)

  const voices = useMemo(() => getVoicesFor(engine, dubbingLanguage), [engine, dubbingLanguage])

  useEffect(() => {
    if (needsDubbing && !voices.some((item) => item.value === voice)) {
      setVoice(getDefaultVoice(engine, dubbingLanguage))
    }
  }, [dubbingLanguage, engine, needsDubbing, voice, voices])

  useEffect(() => {
    if (mode === 'full_pipeline') {
      setDubbingLanguage(targetLanguage)
    }
  }, [mode, targetLanguage])

  const submit = async () => {
    if (!currentConversationId || processing) return
    setProcessing(true)

    const parts = []
    if (needsTranslation) parts.push(`翻译成${getLanguageLabel(targetLanguage)}`)
    if (needsDubbing) parts.push(`配${getLanguageLabel(dubbingLanguage)}，声音 ${voices.find((item) => item.value === voice)?.label || voice}`)

    addMessage(currentConversationId, {
      role: 'user',
      type: 'text',
      content: `参数选择：${parts.join('；')}`,
    })

    const responses = await handleJobConfigSubmit(
      mode,
      {
        fileId: message.metadata?.fileId,
        videoUrl: message.metadata?.videoUrl,
      },
      {
        sourceLanguage,
        targetLanguage,
        dubbingLanguage,
        engine,
        voice,
      }
    )

    let taskMsgId: string | null = null
    let taskMsg: Omit<ChatMessage, 'id' | 'createdAt'> | null = null
    responses.forEach((msg) => {
      const id = addMessage(currentConversationId, msg)
      if (msg.type === 'task-status') {
        taskMsgId = id
        taskMsg = msg
      }
    })

    if (taskMsgId && taskMsg) {
      subscribeTaskMessage(currentConversationId, taskMsgId, taskMsg)
    }

    setProcessing(false)
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <p className="text-sm font-medium text-gray-700">{message.content}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs font-medium text-gray-600">
          源语言
          <select
            value={sourceLanguage}
            onChange={(e) => setSourceLanguage(e.target.value)}
            className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
          >
            {SOURCE_LANGUAGE_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        {needsTranslation && (
          <label className="space-y-1 text-xs font-medium text-gray-600">
            翻译目标语言
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-primary-400"
            >
              {TARGET_LANGUAGE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
        )}

        {needsDubbing && (
          <>
            <label className="space-y-1 text-xs font-medium text-gray-600">
              配音语言
              <select
                value={dubbingLanguage}
                onChange={(e) => setDubbingLanguage(e.target.value)}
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
            <label className="space-y-1 text-xs font-medium text-gray-600 sm:col-span-2">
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
          </>
        )}
      </div>
      <button
        type="button"
        onClick={submit}
        disabled={processing || (needsDubbing && voices.length === 0)}
        className="inline-flex items-center justify-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {processing ? '创建任务中...' : '开始处理'}
      </button>
    </div>
  )
}

export default function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user'
  const { currentConversationId, updateMessage, deleteMessage } = useChatStore()
  const canDelete = Boolean(currentConversationId)
  const isWorking = message.metadata?.jobStatus === 'pending' || message.metadata?.jobStatus === 'processing'
  const [artifacts, setArtifacts] = useState<any[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)

  const fetchArtifacts = useCallback(async () => {
    if (message.metadata?.jobStatus !== 'completed' || !message.metadata?.jobId) return
    try {
      const res = await jobApi.getArtifacts(String(message.metadata.jobId))
      setArtifacts(res.data?.artifacts || [])
    } catch {
      setArtifacts([])
    }
  }, [message.metadata?.jobStatus, message.metadata?.jobId])

  useEffect(() => {
    if (message.metadata?.jobStatus === 'completed' && message.metadata?.jobId) {
      fetchArtifacts()
    }
  }, [message.metadata?.jobStatus, message.metadata?.jobId, fetchArtifacts])

  const handleDownload = async (artifactId: number, name: string) => {
    if (!message.metadata?.jobId) return
    try {
      const res = await jobApi.download(String(message.metadata.jobId), artifactId)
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

  const removeThisMessage = () => {
    if (currentConversationId) {
      deleteMessage(currentConversationId, message.id)
    }
  }

  if (message.type === 'mode-select') {
    return (
      <div className="flex justify-start">
        <div className="max-w-lg">
          <ModeSelectCard message={message} />
        </div>
      </div>
    )
  }

  if (message.type === 'task-config') {
    return (
      <div className="flex justify-start">
        <div className="max-w-lg">
          <TaskConfigCard message={message} />
        </div>
      </div>
    )
  }

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-lg ${isUser ? 'order-1' : ''}`}>
        {isUser && (
          <div className="bg-primary-600 text-white px-4 py-2.5 rounded-2xl rounded-br-md">
            {message.type === 'file' ? (
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4" />
                <div>
                  <p className="text-sm font-medium">{message.metadata?.fileName}</p>
                  <p className="text-xs text-primary-200">
                    {message.metadata?.fileSize
                      ? message.metadata.fileSize > 1024 * 1024
                        ? (message.metadata.fileSize / (1024 * 1024)).toFixed(1) + ' MB'
                        : (message.metadata.fileSize / 1024).toFixed(0) + ' KB'
                      : ''}
                  </p>
                </div>
              </div>
            ) : message.type === 'video-url' ? (
              <div className="flex items-center gap-2">
                <Link className="w-4 h-4" />
                <p className="text-sm break-all">{message.metadata?.videoUrl || message.content}</p>
              </div>
            ) : (
              <p className="text-sm whitespace-pre-wrap">{renderMarkdown(message.content)}</p>
            )}
          </div>
        )}

        {!isUser && (
          <div className="group relative bg-white border border-gray-200 px-4 py-2.5 rounded-2xl rounded-bl-md shadow-sm">
            {canDelete && (
              <button
                type="button"
                onClick={removeThisMessage}
                className="absolute -right-2 -top-2 hidden h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-400 shadow-sm transition hover:border-red-200 hover:text-red-500 group-hover:flex"
                title="删除这条消息"
                aria-label="删除这条消息"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            {message.type === 'task-status' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {message.metadata?.jobStatus === 'completed' ? (
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  ) : message.metadata?.jobStatus === 'failed' ? (
                    <XCircle className="w-4 h-4 text-red-500" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-primary-500 animate-spin" />
                  )}
                  <span className="text-sm text-gray-700">{message.content}</span>
                </div>
                {isWorking && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>{message.metadata?.jobStep || (message.metadata?.jobStatus === 'pending' ? '等待中' : '处理中')}</span>
                      <span>{message.metadata?.jobProgress || 0}%</span>
                    </div>
                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary-500 rounded-full transition-all duration-500"
                        style={{ width: `${message.metadata?.jobProgress || 0}%` }}
                      />
                    </div>
                  </div>
                )}
                {message.metadata?.jobStatus === 'failed' && message.metadata?.jobId && (
                  <div className="mt-1.5 flex items-center gap-3">
                    <button
                      onClick={async () => {
                        if (!currentConversationId) return
                        const jobId = String(message.metadata!.jobId)
                        const msgId = message.id
                        try {
                          await jobApi.retry(jobId)
                          updateMessage(currentConversationId, msgId, {
                            metadata: { ...message.metadata!, jobStatus: 'pending', jobProgress: 0, jobStep: '等待重试' },
                            content: '正在重试...',
                          })
                          subscribeToJob(
                            jobId,
                            (data) => {
                              updateMessage(currentConversationId, msgId, {
                                metadata: {
                                  ...message.metadata!,
                                  jobStatus: data.status,
                                  jobProgress: data.progress,
                                  jobStep: data.step,
                                },
                                content: data.status === 'completed'
                                  ? '任务完成！✅'
                                  : data.status === 'failed'
                                  ? '任务失败 ❌'
                                  : `正在处理... ${data.step || ''}`,
                              })
                            },
                            () => {
                              updateMessage(currentConversationId, msgId, {
                                metadata: { ...message.metadata!, jobStatus: 'failed' },
                                content: '任务失败 ❌',
                              })
                            }
                          )
                        } catch (err: any) {
                          updateMessage(currentConversationId, msgId, {
                            metadata: { ...message.metadata!, jobStatus: 'failed' },
                            content: `任务失败 ❌${err.response?.data?.detail ? `：${err.response.data.detail}` : ''}`,
                          })
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-medium"
                    >
                      <RotateCcw className="w-3 h-3" />
                      重试
                    </button>
                    <button
                      type="button"
                      onClick={removeThisMessage}
                      className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600 font-medium"
                    >
                      <Trash2 className="w-3 h-3" />
                      删除
                    </button>
                  </div>
                )}
                {message.metadata?.jobStatus === 'completed' && artifacts.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <div className="text-xs font-medium text-gray-500">可下载结果</div>
                    {artifacts.map((a) => (
                      <button
                        key={a.artifact_id}
                        onClick={() => handleDownload(a.artifact_id, a.name)}
                        className="flex items-center gap-1.5 text-sm text-primary-600 hover:text-primary-700 w-full text-left"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{a.name}</span>
                        <span className="text-xs text-gray-400 ml-auto shrink-0">
                          {a.size > 1024 * 1024 ? (a.size / (1024 * 1024)).toFixed(1) + ' MB' : a.size > 1024 ? (a.size / 1024).toFixed(0) + ' KB' : ''}
                        </span>
                      </button>
                    ))}
                    <button
                      onClick={() => setDrawerOpen(true)}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-medium"
                    >
                      <Settings2 className="w-3 h-3" />
                      继续调整
                    </button>
                    {message.metadata?.jobId && (
                      <AdjustDrawer
                        open={drawerOpen}
                        onClose={() => setDrawerOpen(false)}
                        jobId={String(message.metadata.jobId)}
                        artifacts={artifacts}
                      />
                    )}
                  </div>
                )}
              </div>
            ) : message.type === 'video-url' ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-gray-800">{message.metadata?.videoTitle}</p>
                <p className="text-xs text-gray-500">平台：{message.metadata?.platform}</p>
              </div>
            ) : (
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{renderMarkdown(message.content)}</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

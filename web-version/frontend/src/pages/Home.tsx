import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Upload, Link, Subtitles, Languages, Mic2, Workflow,
  Sparkles, CheckCircle2, ArrowRight, X, Clock, Trash2,
  PlayCircle, ChevronRight
} from 'lucide-react'
import { fileApi, videoUrlApi } from '../services/api'
import { useChatStore } from '../stores/chatStore'
import {
  getFileUploadedResponse,
  getVideoUrlParsedResponse,
  handleModeSelect as handleModeSelectEngine,
} from '../services/chatEngine'
import { subscribeToJob } from '../services/sseClient'

const MODES = [
  { key: 'transcribe', label: '只生成字幕', desc: 'AI 自动转写视频中的语音为字幕', icon: Subtitles, color: 'bg-blue-50 text-blue-600 border-blue-200 hover:border-blue-400 hover:bg-blue-100' },
  { key: 'translate', label: '翻译字幕', desc: '将字幕翻译为目标语言', icon: Languages, color: 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:border-emerald-400 hover:bg-emerald-100' },
  { key: 'tts', label: '配音合成', desc: '用 AI 语音为字幕配音', icon: Mic2, color: 'bg-purple-50 text-purple-600 border-purple-200 hover:border-purple-400 hover:bg-purple-100' },
  { key: 'full_pipeline', label: '全流程托管', desc: '转写→翻译→配音→合成一步到位', icon: Workflow, color: 'bg-amber-50 text-amber-600 border-amber-200 hover:border-amber-400 hover:bg-amber-100' },
]

interface RecentTask {
  id: string
  videoName: string
  fileId?: number
  createdAt: number
  status: 'pending' | 'processing' | 'completed' | 'failed'
  mode?: string
}

export default function Home() {
  const navigate = useNavigate()
  const { createConversation, addMessage, switchConversation } = useChatStore()
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [showUrlInput, setShowUrlInput] = useState(false)
  const [urlText, setUrlText] = useState('')
  const [recentTasks, setRecentTasks] = useState<RecentTask[]>([])
  const [selectedFile, setSelectedFile] = useState<{ fileId: number; fileName: string; fileSize: number } | null>(null)
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null)
  const [processingMode, setProcessingMode] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try {
      const tasks = JSON.parse(localStorage.getItem('recentTasks') || '[]')
      setRecentTasks(tasks)
    } catch {
      setRecentTasks([])
    }
  }, [])

  const saveTask = (task: RecentTask) => {
    const tasks = [task, ...recentTasks].slice(0, 20)
    localStorage.setItem('recentTasks', JSON.stringify(tasks))
    setRecentTasks(tasks)
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    setUploadProgress(0)

    try {
      const resp = await fileApi.upload(file, (progress) => setUploadProgress(progress))
      const data = resp.data
      setSelectedFile({ fileId: data.file_id, fileName: data.filename, fileSize: data.size })
    } catch (err: any) {
      alert(`上传失败：${err.response?.data?.detail || err.message}`)
    } finally {
      setUploading(false)
      setUploadProgress(0)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleUrlSubmit = async () => {
    if (!urlText.trim()) return
    const url = urlText.trim()

    setShowUrlInput(false)
    setUrlText('')

    try {
      const resp = await videoUrlApi.parse(url)
      const info = resp.data
      setSelectedUrl(info.url)
    } catch (err: any) {
      alert(`解析失败：${err.response?.data?.detail || err.message}`)
    }
  }

  const handleModeSelect = async (modeKey: string) => {
    if (processingMode) return
    setProcessingMode(true)

    const convId = createConversation()

    if (selectedFile) {
      addMessage(convId, {
        role: 'user',
        type: 'file',
        content: `上传了文件: ${selectedFile.fileName}`,
        metadata: { fileName: selectedFile.fileName, fileSize: selectedFile.fileSize },
      })

      const responses = getFileUploadedResponse(selectedFile.fileId, selectedFile.fileName, selectedFile.fileSize)
      responses.forEach((msg) => addMessage(convId, msg))

      const modeResponses = await handleModeSelectEngine(modeKey, { fileId: selectedFile.fileId })
      let taskMsgId: string | null = null
      let taskMsg: any = null

      modeResponses.forEach((msg) => {
        const id = addMessage(convId, msg)
        if (msg.type === 'task-status') {
          taskMsgId = id
          taskMsg = msg
        }
      })

      if (taskMsgId && taskMsg?.metadata?.jobId) {
        subscribeToJob(taskMsg.metadata.jobId, (data) => {
          const store = useChatStore.getState()
          store.updateMessage(convId, taskMsgId!, {
            metadata: { ...taskMsg.metadata, jobStatus: data.status, jobProgress: data.progress, jobStep: data.step },
            content: data.status === 'completed' ? '任务完成！✅' : data.status === 'failed' ? '任务失败 ❌' : `正在处理... ${data.step || ''}`,
          })
        })
      }

      saveTask({
        id: Date.now().toString(),
        videoName: selectedFile.fileName,
        fileId: selectedFile.fileId,
        createdAt: Date.now(),
        status: 'processing',
        mode: modeKey,
      })
    } else if (selectedUrl) {
      addMessage(convId, {
        role: 'user',
        type: 'video-url',
        content: `视频链接: ${selectedUrl}`,
        metadata: { videoUrl: selectedUrl },
      })

      const responses = getVideoUrlParsedResponse({ title: selectedUrl, platform: '未知', url: selectedUrl })
      responses.forEach((msg) => addMessage(convId, msg))

      const modeResponses = await handleModeSelectEngine(modeKey, { videoUrl: selectedUrl })
      let taskMsgId: string | null = null
      let taskMsg: any = null

      modeResponses.forEach((msg) => {
        const id = addMessage(convId, msg)
        if (msg.type === 'task-status') {
          taskMsgId = id
          taskMsg = msg
        }
      })

      if (taskMsgId && taskMsg?.metadata?.jobId) {
        subscribeToJob(taskMsg.metadata.jobId, (data) => {
          const store = useChatStore.getState()
          store.updateMessage(convId, taskMsgId!, {
            metadata: { ...taskMsg.metadata, jobStatus: data.status, jobProgress: data.progress, jobStep: data.step },
            content: data.status === 'completed' ? '任务完成！✅' : data.status === 'failed' ? '任务失败 ❌' : `正在处理... ${data.step || ''}`,
          })
        })
      }

      saveTask({
        id: Date.now().toString(),
        videoName: selectedUrl,
        createdAt: Date.now(),
        status: 'processing',
        mode: modeKey,
      })
    }

    setSelectedFile(null)
    setSelectedUrl(null)
    setProcessingMode(false)
    switchConversation(convId)
    navigate(`/chat/${convId}`)
  }

  const handleTaskClick = (task: RecentTask) => {
    if (task.fileId) {
      navigate(`/workspace/${task.fileId}`)
    }
  }

  const deleteTask = (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const newTasks = recentTasks.filter((t) => t.id !== taskId)
    localStorage.setItem('recentTasks', JSON.stringify(newTasks))
    setRecentTasks(newTasks)
  }

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp)
    return date.toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  const statusConfig = {
    pending: { label: '等待中', class: 'bg-yellow-100 text-yellow-700' },
    processing: { label: '处理中', class: 'bg-blue-100 text-blue-700' },
    completed: { label: '已完成', class: 'bg-green-100 text-green-700' },
    failed: { label: '失败', class: 'bg-red-100 text-red-700' },
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 py-6">
      {/* Hero Section */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-0 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="px-6 py-8 sm:px-8 lg:px-10 lg:py-12">
            <div className="mb-6 inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700">
              <Sparkles className="h-4 w-4" />
              AI 视频字幕与翻译自动化
            </div>
            <h1 className="max-w-3xl text-4xl font-bold leading-tight text-slate-950 sm:text-5xl">
              智影字幕通
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">
              上传一段视频，让 AI 完成转写、断句、翻译、配音和导出编排。面向内容团队、课程剪辑和短视频出海。
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                <Upload className="h-4 w-4" />
                上传视频交给 AI
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => setShowUrlInput(!showUrlInput)}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
              >
                <Link className="h-4 w-4" />
                粘贴视频链接
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 bg-slate-950 p-6 text-white lg:border-l lg:border-t-0 lg:p-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-5">
              <div>
                <p className="text-sm text-slate-300">AI Workflow</p>
                <h2 className="mt-1 text-xl font-semibold">从原片到多语成片</h2>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-md bg-cyan-400 text-slate-950">
                <Sparkles className="h-6 w-6" />
              </div>
            </div>
            <div className="mt-6 space-y-4">
              {[
                { label: '内容理解', value: '镜头 / 语音 / 说话人' },
                { label: '字幕生成', value: '转写 / 断句 / 时间轴' },
                { label: '多语改写', value: '翻译 / 润色 / 本地化' },
                { label: '成片交付', value: '配音 / 嵌字 / 导出' },
              ].map((step, index) => (
                <div key={step.label} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white text-sm font-bold text-slate-950">
                      {index + 1}
                    </div>
                    {index < 3 && <div className="my-2 h-9 w-px bg-white/15" />}
                  </div>
                  <div className="pb-2">
                    <p className="font-semibold text-white">{step.label}</p>
                    <p className="mt-1 text-sm text-slate-300">{step.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Upload Progress */}
      {uploading && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-700">上传中...</span>
            <span className="text-sm text-slate-500">{uploadProgress}%</span>
          </div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-primary-500 transition-all duration-300 rounded-full" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}

      {/* URL Input */}
      {showUrlInput && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex gap-2">
            <input
              type="url"
              value={urlText}
              onChange={(e) => setUrlText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleUrlSubmit()}
              placeholder="粘贴视频链接（B站/抖音/YouTube等）"
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
              autoFocus
            />
            <button onClick={handleUrlSubmit} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">
              解析
            </button>
            <button onClick={() => { setShowUrlInput(false); setUrlText('') }} className="px-2 py-2 text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mode Selection */}
      {(selectedFile || selectedUrl) && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">选择处理模式</h2>
            <p className="text-sm text-slate-500 mt-1">
              {selectedFile ? `文件: ${selectedFile.fileName}` : `链接: ${selectedUrl}`}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MODES.map((mode) => {
              const Icon = mode.icon
              return (
                <button
                  key={mode.key}
                  onClick={() => handleModeSelect(mode.key)}
                  disabled={processingMode}
                  className={`flex flex-col items-start p-4 border rounded-xl transition-all text-left disabled:opacity-50 ${mode.color}`}
                >
                  <Icon className="w-6 h-6 mb-2" />
                  <span className="text-sm font-semibold">{mode.label}</span>
                  <span className="text-xs mt-1 opacity-75">{mode.desc}</span>
                </button>
              )
            })}
          </div>
          <button
            onClick={() => { setSelectedFile(null); setSelectedUrl(null) }}
            className="mt-3 text-sm text-slate-400 hover:text-slate-600"
          >
            取消选择
          </button>
        </section>
      )}

      {/* Recent Tasks */}
      {recentTasks.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Clock className="w-5 h-5 text-slate-400" />
              最近任务
            </h2>
            <button
              onClick={() => navigate('/tasks')}
              className="text-sm text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1"
            >
              查看全部
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-2">
            {recentTasks.slice(0, 5).map((task) => {
              const status = statusConfig[task.status]
              return (
                <div
                  key={task.id}
                  onClick={() => handleTaskClick(task)}
                  className="flex items-center gap-3 p-3 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors group"
                >
                  <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                    <PlayCircle className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{task.videoName}</p>
                    <p className="text-xs text-slate-500">{formatTime(task.createdAt)}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${status.class}`}>
                    {status.label}
                  </span>
                  <button
                    onClick={(e) => deleteTask(task.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-300 hover:text-red-500 transition-opacity"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Features */}
      <section className="grid gap-5 md:grid-cols-3">
        {[
          { icon: Sparkles, title: 'AI 自动拆解视频', desc: '自动识别语音、说话人、段落和字幕时间轴，把素材变成可编辑的结构化内容。', color: 'bg-amber-50 text-amber-700' },
          { icon: Languages, title: '字幕翻译与本地化', desc: '面向短视频、课程和海外发布场景，保留语气、节奏和专有名词的一致性。', color: 'bg-emerald-50 text-emerald-700' },
          { icon: Mic2, title: 'AI 配音与音色复刻', desc: '多角色配音、音色克隆、字幕对齐同步推进，减少反复导出和手工校准。', color: 'bg-purple-50 text-purple-700' },
        ].map((item) => {
          const Icon = item.icon
          return (
            <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-md ${item.color}`}>
                <Icon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-950">{item.title}</h3>
              <p className="mt-3 text-sm leading-6 text-slate-600">{item.desc}</p>
              <div className="mt-5 flex items-center gap-2 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                已接入自动化任务链路
              </div>
            </div>
          )
        })}
      </section>

      <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="video/*,audio/*" className="hidden" />
    </div>
  )
}

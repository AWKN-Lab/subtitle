import { ChatMessage } from '../stores/chatStore'
import { jobApi, videoUrlApi } from './api'
import { getDefaultVoice } from '../config/desktopOptions'

type Intent =
  | 'greeting'
  | 'help'
  | 'upload_video'
  | 'parse_url'
  | 'transcribe'
  | 'translate'
  | 'tts'
  | 'full_pipeline'
  | 'check_status'
  | 'unknown'

const MODE_MAP: Record<string, { key: string; label: string; desc: string }> = {
  transcribe: { key: 'transcribe', label: '只生成字幕', desc: 'AI 自动转写视频中的语音为字幕' },
  translate: { key: 'translate', label: '翻译字幕', desc: '将字幕翻译为目标语言' },
  tts: { key: 'tts', label: '配音合成', desc: '用 AI 语音为字幕配音' },
  full_pipeline: { key: 'full_pipeline', label: '全流程托管', desc: '转写→翻译→配音→合成一步到位' },
}

export function parseIntent(message: string): Intent {
  const m = message.toLowerCase().trim()
  if (/^https?:\/\/.+/i.test(m)) return 'parse_url'
  if (/^(你好|hi|hello|hey|嗨|哈喽)/.test(m)) return 'greeting'
  if (/(帮助|help|怎么用|功能|能做什么)/.test(m)) return 'help'
  if (/(上传|视频文件|本地视频|拖拽)/.test(m)) return 'upload_video'
  if (/(链接|url|网址|bilibili|b站|抖音|youtube|下载视频)/.test(m)) return 'parse_url'
  if (/(只生成字幕|转写|识别|语音转文字|whisper)/.test(m)) return 'transcribe'
  if (/(翻译|translate|中英|英中|多语)/.test(m)) return 'translate'
  if (/(配音|tts|语音合成|朗读|声音)/.test(m)) return 'tts'
  if (/(全流程|全部|一步到位|完整|托管)/.test(m)) return 'full_pipeline'
  if (/(进度|状态|怎么样了|完成没|job)/.test(m)) return 'check_status'
  return 'unknown'
}

export function getWelcomeMessages(): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  return [
    {
      role: 'assistant',
      type: 'text',
      content: '你好！我是智影字幕通 AI 助手 🎬\n\n我可以帮你处理视频字幕，支持以下方式：',
    },
    {
      role: 'assistant',
      type: 'text',
      content: '📎 **上传视频** — 点击下方上传按钮或拖拽文件\n🔗 **视频链接** — 粘贴 B站/抖音/YouTube 等链接\n💬 **文字指令** — 直接告诉我你想做什么\n\n试试上传一个视频，或者粘贴视频链接吧！',
    },
  ]
}

export function getHelpResponse(): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  return [
    {
      role: 'assistant',
      type: 'text',
      content:
        '我可以帮你完成以下操作：\n\n' +
        '1️⃣ **生成字幕** — 上传视频，AI 自动转写语音为字幕\n' +
        '2️⃣ **翻译字幕** — 将字幕翻译为其他语言\n' +
        '3️⃣ **配音合成** — 用 AI 语音为字幕配音\n' +
        '4️⃣ **全流程** — 转写→翻译→配音→合成一步到位\n\n' +
        '你也可以直接粘贴视频链接，我会帮你下载并处理。',
    },
  ]
}

export function getGreetingResponse(): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  return [
    {
      role: 'assistant',
      type: 'text',
      content: '你好！有什么视频需要处理吗？上传视频或粘贴链接即可开始 😊',
    },
  ]
}

export function getFileUploadedResponse(
  fileId: number,
  fileName: string,
  fileSize: number
): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  const sizeStr =
    fileSize > 1024 * 1024
      ? (fileSize / (1024 * 1024)).toFixed(1) + ' MB'
      : (fileSize / 1024).toFixed(0) + ' KB'

  return [
    {
      role: 'assistant',
      type: 'text',
      content: `已收到文件 **${fileName}**（${sizeStr}）✅\n\n请选择处理模式：`,
    },
    {
      role: 'assistant',
      type: 'mode-select',
      content: '选择处理模式',
      metadata: {
        fileId,
        fileName,
        modes: Object.values(MODE_MAP),
      },
    },
  ]
}

export function getVideoUrlParsedResponse(
  info: { title: string; platform: string; thumbnail?: string; duration?: number; url: string }
): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  const durationStr = info.duration
    ? `${Math.floor(info.duration / 60)}分${info.duration % 60}秒`
    : '未知'

  return [
    {
      role: 'assistant',
      type: 'video-url',
      content: `检测到视频：**${info.title}**\n平台：${info.platform} | 时长：${durationStr}`,
      metadata: {
        videoTitle: info.title,
        platform: info.platform,
        thumbnail: info.thumbnail,
        videoUrl: info.url,
      },
    },
    {
      role: 'assistant',
      type: 'text',
      content: '是否下载并处理这个视频？下载后请选择处理模式：',
    },
    {
      role: 'assistant',
      type: 'mode-select',
      content: '选择处理模式',
      metadata: {
        videoUrl: info.url,
        modes: Object.values(MODE_MAP),
      },
    },
  ]
}

export async function handleModeSelect(
  mode: string,
  context: { fileId?: number; videoUrl?: string }
): Promise<Omit<ChatMessage, 'id' | 'createdAt'>[]> {
  if (mode !== 'transcribe') {
    return [
      {
        role: 'assistant',
        type: 'task-config',
        content: getConfigPrompt(mode),
        metadata: {
          fileId: context.fileId,
          videoUrl: context.videoUrl,
          mode,
        },
      },
    ]
  }

  return createJobForMode(mode, context)
}

export async function handleJobConfigSubmit(
  mode: string,
  context: { fileId?: number; videoUrl?: string },
  config: {
    sourceLanguage?: string
    targetLanguage?: string
    dubbingLanguage?: string
    engine?: string
    voice?: string
    rate?: number
    pitch?: number
  }
): Promise<Omit<ChatMessage, 'id' | 'createdAt'>[]> {
  const options: Record<string, any> = {}

  if (config.sourceLanguage) {
    options.source_lang = config.sourceLanguage
  }
  if (config.targetLanguage && (mode === 'translate' || mode === 'full_pipeline')) {
    options.target_lang = config.targetLanguage
  }
  if (mode === 'tts' || mode === 'full_pipeline') {
    const engine = config.engine || 'edge'
    const dubbingLanguage = config.dubbingLanguage || config.targetLanguage || 'en'
    options.engine = engine
    options.language = dubbingLanguage === 'tl' ? 'fil' : dubbingLanguage
    options.voice = config.voice || getDefaultVoice(engine as any, dubbingLanguage)
    if (config.rate && config.rate !== 1.0) {
      options.rate = config.rate
    }
    if (config.pitch && config.pitch !== 1.0) {
      options.pitch = config.pitch
    }
  }

  return createJobForMode(mode, context, options)
}

function getConfigPrompt(mode: string) {
  switch (mode) {
    case 'translate':
      return '请选择字幕要翻译成什么语言：'
    case 'tts':
      return '请选择配音语言和声音：'
    case 'full_pipeline':
      return '请选择翻译目标语言，以及后续配音使用的语言和声音：'
    default:
      return '请选择任务参数：'
  }
}

async function createJobForMode(
  mode: string,
  context: { fileId?: number; videoUrl?: string },
  options: Record<string, string> = {}
): Promise<Omit<ChatMessage, 'id' | 'createdAt'>[]> {
  let fileId = context.fileId

  if (!fileId && context.videoUrl) {
    const resp = await videoUrlApi.download(context.videoUrl)
    fileId = resp.data.file_id
  }

  if (!fileId) {
    return [
      {
        role: 'assistant',
        type: 'text',
        content: '⚠️ 未找到视频文件，请先上传视频或粘贴视频链接。',
      },
    ]
  }

  const steps = getStepsForMode(mode)
  try {
    const resp = await jobApi.create({
      file_id: fileId,
      steps,
      mode,
      options,
    })
    const jobId = resp.data.job_id || resp.data.id

    return [
      {
        role: 'assistant',
        type: 'task-status',
        content: `任务已创建！正在处理中...`,
        metadata: {
          jobId: String(jobId),
          jobStatus: 'processing',
          jobProgress: 0,
          jobStep: steps[0] || '准备中',
        },
      },
    ]
  } catch (err: any) {
    return [
      {
        role: 'assistant',
        type: 'text',
        content: `❌ 创建任务失败：${err.response?.data?.detail || err.message}`,
      },
    ]
  }
}

function getStepsForMode(mode: string): string[] {
  switch (mode) {
    case 'transcribe':
      return ['transcribe']
    case 'translate':
      return ['transcribe', 'translate']
    case 'tts':
      return ['transcribe', 'synthesize']
    case 'full_pipeline':
      return ['transcribe', 'translate', 'synthesize', 'merge', 'burn']
    default:
      return ['transcribe']
  }
}

export function getUnknownResponse(): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  return [
    {
      role: 'assistant',
      type: 'text',
      content:
        '我不太理解你的意思 😅\n\n你可以：\n- 上传视频文件\n- 粘贴视频链接\n- 说"帮助"查看功能列表',
    },
  ]
}

export function getModeSelectResponse(intent: string): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  const modeMap: Record<string, { key: string; label: string }> = {
    transcribe: { key: 'transcribe', label: '只生成字幕' },
    translate: { key: 'translate', label: '翻译字幕' },
    tts: { key: 'tts', label: '配音合成' },
    full_pipeline: { key: 'full_pipeline', label: '全流程托管' },
  }
  const mode = modeMap[intent]
  if (!mode) return getHelpResponse()

  return [
    {
      role: 'assistant',
      type: 'text',
      content: `好的，我来帮你**${mode.label}**！\n\n请先上传视频文件或粘贴视频链接，然后选择处理模式：`,
    },
    {
      role: 'assistant',
      type: 'mode-select',
      content: '选择处理模式',
      metadata: { modes: Object.values(MODE_MAP) },
    },
  ]
}

export function getSmartUnknownResponse(_input: string): Omit<ChatMessage, 'id' | 'createdAt'>[] {
  return [
    {
      role: 'assistant',
      type: 'text',
      content:
        '我目前支持以下操作：\n\n' +
        '🔗 **粘贴视频链接** — 直接在输入框粘贴 B站/抖音/YouTube 链接\n' +
        '📎 **上传视频** — 点击下方上传按钮\n' +
        '📝 **生成字幕** — 说"帮我生成字幕"\n' +
        '🌐 **翻译字幕** — 说"翻译成英语"\n' +
        '🎙️ **配音合成** — 说"帮我配音"\n' +
        '🚀 **全流程** — 说"全流程处理"\n\n' +
        '试试看？',
    },
  ]
}

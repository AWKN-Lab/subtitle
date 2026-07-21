import { useState, useRef } from 'react'
import { Upload, Link, Send, X } from 'lucide-react'
import { useChatStore } from '../stores/chatStore'
import { fileApi, videoUrlApi } from '../services/api'
import { parseIntent, getGreetingResponse, getHelpResponse, getSmartUnknownResponse, getModeSelectResponse, getFileUploadedResponse, getVideoUrlParsedResponse } from '../services/chatEngine'

export default function ChatInput() {
  const [text, setText] = useState('')
  const [showUrlInput, setShowUrlInput] = useState(false)
  const [urlText, setUrlText] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { currentConversationId, addMessage } = useChatStore()

  const sendTextMessage = async (content: string) => {
    const trimmed = content.trim()
    if (!trimmed || !currentConversationId) return
    addMessage(currentConversationId, { role: 'user', type: 'text', content: trimmed })
    const intent = parseIntent(trimmed)

    if (intent === 'parse_url') {
      addMessage(currentConversationId, { role: 'assistant', type: 'text', content: '正在解析视频链接...' })
      try {
        const resp = await videoUrlApi.parse(trimmed)
        const info = resp.data
        const responses = getVideoUrlParsedResponse(info)
        responses.forEach((msg) => addMessage(currentConversationId, msg))
      } catch (err: any) {
        addMessage(currentConversationId, {
          role: 'assistant', type: 'text',
          content: `❌ 解析失败：${err.response?.data?.detail || err.message}`,
        })
      }
    } else if (intent === 'transcribe' || intent === 'translate' || intent === 'tts' || intent === 'full_pipeline') {
      const responses = getModeSelectResponse(intent)
      responses.forEach((msg) => addMessage(currentConversationId, msg))
    } else if (intent === 'greeting') {
      getGreetingResponse().forEach((msg) => addMessage(currentConversationId, msg))
    } else if (intent === 'help') {
      getHelpResponse().forEach((msg) => addMessage(currentConversationId, msg))
    } else {
      getSmartUnknownResponse(trimmed).forEach((msg) => addMessage(currentConversationId, msg))
    }
    setText('')
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendTextMessage(text)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !currentConversationId) return

    addMessage(currentConversationId, {
      role: 'user',
      type: 'file',
      content: `上传了文件: ${file.name}`,
      metadata: { fileName: file.name, fileSize: file.size },
    })

    setUploading(true)
    setUploadProgress(0)

    try {
      const resp = await fileApi.upload(file, (progress) => setUploadProgress(progress))
      const data = resp.data
      const responses = getFileUploadedResponse(data.file_id, data.filename, data.size)
      responses.forEach((msg) => addMessage(currentConversationId, msg))
    } catch (err: any) {
      addMessage(currentConversationId, {
        role: 'assistant',
        type: 'text',
        content: `❌ 上传失败：${err.response?.data?.detail || err.message}`,
      })
    } finally {
      setUploading(false)
      setUploadProgress(0)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleUrlSubmit = async () => {
    if (!urlText.trim() || !currentConversationId) return
    const url = urlText.trim()

    addMessage(currentConversationId, {
      role: 'user',
      type: 'video-url',
      content: `视频链接: ${url}`,
      metadata: { videoUrl: url },
    })

    setShowUrlInput(false)
    setUrlText('')

    addMessage(currentConversationId, {
      role: 'assistant',
      type: 'text',
      content: '正在解析视频链接...',
    })

    try {
      const resp = await videoUrlApi.parse(url)
      const info = resp.data
      const responses = getVideoUrlParsedResponse(info)
      responses.forEach((msg) => addMessage(currentConversationId, msg))
    } catch (err: any) {
      addMessage(currentConversationId, {
        role: 'assistant',
        type: 'text',
        content: `❌ 解析失败：${err.response?.data?.detail || err.message}`,
      })
    }
  }

  return (
    <div className="border-t bg-white">
      {uploading && (
        <div className="px-4 pt-2">
          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-primary-500 transition-all duration-300 rounded-full"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
          <p className="text-xs text-gray-400 mt-1">上传中 {uploadProgress}%</p>
        </div>
      )}

      {showUrlInput && (
        <div className="px-4 pt-3 flex gap-2">
          <input
            type="url"
            value={urlText}
            onChange={(e) => setUrlText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleUrlSubmit()}
            placeholder="粘贴视频链接（B站/抖音/YouTube等）"
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
            autoFocus
          />
          <button onClick={handleUrlSubmit} className="px-3 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">
            解析
          </button>
          <button onClick={() => { setShowUrlInput(false); setUrlText('') }} className="px-2 py-2 text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="px-4 py-3 flex items-end gap-2">
        <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="video/*,audio/*" className="hidden" />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="p-2 text-gray-400 hover:text-primary-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
          title="上传视频/音频"
        >
          <Upload className="w-5 h-5" />
        </button>
        <button
          onClick={() => setShowUrlInput(!showUrlInput)}
          className={`p-2 rounded-lg transition-colors ${showUrlInput ? 'text-primary-600 bg-primary-50' : 'text-gray-400 hover:text-primary-600 hover:bg-gray-100'}`}
          title="粘贴视频链接"
        >
          <Link className="w-5 h-5" />
        </button>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入消息，或上传视频/粘贴链接..."
          rows={1}
          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm resize-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none max-h-32"
          style={{ minHeight: '40px' }}
        />
        <button
          onClick={() => sendTextMessage(text)}
          disabled={!text.trim() || uploading}
          className="p-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Send className="w-5 h-5" />
        </button>
      </div>
    </div>
  )
}

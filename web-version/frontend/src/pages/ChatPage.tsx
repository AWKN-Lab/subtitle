import { useState, useEffect, useRef } from 'react'
import { MessageSquare, Plus, Menu, X, Trash2, Pencil, Check } from 'lucide-react'
import { useChatStore } from '../stores/chatStore'
import ChatInput from '../components/ChatInput'
import MessageBubble from '../components/MessageBubble'
import { getWelcomeMessages } from '../services/chatEngine'

export default function ChatPage() {
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth >= 768)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const editInputRef = useRef<HTMLInputElement>(null)
  const {
    conversations,
    currentConversationId,
    messages,
    createConversation,
    switchConversation,
    deleteConversation,
    updateConversationTitle,
    addMessage,
  } = useChatStore()

  const currentMessages = currentConversationId ? messages[currentConversationId] || [] : []

  useEffect(() => {
    if (!currentConversationId) {
      const id = createConversation()
      const welcomeMsgs = getWelcomeMessages()
      welcomeMsgs.forEach((msg) => addMessage(id, msg))
    }
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentMessages.length])

  const handleNewConversation = () => {
    const id = createConversation()
    const welcomeMsgs = getWelcomeMessages()
    welcomeMsgs.forEach((msg) => addMessage(id, msg))
  }

  const handleStartRename = (id: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setEditingId(id)
    setEditingTitle(title)
    setTimeout(() => editInputRef.current?.select(), 0)
  }

  const handleConfirmRename = () => {
    if (editingId && editingTitle.trim()) {
      updateConversationTitle(editingId, editingTitle.trim())
    }
    setEditingId(null)
    setEditingTitle('')
  }

  const handleCancelRename = () => {
    setEditingId(null)
    setEditingTitle('')
  }

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleConfirmRename()
    if (e.key === 'Escape') handleCancelRename()
  }

  return (
    <div className="flex h-[calc(100vh-64px)]">
      <div className={`${sidebarOpen ? 'w-64' : 'w-0'} transition-all duration-300 bg-gray-50 border-r overflow-hidden flex-shrink-0`}>
        <div className="w-64 h-full flex flex-col">
          <div className="p-3">
            <button
              onClick={handleNewConversation}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              新对话
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-2">
            {conversations.map((conv) => (
              <div
                key={conv.id}
                onClick={() => { if (editingId !== conv.id) switchConversation(conv.id) }}
                className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer text-sm mb-0.5 transition-colors ${
                  conv.id === currentConversationId
                    ? 'bg-primary-50 text-primary-700 font-medium'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <MessageSquare className="w-4 h-4 flex-shrink-0" />
                {editingId === conv.id ? (
                  <div className="flex-1 flex items-center gap-1">
                    <input
                      ref={editInputRef}
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={handleRenameKeyDown}
                      onBlur={handleConfirmRename}
                      className="flex-1 min-w-0 px-1 py-0.5 text-sm border border-primary-300 rounded focus:outline-none focus:ring-1 focus:ring-primary-500 bg-white"
                      onClick={(e) => e.stopPropagation()}
                    />
                    <button
                      onClick={(e) => { e.stopPropagation(); handleConfirmRename() }}
                      className="p-0.5 text-primary-600 hover:text-primary-800"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="truncate flex-1">{conv.title}</span>
                    <button
                      onClick={(e) => handleStartRename(conv.id, conv.title, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-primary-600 transition-all"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteConversation(conv.id) }}
                      className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center gap-2 px-4 py-2 border-b bg-white">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <span className="text-sm text-gray-500">AI 字幕助手</span>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-4">
            {currentMessages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            <div ref={messagesEndRef} />
          </div>
        </div>

        <ChatInput />
      </div>
    </div>
  )
}

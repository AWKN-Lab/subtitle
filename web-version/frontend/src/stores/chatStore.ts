import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  type: 'text' | 'file' | 'video-url' | 'task-status' | 'result' | 'mode-select' | 'task-config'
  content: string
  metadata?: {
    fileId?: number
    fileName?: string
    fileSize?: number
    videoUrl?: string
    videoTitle?: string
    platform?: string
    thumbnail?: string
    jobId?: string
    jobStatus?: string
    jobProgress?: number
    jobStep?: string
    artifacts?: Array<{ name: string; url: string }>
    modes?: Array<{ key: string; label: string; desc: string }>
    mode?: string
  }
  createdAt: string
}

export interface Conversation {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messageCount: number
}

interface ChatState {
  conversations: Conversation[]
  currentConversationId: string | null
  messages: Record<string, ChatMessage[]>

  createConversation: () => string
  switchConversation: (id: string) => void
  deleteConversation: (id: string) => void
  addMessage: (conversationId: string, msg: Omit<ChatMessage, 'id' | 'createdAt'>) => string
  updateMessage: (conversationId: string, msgId: string, updates: Partial<ChatMessage>) => void
  deleteMessage: (conversationId: string, msgId: string) => void
  getCurrentMessages: () => ChatMessage[]
  updateConversationTitle: (id: string, title: string) => void
}

const generateId = () => Math.random().toString(36).substring(2, 15) + Date.now().toString(36)

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      conversations: [],
      currentConversationId: null,
      messages: {},

      createConversation: () => {
        const id = generateId()
        const now = new Date().toISOString()
        const conv: Conversation = {
          id,
          title: '新对话',
          createdAt: now,
          updatedAt: now,
          messageCount: 0,
        }
        set((s) => ({
          conversations: [conv, ...s.conversations],
          currentConversationId: id,
          messages: { ...s.messages, [id]: [] },
        }))
        return id
      },

      switchConversation: (id) => {
        set({ currentConversationId: id })
      },

      deleteConversation: (id) => {
        set((s) => {
          const { [id]: _, ...rest } = s.messages
          const convs = s.conversations.filter((c) => c.id !== id)
          const newCurrentId =
            s.currentConversationId === id
              ? convs[0]?.id || null
              : s.currentConversationId
          return {
            conversations: convs,
            currentConversationId: newCurrentId,
            messages: rest,
          }
        })
      },

      addMessage: (conversationId, msg) => {
        const msgId = generateId()
        const fullMsg: ChatMessage = {
          ...msg,
          id: msgId,
          createdAt: new Date().toISOString(),
        }
        set((s) => {
          const msgs = s.messages[conversationId] || []
          const conv = s.conversations.find((c) => c.id === conversationId)
          let title = conv?.title || '新对话'
          if (msgs.length === 0 && msg.role === 'user' && msg.type === 'text') {
            title = msg.content.slice(0, 20) + (msg.content.length > 20 ? '...' : '')
          }
          return {
            messages: { ...s.messages, [conversationId]: [...msgs, fullMsg] },
            conversations: s.conversations.map((c) =>
              c.id === conversationId
                ? { ...c, updatedAt: new Date().toISOString(), messageCount: msgs.length + 1, title }
                : c
            ),
          }
        })
        return msgId
      },

      updateMessage: (conversationId, msgId, updates) => {
        set((s) => {
          const msgs = s.messages[conversationId] || []
          return {
            messages: {
              ...s.messages,
              [conversationId]: msgs.map((m) =>
                m.id === msgId ? { ...m, ...updates } : m
              ),
            },
          }
        })
      },

      deleteMessage: (conversationId, msgId) => {
        set((s) => {
          const msgs = s.messages[conversationId] || []
          const nextMsgs = msgs.filter((m) => m.id !== msgId)
          return {
            messages: {
              ...s.messages,
              [conversationId]: nextMsgs,
            },
            conversations: s.conversations.map((c) =>
              c.id === conversationId
                ? { ...c, updatedAt: new Date().toISOString(), messageCount: nextMsgs.length }
                : c
            ),
          }
        })
      },

      getCurrentMessages: () => {
        const s = get()
        if (!s.currentConversationId) return []
        return s.messages[s.currentConversationId] || []
      },

      updateConversationTitle: (id, title) => {
        set((s) => ({
          conversations: s.conversations.map((c) =>
            c.id === id ? { ...c, title } : c
          ),
        }))
      },
    }),
    {
      name: 'chat-storage',
    }
  )
)

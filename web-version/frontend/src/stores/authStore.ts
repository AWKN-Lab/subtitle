import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface User {
  id: string
  email: string
  nickname: string | null
}

interface AuthState {
  user: User | null
  accessToken: string | null
  refreshToken: string | null
  isAuthenticated: boolean
  showLoginModal: boolean
  pendingAction: (() => void) | null

  loginSuccess: (token: string, userId: string, email?: string) => void
  setShowLoginModal: (show: boolean, pendingAction?: () => void) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      showLoginModal: false,
      pendingAction: null,

      loginSuccess: (token, userId, email) => {
        const user: User = { id: userId, email: email || '', nickname: null }
        set({
          accessToken: token,
          refreshToken: token,
          user,
          isAuthenticated: true,
          showLoginModal: false,
        })
      },

      setShowLoginModal: (show, pendingAction) =>
        set({ showLoginModal: show, pendingAction: pendingAction || null }),

      logout: () =>
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          isAuthenticated: false,
          showLoginModal: false,
          pendingAction: null,
        }),
    }),
    {
      name: 'auth-storage',
    }
  )
)
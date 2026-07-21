import { useState } from 'react'
import { X, Mail, Lock, ArrowRight, Send } from 'lucide-react'
import { useAuthStore } from '../stores/authStore'
import { authApi } from '../services/api'

interface LoginModalProps {
  onSuccess?: () => void
}

export default function LoginModal({ onSuccess }: LoginModalProps) {
  const { showLoginModal, setShowLoginModal, pendingAction, loginSuccess } = useAuthStore()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [sendingCode, setSendingCode] = useState(false)
  const [countdown, setCountdown] = useState(0)

  if (!showLoginModal) return null

  const handleClose = () => {
    setShowLoginModal(false)
    setError('')
    setEmail('')
    setPassword('')
    setConfirmPassword('')
    setCode('')
  }

  const sendCode = async () => {
    if (!email) { setError('请输入邮箱'); return }
    setSendingCode(true)
    setError('')
    try {
      await authApi.register(email, '000000', '000000')
      setCountdown(60)
      const timer = setInterval(() => {
        setCountdown(prev => {
          if (prev <= 1) { clearInterval(timer); return 0 }
          return prev - 1
        })
      }, 1000)
    } catch (err: any) {
      setError(err.response?.data?.detail || '发送失败')
    } finally {
      setSendingCode(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      if (mode === 'register' && password !== confirmPassword) {
        setError('两次密码输入不一致'); setLoading(false); return
      }

      const resp = mode === 'login'
        ? await authApi.login(email, password)
        : await authApi.register(email, password, code)
      const data = resp.data

      if (mode === 'register' && data.user_id && !data.token) {
        const loginResp = await authApi.login(email, password)
        const loginData = loginResp.data
        loginSuccess(loginData.token, String(loginData.user_id), email)
      } else {
        loginSuccess(data.token, String(data.user_id), email)
      }

      if (pendingAction) {
        pendingAction()
      } else if (onSuccess) {
        onSuccess()
      }

      handleClose()
    } catch (err: any) {
      setError(err.response?.data?.detail || (mode === 'login' ? '登录失败，请重试' : '注册失败，请重试'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={handleClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-900">
            {mode === 'login' ? '登录智影字幕通' : '注册智影字幕通'}
          </h2>
          <button onClick={handleClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6">
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">邮箱 / 用户名</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input type="text" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="请输入邮箱或用户名"
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-colors"
                  required />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">密码</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-colors"
                  required minLength={6} />
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">确认密码</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="请再次输入密码"
                      className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-colors"
                      required minLength={6} />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">验证码（注册用）</label>
                  <div className="flex space-x-2">
                    <input type="text" value={code} onChange={e => setCode(e.target.value)}
                      placeholder="请输入验证码（任意6位）"
                      className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-colors"
                      maxLength={6} />
                    <button type="button" onClick={sendCode}
                      disabled={sendingCode || countdown > 0}
                      className="px-4 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50 transition-colors text-sm flex items-center space-x-1">
                      <Send className="w-4 h-4" />
                      <span>{countdown > 0 ? `${countdown}s` : '发送'}</span>
                    </button>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">注册时验证码可填任意6位数字</p>
                </div>
              </>
            )}
          </div>

          <button type="submit" disabled={loading}
            className="w-full mt-6 py-3 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2">
            {loading ? <span>{mode === 'login' ? '登录中...' : '注册中...'}</span>
              : <><span>{mode === 'login' ? '登录' : '注册'}</span><ArrowRight className="w-4 h-4" /></>}
          </button>

          <p className="mt-4 text-center text-sm text-gray-500">
            {mode === 'login' ? '还没有账户？' : '已有账户？'}{' '}
            <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}
              className="text-primary-600 hover:text-primary-700 font-medium">
              {mode === 'login' ? '立即注册' : '立即登录'}
            </button>
          </p>
        </form>
      </div>
    </div>
  )
}
import axios from 'axios'
import { useAuthStore } from '../stores/authStore'

const api = axios.create({
  baseURL: '/subtitle/api',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().accessToken
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout()
    }
    return Promise.reject(error)
  }
)

export default api

export const authApi = {
  login: (email: string, password: string) =>
    api.post('/v1/auth/login', { username: email, password }),

  register: (email: string, password: string, code?: string) =>
    api.post('/v1/auth/register', { username: email, password, email, code }),
}

export const fileApi = {
  upload: (file: File, onProgress?: (progress: number) => void) => {
    const formData = new FormData()
    formData.append('file', file)
    return api.post('/v1/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total))
        }
      },
    })
  },
  getInfo: (fileId: string) => api.get(`/v1/files/${fileId}`),
}

export const jobApi = {
  create: (options: object = {}) =>
    api.post('/v1/jobs', options),
  get: (jobId: string) => api.get(`/v1/jobs/${jobId}`),
  list: () =>
    api.get('/v1/jobs'),
  getArtifacts: (jobId: string) => api.get(`/v1/jobs/${jobId}/artifacts`),
  download: (jobId: string, artifactId: number) =>
    api.get(`/v1/jobs/${jobId}/artifacts/${artifactId}/download`, { responseType: 'blob' }),
  cancel: (jobId: string) => api.post(`/v1/jobs/${jobId}/cancel`),
  retry: (jobId: string) => api.post(`/v1/jobs/${jobId}/retry`),
  rerun: (jobId: string, params: { from_step: string; steps: string[]; options?: object }) =>
    api.post(`/v1/jobs/${jobId}/rerun`, params),
}

export const videoUrlApi = {
  parse: (url: string) => api.post('/v1/video-url/parse', { url }),
  download: (url: string, format?: string) => api.post('/v1/video-url/download', { url, format }),
}

export const taskApi = jobApi

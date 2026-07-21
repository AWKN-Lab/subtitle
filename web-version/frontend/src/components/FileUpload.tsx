import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload as UploadIcon, FileVideo, X, CheckCircle, Play } from 'lucide-react'
import { fileApi } from '../services/api'
import { useAuthStore } from '../stores/authStore'

interface UploadFile {
  file: File
  progress: number
  status: 'pending' | 'uploading' | 'success' | 'error'
  fileId?: string
  error?: string
}

export default function FileUpload() {
  const navigate = useNavigate()
  const { isAuthenticated, setShowLoginModal } = useAuthStore()
  const [files, setFiles] = useState<UploadFile[]>([])
  const [isDragging, setIsDragging] = useState(false)

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const droppedFiles = Array.from(e.dataTransfer.files)
    addFiles(droppedFiles)
  }, [])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files)
      addFiles(selectedFiles)
    }
  }, [])

  const addFiles = (newFiles: File[]) => {
    const uploadFiles: UploadFile[] = newFiles.map(file => ({
      file,
      progress: 0,
      status: 'pending' as const
    }))
    setFiles(prev => [...prev, ...uploadFiles])
    uploadFiles.forEach(uf => uploadFile(uf))
  }

  const uploadFile = async (uploadFile: UploadFile) => {
    setFiles(prev => prev.map(f =>
      f.file === uploadFile.file ? { ...f, status: 'uploading' } : f
    ))

    try {
      const response = await fileApi.upload(uploadFile.file, (progress) => {
        setFiles(prev => prev.map(f =>
          f.file === uploadFile.file ? { ...f, progress } : f
        ))
      })

      setFiles(prev => prev.map(f =>
        f.file === uploadFile.file ?
          { ...f, status: 'success', fileId: response.data.file_id } : f
      ))
    } catch (error: any) {
      setFiles(prev => prev.map(f =>
        f.file === uploadFile.file ?
          { ...f, status: 'error', error: error.response?.data?.detail || '上传失败' } : f
      ))
    }
  }

  const removeFile = (file: File) => {
    setFiles(prev => prev.filter(f => f.file !== file))
  }

  const goToWorkspace = (fileId: string) => {
    if (!isAuthenticated) {
      setShowLoginModal(true, () => navigate(`/workspace/${fileId}`))
    } else {
      navigate(`/workspace/${fileId}`)
    }
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
  }

  return (
    <div className="space-y-6">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer ${
          isDragging
            ? 'border-primary-500 bg-primary-50'
            : 'border-gray-300 hover:border-gray-400'
        }`}
      >
        <input type="file" multiple accept="video/*,audio/*" onChange={handleFileSelect}
          className="hidden" id="file-upload" />
        <label htmlFor="file-upload" className="cursor-pointer block">
          <UploadIcon className="w-12 h-12 mx-auto text-gray-400 mb-4" />
          <p className="text-lg font-medium text-gray-700 mb-2">
            拖拽文件到此处，或点击选择文件
          </p>
          <p className="text-sm text-gray-500">
            支持视频格式: MP4, MOV, MKV, AVI, WebM | 最大 2GB
          </p>
        </label>
      </div>

      {files.length > 0 && (
        <div className="bg-white rounded-lg shadow divide-y divide-gray-200">
          {files.map((f, index) => (
            <div key={index} className="p-4 flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                  <FileVideo className="w-5 h-5 text-gray-500" />
                </div>
                <div>
                  <p className="font-medium text-gray-900">{f.file.name}</p>
                  <p className="text-sm text-gray-500">{formatFileSize(f.file.size)}</p>
                </div>
              </div>

              <div className="flex items-center space-x-4">
                {f.status === 'uploading' && (
                  <div className="w-32">
                    <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                      <div className="h-full bg-primary-500 transition-all duration-300"
                        style={{ width: `${f.progress}%` }} />
                    </div>
                    <p className="text-xs text-gray-500 text-center mt-1">{f.progress}%</p>
                  </div>
                )}

                {f.status === 'success' && (
                  <div className="flex items-center space-x-2 text-green-600">
                    <CheckCircle className="w-5 h-5" />
                    <span className="text-sm">上传成功</span>
                  </div>
                )}

                {f.status === 'error' && (
                  <span className="text-sm text-red-600">{f.error}</span>
                )}

                {f.status === 'success' && f.fileId && (
                  <button
                    onClick={() => goToWorkspace(f.fileId!)}
                    className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors text-sm flex items-center space-x-1"
                  >
                    <Play className="w-4 h-4" />
                    <span>开始处理</span>
                  </button>
                )}

                <button onClick={() => removeFile(f.file)} className="p-1 text-gray-400 hover:text-gray-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
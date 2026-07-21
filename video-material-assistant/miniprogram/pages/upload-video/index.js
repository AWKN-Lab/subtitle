const app = getApp()
const { post } = require('../../utils/api')

Page({
  data: {
    materialCode: '',
    videoPath: '',
    videoInfo: null,
    uploading: false,
    progress: 0
  },

  onLoad(options) {
    if (options.code) {
      this.setData({ materialCode: options.code })
    }
  },

  onChooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 300,
      success: res => {
        const video = res.tempFiles[0]
        this.setData({
          videoPath: video.tempFilePath,
          videoInfo: {
            duration: Math.round(video.duration || 0),
            size: video.size
          }
        })
      }
    })
  },

  onUpload() {
    if (!this.data.videoPath || this.data.uploading) return
    this.setData({ uploading: true, progress: 0 })

    const ext = this.data.videoPath.split('.').pop() || 'mp4'

    post('/api/upload/signature', { ext }).then(signature => {
      const token = app.globalData.token || wx.getStorageSync('token') || ''
      const uploadTask = wx.uploadFile({
        url: signature.upload_url,
        filePath: this.data.videoPath,
        name: 'file',
        header: {
          Authorization: `Bearer ${token}`
        },
        success: res => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            return post(`/api/materials/${this.data.materialCode}/video`, {
              file_url: signature.file_url || signature.url
            }).then(() => {
              this.setData({ uploading: false })
              wx.showToast({ title: '上传成功', icon: 'success' })
              setTimeout(() => wx.navigateBack(), 1500)
            })
          }
          this.setData({ uploading: false })
          wx.showToast({ title: '上传失败', icon: 'none' })
        },
        fail: () => {
          this.setData({ uploading: false })
          wx.showToast({ title: '上传失败', icon: 'none' })
        }
      })
      uploadTask.onProgressUpdate(res => {
        this.setData({ progress: res.progress })
      })
    }).catch(() => {
      this.setData({ uploading: false })
      wx.showToast({ title: '获取签名失败', icon: 'none' })
    })
  }
})

const { get, post, patch } = require('../../utils/api')
const { login, checkLogin } = require('../../utils/auth')

const VIDEO_STATUS_MAP = {
  pending: '待上传',
  pending_upload: '待上传',
  uploaded: '已上传',
  processing: '处理中',
  failed: '上传失败'
}

Page({
  data: {
    material: null,
    loading: true,
    canUpload: false,
    videoUrl: '',
    videoStatusText: ''
  },

  onLoad(options) {
    const { code, token } = options
    if (!code) {
      this.setData({ loading: false })
      wx.showToast({ title: '参数错误', icon: 'none' })
      return
    }
    if (token) {
      this.getMaterialDetail(code, token)
    } else if (checkLogin()) {
      this.getMaterialDetail(code)
    } else {
      login().then(() => this.getMaterialDetail(code)).catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '登录失败', icon: 'none' })
      })
    }
  },

  getMaterialDetail(code, token) {
    const params = token ? { token } : {}
    get(`/api/materials/${code}`, params).then(data => {
      const canUpload = data.video_status === 'pending' || data.video_status === 'pending_upload'
      this.setData({
        material: data,
        loading: false,
        canUpload,
        videoUrl: data.video_url || '',
        videoStatusText: VIDEO_STATUS_MAP[data.video_status] || data.video_status || ''
      })
    }).catch(() => {
      this.setData({ loading: false })
      wx.showToast({ title: '加载失败', icon: 'none' })
    })
  },

  onCopyText() {
    const text = this.data.material.copy_text
    if (!text) {
      wx.showToast({ title: '暂无文案', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '文案已复制' })
        post(`/api/materials/${this.data.material.material_code}/copy`).catch(() => {})
      }
    })
  },

  onUploadVideo() {
    wx.navigateTo({ url: '/pages/upload-video/index?code=' + this.data.material.material_code })
  },

  onFavorite() {
    const { material_code, is_favorite } = this.data.material
    patch(`/api/materials/${material_code}`, { is_favorite: !is_favorite }).then(() => {
      this.setData({ 'material.is_favorite': !is_favorite })
      wx.showToast({ title: is_favorite ? '已取消收藏' : '已收藏' })
    })
  }
})

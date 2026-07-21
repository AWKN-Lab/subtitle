const { get } = require('../../utils/api')
const { checkLogin, login } = require('../../utils/auth')

Page({
  data: {
    userInfo: null,
    stats: {
      savedCount: 0,
      uploadedCount: 0,
      favoriteCount: 0
    }
  },

  onLoad() {
    if (!checkLogin()) {
      login().then(() => this.loadStats())
    } else {
      this.loadStats()
    }
  },

  onShow() {
    if (checkLogin()) {
      this.loadStats()
    }
  },

  onLogin() {
    login().then(() => this.loadStats())
  },

  loadStats() {
    get('/api/user/stats').then(data => {
      this.setData({
        stats: {
          savedCount: data.saved_count || data.savedCount || 0,
          uploadedCount: data.uploaded_count || data.uploadedCount || 0,
          favoriteCount: data.favorite_count || data.favoriteCount || 0
        }
      })
    }).catch(() => {
      const savedCount = wx.getStorageSync('stats_saved') || 0
      const uploadedCount = wx.getStorageSync('stats_uploaded') || 0
      const favoriteCount = wx.getStorageSync('stats_favorite') || 0
      this.setData({ stats: { savedCount, uploadedCount, favoriteCount } })
    })
  }
})

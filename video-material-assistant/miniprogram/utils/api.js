const app = getApp()

const request = (method, url, data, options = {}) => {
  return new Promise((resolve, reject) => {
    const token = app.globalData.token || wx.getStorageSync('token') || ''
    const header = {
      'Content-Type': 'application/json',
      ...(options.header || {})
    }
    if (token) {
      header['Authorization'] = `Bearer ${token}`
    }
    wx.request({
      url: `${app.globalData.apiBase}${url}`,
      method,
      data,
      header,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
        } else if (res.statusCode === 401) {
          wx.removeStorageSync('token')
          app.globalData.token = ''
          wx.showToast({ title: '登录已过期', icon: 'none' })
          reject(res)
        } else {
          const msg = (res.data && res.data.message) || '请求失败'
          if (!options.silent) {
            wx.showToast({ title: msg, icon: 'none' })
          }
          reject(res)
        }
      },
      fail(err) {
        if (!options.silent) {
          wx.showToast({ title: '网络异常', icon: 'none' })
        }
        reject(err)
      }
    })
  })
}

const get = (url, data, options) => request('GET', url, data, options)
const post = (url, data, options) => request('POST', url, data, options)
const put = (url, data, options) => request('PUT', url, data, options)
const patch = (url, data, options) => request('PATCH', url, data, options)
const del = (url, data, options) => request('DELETE', url, data, options)

module.exports = { request, get, post, put, patch, del }

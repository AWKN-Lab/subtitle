const { post } = require('./api')

const login = () => {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res.code) {
          post('/api/auth/login', { code: res.code }).then(data => {
            const app = getApp()
            app.globalData.openid = data.openid
            app.globalData.token = data.token
            wx.setStorageSync('token', data.token)
            wx.setStorageSync('openid', data.openid)
            resolve(data)
          }).catch(reject)
        } else {
          reject(new Error('wx.login failed'))
        }
      },
      fail: reject
    })
  })
}

const checkLogin = () => {
  const token = getToken()
  if (!token) return false
  return true
}

const getToken = () => {
  const app = getApp()
  return app.globalData.token || wx.getStorageSync('token') || ''
}

module.exports = { login, checkLogin, getToken }

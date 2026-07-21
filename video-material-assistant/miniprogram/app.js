const API_BASE = 'https://api.yourdomain.com'

App({
  onLaunch() {
    this.globalData = {
      apiBase: API_BASE,
      openid: '',
      token: ''
    }
  }
})

const { get } = require('../../utils/api')
const { checkLogin, login } = require('../../utils/auth')
const { PAGE_SIZE } = require('../../utils/constants')

Page({
  data: {
    materials: [],
    page: 1,
    hasMore: true,
    loading: false,
    searchKeyword: '',
    activeFilter: 'all',
    filters: ['all', 'sphfeed', 'sphlink', 'text', 'video'],
    filterLabels: ['全部', '视频号动态', '视频号链接', '文本', '视频']
  },

  onLoad() {
    if (!checkLogin()) {
      login().then(() => this.loadMaterials())
    } else {
      this.loadMaterials()
    }
  },

  onPullDownRefresh() {
    this.setData({ page: 1, hasMore: true, materials: [] })
    this.loadMaterials().then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (!this.data.hasMore || this.data.loading) return
    this.setData({ page: this.data.page + 1 })
    this.loadMaterials()
  },

  onSearch(e) {
    this.setData({ searchKeyword: e.detail.value, page: 1, hasMore: true, materials: [] })
    this.loadMaterials()
  },

  onFilterTap(e) {
    this.setData({ activeFilter: e.currentTarget.dataset.filter, page: 1, hasMore: true, materials: [] })
    this.loadMaterials()
  },

  onCardTap(e) {
    wx.navigateTo({ url: '/pages/material-detail/index?code=' + e.currentTarget.dataset.code })
  },

  loadMaterials() {
    if (this.data.loading) return Promise.resolve()
    this.setData({ loading: true })
    const params = {
      page: this.data.page,
      page_size: PAGE_SIZE
    }
    if (this.data.activeFilter !== 'all') params.source_type = this.data.activeFilter
    if (this.data.searchKeyword) params.search = this.data.searchKeyword
    return get('/api/materials', params).then(data => {
      const list = data.items || data.list || []
      this.setData({
        materials: this.data.page === 1 ? list : this.data.materials.concat(list),
        hasMore: list.length >= PAGE_SIZE,
        loading: false
      })
    }).catch(() => {
      this.setData({ loading: false })
    })
  }
})

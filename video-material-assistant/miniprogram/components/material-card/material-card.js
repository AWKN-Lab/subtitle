const { formatTime } = require('../../utils/format')
const { VIDEO_STATUS_TEXT, SOURCE_TYPE_TEXT } = require('../../utils/constants')

Component({
  properties: {
    material: {
      type: Object,
      value: {}
    }
  },

  observers: {
    material(val) {
      if (!val) return
      const data = { ...val }
      data.statusText = VIDEO_STATUS_TEXT[data.status] || data.status
      data.sourceTypeText = SOURCE_TYPE_TEXT[data.sourceType] || data.sourceType
      data.createdAtText = data.createdAt ? formatTime(data.createdAt) : ''
      this.setData({ material: data })
    }
  },

  methods: {}
})
